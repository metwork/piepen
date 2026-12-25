// Persist only known codes. Provider messages, URLs and parser errors can contain account data.
const providerReasons = {
  ACCESS_DENIED: 'Enable Banking verweigert den Zugriff. Prüfe die Berechtigungen der Anwendung.',
  ACCOUNT_DOES_NOT_EXIST: 'Die Bank findet dieses Konto nicht.',
  APPLICATION_DOES_NOT_EXIST: 'Enable Banking kennt die Anwendung nicht mehr.',
  ASPSP_ACCOUNT_NOT_ACCESSIBLE: 'Das Konto ist nicht verfügbar oder nicht freigegeben.',
  ASPSP_ERROR: 'Enable Banking konnte die Anfrage bei der Bank nicht abschließen.',
  ASPSP_PSU_ACTION_REQUIRED: 'Die Bank verlangt eine Bestätigung durch dich.',
  ASPSP_RATE_LIMIT_EXCEEDED: 'Das Abruflimit der Bank ist erreicht.',
  ASPSP_TIMEOUT: 'Die Bank hat nicht rechtzeitig geantwortet.',
  CLOSED_SESSION: 'Die Sitzung wurde beendet. Erneuere die Freigabe.',
  EXPIRED_SESSION: 'Die Freigabe ist abgelaufen. Erneuere sie.',
  REVOKED_SESSION: 'Die Freigabe wurde widerrufen. Erneuere sie.',
  SESSION_DOES_NOT_EXIST: 'Die Sitzung fehlt. Erneuere die Freigabe.',
  INVALID_ACCOUNT_ID: 'Die Bank akzeptiert die Kontokennung nicht.',
  DATE_FROM_IN_FUTURE: 'Der gewünschte Abruf beginnt in der Zukunft.',
  PSU_HEADER_INVALID: 'Die Angaben zur aktiven Nutzung sind ungültig.',
  PSU_HEADER_NOT_PROVIDED:
    'Die Bank verlangt Angaben zur aktiven Nutzung, die bei diesem Abruf fehlen.',
  UNAUTHORIZED_IP: 'Die IP-Adresse des Servers ist nicht freigegeben.',
}
const reasons = {
  ...providerReasons,
  TIMEOUT: 'Die Zeit für die Anfrage ist abgelaufen.',
  NETWORK: 'Die Netzwerkverbindung wurde unterbrochen oder konnte nicht aufgebaut werden.',
  INVALID_RESPONSE: 'Die Antwort konnte nicht gelesen werden.',
  MISSING_BALANCE: 'Die Bank liefert keinen unterstützten Saldo.',
  CURRENCY: 'Die Daten liegen nicht in Euro vor.',
  INCOMPLETE: 'Bei einer Buchung fehlen erforderliche Angaben.',
  PAGINATION: 'Die Bank hat dieselbe Umsatzseite mehrfach geliefert.',
  UNKNOWN: 'Abruf fehlgeschlagen. Die Ursache ist unbekannt.',
}
const dataErrors = new Map([
  ['No booked balance', 'MISSING_BALANCE'],
  ['Not in EUR', 'CURRENCY'],
  ['Incomplete transaction', 'INCOMPLETE'],
  ['Repeated page', 'PAGINATION'],
])
const statuses = {
  400: 'Die Anfrage wurde abgelehnt.',
  401: 'Die Anmeldung bei Enable Banking wurde abgelehnt.',
  403: 'Der Zugriff wurde verweigert.',
  404: 'Die angeforderten Daten wurden nicht gefunden.',
  408: reasons.TIMEOUT,
  422: 'Enable Banking konnte die Anfrage nicht verarbeiten.',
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
// The bank ended the access, so only a new consent helps.
export function sessionOver(failure) {
  return [
    'CLOSED_SESSION',
    'EXPIRED_SESSION',
    'REVOKED_SESSION',
    'SESSION_DOES_NOT_EXIST',
  ].includes(failure?.code)
}
export function explain(event) {
  const { status, code } = event
  const reason =
    reasons[code] ||
    statuses[status] ||
    (status >= 500
      ? 'Der Bankdienst meldet einen Serverfehler.'
      : 'Die Anfrage ist fehlgeschlagen.')
  return {
    ...event,
    message: status || code ? (status ? 'HTTP ' + status + ' · ' : '') + reason : 'Erfolgreich',
  }
}
