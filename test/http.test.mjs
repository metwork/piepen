import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { request } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buffer, json } from 'node:stream/consumers'
import { setTimeout as delay } from 'node:timers/promises'
import { gunzipSync, gzipSync } from 'node:zlib'
import { totpCode } from '../server/credentials.mjs'
import { security } from '../server/files.mjs'
import { openStore } from '../server/store.mjs'
import { freePort } from './free-port.mjs'

// Two-factor codes work once each. This hands out the next one the server still accepts, and five
// seconds later as well, because the next half minute can begin on the way there.
function codes(secret) {
  let last = -1
  return () => {
    const now = Math.floor((Date.now() + 5000) / 30000)
    last = Math.max(last + 1, now - 1)
    return totpCode(secret, last)
  }
}
const password = 'Ein Test-Passwort mit 1 Zahl!'

const script = (code) => ['--import', 'data:text/javascript,' + encodeURIComponent(code)]
const newKey = (type = 'rsa', options = { modulusLength: 2048 }) =>
  generateKeyPairSync(type, options).privateKey.export({ type: 'pkcs8', format: 'pem' })
// Access to Enable Banking with a new key.
function bankAccess(dir) {
  const file = join(dir, 'test.pem')
  writeFileSync(file, newKey())
  return { EB_APP_ID: 'test', EB_KEY_FILE: file }
}
// The requests of the server end at a function that is given as text, because it runs inside the
// server. ORIGIN stands for the address of the app.
const replaceFetch = (answer) =>
  script(
    'const answer = ' +
      answer +
      '\nglobalThis.fetch = async (url, { headers }) => {' +
      ' const { status = 200, ...body } = answer(new URL(url).pathname, headers);' +
      ' return Response.json(body, { status }) }',
  )
