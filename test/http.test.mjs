import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { json } from 'node:stream/consumers'
import { setTimeout as delay } from 'node:timers/promises'
import { totpCode } from '../server/credentials.mjs'
import { openStore } from '../server/store.mjs'

// Two-factor codes work once each. This hands out the next one the server still accepts.
function codes(secret) {
  let last = -1
  return () => {
    const now = Math.floor(Date.now() / 30000)
    last = Math.max(last + 1, now - 1)
    return totpCode(secret, last)
  }
}
const password = 'Ein Test-Passwort mit 1 Zahl!'

const script = (code) => ['--import', 'data:text/javascript,' + encodeURIComponent(code)]
// Access to Enable Banking with a new key. The requests of the server end at a function that is
// given as text, because it runs inside the server.
function bankAccess(dir, answer) {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const file = join(dir, 'test.pem')
  writeFileSync(file, privateKey.export({ type: 'pkcs8', format: 'pem' }))
  const code =
    'const answer = ' +
    answer +
    '\nglobalThis.fetch = async (url, { headers }) => {' +
    ' const { status = 200, ...body } = answer(new URL(url).pathname, headers);' +
    ' return Response.json(body, { status }) }'
  return { env: { EB_APP_ID: 'test', EB_KEY_FILE: file }, args: script(code) }
}
// Starts the server and waits until it prints the setup link. The data folder is empty unless it
// is filled before.
async function start(t, port, { fill, answer } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'fm-http-'))
  const key = randomBytes(32).toString('hex')
  const origin = 'http://localhost:' + port
  if (fill) {
    const db = openStore(dir, key)
    fill(db)
    db.close()
  }
  const bank = answer && bankAccess(dir, answer)
  // Windows cannot send SIGTERM to a process, so a message raises the signal inside the server.
  const relay = script('process.on("message",(signal)=>process.emit(signal))')
  const server = spawn(process.execPath, [...relay, ...(bank?.args || []), 'server.mjs'], {
    env: {
      ...process.env,
      FM_ORIGIN: origin,
      FM_PORT: port,
      FM_BIND: '127.0.0.1',
      FM_DATA: dir,
      FM_KEY: key,
      EB_APP_ID: '',
      EB_KEY_FILE: '',
      ...bank?.env,
    },
    stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
    windowsHide: true,
  })
  t.after(async () => {
    if (server.exitCode === null) {
      const done = once(server, 'exit')
      server.kill()
      await done
    }
    rmSync(dir, { recursive: true })
  })
  let output = ''
  server.stdout.setEncoding('utf8')
  await new Promise((resolve) =>
    server.stdout.on('data', (part) => {
      output += part
      if (/#setup=\S+/.test(output)) resolve()
    }),
  )
  const post = (name, body = {}, cookie = '', headers = {}) =>
    fetch(origin + '/api/' + name, {
      method: 'POST',
      headers: { origin, cookie, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  return { dir, key, origin, server, output, post }
}

// Sets up the access and returns the cookie of the new session.
async function signIn({ output, post }) {
  const [, token] = /#setup=(\S+)/.exec(output)
  const { secret } = await (await post('setup-start', { token })).json()
  const login = await post('setup-finish', { token, password, totp: codes(secret)() })
  return login.headers.get('set-cookie').split(';')[0]
}

test('Two separate HTTP sessions with versioning and sign-out', { timeout: 15000 }, async (t) => {
  const { dir, key, origin, output, post } = await start(t, '55179')
  const link = /(\S+#setup=(\S+))/.exec(output)
  assert.ok(link[1].startsWith(origin + '/#setup='), 'the server prints a setup link')
  await t.test('Bank and merchant icons ship as static files', async () => {
    const res = await fetch(origin + '/banks/sparkasse.png')
    assert.equal(res.status, 200)
    assert.equal(res.headers.get('Content-Type'), 'image/png')
    const shop = await fetch(origin + '/shops/paypal.png')
    assert.equal(shop.status, 200)
    assert.equal(shop.headers.get('Content-Type'), 'image/png')
  })
  await t.test('App icons are served in their declared sizes', async () => {
    const manifest = await (await fetch(origin + '/app.webmanifest')).json()
    const html = await (await fetch(origin)).text()
    const links = [
      ...html.matchAll(/<link rel="(?:apple-touch-icon|icon)"[^>]*sizes="([^"]+)" href="([^"]+)"/g),
    ]
    assert.equal(links.length, 2)
    for (const { src, sizes } of [
      ...manifest.icons,
      ...links.map(([, sizes, src]) => ({ sizes, src })),
    ]) {
      const res = await fetch(origin + '/' + src)
      assert.equal(res.headers.get('content-type'), 'image/png')
      const png = Buffer.from(await res.arrayBuffer())
      assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes)
    }
  })
  await t.test('Every frontend module is served and cached by the service worker', async () => {
    const worker = await (await fetch(origin + '/sw.js')).text()
    const pending = ['/app.mjs'],
      seen = new Set()
    while (pending.length) {
      const file = pending.pop()
      if (seen.has(file)) continue
      seen.add(file)
      const res = await fetch(origin + file)
      assert.equal(res.status, 200, file)
      assert.ok(worker.includes('"' + '.' + file + '"'), file)
      for (const [, name] of (await res.text()).matchAll(/from '(\.[^']+)'/g))
        pending.push(new URL(name, origin + file).pathname)
    }
    assert.ok(seen.has('/ui/state.mjs'))
    for (const path of [
      '/server.mjs',
      '/server/bank.mjs',
      '/.env',
      '/package.json',
      '/ui',
      '/%2e%2e/.env',
    ])
      assert.equal((await fetch(origin + path)).status, 404, path)
  })
  assert.equal((await post('state')).status, 401)
  assert.equal((await (await post('session')).json()).setup, true)
  assert.equal((await post('login', { password })).status, 400)
  assert.equal((await post('setup-start', { token: 'wrong' })).status, 403)
  const token = link[2]
  const setup = await (await post('setup-start', { token })).json()
  assert.match(setup.qr, /^<svg /)
  const next = codes(setup.secret)
  const weak = await post('setup-finish', { token, password: 'kurz', totp: '000000' })
  assert.match((await weak.json()).error, /mindestens 16/)
  const finished = await post('setup-finish', { token, password, totp: next() })
  assert.equal(finished.status, 200)
  const one = finished.headers.get('set-cookie').split(';')[0]
  // The link works once.
  assert.equal((await post('setup-start', { token })).status, 403)
  assert.equal((await post('login', { password })).status, 403, 'the code is required')
  const session = async () =>
    (await post('login', { password, totp: next() })).headers.get('set-cookie').split(';')[0]
  const two = await session()
  assert.notEqual(one, two)
  await t.test('The history range is protected, validated and shared across devices', async () => {
    assert.equal((await post('backfill', { range: '1y' })).status, 401)
    assert.equal((await post('history-range', { range: '2y' })).status, 401)
    assert.equal((await (await post('state', {}, one)).json()).historyRange, '1y')
    for (const range of ['10y', null, ['1y'], 'constructor']) {
      assert.equal((await post('history-range', { range }, one)).status, 400)
      assert.equal((await post('backfill', { range }, one)).status, 400)
    }
    assert.equal((await post('history-range', { range: '5y' }, one)).status, 200)
    assert.equal((await (await post('state', {}, two)).json()).historyRange, '5y')
    assert.equal((await post('backfill', { range: '5y' }, one)).status, 503)
  })
  await t.test('The interval of the regular sync is a setting for all devices', async () => {
    const setting = async () => (await (await post('state', {}, two)).json()).syncInterval
    assert.equal(await setting(), '8h')
    assert.equal((await post('sync-interval', { interval: '6h' })).status, 401)
    for (const interval of ['4h', 8, null, ['6h'], 'constructor'])
      assert.equal((await post('sync-interval', { interval }, one)).status, 400)
    assert.equal(await setting(), '8h')
    assert.equal((await post('sync-interval', { interval: '12h' }, one)).status, 200)
    assert.equal(await setting(), '12h')
  })
  await t.test('The refresh on opening is a setting for all devices', async () => {
    const setting = async () => (await (await post('state', {}, two)).json()).openingRefresh
    assert.equal(await setting(), true)
    assert.equal((await post('opening-refresh', { enabled: false })).status, 401)
    assert.equal((await post('opening-refresh', { enabled: 'false' }, one)).status, 400)
    assert.equal((await post('opening-refresh', { enabled: false }, one)).status, 200)
    assert.equal(await setting(), false)
    // Without bank access there is nothing to fetch or renew.
    for (const action of ['opened', 'status', 'renew', 'describeAccount'])
      assert.equal((await post(action, {}, one)).status, 503, action)
  })
  await t.test('New bookings are seen for all devices at once', async () => {
    const unseen = async () => (await (await post('state', {}, two)).json()).unseen
    assert.deepEqual(await unseen(), [])
    // A second connection to the database stands in for the bank sync.
    const db = openStore(dir, key)
    db.put('unseen', ['one/a', 'one/b', 'two/a'])
    db.close()
    assert.equal((await post('seen', { bookings: ['one/a'] })).status, 401)
    for (const bookings of [undefined, null, 'one/a', [1], [['one/a']]])
      assert.equal((await post('seen', { bookings }, one)).status, 400)
    assert.deepEqual(await unseen(), ['one/a', 'one/b', 'two/a'])
    assert.equal((await post('seen', { bookings: ['one/a', 'three/a'] }, one)).status, 200)
    assert.deepEqual(await unseen(), ['one/b', 'two/a'])
    // After a long absence the list is longer than other requests may be.
    const many = [...Array(1000)].map((_, i) => 'one/' + String(i).padStart(64, '0'))
    assert.equal((await post('seen', { bookings: ['two/a', ...many] }, one)).status, 200)
    assert.deepEqual(await unseen(), ['one/b'])
    assert.equal((await post('opening-refresh', { enabled: many }, one)).status, 413)
  })
  const state = {
    accounts: [{ id: 'one', name: 'Test', balance: 10200 }],
    rows: [],
    tags: {},
    cycles: {},
  }
  assert.equal((await post('save', { version: 0, state }, one)).status, 200)
  assert.equal((await (await post('state', {}, two)).json()).state.balance, 10200)
  assert.equal((await post('save', { version: 0, state }, two)).status, 409)
  assert.equal((await post('backup', {}, two)).status, 200)
  await t.test(
    'Local training requires authentication and publishes predictions across sessions',
    async () => {
      assert.equal((await post('train')).status, 401)
      assert.equal((await post('train', { version: 0 }, one)).status, 409)
      state.rows = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].map((name, i) => ({
        account: 'one',
        amount: -250,
        date: '2026-03-01',
        name,
        cat: i % 2 ? 'Mobilität' : 'Lebensmittel',
      }))
      const { version } = await (await post('save', { version: 1, state }, one)).json()
      assert.equal((await post('train', { version }, one)).status, 200)
      const fresh = await (await post('state', {}, two)).json()
      assert.equal(fresh.state.mlStats.ready, true)
      assert.equal(fresh.state.mlStats.merchants, 6)
      state.rows[0].cat = 'Mobilität'
      assert.equal((await post('save', { version, state }, two)).status, 200)
      assert.equal((await post('save', { version, state }, one)).status, 409)
    },
  )
  for (const name of ['access', 'devices', 'remove-device', 'set-password', 'logout-all'])
    assert.equal((await post(name)).status, 401)
  for (const name of ['register-options', 'authenticate-options', 'code-login', 'passkeys'])
    assert.equal((await post(name, {}, one)).status, 404)
  assert.deepEqual(await (await post('access', {}, one)).json(), { password: true, totp: true })
  assert.equal((await (await post('devices', {}, one)).json()).devices.length, 2)
  await post('logout', {}, one)
  assert.equal((await post('state', {}, one)).status, 401)
  assert.equal((await post('state', {}, two)).status, 200)
  // The reset command works while the server runs and signs out every device.
  const reset = spawn(process.execPath, ['scripts/reset-access.mjs', '--yes'], {
    env: { ...process.env, FM_ORIGIN: origin, FM_DATA: dir, FM_KEY: key },
    windowsHide: true,
  })
  let printed = ''
  reset.stdout.on('data', (part) => (printed += part))
  const [exit] = await once(reset, 'exit')
  assert.equal(exit, 0)
  const again = /#setup=(\S+)/.exec(printed)[1]
  assert.equal((await post('state', {}, two)).status, 401)
  assert.equal((await (await post('session')).json()).setup, true)
  assert.equal((await post('login', { password, totp: next() })).status, 400)
  assert.equal((await post('setup-start', { token })).status, 403, 'old links stay invalid')
  const renewed = await (await post('setup-start', { token: again })).json()
  const fresh = codes(renewed.secret)
  const restored = await post('setup-finish', { token: again, password, totp: fresh() })
  assert.equal(restored.status, 200)
  const five = restored.headers.get('set-cookie').split(';')[0]
  const six = (await post('login', { password, totp: fresh() })).headers
    .get('set-cookie')
    .split(';')[0]
  assert.equal((await post('logout-all', {}, six)).status, 200)
  assert.equal((await post('state', {}, five)).status, 401)
  assert.equal((await post('state', {}, six)).status, 401)
  // Wrong passwords slow down further attempts with a readable message.
  for (let i = 0; i < 5; i++)
    assert.equal((await post('login', { password: 'wrong', totp: fresh() })).status, 403)
  const blocked = await post('login', { password, totp: fresh() })
  assert.equal(blocked.status, 429)
  assert.match((await blocked.json()).error, /Zu viele Fehlversuche/)
})

test('An excluded account tells what it is and keeps its name', { timeout: 15000 }, async (t) => {
  // Every request to the details counts, so a repeated one would show up in the answer.
  const answer = `(path, headers) => {
    if (path === '/accounts/gone/details') return { status: 404, error: 'ACCOUNT_DOES_NOT_EXIST' }
    if (path === '/accounts/card/details') {
      globalThis.asked = (globalThis.asked || 0) + 1
      return {
        name: 'Alex Beispiel', cash_account_type: 'CARD', product: 'Anfrage ' + asked,
        details: headers['Psu-Ip-Address'],
      }
    }
    if (path === '/accounts/card/balances')
      return { balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '12.50' } }] }
    if (path === '/accounts/card/transactions') return { transactions: [] }
    return { status: 500 }
  }`
  const accounts = ['card', 'gone'].map((id) => ({ id, uid: id, name: 'Alex Beispiel · ' + id }))
  const links = [{ id: 'l', name: 'Kartenbank', until: '2099-01-01', accounts }]
  const finance = { accounts: [], rows: [], tags: {}, cycles: {} }
  const server = await start(t, '55181', {
    answer,
    fill(db) {
      db.put('bank', { accounts: [], links })
      db.commit({ ...finance, excludedBankIds: ['card', 'gone'] }, 0)
    },
  })
  const { post } = server
  const cookie = await signIn(server)
  // A proxy tells the address of the person who asks.
  const visit = { 'X-Forwarded-For': '203.0.113.7', 'User-Agent': 'Test' }
  const ask = async (id) => {
    const res = await post('describeAccount', { id }, cookie, visit)
    return [res.status, await res.json()]
  }
  const state = async () => (await post('state', {}, cookie)).json()

  assert.equal((await post('describeAccount', { id: 'card' })).status, 401)
  const about = {
    type: 'CARD',
    label: '203.0.113.7',
    product: 'Anfrage 1',
    holder: 'Alex Beispiel',
  }
  assert.deepEqual(await ask('card'), [200, { about }])
  assert.deepEqual(await ask('card'), [200, { about }], 'the bank is asked once')
  const refused = { error: 'Die Bank liefert im Moment keine weiteren Angaben.' }
  assert.deepEqual(await ask('gone'), [502, refused])
  const unknown = { error: 'Dieses Konto ist nicht mehr verbunden.' }
  assert.deepEqual(await ask('other'), [502, unknown])

  const before = await state()
  assert.deepEqual(before.links[0].accounts[0].about, about)
  assert.deepEqual(before.state.accounts, [])
  const saved = await post(
    'save',
    {
      version: before.version,
      state: { ...before.state, excludedBankIds: ['gone'], accountNames: { card: 'Reisekarte' } },
    },
    cookie,
  )
  assert.equal(saved.status, 200)
  await post('sync', {}, cookie)
  while ((await (await post('status', {}, cookie)).json()).progress) await delay(20)
  const after = (await state()).state
  assert.deepEqual(
    after.accounts.map((a) => [a.id, a.name, a.balance]),
    [['card', 'Reisekarte', 1250]],
  )
  assert.deepEqual(after.accountNames, {})
  assert.deepEqual(after.excludedBankIds, ['gone'])
})

test('A chosen interval moves the next fetch of a bank', { timeout: 15000 }, async (t) => {
  const attempt = Date.now()
  const accounts = [{ id: 'one', uid: 'one', name: 'Konto' }]
  const links = [{ id: 'l', name: 'Nordbank', until: '2099-01-01', attempt, accounts }]
  const server = await start(t, '55182', {
    answer: '() => ({ status: 500 })',
    fill: (db) => db.put('bank', { accounts: [], links }),
  })
  const cookie = await signIn(server)
  const wait = async () => {
    const state = await (await server.post('state', {}, cookie)).json()
    return (state.links[0].nextSync - attempt) / 3600000
  }
  assert.equal(await wait(), 8)
  await server.post('sync-interval', { interval: '24h' }, cookie)
  assert.equal(await wait(), 24)
})

test('A stop answers running requests and closes the database', { timeout: 15000 }, async (t) => {
  const { dir, origin, server } = await start(t, '55180')
  const ended = once(server, 'exit')
  const running = request(origin + '/api/session', {
    method: 'POST',
    headers: { origin, Expect: '100-continue' },
  })
  const answer = new Promise((resolve, reject) =>
    running.on('response', resolve).on('error', reject),
  )
  // The server answers "continue" once it waits for the body.
  running.flushHeaders()
  await once(running, 'continue')
  const reachable = () =>
    fetch(origin).then(
      (res) => res.text().then(() => true),
      () => false,
    )
  assert.ok(await reachable())
  const began = performance.now()
  server.send('SIGTERM')
  while (await reachable()) await delay(20)
  assert.equal(server.exitCode, null, 'the running request keeps the server alive')
  running.end('{}')
  const res = await answer
  assert.equal(res.statusCode, 200)
  assert.equal((await json(res)).setup, true)
  assert.deepEqual(await ended, [0, null])
  assert.ok(performance.now() - began < 5000, 'the server does not wait for its time limit')
  assert.ok(existsSync(join(dir, 'piepen.sqlite')))
  assert.equal(existsSync(join(dir, 'piepen.sqlite-wal')), false)
})

test('Error log keeps the cause but never quotes parsed input', async () => {
  const { describe } = await import('../server/log.mjs')
  let parse
  try {
    JSON.parse('{"iban":"DE00 1234"')
  } catch (e) {
    parse = e
  }
  assert.equal(describe(parse), 'SyntaxError')
  const fetchError = Object.assign(Error('fetch failed'), { cause: { code: 'ECONNRESET' } })
  assert.equal(describe(fetchError), 'Error: ECONNRESET: fetch failed')
  assert.equal(describe(Error('Enable Banking HTTP 429')), 'Error: Enable Banking HTTP 429')
  assert.equal(describe('text'), 'string')
})
