// Asks the server.
import { t } from '../../shared/language.mjs'
import { showLogin } from './screens.mjs'

// The browser reports a lost connection in its own words, so they are replaced.
function unreachable() {
  throw Error(t('Server not reachable.'))
}
// Years of bookings are a few megabytes, and phones send slowly.
const pack = (text) =>
  new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).blob()
export async function api(path, body = {}) {
  const text = JSON.stringify(body)
  const packed = text.length > 100000 && 'CompressionStream' in window
  const res = await fetch('/api/' + path, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(packed && { 'Content-Encoding': 'gzip' }),
    },
    body: packed ? await pack(text) : text,
  }).catch(unreachable)
  if (!res.headers.get('content-type')?.includes('application/json')) unreachable()
  const data = await res.json().catch(unreachable)
  if (res.status === 401) showLogin()
  if (data.error) throw Object.assign(Error(t(data.error, data.values)), { status: res.status })
  return data
}
