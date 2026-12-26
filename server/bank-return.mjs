// A person gives a consent on the pages of the bank, which then sends them back. A cookie shows that
// it is the same browser.
import { inBackground } from './bank-service.mjs'
import { logError } from './log.mjs'
import { visitor } from './visitor.mjs'

export const returnPath = '/callback'
const cookie = (value, seconds) =>
  'fm_state=' + value + '; Path=' + returnPath + '; HttpOnly; SameSite=Lax; Max-Age=' + seconds

// Remembers the browser and answers with the page of the bank.
export function toBank(res, { url, nonce }, secure) {
  res.setHeader('Set-Cookie', cookie(nonce, 900) + (secure ? '; Secure' : ''))
  return { url }
}

// Completes the consent and shows the app, which reads from the address how it went.
export async function fromBank(bank, query, req, res) {
  const q = new URLSearchParams(query)
  let result = 'error'
  try {
    const nonce = req.headers.cookie?.match(/(?:^|; *)fm_state=([^;]+)/)?.[1]
    await bank.finish(q.get('state'), nonce, q.get('code'))
    result = 'connected'
    inBackground(bank.connected(visitor(req)), 'Bank sync after consent failed')
  } catch (e) {
    logError('Bank consent not completed', e, 'warn')
  }
  res.writeHead(303, { Location: '/#' + result, 'Set-Cookie': cookie('', 0) }).end()
}
