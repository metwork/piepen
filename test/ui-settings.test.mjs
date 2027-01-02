// The windows of the settings, and the app in both languages.
import assert from 'node:assert/strict'
import {
  saves,
  saving,
  uiTest,
  withBanks,
  withBookings,
  withContracts,
  withNews,
} from './ui-app.mjs'

uiTest(
  'settings',
  async ({
    page,
    click,
    keys,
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
    bookingTest,
    walk,
    settingLines,
    pageNames,
  }) => {
    const everyPage = await pageNames()

    await bankTest('the settings show what is set', async () => {
      await open('transactions')
      await page(
        withBanks +
          `
        bank('Nordbank')
        app.data.rows.unshift({
          account: 'bank0', date: app.today, name: 'Testladen', note: '', amount: -1000,
        })
        connect()
        window.server.answers.devices = () => ({ devices: [{ current: true }, {}] })`,
      )
      const accounts = await page("return (await import('/ui/state.mjs')).app.data.accounts.length")
      await click('[data-act=settings]')
      await until('dialog [data-act=access] b', /^2 angemeldet$/)
      const count = await text('.prefBadge')
      assert.match(count, /^[1-9]\d*$/)
      assert.deepEqual(await settingLines(), [
        'Sprache → Deutsch',
        'Farbschema → Wie das Gerät',
        'Verfügbar bis / Für Übersicht & Analysen → zum Gehalt',
        'Noch zu prüfen / Buchungen ohne sichere Kategorie → ' + count,
        'Kategorien',
        'Händler',
        'Automatische Zuordnung / Lernt aus deinen Korrekturen → An',
        'Kontoinhaber / So erkennt Piepen eigene Umbuchungen',
        'Buchungen mit 0\u00a0€ zeigen / Zum Beispiel Hinweise der Bank → aus',
        'Konten → ' + accounts,
        'Bankabruf → Alle 8 Stunden',
        'Anmeldung & Geräte → 2 angemeldet',
        'Benachrichtigungen → Aus',
        'Daten & Backup',
      ])
      // Below everything else stands which version runs.
      assert.match(
        await page("return document.querySelector('dialog .prefs').lastElementChild.innerText"),
        /^Version \d{4}\.\d\d\.\d\d(-\d+)?$/,
      )
      // All values end at the same edge, on a phone as well.
      const edges = () =>
        page(`
        const ends = [...document.querySelectorAll('dialog .prefRow :is(b:not(:empty), select)')].map(
          (el) => el.getBoundingClientRect().right - (parseFloat(getComputedStyle(el).paddingRight) || 0) * el.matches('select'),
        )
        return [...new Set(ends.map(Math.round))].length`)
      assert.equal(await edges(), 1)
      try {
        await resize(390, 720)
        assert.equal(await edges(), 1)
      } finally {
        await resize()
      }

      // The bookings to review are one step away.
      await click('dialog [data-act=reviewModel]')
      assert.equal(await visible('dialog'), false)
      assert.match(await text('.expenseFilter'), new RegExp('^Zu prüfen · ' + count + '\\b'))

      // What cannot be done does not show, and what was changed does.
      await page(
        withBookings +
          "app.data.mlEnabled = false; app.data.availableUntil = 'month'; app.syncInterval = '12h'; render()",
      )
      await click('[data-act=settings]')
      const lines = await settingLines()
      assert.deepEqual(
        lines.filter((line) => /^(Verfügbar|Noch|Automatische|Bankabruf)/.test(line)),
        [
          'Verfügbar bis / Für Übersicht & Analysen → Monatsende',
          'Automatische Zuordnung / Lernt aus deinen Korrekturen → Aus',
          'Bankabruf → Alle 12 Stunden',
        ],
      )
      // Without a server there is nothing to sign out of.
      await page(
        "Object.assign((await import('/ui/state.mjs')).app, { managed: false, bankReady: false }); (await import('/ui/settings.mjs')).settings()",
      )
      assert.deepEqual((await settingLines()).slice(-3), [
        'Konten → ' + accounts,
        'Bankabruf',
        'Daten & Backup',
      ])
      assert.equal(await visible('dialog [data-act=lock]'), false)
      assert.deepEqual(errors, [])
    })

    await bankTest('a choice in the settings is saved and leaves the window as it is', async () => {
      await open('transactions')
      await page(withBanks + "bank('Nordbank'); connect()" + saves)
      const state = () =>
        page(`
        const dialog = document.querySelector('dialog')
        const { showNotices = false, availableUntil = 'salary' } = window.server.state
        return {
          top: Math.round(dialog.scrollTop),
          focus: document.activeElement.id,
          shown: [dialog.querySelector('#bankNotices').checked, dialog.querySelector('#availableUntil').value],
          saved: [showNotices, availableUntil],
        }`)
      try {
        await resize(390, 500)
        await click('[data-act=settings]')
        await page("document.querySelector('#bankNotices').scrollIntoView({ block: 'nearest' })")
        const { top } = await state()
        assert.ok(top > 50, 'the window is scrolled')
        await click('#bankNotices')
        await until(
          'dialog .settingsFeedback',
          /^Buchungen mit 0.€ werden angezeigt · Synchronisiert$/,
        )
        assert.deepEqual(await state(), {
          top,
          focus: 'bankNotices',
          shown: [true, 'salary'],
          saved: [true, 'salary'],
        })

        // The second change comes while the first one is still being saved.
        await page(`
        const change = (id, part, value) => {
          const el = document.querySelector(id)
          el[part] = value
          el.dispatchEvent(new Event('change', { bubbles: true }))
        }
        change('#availableUntil', 'value', 'month')
        change('#bankNotices', 'checked', false)`)
        await until('dialog .settingsFeedback', /^Buchungen mit 0.€ ausgeblendet · Synchronisiert$/)
        const both = { top, focus: 'bankNotices', shown: [false, 'month'], saved: [false, 'month'] }
        assert.deepEqual(await state(), both)

        // If saving fails, the window shows what is really set and stays where it was.
        await page(`
        window.server.answers.save = () => ({ status: 500, error: 'Im Moment nicht.' })
        document.querySelector('dialog').scrollTop -= 20`)
        await chosen('#availableUntil', 'salary')
        await until('dialog .settingsFeedback', /^Speichern nicht bestätigt/)
        assert.deepEqual(await state(), { ...both, top: top - 20, focus: '' })

        // The color scheme belongs to the device, so the server is not asked.
        await chosen('#theme', 'dark')
        assert.deepEqual(
          await page(
            "return [localStorage['piepen-theme'], document.documentElement.dataset.theme]",
          ),
          ['dark', 'dark'],
        )
        assert.equal(await visible('dialog'), true)
      } finally {
        await page("(await import('/ui/preferences.mjs')).setTheme('auto')")
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    // Puts the German texts back even if the test fails.
    const germanAgain = `
    const { useLanguage } = await import('/ui/preferences.mjs')
    const { render } = await import('/ui/render.mjs')
    await useLanguage('de')
    render()`
    await bookingTest('every page and window shows the texts of one language', async () => {
      // Texts that belong to the other language only. The names of bookings and merchants are the
      // same in both.
      const strangers = (id) =>
        page(`
        const { app } = await import('/ui/state.mjs')
        const { pages } = await import('/ui/pages.mjs')
        const { render } = await import('/ui/render.mjs')
        const { useLanguage } = await import('/ui/preferences.mjs')
        const { settings } = await import('/ui/settings.mjs')
        const { edit } = await import('/ui/booking-dialog.mjs')
        const { newContract, planForm } = await import('/ui/contract-dialog.mjs')
        const { pickCategory } = await import('/ui/category-picker.mjs')
        const { default: german } = await import('/shared/languages/de.mjs')
        const { shopIndex } = await import('/shared/merchants.mjs')
        await useLanguage('${id}')
        const names = [...app.data.rows, ...shopIndex(app.data).list].map((x) => x.name)
        const all = Object.entries(german).map(([en, de]) => [en.replace(/\\|.*$/, ''), de])
        if ('${id}' === 'de') for (const both of all) both.reverse()
        // "{n} accounts" as a pattern for "3 accounts". "{n}st" has no word of its own.
        const patterns = (texts) =>
          texts
            .filter((text) => /\\p{L}/u.test(text.replace(/\\{\\w+\\}\\p{L}*/gu, '')))
            .map((text) => RegExp('^' + text.replace(/[.*+?^$()|[\\]]/g, '\\\\$&').replace(/{\\w+}/g, '.+') + '$'))
        const own = patterns(all.map(([text]) => text))
        const other = patterns(all.map(([, text]) => text))
        const found = new Set()
        const titles = new Set()
        // Without the last message and the last list of categories, which stay behind unseen.
        const look = (where, places = 'body > :not(.catPicker, [role=status])') => {
          const texts = []
          for (const place of document.querySelectorAll(places)) {
            const nodes = document.createTreeWalker(place, NodeFilter.SHOW_TEXT)
            while (nodes.nextNode())
              if (!names.includes(nodes.currentNode.data)) texts.push(nodes.currentNode.data)
            for (const el of place.querySelectorAll('[aria-label], [title], [placeholder]'))
              texts.push(el.ariaLabel, el.title, el.placeholder)
          }
          for (const text of new Set(texts.flatMap((x) => (x || '').split(' · ').map((y) => y.trim())))) {
            const fits = (pattern) => pattern.test(text)
            if (other.some(fits) && !own.some(fits)) found.add(where + ': ' + text)
          }
        }
        const dialog = document.querySelector('dialog')
        dialog.replaceChildren()
        for (const name of Object.keys(pages())) {
          location.hash = name
          render()
          titles.add(document.querySelector('main h1').innerText)
          look(name)
        }
        for (const act of ['', 'prefCategories', 'manageShops', 'modelPrefs', 'ownerSettings', 'bankSettings', 'dataPrefs']) {
          settings()
          if (act) dialog.querySelector('[data-act=' + act + ']').click()
          look('settings ' + act)
          // The icons of all merchants. A reload would break off what still loads.
          await Promise.allSettled([...dialog.querySelectorAll('img')].map((img) => img.decode()))
        }
        edit(0)
        look('booking')
        pickCategory(dialog.querySelector('[data-act=pickCategory]'))
        look('categories', '.catPicker')
        document.querySelector('.catPicker').close()
        planForm(app.active[0])
        look('contract')
        newContract()
        look('new contract')
        dialog.close()
        location.hash = 'overview'
        window.addNews()
        names.push(...app.data.rows.map((x) => x.name))
        document.querySelector('[data-act=allNews]').click()
        look('news')
        app.data = structuredClone(window.saved)
        return [titles.size, [...found]]`)
      await page(withNews + 'window.addNews = addNews')
      try {
        assert.deepEqual(await strangers('en'), [everyPage.length, []])
        assert.deepEqual(await strangers('de'), [everyPage.length, []])
      } finally {
        await page(germanAgain)
      }
      assert.deepEqual(errors, [])
    })

    await bookingTest('amounts, days and categories follow the language', async () => {
      const amount = 'dialog [name=planned]'
      const listed = () =>
        page(`
        return [...document.querySelectorAll('#results .row')]
          .slice(0, 3)
          .map((row) => [...row.children].slice(1).map((el) => el.innerText).join(' '))
          .map((line) => line.replace(/\\s+/g, ' ').trim())`)
      try {
        await click('[data-act=settings]')
        assert.equal((await settingLines())[0], 'Sprache → Deutsch')
        assert.equal(await page('return document.documentElement.lang'), 'de')
        await chosen('#language', 'en')
        await until('dialog h2', /^Settings$/)
        // The window is drawn again in the new language, and the choice keeps the focus.
        assert.equal((await settingLines())[0], 'Language → English')
        assert.deepEqual(
          await page('return [document.activeElement.id, document.documentElement.lang]'),
          ['language', 'en'],
        )
        assert.equal(await text('nav'), 'Overview\nTransactions\nContracts\nInsights')
        await page(
          withBookings +
            `
          app.data.labels.Modellbau = { parent: 'Freizeit' }
          booking({ amount: -123456, cat: 'Lebensmittel' })
          booking({ name: 'Buchladen Muster', cat: 'Modellbau' })
          booking({ name: unnamed, cat: 'Freizeit' })
          prepare(app.data)
          q('dialog').close()
          render()`,
        )
        const all = {
          Testladen: 'Testladen Groceries · Current account -€1,234.56',
          'Buchladen Muster': 'Buchladen Muster Modellbau · Current account -€10.00',
          'Bank transaction': 'Bank transaction Leisure · Current account -€10.00',
        }
        const today = (await page("return (await import('/ui/state.mjs')).app.today")).split('-')
        for (const [query, ...names] of [
          ['testladen', 'Testladen'],
          ['1,234.56', 'Testladen'],
          ['buchladen ' + today.reverse().join('/'), 'Buchladen Muster'],
          ['bank transaction', 'Bank transaction'],
        ]) {
          await typed('#query', query)
          assert.deepEqual(
            await listed(),
            names.map((name) => all[name]),
            query,
          )
        }
        // Only what is shown is translated. The data keeps the German names.
        assert.deepEqual(
          await page(`
          const { app } = await import('/ui/state.mjs')
          const names = ['Testladen', 'Buchladen Muster', 'Bankbuchung']
          return names.map((name) => app.data.rows.find((r) => r.name === name)?.cat)`),
          ['Lebensmittel', 'Modellbau', 'Freizeit'],
        )

        // An amount is typed as it is shown.
        await page(withContracts + 'openRent({ confirmed: true })')
        await typed(amount, '1,234.5')
        await click(saving)
        await page(withContracts + 'openContract(rent)')
        assert.deepEqual(
          await page(`
          const { app } = await import('/ui/state.mjs')
          const plan = Object.values(app.data.plans).find((x) => x.amount)
          return [plan.amount, document.querySelector('${amount}').value]`),
          [123450, '€1,234.50'],
        )
        await page("document.querySelector('dialog').close()")

        // The choice is still there after the app was closed.
        await reload()
        assert.equal(await text('nav'), 'Overview\nTransactions\nContracts\nInsights')
        // Without a choice a new app is in English. One that was in use before there was one stays
        // German.
        const forgotten = "sessionStorage.newcomer = 1; localStorage.removeItem('piepen-language');"
        await page(forgotten)
        await reload()
        assert.equal(await text('main h1'), 'Transactions')
        await page(
          forgotten +
            `
          const { app, storage } = await import('/ui/state.mjs')
          localStorage.setItem(storage, JSON.stringify(app.data))`,
        )
        await reload()
        assert.equal(await text('main h1'), 'Buchungen')
      } finally {
        await page(
          `
        const { app, storage } = await import('/ui/state.mjs')
        const { example } = await import('/ui/example.mjs')
        localStorage.removeItem(storage)
        sessionStorage.removeItem('newcomer')
        Object.assign(app, { demo: true, saved: null, query: '' })` +
            germanAgain +
            '; window.saved = example()',
        )
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('the language is the same on all devices', async () => {
      await open('overview')
      await page(
        withBanks +
          `
        bank('Nordbank')
        connect()
        window.server.answers.language = ({ language }) => {
          window.server.settings.language = language
        }`,
      )
      try {
        await click('[data-act=settings]')
        await chosen('#language', 'en')
        await until('dialog h2', /^Settings$/)
        assert.equal(await page('return window.server.settings.language'), 'en')

        // If the server does not take it, the window shows what is really set.
        await page(`
        window.server.answers.language = () => ({ status: 502, error: 'The request failed.' })`)
        await chosen('#language', 'de')
        await until('dialog .settingsFeedback', /^The request failed\.$/)
        assert.equal((await settingLines())[0], 'Language → English')

        // Another device chooses German. It waits until the window is closed.
        const check = "await (await import('/ui/sync.mjs')).loadBank('state', {}, true)"
        await page("window.server.settings.language = 'de';" + check)
        assert.equal(await text('dialog h2'), 'Settings')
        await page("document.querySelector('dialog').close();" + check)
        assert.match(await text('nav'), /^Übersicht\n/)
        assert.equal(await page("return localStorage['piepen-language']"), 'de')
      } finally {
        await page(germanAgain)
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('every page of the settings leads back step by step', async () => {
      await open('transactions')
      await page(
        withBanks +
          `
        bank('Nordbank')
        connect()
        Object.assign(app, { saved: example(), version: 0 })
        window.server.version = 0
        window.server.answers.devices = () => ({
          devices: [{ id: 'one', device: 'Testgerät', current: true, seen: iso(-1), until: iso(24) }],
        })
        window.server.answers['totp-setup'] = () => ({ secret: 'ABCDEFGH', uri: 'otpauth://totp/Test', qr: '' })` +
          saves,
      )
      try {
        await resize(320, 500)
        await click('[data-act=settings]')
        for (const [act, title] of Object.entries({
          prefCategories: 'Kategorien',
          manageShops: 'Händler verwalten',
          modelPrefs: 'Automatische Zuordnung',
          ownerSettings: 'Kontoinhaber',
          bankSettings: 'Bankabruf',
          notifications: 'Benachrichtigungen',
        }))
          assert.deepEqual(await walk(act, 'settings'), [title, 'Einstellungen'])
        const access = 'Anmeldung & Geräte'
        assert.deepEqual(
          await walk(
            'access',
            'setPassword',
            'access',
            'totpSetup',
            'access',
            'device-0',
            'access',
          ),
          [
            access,
            'Passwort ändern',
            access,
            'Andere App einrichten',
            access,
            'Gerät abmelden?',
            access,
          ],
        )
        // The second step of the app leads back as well.
        await walk('totpSetup')
        await page(
          "document.querySelector('[name=password]').value = 'Test'; document.querySelector('dialog form').requestSubmit()",
        )
        await until('dialog .appGuide p', /^Scanne den Code/)
        await click('.appGuide summary')
        assert.equal(await visible('.appGuide code'), true)
        assert.equal(await text('.appGuide code'), 'ABCD EFGH')
        assert.deepEqual(await walk('access', 'settings'), [access, 'Einstellungen'])

        // The settings are found again at the place where they were left.
        const place = () => page("return Math.round(document.querySelector('dialog').scrollTop)")
        await page("document.querySelector('dialog').scrollTop = 200")
        const data = 'Daten & Backup'
        assert.deepEqual(await walk('dataPrefs', 'migrate', 'dataPrefs', 'settings'), [
          data,
          'Lokale Daten übernehmen?',
          data,
          'Einstellungen',
        ])
        assert.equal(await place(), 200)
        await page("(await import('/ui/state.mjs')).app.managed = false")
        assert.deepEqual(await walk('dataPrefs', 'reset', 'dataPrefs', 'settings'), [
          data,
          'Alle eigenen Daten löschen?',
          data,
          'Einstellungen',
        ])
        await page("(await import('/ui/state.mjs')).app.managed = true")

        // Saving leads back as well.
        await walk('ownerSettings')
        await click('dialog [name=names]')
        await keys('Alex Beispiel, Jonas Muster,')
        await click(saving)
        await until('dialog .settingsFeedback', /^Kontoinhaber gespeichert · Synchronisiert$/)
        assert.deepEqual([await text('dialog h2'), await place()], ['Einstellungen', 200])
        assert.deepEqual(await page('return window.server.state.ownerNames'), [
          'Alex Beispiel',
          'Jonas Muster',
        ])
        await walk('modelPrefs')
        const learned = () => text('dialog .prefGroup:last-child')
        assert.match(await learned(), /^Stand\s+Braucht noch Beispiele[^]*\s0 von 6\s/)
        // Six merchants of two categories are enough to learn from.
        for (const [count, state] of [
          [5, /^Stand\s+Braucht noch Beispiele[^]*\s5 von 6\s/],
          [6, /^Stand\s+Genug Beispiele\s/],
        ]) {
          await page(`
          const { app } = await import('/ui/state.mjs')
          const names = [...new Set(app.data.rows.filter((r) => !r.transfer).map((r) => r.name))]
          for (const r of app.data.rows) {
            const place = names.indexOf(r.name)
            if (place >= 0 && place < ${count}) r.cat = place % 2 ? 'Mobilität' : 'Lebensmittel'
          }`)
          await walk('settings', 'modelPrefs')
          assert.match(await learned(), state)
        }
        await page(
          "(await import('/ui/state.mjs')).app.data.mlStats = { ready: true, merchants: 6 }",
        )
        await walk('settings', 'modelPrefs')
        assert.match(await learned(), /^Stand\s+Gelernt von\s+6 Händlern\s+Selbst eingeordnet\s/)
        await click('#enableModel')
        await until('dialog .settingsFeedback', /^Lernen ausgeschaltet/)
        assert.equal(await page('return window.server.state.mlEnabled'), false)
        assert.match(await learned(), /^Kategorien lernen\s/)
        assert.equal(await page('return document.activeElement.id'), 'enableModel')

        // Opened anew they start at the top.
        await page("document.querySelector('dialog').close()")
        await click('[data-act=settings]')
        assert.equal(await place(), 0)
      } finally {
        await page("delete (await import('/ui/state.mjs')).app.saved")
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    const next = '.signinForm > .primary'
    await bankTest('changes of the bank sync are saved at once', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
        bank('Nordbank')
        bank('Musterbank')
        Object.assign(app, { openingRefresh: true, attended: true, historyRange: '1y' })
        connect()
        window.asked = []
        const { answers, settings } = window.server
        for (const [path, id, name] of [
          ['sync-interval', 'syncInterval', 'interval'],
          ['opening-refresh', 'openingRefresh', 'enabled'],
          ['history-range', 'historyRange', 'range'],
        ])
          answers[path] = (args) => {
            window.asked.push(args)
            if (window.refused) return { status: 500, error: 'Im Moment nicht.' }
            settings[id] = args[name]
            return { ok: true }
          }`,
      )
      // What the server was told, once it is this much.
      const asked = (count) =>
        page(`
        while (window.asked.length < ${count}) await new Promise((done) => setTimeout(done, 20))
        return window.asked`)
      try {
        await click('[data-act=settings]')
        assert.deepEqual(await walk('bankSettings'), ['Bankabruf'])
        assert.deepEqual(await settingLines(), [
          'Im Hintergrund → Alle 8 Stunden',
          'Auch beim Öffnen der App / Höchstens alle zwei Stunden → an',
          'Erster Abruf / Soweit die Bank es erlaubt → 1 Jahr zurück',
          'Konto → Konto Nordbank',
          'Zeitraum → So weit wie möglich',
          'Bisher gespeichert → noch nichts',
          'Zugang → Eingerichtet',
        ])
        // The page behind the window tells the new time of the next fetch at once.
        const next = await page(`
        const nextSync = Date.now() + 24 * 3600000
        window.server.links = window.server.state.accounts
          .filter((a) => a.bank)
          .map(({ id, name }) => ({ id, name, until: '2099-01-01', nextSync, accounts: [{ id, name }] }))
        return new Date(nextSync).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })`)
        await chosen('#syncInterval', '24h')
        await until('dialog .settingsFeedback', /^Gespeichert$/)
        await until('.bankOverview', new RegExp('Nächster Abruf morgen gegen ' + next + '$'))
        await click('#openingRefresh')
        await chosen('#historyRange', '3y')
        assert.deepEqual(await asked(3), [{ interval: '24h' }, { enabled: false }, { range: '3y' }])
        assert.deepEqual(await walk('settings'), ['Einstellungen'])
        assert.ok((await settingLines()).includes('Bankabruf → Alle 24 Stunden'))

        // What was not saved does not stay on screen.
        await walk('bankSettings')
        const set = async () =>
          (await settingLines()).slice(0, 3).map((line) => line.split(' → ')[1])
        const saved = ['Alle 24 Stunden', 'aus', '3 Jahre zurück']
        assert.deepEqual(await set(), saved)
        await page('window.refused = true')
        for (const [count, change] of [
          [4, () => chosen('#syncInterval', '6h')],
          [5, () => click('#openingRefresh')],
          [6, () => chosen('#historyRange', '90d')],
        ]) {
          await change()
          await asked(count)
          await until('dialog [role=alert]', /^Nicht gespeichert\. Im Moment nicht\.$/)
          assert.deepEqual(await set(), saved)
        }
        await page('window.refused = false')
        await chosen('#historyRange', '2y')
        await until('dialog .settingsFeedback', /^Gespeichert$/)
        assert.equal(await text('dialog [role=alert]'), '')
        assert.deepEqual(await set(), ['Alle 24 Stunden', 'aus', '2 Jahre zurück'])

        // What was chosen on another device arrives with the next check.
        await click('dialog [data-act=close]')
        await page(
          "window.server.settings.syncInterval = '6h'; await (await import('/ui/sync.mjs')).refreshBank()",
        )
        await click('[data-act=settings]')
        assert.ok((await settingLines()).includes('Bankabruf → Alle 6 Stunden'))
        await walk('bankSettings')
        assert.deepEqual(await set(), ['Alle 6 Stunden', 'aus', '2 Jahre zurück'])

        // What loading older bookings has brought is in sight.
        await resize(390, 500)
        await page(`
        window.server.answers.backfill = (args) => {
          window.asked.push(args)
          return { added: 2 }
        }`)
        await click('dialog [data-act=backfill]')
        await until('#historyResult', /^2 neue Buchungen übernommen\.$/)
        assert.deepEqual(await page('return window.asked.at(-1)'), { id: 'bank0', range: 'max' })
        assert.ok(
          await page(`
          const bottom = (selector) => document.querySelector(selector).getBoundingClientRect().bottom
          return bottom('#historyResult') <= bottom('dialog')`),
        )

        // Without a bank there is nothing to fetch yet, only the way there.
        await page(
          "(await import('/ui/state.mjs')).app.links = []; (await import('/ui/banks.mjs')).bankSettings()",
        )
        assert.equal(
          (await settingLines()).at(-2),
          'Zu den Konten / Verbinde dort zuerst eine Bank',
        )
        assert.equal(await visible('dialog [data-act=backfill]'), false)
        await click('dialog [data-act=goto-accounts]')
        assert.equal(await visible('dialog'), false)
      } finally {
        await page('delete window.refused')
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('data and backup say what is there and hand out files', async () => {
      await open('overview')
      await page(
        withBanks +
          `
        bank('Nordbank')
        connect()
        Object.assign(window.server.answers, {
          'last-backup': () => ({ at: window.at ?? 0 }),
          backup: () => ({ name: 'test.fmb', content: btoa('Test') }),
        })
        window.files = []
        window.openLink = HTMLAnchorElement.prototype.click
        HTMLAnchorElement.prototype.click = function () {
          window.files.push(this.download)
        }`,
      )
      try {
        await click('[data-act=settings]')
        await walk('dataPrefs')
        await until('dialog .prefValue', /^noch keins$/)
        const lines = [
          'Backup herunterladen / benötigt zum Entschlüsseln den FM_KEY',
          'Buchungen importieren / z. B. aus Finanzguru',
          'Buchungen exportieren / als CSV-Datei',
        ]
        assert.deepEqual(await settingLines(), ['Tägliches Backup → noch keins', ...lines])
        await page('window.at = new Date().setHours(1, 12)')
        await walk('settings', 'dataPrefs')
        await until('dialog .prefValue', /^heute, 01:12$/)

        await click('dialog [data-act=backup]')
        await until('dialog .settingsFeedback', /^Backup heruntergeladen/)
        await click('dialog [data-act=export]')
        assert.deepEqual(await page('return window.files'), ['test.fmb', 'Piepen.csv'])

        // Without a server there are no backups, and the data can be deleted.
        await page("(await import('/ui/state.mjs')).app.managed = false")
        await walk('settings', 'dataPrefs')
        assert.deepEqual(await settingLines(), lines.slice(1))
        assert.match(await text('dialog'), /\nNur in diesem Browser gespeichert\.\n/)
        assert.equal(await text('dialog [data-act=reset]'), 'Lokale Daten löschen')
      } finally {
        await page('HTMLAnchorElement.prototype.click = window.openLink')
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('a window closed while it is saving stays closed', async () => {
      await open('transactions')
      await page(
        withBanks +
          `
        bank('Nordbank')
        connect()
        window.server.answers.save = ({ state }) =>
          new Promise((answer) => {
            window.answer = () => {
              window.server.state = state
              answer({ version: ++window.server.version })
            }
          })`,
      )
      await click('[data-act=settings]')
      await walk('prefCategories')
      await click('[data-cat=Sport]')
      await page("document.querySelector('[name=symbol]').value = '⚽'")
      await click(saving)
      await click('dialog [data-act=close]')
      await page('window.answer()')
      await until('[role=status]', /^Kategorie gespeichert · Synchronisiert$/)
      assert.equal(await visible('dialog'), false)
      assert.equal(await page('return window.server.state.labels.Sport.symbol'), '⚽')
      assert.deepEqual(errors, [])
    })

    await bookingTest('bookings of 0.00 show with their setting', async () => {
      const counts = await page(
        withBookings +
          `
        const { bookingKey } = await import('/shared/engine.mjs')
        for (const account of app.data.accounts) delete account.pending
        for (const extra of [
          { name: 'Testladen' },
          { name: 'Testladen', amount: 0 },
          { name: 'Testbank', amount: 0, note: 'Pflichtinformation', bankId: 'n1' },
          { name: 'Testkasse', amount: 0, pending: true },
        ])
          booking(extra)
        app.data.accounts.find((a) => a.id === 'main').pending = [app.data.rows.pop()]
        app.unseen = new Set([bookingKey(app.data.rows.at(-1))])
        // The number of new bookings on the tab, without the setting and with it.
        return [false, true, false].map((shown) => {
          app.data.showNotices = shown
          render()
          return q('nav .newCount')?.innerText ?? ''
        })`,
      )
      assert.deepEqual(counts, ['', '1', ''])
      // The ones on the start page and in the list, what an account says about its reservations, and
      // how many bookings the window of the shop speaks of.
      const found = () =>
        page(
          withBookings +
            `
          const empty = (page) => {
            location.hash = page
            render()
            return [...document.querySelectorAll('main .row')]
              .map((el) => el.innerText.match(/(Testbank|Testladen|Testkasse|vorgemerkt)[^]*\\s0,00/)?.[1])
              .filter(Boolean)
              .sort()
              .join()
          }
          const pages = ['overview', 'transactions'].map(empty)
          empty('accounts')
          const held = q('main').innerText.match(/.* vorgemerkter Umsatz/)?.[0]
          show(app.data.rows.find((r) => r.name === 'Testladen' && r.amount))
          const others = q('dialog').innerText.match(/Einzige Buchung|Alle [0-9]+ Buchungen/)?.[0]
          q('dialog').close()
          return [...pages, held ?? '', others]`,
        )
      const switchNotices = async () => {
        await click('[data-act="settings"]')
        await click('#bankNotices')
        await click('dialog [data-act=close]')
      }
      const without = ['', '', '', 'Einzige Buchung']
      assert.deepEqual(await found(), without)
      await switchNotices()
      assert.deepEqual(await found(), [
        'Testbank,Testladen,vorgemerkt',
        'Testbank,Testkasse,Testladen',
        '1 vorgemerkter Umsatz',
        'Alle 2 Buchungen',
      ])
      await switchNotices()
      assert.deepEqual(await found(), without)
      assert.deepEqual(errors, [])
    })
  },
)
