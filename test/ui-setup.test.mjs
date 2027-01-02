// The setup of a new installation, the first bank and older bookings from a file.
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { totpCode } from '../server/credentials.mjs'
import { day, distance, month } from '../shared/dates.mjs'
import { excelFile, finanzguruFile } from './excel-file.mjs'
import { stop } from './firefox.mjs'
import { saving, spaced, startServer, uiTest, withBanks } from './ui-app.mjs'

// A new installation with a data folder of its own. Enable Banking knows one application, which is
// complete when it is asked for the third time.
async function newInstallation(t) {
  const data = mkdtempSync(join(tmpdir(), 'piepen-setup-'))
  const enableBanking = (origin) => `
    let asked = 0
    globalThis.fetch = async (url) => {
      if (!url.endsWith('/application')) return Response.json({ aspsps: [{ name: 'Nordbank' }] })
      const active = ++asked > 2
      const redirect_urls = active ? ['${origin}/callback'] : []
      return Response.json({ name: 'Testfirma', environment: 'PRODUCTION', redirect_urls, active })
    }`
  const { origin, server, found } = await startServer(
    t,
    /#setup=(\S+)/,
    { FM_DATA: data, FM_KEY: randomBytes(32).toString('hex') },
    (origin) => ['--import', 'data:text/javascript,' + encodeURIComponent(enableBanking(origin))],
  )
  t.after(async () => {
    const ended = server.exitCode ?? server.signalCode ?? once(server, 'exit')
    stop(server)
    await ended
    rmSync(data, { recursive: true, force: true, maxRetries: 10 })
  })
  return { address: origin + '/', token: found[1] }
}

