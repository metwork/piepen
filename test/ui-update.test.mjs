// The app starts from its copy on the device and fetches a new version before it shows anything.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { isDeepStrictEqual } from 'node:util'
import { publish, readFiles, sendFile } from '../server/files.mjs'
import { sleep } from './firefox.mjs'
import { uiTest } from './ui-app.mjs'

const contents = readFiles()
// Each version differs in a module and in the page around it, so a mixture of two would show.
function version(name) {
  const changed = new Map(contents)
  for (const [path, from, to] of [
    ['/shared/version.mjs', /(?<=version = ).*/, `'${name}'`],
    ['/', '<main ', `<main title="${name}" `],
  ])
    changed.set(path, Buffer.from(contents.get(path).toString().replace(from, to)))
  return publish(changed)
}
// Stands in for the server. The tests change its files and its answers.
const server = {}
async function serve(t) {
  const http = createServer(async (req, res) => {
    const path = req.url.replace('/api/', '')
    res.on('close', () => server.requests.push(path + ' ' + res.statusCode))
    if (server.offline || path === server.broken) return res.destroy()
    if (path === server.held?.path) await server.held.until
    if (path === req.url) return sendFile(server.files.get(path), req, res)
    const { program, answers } = server
    const answer = { program, managed: false, language: 'de', ...answers[path] }
    res.setHeader('Content-Type', 'application/json').end(JSON.stringify(answer))
  }).listen(0, '127.0.0.1')
  await once(http, 'listening')
  t.after(() => {
    http.close()
    http.closeAllConnections()
  })
  return 'http://localhost:' + http.address().port
}
// Everything works and the first version is there.
const reset = () =>
  Object.assign(server, version('1'), {
    requests: [],
    answers: {},
    offline: false,
    broken: '',
    held: null,
  })
reset()

