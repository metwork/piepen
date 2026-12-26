// Sends requests to Enable Banking, signed with the private key of the registered application.
import { sign } from 'node:crypto'
import { providerCode } from './bank-diagnostics.mjs'

const pack = (v) => Buffer.from(JSON.stringify(v)).toString('base64url')

export function client(appId, key, transport = fetch) {
  return async (path, body, method = body ? 'POST' : 'GET', visitor = null) => {
    const iat = Math.floor(Date.now() / 1000)
    const data =
      pack({ typ: 'JWT', alg: 'RS256', kid: appId }) +
      '.' +
      pack({ iss: 'enablebanking.com', aud: 'api.enablebanking.com', iat, exp: iat + 300 })
    const jwt = data + '.' + sign('RSA-SHA256', Buffer.from(data), key).toString('base64url')
    const res = await transport('https://api.enablebanking.com' + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(60000),
      headers: { Authorization: 'Bearer ' + jwt, 'Content-Type': 'application/json', ...visitor },
      body: body ? JSON.stringify(body) : undefined,
    })
    if (!res.ok) {
      const error = Error('Enable Banking HTTP ' + res.status)
      error.providerCode = await providerCode(res)
      if ([429, 503].includes(res.status) || error.providerCode === 'ASPSP_RATE_LIMIT_EXCEEDED')
        error.retryAfter = res.headers?.get('Retry-After')
      throw error
    }
    return res.status === 204 ? {} : res.json()
  }
}