// Starts the server and waits until it prints the setup link. The data folder is empty unless it
// is filled before. Without inEnv nothing but the requests to Enable Banking is replaced.
async function start(t, { fill, answer, inEnv = !!answer } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'fm-http-'))
  const key = randomBytes(32).toString('hex')
  const port = await freePort()
  const origin = 'http://localhost:' + port
  if (fill) {
    const db = openStore(dir, key)
    fill(db)
    db.close()
  }
  // Windows cannot send SIGTERM to a process, so a message raises the signal inside the server.
  const relay = script('process.on("message",(signal)=>process.emit(signal))')
  const args = [
    ...relay,
    ...(answer ? replaceFetch(answer.replace('ORIGIN', origin)) : []),
    'server.mjs',
  ]
  const log = [] // What the server has written to its error log
  let server
  // Resolves with the output of the server once that contains what is waited for.
  function run(expected) {
    server = spawn(process.execPath, args, {
      env: {
        ...process.env,
        FM_ORIGIN: origin,
        FM_PORT: port,
        FM_BIND: '127.0.0.1',
        FM_DATA: dir,
        FM_KEY: key,
        EB_APP_ID: '',
        EB_KEY_FILE: '',
        ...(inEnv && bankAccess(dir)),
      },
      stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
      windowsHide: true,
    })
    server.stderr.setEncoding('utf8').on('data', (part) => log.push(part))
    let output = ''
    return new Promise((resolve) =>
      server.stdout.setEncoding('utf8').on('data', (part) => {
        output += part
        if (expected.test(output)) resolve(output)
      }),
    )
  }
  async function stop() {
    if (server.exitCode !== null || server.signalCode) return
    const done = once(server, 'exit')
    server.kill()
    await done
  }
  // Starts again with the same data. The setup link only appears as long as there is no password.
  async function restart(changed) {
    inEnv = changed?.inEnv ?? inEnv
    await stop()
    await run(/localhost/)
  }
  t.after(async () => {
    await stop()
    rmSync(dir, { recursive: true })
  })
  const output = await run(/#setup=\S+/)
  const post = (name, body = {}, cookie = '', headers = {}) =>
    fetch(origin + '/api/' + name, {
      method: 'POST',
      headers: { origin, cookie, 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    })
  return { dir, key, origin, server, output, log, post, restart }
}

// Sets up the access and returns the cookie of the new session.
async function signIn({ output, post }) {
  const [, token] = /#setup=(\S+)/.exec(output)
  const { secret } = await (await post('setup-start', { token })).json()
  const login = await post('setup-finish', { token, password, totp: codes(secret)() })
  return login.headers.get('set-cookie').split(';')[0]
}

test('Two separate HTTP sessions with versioning and sign-out', { timeout: 30000 }, async (t) => {
  const { dir, key, origin, output, post } = await start(t)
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
    // Pictures of the user are part of the data, and nothing comes from elsewhere.
    const policy = (await fetch(origin)).headers.get('content-security-policy')
    assert.match(policy, /^default-src 'self'; img-src 'self' data:; /)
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
  await t.test('Files travel packed and only again after a change', async () => {
    const ask = async (path, headers) => {
      const res = await fetch(origin + path, { headers })
      const encoding = res.headers.get('content-encoding')
      return { res, encoding, tag: res.headers.get('etag'), text: await res.text() }
    }
    const plain = await ask('/ui/home.mjs', { 'Accept-Encoding': 'identity' })
    const packed = await ask('/ui/home.mjs', { 'Accept-Encoding': 'br, gzip' })
    assert.deepEqual([plain.encoding, packed.encoding], [null, 'gzip'])
    assert.equal(packed.text, plain.text)
    assert.equal(plain.res.headers.get('cache-control'), 'no-cache')
    for (const [name, value] of security)
      for (const path of ['/', '/api/session'])
        assert.equal((await fetch(origin + path)).headers.get(name), value, name)
    // A proxy that packs on its own may add something to the tag.
    for (const tag of [packed.tag, packed.tag.replace(/"$/, '-zstd"')]) {
      const { res, text } = await ask('/ui/home.mjs', { 'If-None-Match': tag })
      assert.deepEqual([res.status, text, res.headers.get('etag')], [304, '', packed.tag])
    }
    const other = await ask('/ui/banks.mjs', { 'If-None-Match': packed.tag })
    assert.equal(other.res.status, 200)
    const icon = await ask('/piepen-48.png', { 'Accept-Encoding': 'gzip' })
    assert.equal(icon.encoding, null, 'pictures are packed already')
  })
  await t.test('Page, worker and answers name the same program', async () => {
    const text = async (path) => (await fetch(origin + path)).text()
    const { program } = await (await post('session')).json()
    assert.match(program, /^[0-9a-f]{12}$/)
    assert.ok((await text('/shared/version.mjs')).includes("fingerprint = '" + program + "'"))
    assert.ok((await text('/sw.js')).includes('"piepen-' + program + '"'))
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
  assert.match((await weak.json()).error, /at least 16/)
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
  await t.test('The language is a setting for all devices', async () => {
    const setting = async () => (await (await post('state', {}, two)).json()).language
    assert.equal(await setting(), 'en')
    assert.equal((await post('language', { language: 'de' })).status, 401)
    for (const language of ['fr', null, ['de'], 'constructor'])
      assert.equal((await post('language', { language }, one)).status, 400)
    assert.equal(await setting(), 'en')
    assert.equal((await post('language', { language: 'de' }, one)).status, 200)
    assert.equal(await setting(), 'de')
    // The sign-in page of another device is in this language as well.
    assert.equal((await (await post('session')).json()).language, 'de')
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
    shopImages: { '@testladen': 'data:image/png;base64,' },
  }
  assert.equal((await post('save', { version: 0, state }, one)).status, 200)
  const shared = (await (await post('state', {}, two)).json()).state
  assert.equal(shared.balance, 10200)
  assert.deepEqual(shared.shopImages, state.shopImages)
  assert.equal((await post('save', { version: 0, state }, two)).status, 409)
  assert.equal((await post('backup', {}, two)).status, 200)
  assert.deepEqual(await (await post('last-backup', {}, two)).json(), { at: 0 })
  assert.equal((await post('last-backup')).status, 401)
  await t.test('Local training follows the corrections and reaches every session', async () => {
    state.rows = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].map((name, i) => ({
      account: 'one',
      amount: -250,
      date: '2026-03-01',
      name,
      cat: i % 2 ? 'Mobilität' : 'Lebensmittel',
    }))
    const { version } = await (await post('save', { version: 1, state }, one)).json()
    // It starts on its own shortly after they are saved.
    let stats
    for (const end = Date.now() + 10000; !stats?.ready; await delay(100)) {
      if (Date.now() > end) throw Error('No training in time')
      stats = (await (await post('state', {}, two)).json()).state.mlStats
    }
    assert.equal(stats.merchants, 6)
    state.rows[0].cat = 'Mobilität'
    assert.equal((await post('save', { version, state }, two)).status, 200)
    assert.equal((await post('save', { version, state }, one)).status, 409)
  })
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
  assert.match(printed, /^Anmeldung zurückgesetzt\./, 'in the language of the installation')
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
  // The browser translates the message and puts in the values.
  assert.deepEqual(await blocked.json(), {
    error: 'Too many failed attempts. Please try again in one minute.',
    values: { n: 1 },
  })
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
    if (path === '/accounts/giro/details') return { account_id: { iban: 'DE00 1234 5678 0000 0047 11' } }
    if (path.endsWith('/balances'))
      return { balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '12.50' } }] }
    if (path.endsWith('/transactions')) return { transactions: [] }
    return { status: 500 }
  }`
  const accounts = ['card', 'gone', 'giro'].map((id) => ({
    id,
    uid: id,
    name: 'Alex Beispiel · ' + id,
  }))
  const links = [{ id: 'l', name: 'Kartenbank', until: '2099-01-01', accounts }]
  const finance = { accounts: [], rows: [], tags: {}, cycles: {} }
  const server = await start(t, {
    answer,
    fill(db) {
      db.put('bank', { accounts: [], links })
      db.commit({ ...finance, excludedBankIds: ['card', 'gone', 'giro'] }, 0)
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
  assert.deepEqual(await ask('card'), [200, { about, iban: '' }])
  assert.deepEqual(await ask('card'), [200, { about, iban: '' }], 'the bank is asked once')
  const refused = { error: 'The bank provides no further details at the moment.' }
  assert.deepEqual(await ask('gone'), [502, refused])
  const unknown = { error: 'This account is no longer connected.' }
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
    after.accounts.map((a) => [a.id, a.name, a.balance, a.iban]),
    [
      ['card', 'Reisekarte', 1250, undefined],
      ['giro', 'Alex Beispiel · giro', 1250, 'DE00123456780000004711'],
    ],
  )
  assert.deepEqual(after.accountNames, {})
  assert.deepEqual(after.excludedBankIds, ['gone'])
})

test('A chosen interval moves the next fetch of a bank', { timeout: 15000 }, async (t) => {
  const attempt = Date.now()
  const accounts = [{ id: 'one', uid: 'one', name: 'Konto' }]
  const links = [{ id: 'l', name: 'Nordbank', until: '2099-01-01', attempt, accounts }]
  const server = await start(t, {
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

// Enable Banking knows these applications. The last digit of the ID says what is wrong with one.
const applicationId = (digit) => '00000000-0000-4000-8000-00000000000' + digit
const enableBanking = `(path, { Authorization }) => {
  const { kid } = JSON.parse(atob(Authorization.split(' ')[1].split('.')[0]))
  const digit = +kid.at(-1)
  if (digit === 0) return { status: 403, code: 403, message: 'Application does not exist' }
  if (digit === 1) throw Error('no connection to 192.0.2.1')
  if (digit === 2) return { status: 403, code: 403, message: 'Not allowed' }
  if (path !== '/application') return { aspsps: [{ name: 'Bank ' + digit }] }
  if (digit === 8) return { active: true }
  return {
    kid,
    name: 'Anwendung ' + digit,
    environment: digit === 3 ? 'SANDBOX' : 'PRODUCTION',
    redirect_urls: ['https://example.org', ...(digit === 4 ? [] : ['ORIGIN/callback'])],
    active: digit !== 5,
  }
}`

test('The access to Enable Banking is set up in the app', { timeout: 30000 }, async (t) => {
  // This bank was connected while the access was still in .env.
  const link = { id: 'l', name: 'Nordbank', until: '2099-01-01', attempt: Date.now(), accounts: [] }
  const fill = (db) => db.put('bank', { accounts: [], links: [link] })
  const server = await start(t, { answer: enableBanking, fill, inEnv: false })
  const { post } = server
  const key = newKey()
  let cookie = ''
  const ask = async (name, body) => {
    const res = await post(name, body, cookie)
    return [res.status, await res.json()]
  }
  const check = (digit) => ask('check-bank-access', { id: applicationId(digit), key })
  const step = async () => (await ask('session'))[1].bankStep
  const ready = async () => (await ask('state'))[1].bank
  const connected = async () => (await ask('state'))[1].links.map(({ name }) => name)

  assert.equal(await step(), true, 'the setup includes it')
  assert.equal((await check(6))[0], 401)
  assert.equal((await ask('skip-bank-access'))[0], 401)
  cookie = await signIn(server)
  assert.equal(await step(), true, 'also after a reload')
  assert.equal(await ready(), false)
  assert.deepEqual(await connected(), [])
  assert.equal((await ask('state'))[1].accessInEnv, false)
  assert.equal((await ask('banks', { country: 'DE' }))[0], 503)
  assert.deepEqual(await ask('check-bank-access'), [200, { ready: false }], 'nothing is stored')

  const noKey = [400, { error: 'This file does not contain a key from Enable Banking.' }]
  const id = applicationId(6)
  for (const wrong of ['', 'Text', 7, null, newKey('ec', { namedCurve: 'P-256' })])
    assert.deepEqual(await ask('check-bank-access', { id, key: wrong }), noKey)
  const noId = [400, { error: 'The Application ID is not complete.' }]
  for (const wrong of [undefined, '', 6, id + '0', '../' + id])
    assert.deepEqual(await ask('check-bank-access', { id: wrong, key }), noId)
  const [unknown, refusal] = await check(0)
  assert.equal(unknown, 400)
  assert.match(refusal.error, /^Enable Banking does not know this application\./)
  const [unreachable, failure] = await check(1)
  assert.equal(unreachable, 502)
  assert.match(failure.error, /^Enable Banking is not responding at the moment\./)
  assert.deepEqual(await ask('check-bank-access'), [200, { ready: false }], 'nothing was stored')

  // An application that is not complete yet is stored, so the check goes on without the file.
  const parts = { production: true, redirect: true, active: true }
  for (const [digit, missing] of [
    [2, { name: undefined, production: undefined, redirect: undefined, active: false }],
    [3, { production: false }],
    [4, { redirect: false }],
    [5, { active: false }],
  ]) {
    const application = { name: 'Anwendung ' + digit, ...parts, ...missing }
    const expected = [200, JSON.parse(JSON.stringify({ ready: false, application }))]
    assert.deepEqual(await check(digit), expected)
    assert.deepEqual(await ask('check-bank-access'), expected)
    assert.equal(await ready(), false)
  }
  assert.equal(await step(), true)

  const complete = (digit) => [
    200,
    { ready: true, application: { name: 'Anwendung ' + digit, ...parts } },
  ]
  assert.deepEqual(await check(6), complete(6))
  assert.equal(await ready(), true, 'without a restart')
  assert.deepEqual(await connected(), ['Nordbank'], 'it comes back')
  assert.equal(await step(), false)
  const banks = () => ask('banks', { country: 'DE' })
  assert.deepEqual(await banks(), [200, ['Bank 6']])

  // The access in use only gives way to another one that is complete.
  assert.equal((await check(5))[1].ready, false)
  assert.deepEqual(await ask('check-bank-access'), complete(6))
  assert.deepEqual(await banks(), [200, ['Bank 6']])
  const sparse = [200, { ready: true, application: { active: true } }]
  assert.deepEqual(await check(8), sparse, 'only a clear no counts')
  assert.deepEqual(await check(7), complete(7))
  assert.deepEqual(await banks(), [200, ['Bank 7']])

  const { content } = (await ask('backup'))[1]
  const copy = join(server.dir, 'copy')
  mkdirSync(copy)
  writeFileSync(join(copy, 'backup.fmb'), Buffer.from(content, 'base64'))
  const db = openStore(copy, server.key)
  db.restore(join(copy, 'backup.fmb'))
  assert.deepEqual(db.read('bankAccess'), { id: applicationId(7), key, ready: true })
  db.close()
  const log = server.log.join('')
  assert.equal(log.match(/Bank access check failed/g).length, 2, log)
  assert.ok(!log.includes('PRIVATE KEY') && !log.includes(applicationId(0)), log)

  await server.restart()
  assert.equal(await step(), false)
  assert.equal(await ready(), true, 'also after a restart')
  assert.deepEqual(await banks(), [200, ['Bank 7']])

  // An access in .env takes precedence and cannot be changed in the app.
  await server.restart({ inEnv: true })
  assert.equal((await ask('state'))[1].accessInEnv, true)
  assert.equal((await check(6))[0], 409)
})

test('The bank access can wait, and a reset does not ask for it', { timeout: 15000 }, async (t) => {
  const server = await start(t)
  const cookie = await signIn(server)
  const step = async ({ post }) => (await (await post('session', {}, cookie)).json()).bankStep
  assert.equal(await step(server), true)
  assert.equal((await server.post('skip-bank-access', {}, cookie)).status, 200)
  assert.equal(await step(server), false)
  await server.restart()
  assert.equal(await step(server), false, 'also after a restart')

  const fill = (db) => {
    db.put('password', 'set before')
    db.put('password', null)
  }
  const { post } = await start(t, { fill })
  const { setup, bankStep } = await (await post('session')).json()
  assert.deepEqual({ setup, bankStep }, { setup: true, bankStep: false })
})

test('Years of bookings travel packed in both directions', { timeout: 15000 }, async (t) => {
  const server = await start(t)
  const { origin } = server
  const cookie = await signIn(server)
  // Unlike fetch this neither asks for packed answers nor unpacks them.
  const ask = (name, body, headers) =>
    new Promise((resolve, reject) =>
      request(origin + '/api/' + name, { method: 'POST', headers: { origin, cookie, ...headers } })
        .on('response', (res) =>
          buffer(res).then((bytes) => resolve([res.statusCode, bytes, res.headers]), reject),
        )
        .on('error', reject)
        .end(body),
    )
  const packed = { 'Content-Encoding': 'gzip' }
  const wanted = { 'Accept-Encoding': 'br, gzip' }
  const rows = Array.from({ length: 5000 }, (_, i) => ({
    account: 'one',
    date: '2026-03-01',
    name: 'Bäckerei Muster',
    amount: -100 - i,
  }))
  const state = { accounts: [{ id: 'one', name: 'Test', balance: 0 }], rows, tags: {}, cycles: {} }
  const save = gzipSync(JSON.stringify({ version: 0, state }))
  assert.equal((await ask('save', save, packed))[0], 200)

  const [, plain, headers] = await ask('state', '{}')
  assert.equal(headers['content-encoding'], undefined)
  const [status, small, smallHeaders] = await ask('state', '{}', wanted)
  assert.deepEqual([status, smallHeaders['content-encoding']], [200, 'gzip'])
  assert.equal(smallHeaders['content-type'], 'application/json')
  assert.ok(small.length * 5 < plain.length, small.length + ' of ' + plain.length)
  const saved = JSON.parse(gunzipSync(small)).state
  assert.deepEqual(saved, JSON.parse(plain).state)
  assert.deepEqual([saved.rows.length, saved.rows[0].name], [5000, 'Bäckerei Muster'])
  const short = await ask('session', '{}', wanted)
  assert.equal(short[2]['content-encoding'], undefined, 'packing a few characters is no gain')

  for (const broken of ['{}', gzipSync('{}').subarray(0, 12), gzipSync('{'), ''])
    assert.equal((await ask('session', broken, packed))[0], 400)
  // The limit is meant for what comes out of the package.
  const large = gzipSync(JSON.stringify({ enabled: ' '.repeat(65536) }))
  assert.ok(large.length < 500)
  assert.equal((await ask('opening-refresh', large, packed))[0], 413)
  assert.equal((await ask('session', gzipSync('{}'), packed))[0], 200, 'the server goes on')
})

test('A stop answers running requests and closes the database', { timeout: 15000 }, async (t) => {
  const { dir, origin, server } = await start(t)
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
