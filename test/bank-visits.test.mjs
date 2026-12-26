// Fetches that a person asked for, the refresh when the app opens, and consents that end.
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync } from 'node:crypto'
import { banking } from '../server/bank.mjs'
import { client } from '../server/enable-banking.mjs'
import { visitor } from '../server/visitor.mjs'

const hour = 3600000
const person = { 'Psu-Ip-Address': '203.0.113.7', 'Psu-User-Agent': 'Test' }

test('A visit names the public address the proxy saw and the browser', () => {
  const browser = {
    'user-agent': 'Test',
    accept: '*/*',
    'accept-language': 'de-DE',
    'accept-encoding': 'gzip',
    cookie: 'private',
    referer: 'private',
  }
  const from = (address) => visitor({ headers: { ...browser, 'x-forwarded-for': address } })
  assert.deepEqual(from('203.0.113.7'), {
    'Psu-Ip-Address': '203.0.113.7',
    'Psu-User-Agent': 'Test',
    'Psu-Accept': '*/*',
    'Psu-Accept-Language': 'de-DE',
    'Psu-Accept-Encoding': 'gzip',
  })
  // Only the last entry comes from the proxy, the others from whoever sent the request.
  assert.equal(from('198.51.100.1, 203.0.113.7')['Psu-Ip-Address'], '203.0.113.7')
  assert.equal(from('::ffff:203.0.113.7')['Psu-Ip-Address'], '203.0.113.7')
  assert.equal(from('2001:db8::7')['Psu-Ip-Address'], '2001:db8::7')
  for (const internal of [
    undefined,
    '',
    'unknown',
    '203.0.113.7:4711',
    '10.0.0.5',
    '100.64.0.9',
    '127.0.0.1',
    '169.254.1.1',
    '172.18.0.1',
    '192.168.178.20',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:192.168.0.1',
    '::ffff:c0a8:1',
    'fd00::5',
    'fe80::1',
    '203.0.113.7, 172.18.0.1',
  ])
    assert.equal(from(internal), null, String(internal))
  assert.equal(visitor({ headers: { 'x-forwarded-for': '203.0.113.7' } }), null)
})

// Two connections with one account each. Answers can be replaced per account.
function fixture(t, start = '2026-03-01T10:00:00Z') {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(start) })
  const link = (name, id) => ({
    name,
    id: name,
    until: '2099-01-01',
    accounts: [{ id, uid: id, name: id }],
  })
  const data = { accounts: [], links: [link('A', 'a'), link('B', 'b')] }
  const calls = [],
    answers = new Map()
  const api = async (path, body, method, headers) => {
    const id = path.split('/')[2]
    if (path.endsWith('/balances')) calls.push(id + (headers ? '+' : ''))
    answers.get(id)?.(headers, path)
    return path.endsWith('/balances')
      ? { balances: [{ balance_type: 'CLBD', balance_amount: { currency: 'EUR', amount: '1' } }] }
      : { transactions: [] }
  }
  const service = banking(api, { data, save: async () => {} })
  const taken = () => calls.splice(0)
  return { data, answers, service, taken }
}
function limit(retryAfter) {
  throw Object.assign(Error('Enable Banking HTTP 429'), {
    providerCode: 'ASPSP_RATE_LIMIT_EXCEEDED',
    retryAfter,
  })
}

test('The client sends the headers of a visit only when there is one', async () => {
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const seen = []
  const api = client('app', privateKey, async (url, { headers }) => {
    seen.push(Object.keys(headers))
    return Response.json({})
  })
  await api('/accounts/a/balances')
  await api('/accounts/a/balances', null, 'GET', person)
  assert.deepEqual(seen, [
    ['Authorization', 'Content-Type'],
    ['Authorization', 'Content-Type', 'Psu-Ip-Address', 'Psu-User-Agent'],
  ])
})

test('Manual syncs, imports and the first sync name the person, scheduled ones do not', async (t) => {
  const { service, taken } = fixture(t)
  await service.connected(person)
  assert.deepEqual(taken(), ['a+', 'b+'])
  t.mock.timers.tick(8 * hour)
  await service.sync()
  assert.deepEqual(taken(), ['a', 'b'])
  await service.sync(true, false, person)
  assert.deepEqual(taken(), ['a+', 'b+'])
  await service.backfill('a', '1y', person)
  assert.deepEqual(taken(), ['a+'])
  const events = service.snapshot().links[0].accounts[0].diagnostics
  assert.deepEqual(
    events.filter((e) => e.stage === 'balance').map((e) => [e.mode, e.visit]),
    [
      ['history', true],
      ['manual', true],
      ['regular', undefined],
      ['regular', true],
    ],
  )
  assert.ok(!JSON.stringify(service.snapshot()).includes('203.0.113.7'))
})

