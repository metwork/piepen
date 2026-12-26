// Restores a backup into an empty data folder. It takes the FM_KEY with which it was made.
import { existsSync } from 'node:fs'
import { languageOf } from '../server/access.mjs'
import { openStore } from '../server/store.mjs'
import { translator } from '../shared/language.mjs'
if (existsSync('.env')) process.loadEnvFile('.env')
const [file, dir] = process.argv.slice(2)
if (!file || !dir) throw Error('node scripts/restore.mjs <backup.fmb> <empty folder>')
const store = openStore(dir, process.env.FM_KEY)
try {
  store.restore(file)
  const t = await translator(languageOf(store))
  console.log(t('Backup restored.'))
} finally {
  store.close()
}
