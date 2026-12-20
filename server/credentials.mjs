// Password hashing and time-based one-time codes (RFC 6238) for the sign-in.
import { createHmac, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import qrcode from 'qrcode-generator'

const derive = promisify(scrypt)
// About 100 ms per attempt. The parameters are stored, so they can grow later.
const cost = { N: 2 ** 15, r: 8, p: 1 }
export const passwordLength = { min: 10, max: 200 }

export function validPassword(password) {
  return (
    typeof password === 'string' &&
    password.length >= passwordLength.min &&
    password.length <= passwordLength.max
  )
}
export async function hashPassword(password) {
  const salt = randomBytes(16)
  const hash = await derive(password.normalize('NFC'), salt, 32, { ...cost, maxmem: 128 << 20 })
  return { ...cost, salt: salt.toString('base64url'), hash: hash.toString('base64url') }
}
export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > passwordLength.max || !stored) return false
  const expected = Buffer.from(stored.hash, 'base64url')
  const given = await derive(password.normalize('NFC'), Buffer.from(stored.salt, 'base64url'), 32, {
    N: stored.N,
    r: stored.r,
    p: stored.p,
    maxmem: 128 << 20,
  })
  return timingSafeEqual(given, expected)
}

const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
export function toBase32(bytes) {
  let bits = '',
    out = ''
  for (const b of bytes) bits += b.toString(2).padStart(8, '0')
  for (let i = 0; i < bits.length; i += 5)
    out += alphabet[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]
  return out
}
export function fromBase32(text) {
  const bits = [...text.toUpperCase().replace(/[\s=]/g, '')]
    .map((c) => {
      const v = alphabet.indexOf(c)
      if (v < 0) throw Error('Invalid base32')
      return v.toString(2).padStart(5, '0')
    })
    .join('')
  const bytes = []
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2))
  return Buffer.from(bytes)
}
export const newTotpSecret = () => toBase32(randomBytes(20))

const period = 30
export function totpCode(secret, counter, digits = 6) {
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))
  const mac = createHmac('sha1', fromBase32(secret)).update(message).digest()
  const offset = mac[mac.length - 1] & 15
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits).padStart(digits, '0')
}
// Accepts the previous, current and next period for clock drift. A code works only once,
// so the counter of the last accepted code must be passed in and stored again.
export function checkTotp(secret, code, time, lastCounter = -1) {
  const given = String(code ?? '').replace(/\s/g, '')
  if (!/^\d{6}$/.test(given)) return null
  const now = Math.floor(time / 1000 / period)
  for (const counter of [now - 1, now, now + 1])
    if (
      counter > lastCounter &&
      timingSafeEqual(Buffer.from(totpCode(secret, counter)), Buffer.from(given))
    )
      return counter
  return null
}
// Dark modules on a white square with a quiet zone, so phone cameras read it in either theme.
export function qrSvg(text) {
  const qr = qrcode(0, 'M')
  qr.addData(text)
  qr.make()
  const size = qr.getModuleCount(),
    quiet = 4
  let path = ''
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      if (qr.isDark(y, x)) path += 'M' + (x + quiet) + ' ' + (y + quiet) + 'h1v1h-1z'
  const full = size + 2 * quiet
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
    full +
    ' ' +
    full +
    '" shape-rendering="crispEdges" role="img" aria-label="QR-Code für die Authenticator-App">' +
    '<rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="' +
    path +
    '"/></svg>'
  )
}
export function otpauthUri(secret, label) {
  return (
    'otpauth://totp/' +
    encodeURIComponent('Piepen:' + label) +
    '?secret=' +
    secret +
    '&issuer=Piepen&algorithm=SHA1&digits=6&period=' +
    period
  )
}
