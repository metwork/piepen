import test from 'node:test'
import assert from 'node:assert/strict'
import { explain, providerCode, recordAttempt, transient } from '../server/bank-diagnostics.mjs'

const reply = (body) => ({ json: async () => (typeof body === 'string' ? JSON.parse(body) : body) })

test('Only known provider codes are kept from an error response', async () => {
  assert.equal(await providerCode(reply({ error: 'EXPIRED_SESSION' })), 'EXPIRED_SESSION')
  assert.equal(await providerCode(reply({ error: 'DE89 3704 0044 0532 0130 00' })), undefined)
  assert.equal(await providerCode(reply('<html>')), undefined)
  // This answer has no field with a code.
  const unknown = { code: 403, message: 'Application does not exist' }
  assert.equal(await providerCode(reply(unknown)), 'APPLICATION_DOES_NOT_EXIST')
})

test('Failures are classified without keeping their messages', () => {
  const account = {}
  const http = Object.assign(Error('Enable Banking HTTP 422'), { providerCode: 'ASPSP_ERROR' })
  const network = Error('fetch failed', { cause: { code: 'ECONNRESET' } })
  const cases = [
    [http, { status: 422, code: 'ASPSP_ERROR' }],
    [Error('Enable Banking HTTP 503'), { status: 503, code: undefined }],
    [network, { code: 'NETWORK' }],
    [Object.assign(Error('slow'), { name: 'TimeoutError' }), { code: 'TIMEOUT' }],
    [Error('consent expired'), { code: 'EXPIRED_SESSION' }],
    [Error('Not in EUR'), { code: 'CURRENCY' }],
    [SyntaxError('Unexpected token in DE89…'), { code: 'INVALID_RESPONSE' }],
    [Error('IBAN DE89 in a message'), { code: 'UNKNOWN' }],
  ]
  for (const [error, expected] of cases) {
    const event = recordAttempt(account, 'manual', 'transactions', error, { durationMs: 5 })
    assert.deepEqual({ status: event.status, code: event.code }, { status: undefined, ...expected })
    assert.ok(!JSON.stringify(event).includes('DE89'))
  }
  assert.equal(account.events.length, cases.length)
  for (let i = 0; i < 6; i++) recordAttempt(account, 'regular', 'balance', null)
  assert.equal(account.events.length, 12)
  assert.equal(account.events[0].code, undefined)
})

test('Retries only follow temporary problems and every event gets a German text', () => {
  assert.ok(transient({ code: 'NETWORK' }))
  assert.ok(transient({ status: 503 }))
  assert.ok(!transient({ status: 429 }))
  assert.ok(!transient({ status: 503, code: 'EXPIRED_SESSION' }))
  assert.equal(explain({}).message, 'Erfolgreich')
  assert.equal(explain({ status: 429 }).message, 'HTTP 429 · Das Abruflimit der Bank ist erreicht.')
  assert.equal(
    explain({ status: 500 }).message,
    'HTTP 500 · Der Bankdienst meldet einen Serverfehler.',
  )
  assert.equal(explain({ code: 'NETWORK' }).message.startsWith('Die Netzwerkverbindung'), true)
})
