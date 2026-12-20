import { existsSync } from 'node:fs'
import { openStore } from '../server/store.mjs'
if (existsSync('.env')) process.loadEnvFile('.env')
const [file, dir] = process.argv.slice(2)
if (!file || !dir) throw Error('node scripts/restore.mjs <Backup.fmb> <leeres Zielverzeichnis>')
const store = openStore(dir, process.env.FM_KEY)
try {
  store.restore(file)
  console.log('Wiederherstellung abgeschlossen.')
} finally {
  store.close()
}
