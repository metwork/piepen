// The app starts from its copy on the device, see web/sw.js. The server names the program it has now
// with its answers. If this page was made of another one, the browser fetches the new files and the
// page loads itself once.
import { t } from '../../shared/language.mjs'
import { fingerprint } from '../../shared/version.mjs'
import { $ } from './dom.mjs'

const longestWait = 10000
const reached = (worker, ...states) =>
  new Promise((resolve, reject) => {
    const check = () => {
      if (states.includes(worker.state)) resolve()
      // A file could not be fetched, or an even newer version took its place.
      else if (worker.state === 'redundant') reject()
    }
    worker.addEventListener('statechange', check)
    check()
  })

// Fetches the files of the server. The ones in use stay until the new ones are complete.
async function install() {
  const registration = await navigator.serviceWorker?.getRegistration()
  // Without a copy on the device it is enough to load the page again.
  if (!registration?.active) return null
  await registration.update()
  const next = registration.installing || registration.waiting
  if (next) await reached(next, 'installed', 'activated')
  return next
}

// Every program gets one attempt per tab, so a page never loads itself again and again.
const isOther = (program) =>
  !!program && program !== fingerprint && sessionStorage.renewed !== program
let wanted, installed
// Loads the page again with the program of the server as soon as "free" allows it. If that cannot be
// fetched, the page goes on as it is.
export async function renew(program, free) {
  if (!isOther(program)) return false
  if (wanted !== program) {
    wanted = program
    installed = install()
  }
  try {
    const next = await installed
    if (!free() || !isOther(program)) return false
    sessionStorage.renewed = program
    next?.postMessage('takeOver')
    if (next) await reached(next, 'activated')
  } catch {
    return false
  }
  location.reload()
  return true
}

// Before any data is loaded, so an old app never works with a new server. On a slow connection the
// old one opens after a while, and the regular check goes on from there.
export async function renewFirst(program) {
  if (!isOther(program) || wanted === program) return false
  $('main').innerHTML =
    '<section class="signin"><p>' + t('Loading the new version …') + '</p></section>'
  let waiting = true
  const limit = new Promise((resolve) => setTimeout(resolve, longestWait, false))
  const renewed = await Promise.race([renew(program, () => waiting), limit])
  waiting = false
  return renewed
}
