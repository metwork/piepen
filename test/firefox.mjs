// Controls a headless Firefox through WebDriver BiDi, for the tests named ui-*.
import assert from 'node:assert/strict'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const firefox = [
  process.env.FIREFOX,
  'C:/Program Files/Mozilla Firefox/firefox.exe',
  '/usr/bin/firefox',
  '/Applications/Firefox.app/Contents/MacOS/firefox',
].find((path) => path && existsSync(path))
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
// Names the step that hangs instead of waiting for the overall test timeout.
function within(promise, label, ms = 20000) {
  // Made here, so it tells which line of a test waits.
  const error = Error('Timed out: ' + label)
  let timer
  const limit = new Promise((_, reject) => {
    timer = setTimeout(reject, ms, error)
  })
  return Promise.race([promise, limit]).finally(() => clearTimeout(timer))
}

export function stop(child) {
  // A program that Firefox leaves behind keeps the output open, and the test would wait for it.
  child.stdout.destroy()
  child.stderr.destroy()
  if (child.exitCode !== null) return
  if (process.platform === 'win32')
    try {
      execFileSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    } catch {}
  else child.kill('SIGKILL')
}

// Resolves once a process has written something that matches the pattern.
export function output(child, pattern) {
  const found = new Promise((resolve, reject) => {
    let text = ''
    const read = (chunk) => {
      text += chunk
      const match = pattern.exec(text)
      if (match) resolve(match)
    }
    child.stdout.on('data', read)
    child.stderr.on('data', read)
    child.once('exit', () => reject(Error('Process ended early:\n' + text.slice(-2000))))
  })
  return within(found, 'output ' + pattern)
}

export class BrowserUnavailable extends Error {}
const prefs = [
  'browser.shell.checkDefaultBrowser", false',
  'datareporting.policy.dataSubmissionEnabled", false',
  'toolkit.telemetry.reportingpolicy.firstRun", false',
  'app.update.disabledForTesting", true',
  // Animations run as on GitHub, also where the system does without them.
  'ui.prefersReducedMotion", 0',
  // Headless Linux may report no pointer. These tests use a fine pointer that can hover.
  'ui.primaryPointerCapabilities", 6',
  // Otherwise every check for a new version of the app begins a second later.
  'dom.serviceWorkers.update_delay", 0',
]
// Opens a session in a Firefox that was just started.
async function connect(t, fox) {
  const [, address] = await output(fox, /WebDriver BiDi listening on (ws:\/\/\S+)\s/)
  const socket = new WebSocket(address + '/session')
  t.after(() => socket.close())
  await within(once(socket, 'open'), 'WebSocket')
  let id = 0
  const pending = new Map(),
    errors = []
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (message.method === 'log.entryAdded' && message.params.level === 'error')
      errors.push(message.params.text)
    if (!message.id || !pending.has(message.id)) return
    const [resolve, reject] = pending.get(message.id)
    pending.delete(message.id)
    if (message.type === 'error') reject(Error(message.error + ': ' + message.message))
    else resolve(message.result)
  }
  const send = (method, params, ms) =>
    within(
      new Promise((resolve, reject) => {
        pending.set(++id, [resolve, reject])
        socket.send(JSON.stringify({ id, method, params }))
      }),
      method,
      ms,
    )
  await send('session.new', { capabilities: {} }, 8000)
  return { send, errors }
}
// Headless Firefox sometimes never names its address or never answers the first command, so a
// stuck start is retried with a fresh process and profile.
async function launch(t) {
  for (let attempt = 1; ; attempt++) {
    const profile = mkdtempSync(join(tmpdir(), 'piepen-firefox-'))
    writeFileSync(join(profile, 'user.js'), prefs.map((p) => 'user_pref("' + p + ');\n').join(''))
    const fox = spawn(
      firefox,
      [
        '--headless',
        '--no-remote',
        '--profile',
        profile,
        '--remote-debugging-port',
        '0',
        // On a blank page the address bar has the focus, and no field would notice being left.
        'data:text/html,<p>Piepen',
      ],
      { windowsHide: true, env: { ...process.env, MOZ_CRASHREPORTER_DISABLE: '1' } },
    )
    t.after(async () => {
      stop(fox)
      for (let i = 0; i < 20; i++)
        try {
          rmSync(profile, { recursive: true, force: true })
          break
        } catch {
          await sleep(250)
        }
    })
    try {
      return await connect(t, fox)
    } catch (error) {
      stop(fox)
      if (attempt === 3) throw new BrowserUnavailable(error.message)
      t.diagnostic('Firefox is started again: ' + error.message)
      await sleep(3000)
    }
  }
}

