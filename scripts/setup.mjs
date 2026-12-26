// Asks for the access to Enable Banking and the address, and writes them into .env with a new key.
import { createPrivateKey, randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
const io = createInterface({ input: process.stdin, output: process.stdout })
try {
  const id = (await io.question('Enable Banking Application ID (UUID) > ')).trim()
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) throw Error('Invalid Application ID')
  const path = resolve(
    (await io.question('Path to the private PEM file > ')).trim().replace(/^"|"$/g, ''),
  )
  if (path.includes('"') || createPrivateKey(await readFile(path)).asymmetricKeyType !== 'rsa')
    throw Error('This is not an RSA key')
  const origin =
    (await io.question('Public HTTPS address, or Enter for http://localhost:5173 > ')).trim() ||
    'http://localhost:5173'
  const url = new URL(origin)
  if (url.origin !== origin || (url.protocol !== 'https:' && origin !== 'http://localhost:5173'))
    throw Error('Please give only the address, without a path or a slash at the end.')
  const secret = randomBytes(32).toString('hex')
  const content = [
    'EB_APP_ID=' + id,
    'EB_KEY_FILE="' + path.replaceAll('\\', '/') + '"',
    'FM_ORIGIN=' + origin,
    'FM_KEY=' + secret,
  ].join('\n')
  await writeFile('.env', content + '\n', { flag: 'wx', mode: 0o600 })
  console.log('Configuration saved in .env. Keep this file private.')
  console.log('Redirect URL for Enable Banking', origin + '/callback')
  console.log(
    'Now restart Piepen with node server.mjs. On its first start Piepen shows a setup link.',
  )
} catch (e) {
  console.error(e.code === 'EEXIST' ? 'The existing .env was left unchanged.' : e.message)
  process.exitCode = 1
} finally {
  io.close()
}
