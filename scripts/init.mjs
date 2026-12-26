// Writes the .env for Docker with a new key. The access to Enable Banking is set up in the app.
// Usage: node scripts/init.mjs [https://address]
import { randomBytes } from 'node:crypto'
import { writeFileSync, mkdirSync } from 'node:fs'
const origin = process.argv[2] || 'http://localhost:5173'
const url = new URL(origin)
if (url.origin !== origin || (url.protocol !== 'https:' && origin !== 'http://localhost:5173'))
  throw Error('Please give the HTTPS address without a path')
mkdirSync('secrets', { recursive: true, mode: 0o700 })
const key = () => randomBytes(32).toString('hex')
const config = [
  'FM_ORIGIN=' + origin,
  'FM_KEY=' + key(),
  'FM_CONTACT=mailto:admin@example.org',
  'EB_APP_ID=',
  'EB_KEY_FILE=',
].join('\n')
writeFileSync('.env', config + '\n', { flag: 'wx', mode: 0o600 })
console.log(
  'Configuration saved in .env. Keep a copy of the FM_KEY in a separate place. On its first start Piepen shows a setup link.',
)