// A window that shows the app at this origin.
export async function browser(t, origin) {
  const { send, errors } = await launch(t)
  await send('session.subscribe', { events: ['log.entryAdded'] })
  const context = (await send('browsingContext.getTree', {})).contexts[0].context
  const resize = (width = 1000, height = 900) =>
    send('browsingContext.setViewport', { context, viewport: { width, height } })
  await resize()
  // The app checks the server every 15 seconds, which could happen between any two steps of a
  // test. Tests that need a check start it themselves.
  // Most tests look at the German texts. A new installation starts without a language, and so does
  // a browser that opens the app for the first time.
  await send('script.addPreloadScript', {
    functionDeclaration: `() => {
      window.setInterval = () => 0
      const known = location.protocol === 'file:' || location.origin === '${origin}'
      if (known && !sessionStorage.newcomer) localStorage['piepen-language'] ??= 'de'
    }`,
  })

  // Runs an async function body in the page and returns its JSON result.
  const page = async (body) => {
    const result = await send('script.evaluate', {
      expression: '(async () => JSON.stringify(await (async () => {' + body + '})()))()',
      target: { context },
      awaitPromise: true,
    })
    if (result.type === 'exception') throw Error(result.exceptionDetails.text)
    return JSON.parse(result.result.value ?? 'null')
  }
  const settle = () => page('await new Promise((r) => setTimeout(r, 300))')
  const pointer = async (x, y, press = true) => {
    const actions = [{ type: 'pointerMove', x, y }]
    if (press) actions.push({ type: 'pointerDown', button: 0 }, { type: 'pointerUp', button: 0 })
    await send('input.performActions', {
      context,
      actions: [
        {
          type: 'pointer',
          id: 'mouse',
          parameters: { pointerType: 'mouse' },
          actions,
        },
      ],
    })
    await settle()
  }
  const pointAt = async (selector, press) => {
    // The page may be drawn anew during the wait, so the element is looked up again. A click would
    // miss it while its window still slides in, which takes longer on a busy computer.
    const box = await page(
      'const find = () => document.querySelector(' +
        JSON.stringify(selector) +
        ');' +
        'if (!find()) return null; find().scrollIntoView({ block: "nearest" });' +
        'await new Promise((r) => setTimeout(r, 200));' +
        'const moves = ({ playState, effect }) => playState === "running" &&' +
        ' effect.getComputedTiming().endTime < Infinity && effect.target.contains(find());' +
        'await Promise.allSettled(document.getAnimations().filter(moves).map((a) => a.finished));' +
        'const b = find().getBoundingClientRect();' +
        'return [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)]',
    )
    assert.ok(box, 'Element not found: ' + selector)
    await pointer(...box, press)
  }
  const keys = async (text) => {
    await send('input.performActions', {
      context,
      actions: [
        {
          type: 'key',
          id: 'keyboard',
          actions: [...text].flatMap((value) => [
            { type: 'keyDown', value },
            { type: 'keyUp', value },
          ]),
        },
      ],
    })
    await settle()
  }
  const load = async (method, params) => {
    // A picture that is broken off while it loads counts as an error of the page.
    await page('await Promise.allSettled([...document.images].map((img) => img.decode()))')
    await send('browsingContext.' + method, { context, wait: 'complete', ...params })
    await page(
      'for (let i = 0; i < 100 && !document.querySelector("main")?.children.length; i++)' +
        ' await new Promise((r) => setTimeout(r, 50))',
    )
  }
  const open = (hash, address = origin + '/') => load('navigate', { url: address + '#' + hash })
  const reload = () => load('reload')
  // As if somebody closed the app
  const leave = () =>
    send('browsingContext.navigate', { context, url: 'about:blank', wait: 'complete' })
  const text = (selector) =>
    page('return document.querySelector(' + JSON.stringify(selector) + ')?.innerText ?? null')
  // Waits until the text of an element matches, for example after the next poll.
  const until = async (selector, pattern) => {
    let found
    for (let i = 0; i < 40; i++) {
      // While the page is loaded anew it cannot answer, and an element that is missing has no text.
      found = await text(selector).catch((error) => error)
      if (typeof found === 'string' && pattern.test(found)) return found
      await sleep(100)
    }
    assert.fail(selector + ' shows ' + found + ' instead of ' + pattern)
  }
  const visible = (selector) =>
    page('return !!document.querySelector(' + JSON.stringify(selector) + ')?.checkVisibility()')
  // Enters or chooses a value like somebody who uses the page.
  const fill = (event) => (selector, value) =>
    page(
      'const el = document.querySelector(' +
        JSON.stringify(selector) +
        '); el.value = ' +
        JSON.stringify(value) +
        '; el.dispatchEvent(new Event("' +
        event +
        '", { bubbles: true }))',
    )
  return {
    send,
    page,
    click: (selector) => pointAt(selector, true),
    hover: (selector) => pointAt(selector, false),
    pointer,
    keys,
    open,
    leave,
    reload,
    resize,
    errors,
    text,
    until,
    visible,
    typed: fill('input'),
    chosen: fill('change'),
  }
}