uiTest(
  'updates',
  async ({ t, send, page, click, open, leave, typed, resize, visible }) => {
    // Notes what the pages of the app show. A test can shorten the longest wait for a new version.
    await send('script.addPreloadScript', {
      functionDeclaration: `() => {
        if (!location.port) return
        const wait = window.setTimeout
        window.setTimeout = (run, ms, ...args) =>
          wait(run, ms === 10000 ? (localStorage.longestWait ?? ms) : ms, ...args)
        const note = () => {
          const main = document.querySelector('main')
          if (!main?.innerText) return
          const line = main.title + ': ' + main.innerText.split('\\n')[0]
          const shown = JSON.parse(sessionStorage.shown ?? '[]')
          if (shown.at(-1) !== line) sessionStorage.shown = JSON.stringify([...shown, line])
        }
        new MutationObserver(note).observe(document, { childList: true, subtree: true })
      }`,
    })
    // Runs until it is true. Beside other browsers everything takes its time.
    const waitFor = async (check) => {
      for (let i = 0; i < 300 && !(await check()); i++) await sleep(50)
    }
    // Closes the app and opens it again. Like after a real start the tab remembers nothing.
    const visit = async () => {
      await page('sessionStorage.clear()')
      await leave()
      server.requests.length = 0
      await open('overview')
    }
    // What the pages have shown since the app was opened, and the version of the modules that run
    // now. While a page loads itself again it cannot answer.
    const look = () =>
      page(`
        const { version } = await import('/shared/version.mjs')
        return [...JSON.parse(sessionStorage.shown ?? '[]'), version]`).catch(() => [])
    // Waits for that, and nothing else may follow.
    const shows = async (...expected) => {
      await waitFor(async () => isDeepStrictEqual(await look(), expected))
      await sleep(300)
      assert.deepEqual(await look(), expected)
    }
    const loading = 'Piepen wird aktualisiert'
    const sent = () => server.requests.filter((line) => line.endsWith(' 200'))
    // An open page asks the server every 15 seconds. The tests do that on their own.
    const check = (before = '') =>
      page(`
        const { app } = await import('/ui/state.mjs')
        ${before}
        ;(await import('/ui/sync.mjs')).refreshBank()`)
    const installed = async () => {
      const waiting = 'return !!(await navigator.serviceWorker.getRegistration()).waiting'
      await waitFor(() => page(waiting))
      assert.ok(await page(waiting), 'the new version is on the device')
    }
    // Each test begins with the first version on the device and nothing else.
    const updateTest = (name, run) =>
      t.test(name, async () => {
        reset()
        await page(`
          for (const r of await navigator.serviceWorker.getRegistrations()) await r.unregister()
          for (const name of await caches.keys()) await caches.delete(name)
          localStorage.removeItem('longestWait')`)
        await visit()
        await waitFor(() => page('return !!navigator.serviceWorker.controller'))
        await run()
      })

    await updateTest('the app starts from the device', async () => {
      await visit()
      await shows('1: Übersicht', '1')
      // Icons are stored when they are first shown.
      const icons = server.requests.filter((line) => line.startsWith('/shops/'))
      assert.ok(icons.length > 5)
      await visit()
      await shows('1: Übersicht', '1')
      // Sooner or later the browser looks for a new version on its own.
      assert.deepEqual(
        server.requests.filter((line) => line !== '/sw.js 304'),
        ['session 200'],
      )
    })

    await updateTest('an update is there before the app shows anything else', async () => {
      Object.assign(server, version('2'))
      await visit()
      await shows('1: ' + loading, '2: Übersicht', '2')
      // Only what has changed is sent again.
      const files = sent().filter((line) => line.startsWith('/') && !line.startsWith('/shops/'))
      assert.deepEqual(files.sort(), ['/ 200', '/shared/version.mjs 200', '/sw.js 200'])
      await visit()
      await shows('2: Übersicht', '2')
    })

    await updateTest('a longer update shows a hint without moving the logo', async () => {
      let release
      server.held = { path: '/ui/banks.mjs', until: new Promise((done) => (release = done)) }
      Object.assign(server, version('2'))
      const screen = () =>
        page(`
          const logo = document.querySelector('.updateLogo img')
          const hint = document.querySelector('.updateScreen p')
          return {
            top: logo.getBoundingClientRect().top,
            hint: getComputedStyle(hint).visibility === 'visible' ? hint.innerText : '',
            title: document.querySelector('#updateTitle').innerText,
            fits: document.documentElement.scrollWidth <= innerWidth,
          }`)
      try {
        await resize(320, 600)
        await page("localStorage['piepen-theme'] = 'dark'")
        await visit()
        const first = await screen()
        assert.equal(first.title, loading)
        assert.equal(first.hint, '')
        assert.equal(first.fits, true)
        assert.equal(await visible('header'), false)
        assert.equal(await visible('[data-theme=dark] .updateTrack[role=progressbar]'), true)
        await waitFor(async () => (await screen()).hint)
        assert.deepEqual(await screen(), { ...first, hint: 'Die App öffnet sich automatisch.' })
      } finally {
        await page("localStorage.removeItem('piepen-theme')")
        release()
        await resize()
      }
      await shows('1: ' + loading, '2: Übersicht', '2')
      assert.equal(await visible('header'), true)
    })

    await updateTest('an update that breaks off leaves the version before complete', async () => {
      Object.assign(server, version('2'), { broken: '/ui/banks.mjs' })
      await visit()
      await shows('1: ' + loading, '1: Übersicht', '1')
      assert.equal(await visible('header'), true)
      server.broken = ''
      await visit()
      await shows('1: ' + loading, '2: Übersicht', '2')
    })

    await updateTest('a server that never delivers what it names loads the page once', async () => {
      server.answers.session = { program: 'other' }
      await visit()
      await shows('1: ' + loading, '1: Übersicht', '1')
      assert.equal(sent().filter((line) => line === 'session 200').length, 2)
    })

    await updateTest('without a connection the app says so instead of staying blank', async () => {
      server.offline = true
      await visit()
      await shows('1: Server nicht erreichbar', '1')
    })

    const signedIn = { managed: true, authenticated: true, twoFactor: true }
    const state = { version: 1, links: [], unseen: [] }
    await updateTest('an open page takes an update as soon as nobody uses it', async () => {
      server.answers = { session: signedIn, state }
      await visit()
      await shows('1: Übersicht', '1')
      Object.assign(server, version('2'))
      await check()
      await installed()
      // Somebody has used it just now, and then a window is open.
      await shows('1: Übersicht', '1')
      await click('[data-act=settings]')
      await check('app.lastUse = 0')
      await shows('1: Übersicht', '1')
      await click('dialog [data-act=close]')
      await check('app.lastUse = 0')
      await shows('1: Übersicht', '2: Übersicht', '2')
    })

    await updateTest('on a slow connection the version before opens after a while', async () => {
      server.answers = { session: signedIn, state }
      let release
      server.held = { path: '/ui/banks.mjs', until: new Promise((done) => (release = done)) }
      Object.assign(server, version('2'))
      await page('localStorage.longestWait = 400')
      await visit()
      await shows('1: ' + loading, '1: Übersicht', '1')
      release()
      await installed()
      await check('app.lastUse = 0')
      await shows('1: ' + loading, '1: Übersicht', '2: Übersicht', '2')
    })

    await updateTest('a page left at the sign-in gets an update before any data', async () => {
      server.answers = { session: { managed: true, twoFactor: true }, state, login: {} }
      await visit()
      await shows('1: Willkommen zurück', '1')
      Object.assign(server, version('2'))
      server.answers.session = signedIn
      server.requests.length = 0
      await typed('[name=password]', 'geheim')
      await typed('[name=code]', '123456')
      await click('.signinForm > .primary')
      await shows('1: Willkommen zurück', '1: ' + loading, '2: Übersicht', '2')
      const api = server.requests.filter((line) => /^(login|session|state) /.test(line))
      assert.deepEqual(api, ['login 200', 'session 200', 'session 200', 'state 200'])
    })
  },
  serve,
)