uiTest(
  'setup and first data',
  async ({
    t,
    page,
    click,
    open,
    reload,
    resize,
    errors,
    text,
    until,
    visible,
    typed,
    chosen,
    bankTest,
    inImport,
    chooseFile,
    walk,
    settingLines,
  }) => {
    await bankTest('a bank is connected by its country and its name', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
        connect()
        Object.assign(window.server.answers, {
          banks: ({ country }) =>
            ({ DE: [], AT: ['Musterbank', 'Testbank'] })[country] ?? { error: country, status: 400 },
          connect: ({ country, name }) => ({ error: name + ' in ' + country, status: 400 }),
        })`,
      )
      await click('[data-act=connect]')
      const shown = () =>
        page(`
        const select = document.querySelector('dialog label select')
        return [
          document.querySelector('dialog h2').innerText,
          select.closest('label').firstChild.data,
          select.selectedOptions[0].text,
        ]`)
      assert.deepEqual(await shown(), ['Bank verbinden', 'Land', 'Deutschland'])
      assert.equal(
        await page(
          "return [...document.querySelectorAll('#country option')].map((x) => x.text).join(' ')",
        ),
        'Belgien Bulgarien Dänemark Deutschland Estland Finnland Frankreich Griechenland Irland ' +
          'Island Italien Kroatien Lettland Liechtenstein Litauen Luxemburg Malta Niederlande ' +
          'Norwegen Österreich Polen Portugal Rumänien Schweden Slowakei Slowenien Spanien ' +
          'Tschechien Ungarn Zypern',
      )

      // A country without banks can be exchanged for another one.
      await click(saving)
      await until('dialog [role=alert]', /^Keine Banken gefunden\.$/)
      await chosen('#country', 'AT')
      assert.deepEqual(await shown(), ['Bank verbinden', 'Land', 'Österreich'])
      await click(saving)
      await until('dialog h2', /^Bank auswählen$/)
      assert.deepEqual(await shown(), ['Bank auswählen', 'Bank', 'Musterbank'])
      await chosen('#institution', 'Testbank')
      await click(saving)
      await until('dialog [role=alert]', /^Testbank in AT$/)
      await click('dialog [data-act=close]')
      assert.deepEqual(errors, [])
    })

    // The steps of the setup with a mark for each that is done or on the screen, and its heading.
    const setupStep = () =>
      page(`
      const marks = { done: '✓ ', step: '→ ' }
      const { scrollWidth, clientWidth } = document.documentElement
      return [
        [...document.querySelectorAll('.setup ol li')]
          .map((li) => (marks[li.className || li.getAttribute('aria-current')] ?? '') + li.innerText)
          .join(', '),
        document.querySelector('.setup h2').innerText + (scrollWidth > clientWidth ? ' is too wide' : ''),
      ]`)
    // The width of the logo and the field that is ready for typing.
    const firstLook = () =>
      page(`
      const frame = () => new Promise(requestAnimationFrame)
      await frame()
      await frame()
      return [document.querySelector('main img').offsetWidth, document.activeElement.name]`)
    const next = '.signinForm > .primary'
    const password = 'Ein Test-Passwort mit 1 Zahl!'
    const choosePassword = async (first, second = first) => {
      await typed('.setup [name=password]', first)
      await typed('.setup [name=repeat]', second)
      await click(next)
    }
    // Chooses a file as the window of the browser would and waits until it was read.
    const chooseKey = (name, key) =>
      page(`
      const files = new DataTransfer()
      files.items.add(new File([${JSON.stringify(key)}], '${name}'))
      const input = document.querySelector('.keyFile input')
      input.files = files.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
      while (document.querySelector('.keyFile small').innerText !== '${name}')
        await new Promise((done) => setTimeout(done, 20))`)
    const applicationId = '00000000-0000-4000-8000-000000000001'
    await t.test('the setup leads from its link to the first bank', async (t) => {
      const { address, token } = await newInstallation(t)
      const message = '.signinForm [role=alert]'
      try {
        await resize(320, 800)
        await open('', address)
        // A new installation starts in English.
        assert.match(await text('.signin'), /^Set up Piepen\s+Open the setup link/)
        // The link also works in the same tab. Its token does not stay in the address.
        await page("location.hash = 'setup=" + token + "'").catch(() => {})
        await until('.setup h2', /^Choose a password$/)
        assert.equal(await page('return location.href'), address)
        // The language stands above the first step. Changing it keeps what has been entered.
        const fields = () =>
          page(`
          const fields = document.querySelectorAll('.setup :is(select, h2, input[type=password])')
          return [...fields].map((el) => [el.name ?? el.innerText, el.value, el.offsetWidth])`)
        const [, , width] = (await fields())[0]
        const filled = (id, title) => [
          ['language', id, width],
          [title, null, width],
          ['password', 'too short', width],
          ['repeat', 'too short', width],
        ]
        await choosePassword('too short')
        await until(message, /^The password needs at least 16 characters, numbers and symbols\.$/)
        assert.deepEqual(await fields(), filled('en', 'Choose a password'))
        await chosen('.setup [name=language]', 'de')
        await until('.setup h2', /^Passwort festlegen$/)
        assert.deepEqual(await fields(), filled('de', 'Passwort festlegen'))
        await choosePassword('zu kurz')
        await until(message, /^Das Passwort braucht mindestens 16 Zeichen, Zahlen und Sonder/)
        await choosePassword(password, password + '?')
        await until(message, /^Die beiden Passwörter sind verschieden\.$/)
        await choosePassword(password)
        await until('.setup h2', /^Zwei-Faktor-App verbinden$/)

        // After a reload the setup starts over without needing the link again.
        await reload()
        const steps = ['Passwort', 'Zwei-Faktor-App', 'Enable Banking']
        const [first, second, third] = steps
        assert.deepEqual(await setupStep(), [
          ['→ ' + first, second, third].join(', '),
          'Passwort festlegen',
        ])
        assert.deepEqual(await firstLook(), [42, 'password'])
        // In a wide font the names of the steps wrap, so the page does not get wider.
        await page("document.querySelector('.setup ol').style.letterSpacing = '3px'")
        assert.equal((await setupStep())[1], 'Passwort festlegen')
        await click('.setup [name=remember]')
        await choosePassword(password)
        await until('.setup h2', /^Zwei-Faktor-App verbinden$/)
        assert.deepEqual(await setupStep(), [
          ['✓ ' + first, '→ ' + second, third].join(', '),
          'Zwei-Faktor-App verbinden',
        ])
        assert.equal(await visible('.appGuide svg'), true)
        await click('.appGuide summary')
        const secret = (await text('.appGuide code')).replaceAll(' ', '')
        await page(`
        const { fetch } = window
        window.fetch = (url, options) => {
          if (url.endsWith('setup-finish')) window.finished = JSON.parse(options.body)
          return fetch(url, options)
        }`)
        await typed('.setup [name=code]', '12345x')
        await page("document.querySelector('.setup form').noValidate = true")
        await click(next)
        await until(message, /Code/)
        await typed('.setup [name=code]', totpCode(secret, Math.floor(Date.now() / 30000)))
        await click(next)
        await until('.setup h2', /^Enable Banking einrichten$/)
        assert.deepEqual(
          await page('return [window.finished.remember, window.finished.language]'),
          [false, 'de'],
        )

        assert.deepEqual(await setupStep(), [
          ['✓ ' + first, '✓ ' + second, '→ ' + third].join(', '),
          'Enable Banking einrichten',
        ])
        assert.deepEqual(
          await page(
            "return [...document.querySelectorAll('.setupEntry')].map((el) => el.innerText)",
          ),
          [
            'Application name und description\nPiepen',
            'Allowed redirect URLs\n' + address + 'callback',
            'Privacy URL und Terms URL\n' + address.slice(0, -1),
            'Email for data protection matters\ndeine E-Mail-Adresse',
          ],
        )
        await page('navigator.clipboard.writeText = async (text) => { window.copied = text }')
        await click('.setupEntry [aria-label^=Allowed]')
        assert.equal(await page('return window.copied'), address + 'callback')
        await until('[role=status]', /^Kopiert$/)

        // What is missing at Enable Banking is still known after a reload.
        assert.equal(await page("return document.querySelector('" + next + "').disabled"), true)
        const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
        await chooseKey(applicationId + '.pem', privateKey.export({ type: 'pkcs8', format: 'pem' }))
        await click(next)
        const missing =
          /^Schlüsseldatei passt\s+Anwendung „Testfirma“, Production\s+Ändern\s+Adresse für die Rückkehr fehlt[^]+\/callback\s+Konten noch nicht freigeschaltet/
        await until('.setupPart', missing)
        await reload()
        await until('.setupPart', missing)
        assert.equal((await setupStep())[1], 'Enable Banking einrichten')
        await click(next)
        await until('.setup h2', /^Piepen ist eingerichtet$/)
        assert.deepEqual(await setupStep(), [
          steps.map((name) => '✓ ' + name).join(', '),
          'Piepen ist eingerichtet',
        ])

        // The access is in use without a restart of the server.
        await click(next)
        await until('dialog h2', /^Bank verbinden$/)
        await click(saving)
        await until('dialog h2', /^Bank auswählen$/)
        assert.equal(await page("return document.querySelector('#institution').value"), 'Nordbank')

        // The first sign-in needs the app that was connected just before.
        await click('dialog [data-act=close]')
        await click('[data-act=settings]')
        await click('dialog [data-act=lock]')
        await until('.signin h1', /^Willkommen zurück$/)
        assert.equal(await visible('.signin [name=code]'), true)
        // Another device gets the language from the server, whatever it remembers.
        for (const remembered of ['', "localStorage['piepen-language'] = 'en'"]) {
          await page('localStorage.clear();' + remembered)
          await reload()
          await until('.signin h1', /^Willkommen zurück$/)
        }
        assert.deepEqual(await firstLook(), [80, 'password'])
        assert.deepEqual(errors, [])
      } finally {
        await resize()
        await open('overview')
      }
    })

    await bankTest('the access to Enable Banking can be set up later', async () => {
      await open('overview')
      const found = (answer) => page('window.found = ' + JSON.stringify(answer))
      // The answer comes later, with window.answer.
      const pending = () => page('window.found = new Promise((done) => (window.answer = done))')
      const application = { name: 'Testfirma', production: true, redirect: true, active: true }
      await page(
        withBanks +
          `
        connect()
        Object.assign(window, { asked: [], found: { ready: false } })
        window.server.settings.bank = app.bankReady = false
        window.server.answers['check-bank-access'] = (args) => {
          window.asked.push(args)
          return window.found
        }
        render()`,
      )
      const title = 'Enable Banking einrichten'
      const guide = /^1\. Anwendung anlegen/
      await resize(320, 700)
      try {
        // Three ways lead there: the first bank, the list of the banks and the settings.
        await click('.head [data-act=connect]')
        await until('dialog h2', RegExp('^' + title + '$'))
        assert.equal(await visible('dialog .settingsBack'), false)
        await click('dialog [data-act=close]')
        await open('accounts')
        assert.match(
          await text('.bankList'),
          /^Bankverbindungen\s+Dafür braucht Piepen einen Zugang zu Enable Banking\.\s+Einrichten$/,
        )
        await click('.bankList [data-act=bankAccess]')
        await until('dialog h2', RegExp('^' + title + '$'))
        await click('dialog [data-act=close]')
        await click('[data-act=settings]')
        await walk('bankSettings')
        assert.deepEqual(await settingLines(), ['Zugang / Nötig für jeden Bankabruf → Einrichten'])
        assert.deepEqual(await walk('bankAccess', 'bankSettings', 'bankAccess'), [
          title,
          'Bankabruf',
          title,
        ])

        // A file under another name does not tell the application.
        await chooseKey('key.pem', 'first key')
        await typed('dialog [name=id]', ' ' + applicationId + ' ')
        assert.equal(await visible('dialog [name=id]'), true)
        await found({ ready: false, application: { ...application, production: false } })
        await click(saving)
        await until(
          'dialog .setupPart',
          /^Schlüsseldatei passt[^]+Sandbox[^]+Nur für Tests geeignet/,
        )
        assert.deepEqual(await page('return window.asked.at(-1)'), {
          id: applicationId,
          key: 'first key',
        })
        assert.equal(await text(saving), 'Neue Anwendung anlegen')
        await click(saving)
        await until('dialog .setupPart', guide)

        // What was chosen stays when it is refused. Until the next answer the button rests.
        await chooseKey(applicationId + '.pem', 'second key')
        assert.equal(await visible('dialog [name=id]'), false)
        await found({ status: 400, error: 'Nicht bekannt.' })
        await click(saving)
        await until('dialog [role=alert]', /^Nicht bekannt\.$/)
        assert.match(await text('.keyFile'), /^Schlüsseldatei ausgewählt/)
        await pending()
        await click(saving)
        assert.equal(await page("return document.querySelector('" + saving + "').disabled"), true)
        assert.equal(await text('dialog [role=alert]'), '')
        await page('window.answer({ ready: false, application: { active: false } })')
        await until(
          'dialog .setupPart',
          /^Schlüsseldatei passt\s+Ändern\s+Konten noch nicht freigeschaltet/,
        )
        await page('window.server.settings.bank = true')
        await found({ ready: true, application })
        await click(saving)
        await until('dialog h2', /^Bank verbinden$/)
        await until('dialog .settingsFeedback', /^Enable Banking ist eingerichtet$/)
        assert.deepEqual(await page('return window.asked.at(-1)'), {
          id: applicationId,
          key: 'second key',
        })

        // Banks that are linked already come back with the access.
        await page(`
        window.server.links = [{ id: 'one', name: 'Nordbank', until: '2099-01-01', accounts: [] }]
        ;(await import('/ui/state.mjs')).app.bankReady = false
        ;(await import('/ui/banks.mjs')).bankSettings()`)
        assert.deepEqual(await walk('bankAccess'), ['Bankabruf'])
        await until('dialog .settingsFeedback', /^Enable Banking ist eingerichtet$/)
        assert.equal((await settingLines()).at(-1), 'Zugang → Eingerichtet')

        // An access in use shows its state and can give way to another one.
        assert.deepEqual(await walk('bankAccess'), ['Zugang zu Enable Banking'])
        assert.match(
          await text('dialog .setupPart'),
          /^Schlüsseldatei passt\s+Anwendung „Testfirma“, Production\s+Ändern\s+Adresse für die Rückkehr stimmt\s+Konten sind freigeschaltet$/,
        )
        assert.deepEqual(await page('return window.asked.at(-1)'), {})
        assert.equal(await visible(saving), false)
        await click('dialog [data-act=otherKey]')
        await until('dialog .setupPart', guide)
        assert.match(await text('dialog form'), /musst du deine Banken danach neu verbinden\./)

        // Without an answer the stored key is checked again on request.
        await walk('bankSettings')
        await found({ status: 502, error: 'Im Moment nicht.' })
        await walk('bankAccess')
        await until('dialog [role=alert]', /^Im Moment nicht\.$/)
        assert.match(await text('dialog .setupPart'), /^Schlüsseldatei ist gespeichert\s+Ändern$/)
        await found({ ready: true, application })
        await click(saving)
        await until('dialog .setupPart', /Konten sind freigeschaltet$/)

        // A window that was closed before the answer stays closed.
        const closeEarly = async () => {
          await click('dialog [data-act=close]')
          await page('window.answer({ ready: false }); await new Promise((r) => setTimeout(r, 50))')
          assert.equal(await visible('dialog'), false)
        }
        await click('dialog [data-act=otherKey]')
        await chooseKey(applicationId + '.pem', 'third key')
        await pending()
        await click(saving)
        await closeEarly()
        await page("(await import('/ui/banks.mjs')).bankSettings()")
        await pending()
        await click('dialog [data-act=bankAccess]')
        await closeEarly()

        // An access from the server is not to be changed here.
        await page(`
        window.server.settings.accessInEnv = true
        await (await import('/ui/sync.mjs')).loadBank()
        ;(await import('/ui/banks.mjs')).bankSettings()`)
        assert.ok(!(await settingLines()).some((line) => line.startsWith('Zugang')))
      } finally {
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('the setup after a reset and of older installations', async () => {
      await open('overview')
      await page(
        withBanks +
          `
        connect()
        Object.assign(window, { asked: [], session: { authenticated: true, twoFactor: true } })
        const answer = (path, value) =>
          (window.server.answers[path] = (args) => {
            window.asked.push(path)
            return value(args)
          })
        const setup = () => ({ secret: 'ABCDEFGH', uri: 'otpauth://totp/Test', qr: '' })
        answer('setup-start', setup)
        answer('totp-setup', setup)
        for (const path of ['setup-finish', 'totp-enable', 'skip-bank-access'])
          answer(path, () => ({ ok: true }))
        answer('session', () => window.session)
        answer('check-bank-access', () => ({ ready: !!window.ready }))`,
      )
      const enter = (session, token) =>
        page(`
        window.asked.length = 0
        const { app } = await import('/ui/state.mjs')
        app.bankReady = false
        await (await import('/ui/sign-in.mjs')).enter(${JSON.stringify(session)}, '${token}')`)
      const asked = () => page('return window.asked')
      const inApp = () => until('.head h1', /^Übersicht$/)

      // The bank access is still there after a reset.
      await enter({ setup: true, bankStep: false }, 'token')
      assert.deepEqual(await setupStep(), ['→ Passwort, Zwei-Faktor-App', 'Passwort festlegen'])
      await choosePassword(password)
      await until('.setup h2', /^Zwei-Faktor-App verbinden$/)
      assert.equal(await text(next), 'Einrichtung abschließen')
      await typed('.setup [name=code]', '123456')
      await click(next)
      await inApp()
      await until('[role=status]', /^Piepen ist eingerichtet$/)
      assert.deepEqual(await asked(), ['setup-start', 'setup-finish', 'session'])

      // Older installations only miss the app.
      await enter({ twoFactorMissing: true })
      assert.match(await text('.signin'), /^Zwei-Faktor-App einrichten\s+Piepen verlangt jetzt/)
      await typed('.signin [name=code]', '123456')
      await click(next)
      await inApp()
      assert.deepEqual(await asked(), ['totp-setup', 'totp-enable', 'session'])

      // The last step can wait, and after it the banks can wait as well.
      const last = { authenticated: true, twoFactor: true, bankStep: true }
      await enter(last)
      await until('.setup h2', /^Enable Banking einrichten$/)
      await click('.setup [data-act=skipBankAccess]')
      await inApp()
      assert.deepEqual(await asked(), ['check-bank-access', 'skip-bank-access'])
      await page('window.ready = true')
      await enter(last)
      await until('.setup h2', /^Piepen ist eingerichtet$/)
      await click('.setup [data-act=openApp]')
      await inApp()
      assert.equal(await visible('dialog'), false)
      assert.deepEqual(errors, [])
    })

    await bankTest('older bookings come from a file and go away again', async () => {
      await open('overview')
      await click('[data-act=settings]')
      await click('[data-act=dataPrefs]')
      assert.equal(await visible('dialog [data-act=importPage]'), false, 'not into the demo')
      await click('dialog [data-act=close]')

      // The banks know the last two months. An account of the third one was excluded.
      const [giro, card, old, away] = ['4711', '', '4700', '4712'].map(
        (end) => 'DE0012305678000000' + (end || 'card'),
      )
      const today = await page("return (await import('/ui/state.mjs')).app.today")
      const known = [5, 20, 41, 60].flatMap((n) => [
        { account: giro, date: day(today, -n), amount: -1000 - n, name: 'Testladen' },
        {
          account: card,
          title: 'Visa',
          date: day(today, -n),
          amount: -2000 - n,
          name: 'Testladen',
        },
      ])
      await page(
        withBanks +
          `
        app.data.accounts = []
        app.data.rows = []
        bank('Nordbank')
        bank('Kartenbank')
        bank('Musterbank')
        app.data.accounts[0].own = '${createHash('sha256').update(giro).digest('hex')}'
        app.data.accounts.pop()
        app.data.excludedBankIds = ['bank2']
        app.links[2].accounts[0].about = { iban: '4712' }
        for (const [i, { account, date, amount, name }] of ${JSON.stringify(known)}.entries())
          app.data.rows.push({ account: account === '${giro}' ? 'bank0' : 'bank1', date, amount, name, note: '', bankId: 'b' + i })
        app.data.imports = undefined
        connect()
        window.before = JSON.stringify([app.data.rows.length, app.data.accounts.length])
        window.server.answers.save = ({ state }) => {
          Object.assign(window.server, { state })
          return { version: ++window.server.version, mlStats: state.mlStats }
        }`,
      )

      // The file goes back for years, at first with a single account.
      const year = +today.slice(0, 4)
      const [begin, complete] = [year - 5 + '-05-05', year - 3 + '-01-01']
      const shop = { name: 'Testladen', main: 'Lifestyle', sub: 'Shopping' }
      const file = [
        ...known,
        ...[begin, year - 5 + '-08-08', year - 4 + '-05-05'].map((date) => ({
          account: giro,
          date,
          amount: -100,
          ...shop,
        })),
        ...[11, 23, 35].map((n) => ({
          account: giro,
          date: month(today, -n),
          amount: -24000,
          name: 'Testversicherung',
          main: 'Versicherungen',
          sub: 'Hausrat',
          contract: 'c1',
        })),
        ...[1, 2, 3].map((n) => ({
          account: old,
          date: year - 2 + '-11-0' + n,
          amount: -100 * n,
          ...shop,
        })),
        ...[1, 2].map((n) => ({
          account: away,
          title: 'Tagesgeld',
          date: year - 2 + '-12-0' + n,
          amount: 50,
          ...shop,
        })),
        {
          account: giro,
          date: year - 2 + '-07-07',
          amount: -4200,
          name: 'Alex Beispiel',
          main: 'Sonstiges',
          sub: 'Sonstige Ausgaben',
        },
        {
          account: giro,
          date: year - 2 + '-07-08',
          amount: -4200,
          name: 'Testladen',
          currency: 'CHF',
        },
      ]
      const days = distance(day(today, -60), complete)
      for (let i = 0; i < days; i++)
        file.push({
          account: i % 2 ? card : giro,
          title: i % 2 ? 'Visa' : 'Girokonto',
          date: day(complete, i),
          amount: -500 - ((i * 37) % 101),
          ...shop,
        })
      await inImport()
      await chooseFile(Buffer.from('Datum;Betrag'))
      assert.equal(
        await text('dialog .steps'),
        'Tippe in Finanzguru oben rechts auf dein Profil.\nWähle „Buchungen exportieren“.\nLade die Datei hier hoch.',
      )
      const alert = 'dialog .importFile [role=alert]'
      await until(alert, /^Das ist keine Excel-Datei\.$/)
      await chooseFile(excelFile([['Buchungstag', 'Referenzkonto', 'Betrag']]))
      await until(
        alert,
        /^Das ist kein Export aus Finanzguru\. Es fehlt die Spalte „Begünstigter\/Auftraggeber“\.$/,
      )
      assert.equal(await text('dialog [data-act=import]'), 'Excel-Datei auswählen')

      const bytes = finanzguruFile(file)
      await chooseFile(bytes)
      const header = 'dialog .importHead'
      await until(header, /dazu/)
      const first = day(today, -60)
      const added = (from, ...accounts) =>
        file.filter(
          (r) => accounts.includes(r.account) && r.date >= from && r.date < first && !r.currency,
        ).length
      const count = (n) => n.toLocaleString('de-DE')
      const longMonth = (date) =>
        new Date(date).toLocaleDateString('de-DE', {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        })
      // Every switch on screen with its text.
      const lines = () =>
        page(`
        return [...document.querySelectorAll('dialog .txToggle')]
          .filter((line) => line.checkVisibility())
          .map((line) => line.innerText.replaceAll('\\n', ': ') + (line.querySelector('input').checked ? '' : ' (aus)'))`)
      const since = (from) =>
        page(`
        const start = document.querySelector('dialog #from')
        start.value = '${from}'
        start.dispatchEvent(new Event('change', { bubbles: true }))
        return start.closest('label').querySelector('small').textContent`)
      const until1 = await page(`
      const { nearDate } = await import('/ui/dom.mjs')
      return ${JSON.stringify([giro, card].map((a) => file.filter((r) => r.account === a && r.date < first).at(-1).date))}.map(nearDate)`)
      const giroLine = (from) =>
        'Konto Nordbank: ' + count(added(from, giro)) + ' Buchungen bis ' + until1[0]
      const cardLine = (from) =>
        'Konto Kartenbank: ' + count(added(from, card)) + ' Buchungen bis ' + until1[1]
      const missing = [
        'Tagesgeld …4712: 2 Buchungen bis Dezember ' +
          (year - 2) +
          ' · vom Abruf ausgeschlossen (aus)',
        'Girokonto …4700: 3 Buchungen bis November ' + (year - 2),
      ]
      assert.deepEqual(await lines(), [giroLine(complete), cardLine(complete), ...missing])
      assert.deepEqual(
        await page(
          "return [...document.querySelectorAll('dialog .accountEnd')].map((end) => [end.textContent, getComputedStyle(end).whiteSpace])",
        ),
        [
          ['…4712', 'nowrap'],
          ['…4700', 'nowrap'],
        ],
        'the last digits are never torn apart',
      )
      const total = added(complete, giro, card, old)
      assert.equal(
        await text(header),
        count(total) + ' Buchungen kommen dazu\n8 weitere sind schon in Piepen',
      )
      assert.match(await text('dialog'), /\n1 Buchung in anderer Währung bleibt weg\./)
      assert.deepEqual(
        await page(
          "return [...document.querySelectorAll('dialog #from option')].map((o) => o.text)",
        ),
        [begin, ...[4, 3, 2, 1, 0].map((n) => year - n + '-01-01').filter((d) => d < first)].map(
          longMonth,
        ),
      )
      assert.equal(await page("return document.querySelector('dialog #from').value"), complete)

      // An earlier start says what it brings, a later one leaves accounts out.
      const only = ' ist nur ein Konto in der Datei'
      assert.equal(await since(begin), 'Vor ' + longMonth(complete) + only)
      assert.equal((await lines())[0], giroLine(begin))
      const lastYear = year - 1 + '-01-01'
      assert.equal(await since(lastYear), '')
      assert.deepEqual(await lines(), [giroLine(lastYear), cardLine(lastYear)])
      assert.doesNotMatch(await text('dialog'), /Fehlende Konten/)
      assert.equal(await since(complete), 'Davor' + only)
      await resize(320, 800)
      assert.equal(
        await page(
          "const d = document.querySelector('dialog'); return d.scrollWidth - d.clientWidth",
        ),
        0,
      )
      await resize()
      // Without an account there is nothing to do.
      const flip = async () => {
        for (const i of [0, 1, 3]) await click('dialog #take' + i)
      }
      await flip()
      assert.match(await text(header), /^0 Buchungen kommen dazu/)
      assert.equal(await page("return document.querySelector('" + saving + "').disabled"), true)
      await flip()

      // Without an answer from the server nothing counts as imported.
      const kept = () =>
        page(`
        const { app } = await import('/ui/state.mjs')
        return [app.data.rows.length, app.data.accounts.length, app.data.imports ?? null]`)
      const importLines = () =>
        page(`
        return [...document.querySelectorAll('dialog .prefRow')].map((el) => el.innerText)`)
      await page(`
      const { answers } = window.server
      window.save = answers.save
      answers.save = () => ({ status: 500, error: 'Fehler' })`)
      await click(saving)
      const feedback = 'dialog .settingsFeedback'
      await until(feedback, /^Speichern nicht bestätigt/)
      assert.equal(await visible('dialog .steps'), true)
      assert.deepEqual([await importLines(), await kept()], [[], [8, 2, null]])
      await page('window.server.answers.save = window.save')

      await chooseFile(bytes)
      await until(header, /dazu/)
      await click(saving)
      await until(header, /importiert/)
      const contract = 'dialog [data-act=goto-contracts]'
      const review = 'dialog [data-act=reviewModel]'
      assert.deepEqual(await Promise.all([header, contract, review].map(text)), [
        count(total) +
          ' Buchungen importiert\n' +
          longMonth(complete) +
          ' bis ' +
          longMonth(day(first, -1)),
        '1 Vertrag neu erkannt\nTestversicherung',
        // The eight of the banks were open before.
        '9 Buchungen prüfen\nIhre Kategorie ist noch offen',
      ])
      assert.equal(await page('return window.server.packed'), true)
      assert.deepEqual(await kept(), [8 + total, 3, [{ id: '1', date: today }]])
      await click(contract)
      assert.match(await text('main'), /Testversicherung/)
      await open('accounts')
      assert.match(
        spaced(await text('.accountList')),
        new RegExp(
          'Geschlossen \\(1\\)\\s+Girokonto …4700\\s+3 Buchungen bis November ' + (year - 2),
        ),
      )
      assert.equal(spaced(await text('.balanceHeader strong')), '2,00 €')

      // What was left out can follow, and then the file has nothing more to give.
      await inImport()
      const imported = (n) =>
        page(`
        const { longDate } = await import('/ui/bookings.mjs')
        return '${n} Buchungen\\nAm ' + longDate('${today}') + '\\nRückgängig machen'`)
      assert.deepEqual(await importLines(), [await imported(count(total))])
      await chooseFile(bytes)
      await until(header, /^0 Buchungen kommen dazu/)
      await since(begin)
      assert.match(await text(header), /^3 Buchungen kommen dazu/)
      await click('dialog #take1')
      await click(saving)
      await until(header, /^5 Buchungen importiert/)
      assert.equal(await text(contract), null)
      await click(review)
      assert.match(await text('#results'), /Alex Beispiel/)
      await inImport()
      const both = [await imported(count(total)), await imported(5)]
      assert.deepEqual(await importLines(), both)
      await chooseFile(bytes)
      await until(header, /^Die Datei enthält nichts Neues/)
      assert.equal(
        await text(header),
        'Die Datei enthält nichts Neues\n' + count(total + 13) + ' Buchungen sind schon in Piepen',
      )
      assert.equal(await visible(saving), false)
      assert.equal(await text('dialog [data-act=importPage]'), 'Andere Datei wählen')
      await click('dialog [data-act=importPage]')

      // Each import goes away on its own, and with the last one all is as before.
      await click('dialog [data-act=undoImport-1]')
      assert.equal(
        await text('dialog p:not([role=alert])'),
        'Damit werden ' +
          count(total) +
          ' Buchungen und 1 Konto entfernt, auch was du daran geändert hast.',
      )
      await click(saving)
      await until(feedback, /^Import rückgängig gemacht/)
      assert.deepEqual(
        [await importLines(), await kept()],
        [both.slice(1), [13, 3, [{ id: '2', date: today }]]],
      )
      // One whose bookings have all come from the bank by now is not offered.
      const offers = await page(`
      const { app } = await import('/ui/state.mjs')
      const { importPage } = await import('/ui/import-dialog.mjs')
      const { imports } = app.data
      app.data.imports = [...imports, { id: '3', date: app.today }]
      importPage()
      app.data.imports = imports
      return [...document.querySelectorAll('dialog [data-act^=undoImport]')].map((el) => el.dataset.act)`)
      assert.deepEqual(offers, ['undoImport-2'])
      await click('dialog [data-act=undoImport-2]')
      await click(saving)
      await until('dialog .steps', /Lade die Datei hier hoch/)
      assert.deepEqual([await importLines(), await kept()], [[], [8, 2, null]])
      assert.equal(
        await page('return window.server.packed'),
        false,
        'a few bookings are not worth it',
      )
      assert.deepEqual(errors, [])
    })
  },
)