test('A bank that rejects the headers is fetched without them and left out on opening', async (t) => {
  const { service, answers, taken, data } = fixture(t)
  let rejected = 0
  answers.set('a', (headers) => {
    if (!headers) return
    rejected++
    throw Object.assign(Error('Enable Banking HTTP 422'), { providerCode: 'PSU_HEADER_INVALID' })
  })
  assert.deepEqual(await service.sync(true, false, person), { successful: 2, total: 2 })
  assert.deepEqual(taken(), ['a+', 'b+', 'a'])
  assert.equal(rejected, 1, 'the second request of the run goes without headers right away')
  t.mock.timers.tick(3 * hour)
  await service.opened(person)
  assert.deepEqual(taken(), ['b+'])
  // A person can still try, and the bank gets another chance after a week.
  answers.clear()
  await service.sync(true, false, person)
  assert.deepEqual(taken(), ['a+', 'b+'])
  data.links[0].attempt = 0
  t.mock.timers.tick(7 * 24 * hour)
  data.links[1].attempt = Date.now()
  await service.opened(person)
  assert.deepEqual(taken(), ['a+'])
  // Without the headers it fails as well: the reason stays visible.
  answers.set('a', () => {
    throw Object.assign(Error('Enable Banking HTTP 422'), {
      providerCode: 'PSU_HEADER_NOT_PROVIDED',
    })
  })
  assert.deepEqual(await service.sync(true, false, person), { successful: 1, total: 2 })
  assert.equal(service.snapshot().links[0].accounts[0].failure.code, 'PSU_HEADER_NOT_PROVIDED')
})

test('The limit for the background does not hold back a person', async (t) => {
  const { service, answers, taken } = fixture(t)
  answers.set('a', (headers) => headers || limit())
  await service.sync()
  taken()
  const paused = service.snapshot().links[0]
  assert.equal(paused.pausedUntil, Date.now() + 8 * hour)
  assert.equal(paused.background, true)
  t.mock.timers.tick(hour)
  await service.sync(true)
  assert.deepEqual(taken(), ['b'], 'an unmarked request would count again')
  assert.deepEqual(await service.sync(true, true, person), { successful: 1, total: 1 })
  assert.deepEqual(taken(), ['a+'])
  // The data is current, and the background waits until the regular time.
  const link = service.snapshot().links[0]
  assert.equal(link.failedCount, 0)
  assert.equal(link.error, '')
  assert.equal(link.pausedUntil, paused.pausedUntil)
  assert.equal(link.nextSync, Date.now() + 8 * hour)
  await service.sync(true, false, person)
  assert.deepEqual(taken(), ['a+', 'b+'])
  answers.clear()
  t.mock.timers.tick(8 * hour)
  await service.sync()
  assert.deepEqual(taken(), ['a', 'b'])
  assert.equal(service.snapshot().links[0].pausedUntil, null)
})

test('A limit despite a visit keeps the pause and stops the refresh on opening', async (t) => {
  const { service, answers, taken } = fixture(t)
  answers.set('a', () => limit())
  await service.sync()
  const until = service.snapshot().links[0].pausedUntil
  t.mock.timers.tick(3 * hour)
  taken()
  await service.opened(person)
  assert.deepEqual(taken(), ['a+', 'b+'])
  const link = service.snapshot().links[0]
  assert.equal(link.pausedUntil, until, 'the pause does not grow')
  assert.equal(link.background, false)
  await service.sync(true, false, person)
  assert.deepEqual(taken(), ['b+'], 'nobody passes until the pause is over')
  answers.clear()
  t.mock.timers.tick(5 * hour)
  await service.sync()
  assert.deepEqual(taken(), ['a'])
  assert.equal(service.snapshot().links[0].pausedUntil, null)
  t.mock.timers.tick(3 * hour)
  await service.opened(person)
  assert.deepEqual(taken(), ['b+'])
  // A time named by the bank counts even then.
  t.mock.timers.tick(8 * hour)
  answers.set('a', (headers) => limit(headers ? '36000' : undefined))
  await service.sync()
  await service.sync(true, false, person)
  assert.equal(service.snapshot().links[0].pausedUntil, Date.now() + 10 * hour)
})

test('Maintenance and limits of Enable Banking itself also hold back a person', async (t) => {
  const { service, answers, taken } = fixture(t)
  for (const [message, retryAfter] of [
    ['Enable Banking HTTP 503', '7200'],
    ['Enable Banking HTTP 429', undefined],
  ]) {
    answers.set('a', () => {
      throw Object.assign(Error(message), { retryAfter })
    })
    await service.sync()
    taken()
    assert.equal(service.snapshot().links[0].background, false)
    await service.sync(true, true, person)
    await assert.rejects(service.backfill('a', '1y', person), new RegExp(message))
    assert.deepEqual(taken(), [], message)
    answers.clear()
    t.mock.timers.tick(24 * hour)
    await service.sync()
    taken()
    t.mock.timers.tick(8 * hour)
  }
})

