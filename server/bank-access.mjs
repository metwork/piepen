// The access to Enable Banking: an application that is registered there and its private key. Either
// .env names them, or they are set up in the app and stored encrypted.
import { createPrivateKey } from 'node:crypto'
import { client } from './enable-banking.mjs'
import { RequestError } from './errors.mjs'
import { logError } from './log.mjs'

const applicationId = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i
function isPrivateKey(key) {
  try {
    return typeof key === 'string' && createPrivateKey(key).asymmetricKeyType === 'rsa'
  } catch {
    return false
  }
}
// Rejects what cannot be an access before anything is sent.
function readAccess({ id, key }) {
  if (!isPrivateKey(key))
    throw new RequestError('This file does not contain a key from Enable Banking.', 400)
  if (typeof id !== 'string' || !applicationId.test(id))
    throw new RequestError('The Application ID is not complete.', 400)
  return { id, key }
}

// The application as Enable Banking knows it.
async function lookUp({ id, key }) {
  try {
    return await client(id, key)('/application')
  } catch (e) {
    const status = Number(/^Enable Banking HTTP (\d{3})$/.exec(e.message)?.[1])
    // Until accounts are linked to a new application, it may be refused altogether.
    if (status === 403 && e.providerCode !== 'APPLICATION_DOES_NOT_EXIST') return { active: false }
    logError('Bank access check failed', e, 'warn')
    if ([400, 401, 403, 404, 422].includes(status))
      throw new RequestError(
        'Enable Banking does not know this application. Check whether the key file and the Application ID are correct.',
        400,
      )
    throw new RequestError(
      'Enable Banking is not responding at the moment. Please try again later.',
      502,
    )
  }
}

// Checks the given access, or the stored one if none is given, and says what is still missing. It
// is stored in both cases, so the file is needed only once. An access in use stays until the new
// one is complete.
export async function checkAccess(db, given, redirect) {
  const stored = db.read('bankAccess')
  const access = given.key === undefined ? stored : readAccess(given)
  if (!access) return { ready: false }
  const { name, environment, redirect_urls: addresses, active } = await lookUp(access)
  const application = {
    name,
    production: environment && environment === 'PRODUCTION',
    redirect: addresses?.includes(redirect),
    active,
  }
  // Nobody can fix what Enable Banking leaves out, so only a clear no counts.
  const ready = !!active && application.production !== false && application.redirect !== false
  if (ready || !stored?.ready) db.put('bankAccess', { id: access.id, key: access.key, ready })
  return { ready, application }
}
