// Persist only known codes. Provider messages, URLs and parser errors can contain account data.
const providerReasons = {
  ACCESS_DENIED: 'Enable Banking denies access. Check the permissions of the application.',
  ACCOUNT_DOES_NOT_EXIST: 'The bank cannot find this account.',
  APPLICATION_DOES_NOT_EXIST: 'Enable Banking no longer knows the application.',
  ASPSP_ACCOUNT_NOT_ACCESSIBLE: 'The account is not available or not covered by the consent.',
  ASPSP_ERROR: 'Enable Banking could not complete the request at the bank.',
  ASPSP_PSU_ACTION_REQUIRED: 'The bank requires a confirmation from you.',
  ASPSP_RATE_LIMIT_EXCEEDED: 'The bank’s limit for syncs has been reached.',
  ASPSP_TIMEOUT: 'The bank did not respond in time.',
  CLOSED_SESSION: 'The session was ended. Renew the consent.',
  EXPIRED_SESSION: 'The consent has expired. Renew it.',
  REVOKED_SESSION: 'The consent was revoked. Renew it.',
  SESSION_DOES_NOT_EXIST: 'The session is missing. Renew the consent.',
  INVALID_ACCOUNT_ID: 'The bank does not accept the account identifier.',
  DATE_FROM_IN_FUTURE: 'The requested period starts in the future.',
  PSU_HEADER_INVALID: 'The details about active use are invalid.',
  PSU_HEADER_NOT_PROVIDED:
    'The bank requires details about active use, which are missing from this sync.',
  UNAUTHORIZED_IP: 'The IP address of the server is not allowed.',
}
const reasons = {
  ...providerReasons,
  TIMEOUT: 'The request took too long.',
  NETWORK: 'The network connection was interrupted or could not be established.',
  INVALID_RESPONSE: 'The response could not be read.',
  MISSING_BALANCE: 'The bank does not provide a supported balance.',
  CURRENCY: 'The data is not in euros.',
  INCOMPLETE: 'Required details are missing from a transaction.',
  PAGINATION: 'The bank delivered the same page of transactions several times.',
  UNKNOWN: 'The sync failed. The cause is unknown.',
}
const dataErrors = new Map([
  ['No booked balance', 'MISSING_BALANCE'],
  ['Not in EUR', 'CURRENCY'],
  ['Incomplete transaction', 'INCOMPLETE'],
  ['Repeated page', 'PAGINATION'],
])
const statuses = {
  400: 'The request was rejected.',
  401: 'The sign-in at Enable Banking was rejected.',
  403: 'Access was denied.',
  404: 'The requested data was not found.',
  408: reasons.TIMEOUT,
  422: 'Enable Banking could not process the request.',
  429: reasons.ASPSP_RATE_LIMIT_EXCEEDED,
}
export async function providerCode(response) {
  try {
    const { error, message } = await response.json()
    // The only known answer that says its reason in the message alone.
    if (message === 'Application does not exist') return 'APPLICATION_DOES_NOT_EXIST'
    if (typeof error === 'string' && Object.hasOwn(providerReasons, error)) return error
  } catch {
    // Non-JSON errors still carry a usable HTTP status.
  }
}
export function classify(e) {
  if (e.message === 'consent expired') return { code: 'EXPIRED_SESSION' }
  const status = Number(/^Enable Banking HTTP (\d{3})$/.exec(e.message)?.[1]) || undefined
  if (status)
    return {
      status,
      code: Object.hasOwn(providerReasons, e.providerCode) ? e.providerCode : undefined,
    }
  const cause = e.cause?.code || e.code
  if (
    e.name === 'TimeoutError' ||
    [
      'ETIMEDOUT',
      'UND_ERR_CONNECT_TIMEOUT',
      'UND_ERR_HEADERS_TIMEOUT',
      'UND_ERR_BODY_TIMEOUT',
    ].includes(cause)
  )
    return { code: 'TIMEOUT' }
  if (
    [
      'ECONNRESET',
      'EAI_AGAIN',
      'ENOTFOUND',
      'ECONNREFUSED',
      'ENETUNREACH',
      'EHOSTUNREACH',
      'EPIPE',
      'UND_ERR_SOCKET',
    ].includes(cause) ||
    e.message === 'fetch failed'
  )
    return { code: 'NETWORK' }
  return {
    code: e instanceof SyntaxError ? 'INVALID_RESPONSE' : dataErrors.get(e.message) || 'UNKNOWN',
  }
}
export function recordAttempt(account, mode, stage, error, metrics) {
  const result = { at: Date.now(), mode, stage, ...metrics, ...(error ? classify(error) : {}) }
  account.events = [result, ...(account.events || [])].slice(0, 12)
  return result
}
export function transient({ status, code }) {
  return code
    ? ['TIMEOUT', 'NETWORK', 'ASPSP_TIMEOUT', 'ASPSP_ERROR'].includes(code)
    : [408, 502, 503, 504].includes(status)
}
// A limit was reached or the service is closed for a while. Asking on would not help.
export const limited = (e) =>
  e.message === 'Enable Banking HTTP 429' ||
  (e.message === 'Enable Banking HTTP 503' && e.retryAfter) ||
  e.providerCode === 'ASPSP_RATE_LIMIT_EXCEEDED'
// The bank ended the access, so only a new consent helps.
export function sessionOver(failure) {
  return [
    'CLOSED_SESSION',
    'EXPIRED_SESSION',
    'REVOKED_SESSION',
    'SESSION_DOES_NOT_EXIST',
  ].includes(failure?.code)
}
// Adds what the event means, in English. The browser translates it.
export function explain(event) {
  const { status, code } = event
  const reason =
    reasons[code] ||
    statuses[status] ||
    (status >= 500 ? 'The bank service reports a server error.' : 'The request failed.')
  return { ...event, message: status || code ? reason : 'Successful' }
}
