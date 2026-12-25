// Resets the sign-in: removes password, two-factor app and every signed-in device, then
// prints a one-time setup link. Works while the server is running.
import { existsSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { openStore } from '../server/store.mjs'
import { languageOf, resetAccess } from '../server/access.mjs'
import { translator } from '../shared/language.mjs'

if (existsSync('.env')) process.loadEnvFile('.env')
const { FM_KEY, FM_DATA = 'data', FM_PORT = '5173' } = process.env
const origin = process.env.FM_ORIGIN || 'http://127.0.0.1:' + FM_PORT
try {
  if (!FM_KEY) throw Error('FM_KEY is missing. Run this in the Piepen folder or in the container.')
  const db = openStore(FM_DATA, FM_KEY)
  const t = await translator(languageOf(db))
  if (!process.argv.includes('--yes')) {
    const io = createInterface({ input: process.stdin, output: process.stdout })
    const answer = await io.question(
      t('Password, two-factor app and all sign-ins will be removed. Continue? (yes/no) >') + ' ',
    )
    io.close()
    if (!['yes', 'ja'].includes(answer.trim().toLowerCase())) {
      console.log(t('Canceled. Nothing was changed.'))
      db.close()
      process.exit()
    }
  }
  const link = resetAccess(db, origin)
  db.close()
  console.log(t('Sign-in reset. All devices are signed out.'))
  console.log(t('Setup link, valid for one hour and only usable once:'))
  console.log(link)
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
