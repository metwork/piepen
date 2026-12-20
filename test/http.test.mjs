import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test(
  'Zwei getrennte HTTP-Sitzungen mit Versionierung und Abmeldung',
  { timeout: 15000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'fm-http-'))
    const origin = 'http://localhost:55179'
    const code = randomBytes(32).toString('hex')
    const server = spawn(process.execPath, ['server.mjs'], {
      env: {
        ...process.env,
        FM_ORIGIN: origin,
        FM_PORT: '55179',
        FM_BIND: '127.0.0.1',
        FM_DATA: dir,
        FM_TOKEN: code,
        FM_KEY: randomBytes(32).toString('hex'),
        EB_APP_ID: '',
        EB_KEY_FILE: '',
      },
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
    await once(server.stdout, 'data')
    await t.test('App-Icons werden in den angegebenen Größen ausgeliefert', async () => {
      const manifest = await (await fetch(origin + '/app.webmanifest')).json()
      const html = await (await fetch(origin)).text()
      const links = [
        ...html.matchAll(
          /<link rel="(?:apple-touch-icon|icon)"[^>]*sizes="([^"]+)" href="([^"]+)"/g,
        ),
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
        assert.ok(worker.includes("'." + file + "'"), file)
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
    const session = async () =>
      (await post('login', { code })).headers.get('set-cookie').split(';')[0]
    const one = await session(),
      two = await session()
    assert.notEqual(one, two)
    await t.test(
      'Abrufzeitraum ist geschützt, validiert und geräteübergreifend gespeichert',
      async () => {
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
      },
    )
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
    for (const name of ['passkeys', 'remove-passkey', 'logout-all'])
      assert.equal((await post(name)).status, 401)
    assert.deepEqual((await (await post('passkeys', {}, one)).json()).passkeys, [])
    await post('logout', {}, one)
    assert.equal((await post('state', {}, one)).status, 401)
    assert.equal((await post('state', {}, two)).status, 200)
    const three = await session()
    assert.equal((await post('logout-all', {}, three)).status, 200)
    assert.equal((await post('state', {}, two)).status, 401)
    assert.equal((await post('state', {}, three)).status, 401)
  },
)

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
