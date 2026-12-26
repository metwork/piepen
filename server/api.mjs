// Answers the requests of the app. Everything but the sign-in itself takes a session.
import { pipeline } from 'node:stream'
import { createGunzip, createGzip } from 'node:zlib'
import { createActions } from './actions.mjs'
import { RequestError } from './errors.mjs'
import { acceptsGzip } from './files.mjs'
import { logError } from './log.mjs'

// Requests are small, except for the whole state and the new bookings of a long absence.
const sizeLimits = new Map([
  ['save', 25000000],
  ['seen', 1000000],
])

// Reads the body of a request. One that is too large is refused before the rest of it arrives.
async function readBody(req, limit, refuse) {
  const packed = req.headers['content-encoding'] === 'gzip'
  const body = packed ? pipeline(req, createGunzip(), () => {}) : req
  body.setEncoding('utf8')
  let text = ''
  for await (const part of body) {
    text += part
    if (text.length > limit) return refuse()
  }
  return JSON.parse(text)
}
function sendJson(req, res, status, body) {
  const text = JSON.stringify(body)
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json')
  // The whole state is large and shrinks to a fifth.
  if (text.length < 10000 || !acceptsGzip(req)) return res.end(text)
  res.setHeader('Content-Encoding', 'gzip')
  const packed = createGzip()
  packed.pipe(res)
  packed.end(text)
}

// Returns what answers an action. Without a database there are no sessions, and the app keeps its
// data in the browser.
export function apiRoute({ origin, ...context }) {
  const { program, db, auth, banks } = context
  const actions = db && createActions({ ...context, secure: origin.startsWith('https:') })
  // auth.route checks sessions for its own actions.
  async function access(action, args, req, res) {
    const answer = await auth.route(action, args, req, res)
    if (action !== 'session') return answer
    return { ...answer, program, bankStep: !banks.open && db.read('bankStep', false) }
  }
  return async (action, req, res) => {
    const json = (body, status = 200) => sendJson(req, res, status, body)
    if (req.method !== 'POST' || req.headers.origin !== origin)
      return json({ error: 'Invalid request.' }, 403)
    if (!db)
      return action === 'session'
        ? json({ managed: false, program })
        : json({ error: 'The server is not set up yet.' }, 503)
    const accessRoute = auth.actions.has(action)
    if (!accessRoute && !Object.hasOwn(actions, action)) return json({}, 404)
    if (!accessRoute && !auth.session(req)) return json({ error: 'Please sign in again.' }, 401)
    try {
      let args
      try {
        const refuse = () => json({ error: 'Too much data.' }, 413)
        args = await readBody(req, sizeLimits.get(action) ?? 65536, refuse)
      } catch {
        return json({ error: 'Invalid request.' }, 400)
      }
      if (res.writableEnded) return
      const answer = accessRoute
        ? await access(action, args, req, res)
        : await actions[action](args, req, res)
      json(answer ?? { ok: true })
    } catch (e) {
      if (e instanceof RequestError) return json({ error: e.message, values: e.values }, e.status)
      // The name comes from the URL, so only harmless characters reach the log.
      const name = action.replace(/[^\w-]/g, '?').slice(0, 40)
      if (accessRoute) {
        logError('Sign-in rejected (' + name + ')', e, 'warn')
        return json({ error: 'Sign-in failed.' }, 403)
      }
      logError('Request ' + name + ' failed', e)
      json({ error: 'The request failed. Please check the server and its configuration.' }, 502)
    }
  }
}
