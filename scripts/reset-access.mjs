// Resets the sign-in: removes password, two-factor app and every signed-in device, then
// prints a one-time setup link. Works while the server is running.
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { openStore } from '../server/store.mjs'
import { resetAccess } from '../server/access.mjs'

if (existsSync('.env')) process.loadEnvFile('.env')
const { FM_KEY, FM_DATA = 'data', FM_PORT = '5173' } = process.env
const origin = process.env.FM_ORIGIN || 'http://127.0.0.1:' + FM_PORT
try {
  if (!FM_KEY) throw Error('FM_KEY fehlt. Bitte im Piepen-Ordner oder im Container ausführen.')
  if (!process.argv.includes('--yes')) {
    const io = createInterface({ input: process.stdin, output: process.stdout })
    const answer = await io.question(
      'Passwort, Zwei-Faktor-App und alle Anmeldungen werden entfernt. Fortfahren? (ja/nein) > ',
    )
    io.close()
    if (answer.trim().toLowerCase() !== 'ja') {
      console.log('Abgebrochen. Nichts wurde geändert.')
      process.exit()
    }
  }
  const db = openStore(FM_DATA, FM_KEY)
  const link = resetAccess(db, origin)
  db.close()
  console.log('Anmeldung zurückgesetzt. Alle Geräte sind abgemeldet.')
  console.log('Einrichtungslink, eine Stunde gültig und nur einmal nutzbar:')
  console.log(link)
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