test('Opening the app refreshes what is older than two hours, on behalf of a person', async (t) => {
  const { service, data, taken } = fixture(t)
  await service.opened(null)
  assert.deepEqual(taken(), [], 'without an address each opening would use up the limit')
  await service.opened(person)
  assert.deepEqual(taken(), ['a+', 'b+'])
  t.mock.timers.tick(2 * hour - 1)
  await service.opened(person)
  assert.deepEqual(taken(), [])
  t.mock.timers.tick(1)
  data.links[1].until = '2026-03-01T11:00:00Z'
  const opening = service.opened(person)
  const { progress } = service.status()
  assert.equal(progress.total, 1)
  await service.opened(person)
  await opening
  assert.deepEqual(taken(), ['a+'], 'a second device joins, and an ended consent is skipped')
  // The regular clock starts again, which saves the bank a fetch in the background.
  assert.equal(service.snapshot().links[0].nextSync, Date.now() + 8 * hour)
  data.links[1].until = '2099-01-01'
  data.links[1].accounts[0].failure = { code: 'REVOKED_SESSION' }
  t.mock.timers.tick(3 * hour)
  await service.opened(person)
  assert.deepEqual(taken(), ['a+'])
})

test('Opening the app makes up at once for what the bank refused in the background', async (t) => {
  const { service, answers, taken } = fixture(t)
  answers.set('a', (headers) => headers || limit())
  await service.sync()
  assert.equal(service.snapshot().links[0].failedCount, 1)
  t.mock.timers.tick(60000)
  taken()
  await service.opened(person)
  assert.deepEqual(taken(), ['a+'])
  assert.equal(service.snapshot().links[0].failedCount, 0)
  await service.opened(person)
  assert.deepEqual(taken(), [])
})

test('Consents that end soon or have ended are announced once, during the day', async (t) => {
  const { service, data } = fixture(t, '2026-03-01T10:00:00Z')
  const [a, b] = data.links
  const states = () => service.snapshot().links.map((l) => l.consent)
  a.until = new Date(Date.now() + 15 * 24 * hour).toISOString()
  assert.deepEqual(states(), ['valid', 'valid'])
  assert.deepEqual(await service.reminders(), [])
  t.mock.timers.tick(24 * hour + 12 * hour)
  assert.deepEqual(states(), ['ending', 'valid'])
  assert.deepEqual(await service.reminders(), [], 'not at eleven in the evening')
  t.mock.timers.tick(10 * hour)
  assert.deepEqual(await service.reminders(), ['consentEnding'])
  assert.deepEqual(await service.reminders(), [])
  b.accounts[0].failure = { code: 'REVOKED_SESSION' }
  t.mock.timers.tick(14 * 24 * hour)
  assert.deepEqual(states(), ['ended', 'ended'])
  assert.deepEqual(await service.reminders(), ['consentEnded'], 'both in one message')
  assert.deepEqual(await service.reminders(), [])
  // Accounts that are not fetched need no consent.
  delete a.reminded
  const quiet = banking(null, { data, save: async () => {}, isExcluded: (id) => id === 'a' })
  assert.deepEqual(await quiet.reminders(), [])
})

test('Renewing asks the same bank again and replaces the old connection', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-03-01T10:00:00Z') })
  let state, asked
  const revoked = []
  const api = async (path, body, method) => {
    if (path.startsWith('/aspsps')) {
      const country = new URLSearchParams(path.split('?')[1]).get('country')
      return { aspsps: [{ name: 'Test', country, maximum_consent_validity: 86400 * 100 }] }
    }
    if (path === '/auth') {
      asked = body.aspsp
      state = body.state
      return { url: 'https://auth.enablebanking.com/test' }
    }
    if (path === '/sessions')
      return {
        session_id: 's' + body.code,
        accounts: [{ uid: 'u' + body.code, currency: 'EUR', account_id: { iban: 'DE123' } }],
      }
    if (method === 'DELETE') revoked.push(path)
    return {}
  }
  const data = { accounts: [], links: [] }
  const service = banking(api, { data, save: async () => {} }, '')
  const { nonce } = await service.start('Test', 'AT')
  await service.finish(state, nonce, '1')
  const [first] = data.links
  const { id } = first.accounts[0]
  first.until = new Date(Date.now() + hour).toISOString()
  first.reminded = 'ending'
  const again = await service.renew(first.id)
  assert.equal(again.url, 'https://auth.enablebanking.com/test')
  assert.deepEqual(asked, { name: 'Test', country: 'AT' })
  await service.finish(state, again.nonce, '2')
  assert.deepEqual(revoked, ['/sessions/s1'])
  const [link, ...others] = service.snapshot().links
  assert.equal(others.length, 0)
  assert.equal(link.consent, 'valid')
  assert.equal(link.accounts[0].id, id)
  assert.deepEqual(await service.reminders(), [])
  // Connections from older versions know only the name of the bank.
  delete data.links[0].country
  await service.renew(link.id)
  assert.deepEqual(asked, { name: 'Test', country: 'DE' })
  await assert.rejects(service.renew(first.id), { status: 404 })
})
