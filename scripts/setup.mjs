import { createPrivateKey, randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
const io = createInterface({ input: process.stdin, output: process.stdout })
try {
  const id = (await io.question('Enable Banking Application ID (UUID) > ')).trim()
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id))
    throw Error('Ungültige Application ID')
  const path = resolve(
    (await io.question('Pfad zur privaten PEM-Datei > ')).trim().replace(/^"|"$/g, ''),
  )
  if (path.includes('"') || createPrivateKey(await readFile(path)).asymmetricKeyType !== 'rsa')
    throw Error('RSA-Schlüssel erwartet')
  const origin =
    (
      await io.question('Öffentliche HTTPS-Adresse oder Enter für http://localhost:5173 > ')
    ).trim() || 'http://localhost:5173'
  const url = new URL(origin)
  if (url.origin !== origin || (url.protocol !== 'https:' && origin !== 'http://localhost:5173'))
    throw Error('Bitte nur die Basisadresse ohne abschließenden Schrägstrich angeben.')
  const token = randomBytes(32).toString('hex')
  const secret = randomBytes(32).toString('hex')
  const content = [
    'EB_APP_ID=' + id,
    'EB_KEY_FILE="' + path.replaceAll('\\', '/') + '"',
    'FM_ORIGIN=' + origin,
    'FM_TOKEN=' + token,
    'FM_KEY=' + secret,
  ].join('\n')
  await writeFile('.env', content + '\n', { flag: 'wx', mode: 0o600 })
  console.log(
    'Konfiguration gespeichert. FM_TOKEN für die Anmeldung steht in .env. Datei privat halten.',
  )
  console.log('Redirect URL für Enable Banking', origin + '/callback')
  console.log('Piepen mit node server.mjs neu starten.')
} catch (e) {
  console.error(e.code === 'EEXIST' ? 'Vorhandene .env bleibt unverändert.' : e.message)
  process.exitCode = 1
} finally {
  io.close()
}
