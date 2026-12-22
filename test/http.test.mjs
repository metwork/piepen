import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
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

// Starts the server with an empty data folder and waits until it prints the setup link.
async function start(t, port) {
  const dir = mkdtempSync(join(tmpdir(), 'fm-http-'))
  const key = randomBytes(32).toString('hex')
  const origin = 'http://localhost:' + port
  // Windows cannot send SIGTERM to a process, so a message raises the signal inside the server.
  const relay = 'data:text/javascript,process.on("message",(signal)=>process.emit(signal))'
  const server = spawn(process.execPath, ['--import', relay, 'server.mjs'], {
    env: {
      ...process.env,
      FM_ORIGIN: origin,
      FM_PORT: port,
      FM_BIND: '127.0.0.1',
      FM_DATA: dir,
      FM_KEY: key,
      EB_APP_ID: '',
      EB_KEY_FILE: '',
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
  return { dir, key, origin, server, output }
}

test('Two separate HTTP sessions with versioning and sign-out', { timeout: 15000 }, async (t) => {
  const { dir, key, origin, output } = await start(t, '55179')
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
  async function post(name, body = {}, cookie = '') {
    return fetch(origin + '/api/' + name, {
      method: 'POST',
      headers: { origin, cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  }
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
  await t.test('The refresh on opening is a setting for all devices', async () => {
    const setting = async () => (await (await post('state', {}, two)).json()).openingRefresh
    assert.equal(await setting(), true)
    assert.equal((await post('opening-refresh', { enabled: false })).status, 401)
    assert.equal((await post('opening-refresh', { enabled: 'false' }, one)).status, 400)
    assert.equal((await post('opening-refresh', { enabled: false }, one)).status, 200)
    assert.equal(await setting(), false)
    // Without bank access there is nothing to fetch or renew.
    for (const action of ['opened', 'status', 'renew'])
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
