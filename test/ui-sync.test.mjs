// The start page with its news, and bookings that arrive while the app is open.
import assert from 'node:assert/strict'
import { saves, spaced, uiTest, withBanks, withNews } from './ui-app.mjs'

uiTest(
  'start page and sync',
  async ({ page, click, keys, open, resize, errors, text, until, visible, chosen, bankTest }) => {
    await bankTest('the start page tells how current the data is and what to do', async () => {
      await open('overview')
      assert.equal(await text('.dataState'), null, 'the demo has no banks')
      const state = async (banks) => {
        await page(withBanks + banks + ';connect()')
        const urgent = await text('.newsLine.urgent')
        return [await text('.dataState'), urgent?.replace(/\s+/g, ' ') ?? null]
      }
      const [current, none] = await state("bank('Nordbank'); bank('Musterbank')")
      assert.match(current, /^Alle Konten aktuell · Stand heute, \d\d:\d\d$/)
      assert.equal(none, null)
      const [single] = await state("bank('Nordbank')")
      assert.match(single, /^Konto aktuell · Stand heute, \d\d:\d\d$/)
      const failing = '{ failedCount: 1 }'
      const [recent, quiet] = await state(
        "bank('Nordbank'); bank('Musterbank', " + failing + ', 3)',
      )
      assert.match(
        recent,
        /^1 von 2 Konten aktuell · Stand heute, \d\d:\d\d\nMusterbank fehlt, nächster Versuch (morgen )?gegen \d\d:\d\d$/,
      )
      assert.equal(quiet, null, 'a bank that failed a few hours ago needs nobody')
      const [partly] = await state(
        `bank('Nordbank'); bank('Kartenbank'); bank('Musterbank', ${failing})
      const [, card, { accounts }] = app.links.splice(1, 1).concat(app.links)
      accounts.unshift(...card.accounts)`,
      )
      assert.match(partly, /^2 von 3 Konten aktuell · /)
      const overdue = '{ failedCount: 1, nextSync: Date.now() - hour }'
      const [several] = await state(
        `bank('Nordbank'); bank('Musterbank', ${failing}, 3); bank('Kartenbank', ${overdue}, 3)`,
      )
      assert.match(several, /\nMusterbank und Kartenbank fehlen, nächster Versuch in Kürze$/)
      const [short, late] = await state("bank('Nordbank'); bank('Musterbank', " + failing + ', 50)')
      assert.match(late, /^Musterbank Keine neuen Daten seit .* Ansehen$/)
      assert.match(short, /^1 von 2 Konten aktuell · Stand heute, \d\d:\d\d$/, 'named once')
      // Where the server fetches once a day, older data is still current.
      for (const [interval, age, line, alert] of [
        ['8h', 23, /^Konto aktuell/, false],
        ['8h', 25, /^Konto nicht aktuell/, true],
        ['12h', 25, /^Konto nicht aktuell/, true],
        ['24h', 35, /^Konto aktuell/, false],
        ['24h', 37, /^Konto nicht aktuell/, true],
      ]) {
        const chosen = `app.syncInterval = '${interval}';`
        const [old] = await state(`${chosen} bank('Nordbank', {}, ${age})`)
        assert.match(old, line, interval + ', ' + age)
        const [, warning] = await state(`${chosen} bank('Nordbank', ${failing}, ${age})`)
        assert.equal(!!warning, alert, interval + ', ' + age)
      }
      const ending = "{ consent: 'ending', until: iso(9 * 24 + 1) }"
      const [, one] = await state("bank('Nordbank'); bank('Kartenbank', " + ending + ')')
      assert.match(one, /^Kartenbank Freigabe endet in \d+ Tagen Erneuern$/)
      const [, both] = await state(
        "bank('Nordbank', " + ending + "); bank('Kartenbank', " + ending + ')',
      )
      assert.equal(both, '2 Freigaben enden bald Nordbank und Kartenbank Ansehen')
      // On a wide screen the connections stand beside the accounts, on a phone far below them.
      await state(`for (const name of ['Nord', 'Muster', 'Karten', 'Direkt', 'Spar', 'Taler'])
      bank(name + 'bank', ${failing}, 50)`)
      await click('.dataState')
      assert.deepEqual(await page('return [location.hash, window.scrollY]'), ['#accounts', 0])
      await resize(390, 720)
      const top = () =>
        page("return document.querySelector('.bankList').getBoundingClientRect().top")
      try {
        for (const link of ['.dataState', '.newsLine.urgent button']) {
          await open('overview')
          await page('window.scrollTo(0, 0)')
          await click(link)
          assert.equal(await page('return location.hash'), '#accounts')
          const [reached, header] = [
            await top(),
            await page("return document.querySelector('header').getBoundingClientRect().bottom"),
          ]
          assert.ok(reached >= header && reached < header + 40, link + ' leads to ' + reached)
        }
        await click('[data-act=goto-overview]')
        await page(`
        document.querySelector('.manageBar [data-act=goto-accounts]').click()
        await new Promise((r) => setTimeout(r, 300))`)
        assert.ok((await top()) > 720, 'the accounts themselves stand at the top')
      } finally {
        await resize()
      }
    })

    // The texts of each line of the news and of the buttons beside or below them.
    const newsLines = async () =>
      spaced(
        await page(`
        const texts = 'b, small, button:not(.row, .gear)'
        return [...document.querySelectorAll('.newsLine')].map((line) =>
          [...line.querySelectorAll(texts)].map((el) => el.innerText.trim()).join(' | '))`),
      )
    // Opens the start page with all lines and presses the one that begins like this.
    const followNews = async (title) => {
      await open('overview')
      await page("document.querySelector('[data-act=allNews]')?.click()")
      const place = (await newsLines()).findIndex((line) => line.startsWith(title))
      await click('.newsLine:nth-child(' + (place + 1) + ') button')
    }
    await bankTest('the news say what happened and lead there', async () => {
      await open('overview')
      await page(
        withBanks + "bank('Kartenbank', { consent: 'ending', until: iso(5 * 24) }); connect()",
      )
      const [short, missing, due, before] = await page(
        withNews +
          `
        addNews()
        const of = (kind) => app.news.find((x) => x.kind === kind)
        const { periodTitle } = await import('/ui/figures.mjs')
        return [
          ...[of('short'), of('missing').contract, of('due').payment].map((x) => date(x.date)),
          periodTitle(of('period'), { month: 'long' }),
        ]`,
      )
      const [days] = /\d+ Tage/.exec(await text('.summaryCard'))
      const lines = [
        'Kartenbank | Freigabe endet in 5 Tagen | Erneuern',
        'Girokonto: Das Geld reicht nicht | Bis ' + short + ' fehlen etwa 300 €',
        'Vielleicht doppelt abgebucht | Testladen, zweimal 49,90 €',
        'Abbuchung ausgeblieben? | Stadtwerke Muster, erwartet am ' + missing,
        'Neuer Vertrag erkannt | Cloudspeicher Plus, 4,99 € im Monat | Kein Vertrag | Bestätigen',
        'Ungewöhnlich hohe Ausgabe | Tankstelle Muster, 162 € statt etwa 61 €',
        'Budget Mobilität aufgebraucht | 162 € von 100 €, noch ' + days,
        before + ' ist abgeschlossen | Am Ende fehlten 480 €',
        'Testversicherung bucht bald ab | 480 € am ' + due + ', einmal im Jahr',
        'Netflix ist teurer geworden | 16,99 € statt 13,99 € im Monat',
      ]
      assert.deepEqual(await newsLines(), lines.slice(0, 3))
      assert.equal(await text('[data-act=allNews]'), '7 weitere anzeigen')
      await click('[data-act=allNews]')
      assert.deepEqual(await newsLines(), lines)
      assert.equal(await text('[data-act=allNews]'), null)

      const mode = "document.querySelector('[data-act^=mode-][aria-pressed=true]').innerText"
      const scope = "document.querySelector('[name=scope]').selectedOptions[0].text"
      for (const [title, hash, about, pattern] of [
        ['Girokonto', '#forecast', `${scope} + ', ' + ${mode}`, /^Girokonto, Fixkosten$/],
        [
          'Girokonto',
          '#forecast',
          "document.querySelector('main').innerText",
          RegExp('Unter null ab ' + short),
        ],
        ['Budget', '#budgets', "document.querySelector('main').innerText", /\n162 € von 100 €\n/],
        [
          before,
          '#statistics',
          "document.querySelector('main .calendarNav b').innerText",
          RegExp('^' + before + ' \\d{4}(\\n|$)'),
        ],
      ]) {
        await followNews(title)
        const [reached, found] = await page('return [location.hash, ' + about + ']')
        assert.equal(reached, hash)
        assert.match(found.replaceAll('\u00a0', ' '), pattern)
      }
      for (const [title, pattern] of [
        ['Kartenbank', /^Freigabe erneuern/],
        ['Abbuchung', /^Abbuchung ausgeblieben\?\s[^]*Stadtwerke Muster/],
        ['Neuer Vertrag', /Cloudspeicher Plus/],
        ['Ungewöhnlich', /Tankstelle Muster/],
        ['Testversicherung', /Testversicherung/],
        ['Netflix', /Netflix/],
      ]) {
        await followNews(title)
        assert.match(await text('dialog'), pattern)
        assert.equal(await page('return location.hash'), '#overview')
        await page("document.querySelector('dialog').close()")
      }
      await followNews('Vielleicht')
      assert.deepEqual(
        spaced(await text('.expenseFilter')).split('\n')[0],
        'Vielleicht doppelt abgebucht · Testladen · 99,80 €',
      )
      assert.equal(await page("return document.querySelectorAll('#results .row').length"), 2)
      await click('.expenseFilter [data-act=goto-overview]')
      assert.equal((await newsLines()).length, 3)
    })

    const next = '.signinForm > .primary'
    await bankTest('news are closed on all devices and settled by their answers', async () => {
      await open('overview')
      await page(withBanks + "bank('Nordbank'); connect();" + saves)
      await page(withNews + 'addNews()')
      const titles = async () => (await newsLines()).map((line) => line.split(' | ')[0])
      const urgent = 'Girokonto: Das Geld reicht nicht'
      assert.deepEqual(await titles(), [
        urgent,
        'Vielleicht doppelt abgebucht',
        'Abbuchung ausgeblieben?',
      ])
      assert.equal(await visible('.newsLine.urgent .gear'), false, 'it stays until it is settled')

      const close = '.newsLine:nth-child(2) .gear'
      const label = () => page('return document.activeElement.ariaLabel')
      assert.equal(
        await page("return document.querySelector('" + close + "').ariaLabel"),
        'Ausblenden: Vielleicht doppelt abgebucht',
      )
      await click(close)
      assert.equal(await text('[role=status]'), 'Hinweis ausgeblendet · Synchronisiert')
      assert.deepEqual(await titles(), [urgent, 'Abbuchung ausgeblieben?', 'Neuer Vertrag erkannt'])
      assert.equal(await label(), 'Ausblenden: Abbuchung ausgeblieben?', 'the next one is at hand')
      const [stored] = await page('return Object.keys(window.server.state.hiddenNews)')
      assert.match(stored, /^double:/)

      // So that a double click gives only one answer, the next one counts half a second later.
      const answer = async (act) => {
        await page('await new Promise((done) => setTimeout(done, 500))')
        await click('.newsLine [data-act^=' + act + ']')
      }
      // The contract is settled right here, without its window.
      const cycles = () => page('return Object.values(window.server.state.cycles)')
      await answer('confirmListed')
      assert.deepEqual([await cycles(), await visible('dialog[open]')], [[1], false])
      const [, , next] = await titles()
      assert.equal(next, 'Ungewöhnlich hohe Ausgabe')
      await page(withNews + 'addNews()')
      await answer('rejectListed')
      assert.deepEqual(await cycles(), [0])

      // Without amounts on screen the news name none either.
      await page(withNews + 'app.hidden = true; render()')
      await click('[data-act=allNews]')
      const lines = await newsLines()
      assert.equal(lines.length, 7)
      assert.deepEqual(
        lines.filter((line) => /\d €/.test(line)),
        [],
      )
      assert.equal(lines.at(-1), 'Netflix ist teurer geworden | •••• € statt •••• € im Monat')

      // Once nothing is left, there is no empty box.
      const left = await page(
        withNews +
          `
        app.hidden = false
        while (q('.newsLine .gear')) {
          q('.newsLine .gear').click()
          await new Promise((done) => setTimeout(done, 550))
        }
        const last = q('.news section').children.length
        app.data.accounts.find((a) => a.id === 'main').balance = 900000
        render()
        return [last, q('.news')]`,
      )
      assert.deepEqual(left, [1, null])
    })

    await bankTest('a missing balance is part of the page and leaves messages alone', async () => {
      await open('overview')
      await page(
        withBanks + "bank('Nordbank'); app.data.accounts.at(-1).balanceAt = null; connect()",
      )
      const hint = () =>
        page(`
        const box = [...document.querySelectorAll('.bankAlert')].at(-1)
        return box ? [box.innerText, getComputedStyle(box).position] : null`)
      const expected = [
        'Kontostand fehlt\nKonto Nordbank · Summen und Prognosen sind unvollständig.',
        'static',
      ]
      assert.deepEqual(await hint(), expected)
      await page("(await import('/ui/dom.mjs')).notice('Gespeichert')")
      assert.equal(await text('[role=status]'), 'Gespeichert')
      assert.deepEqual(await hint(), expected)
      await open('forecast')
      assert.deepEqual(await hint(), expected)
      await open('transactions')
      assert.equal(await hint(), null, 'the list of bookings has no balances')
    })

    await bankTest('a sync shows its progress, new bookings and a lost connection', async () => {
      await open('overview')
      await page(
        withBanks +
          `
        bank('Nordbank'); bank('Musterbank'); bank('Kartenbank')
        connect()
        const { server } = window
        server.progress = { started: 5, total: 3, done: 0, added: 0, active: ['bank0', 'bank1', 'bank2'] }`,
      )
      await click('[data-act=sync]')
      await until('.dataState', /^0 von 3 Banken fertig$/)
      const button = () =>
        page(
          "const b = document.querySelector('[data-act=sync]'); return [b.innerText.trim(), b.disabled]",
        )
      assert.deepEqual(await button(), ['Synchronisiere …', true])
      await page(`
      const { app } = await import('/ui/state.mjs')
      const { server } = window
      for (const n of [1, 2])
        server.state.rows.push({
          id: 'new' + n, account: 'bank0', date: app.today, name: 'Testladen', note: 'Test ' + n, amount: -10,
        })
      server.version = 2
      server.progress = { ...server.progress, done: 2, added: 2, active: ['bank2'] }`)
      // Bookings of the first banks are there before the last bank has answered.
      await until('main', /Testladen/)
      assert.equal(await text('.dataState'), '2 von 3 Banken fertig')
      await open('accounts')
      assert.equal(
        await until('.bankOverview', /fertig/),
        '2 von 3 Banken fertig\n2 Banken · 2 neue Buchungen\nKartenbank wird abgerufen …',
      )
      await page(`
      window.server.progress = null
      window.server.last = { started: 5, successful: 3, total: 3, added: 2 }`)
      await until('.bankOverview', /^Alle Konten aktuell/)
      assert.equal(await text('[role=status]'), 'Alle Konten aktuell · 2 neue Buchungen')
      assert.deepEqual(await button(), ['Synchronisieren', false])
      await page("window.server.answers.sync = () => { throw TypeError('NetworkError') }")
      await click('[data-act=sync]')
      assert.equal(await text('[role=status]'), 'Server nicht erreichbar.')
      assert.deepEqual(await button(), ['Synchronisieren', false])
    })

    await bankTest('the end of a sync names the current banks once its data is shown', async () => {
      await open('overview')
      await page(
        withBanks +
          `
        bank('Nordbank', {}, 3); bank('Musterbank', {}, 3); bank('Kartenbank', {}, 3)
        connect()
        document.querySelector('[role=status]').textContent = ''
        const { server } = window
        const running = { started: 5, total: 3, done: 0, added: 0, active: ['bank0'] }
        server.finish = (last) => {
          server.progress = null
          server.last = { started: 5, successful: 3, total: 3, ...last }
        }
        server.answers.opened = () => {
          server.progress = running
          return { progress: running }
        }`,
      )
      const opened = () => page("(await import('/ui/sync.mjs')).opened()")
      const toast = '[role=status]'
      await opened()
      await until('.dataState', /^0 von 3 Banken fertig$/)
      assert.equal(await text(toast), '')
      await page('window.server.finish()')
      // The refresh on opening also says when there is nothing new.
      await until(toast, /^Alle Konten aktuell · keine neuen Buchungen$/)
      // The data is three hours old, which is yesterday shortly after midnight.
      await until('.dataState', /^Alle Konten aktuell · Stand (heute|gestern), /)

      // An open form holds back the new data, so the message waits as well.
      await page(`
      document.querySelector('[role=status]').textContent = ''
      window.server.links = structuredClone((await import('/ui/state.mjs')).app.links)
      window.server.links[1].failedCount = 1
      window.server.links[1].accounts[0].failed = true`)
      await opened()
      await until('.dataState', /^0 von 3 Banken fertig$/)
      await click('main [data-act^=edit-]')
      await page('window.server.finish({ successful: 2, added: 1 })')
      await page('await new Promise((r) => setTimeout(r, 2500))')
      assert.equal(await text(toast), '')
      await click('dialog [data-act=close]')
      await until(toast, /^2 von 3 Konten aktuell · 1 neue Buchung$/)
      assert.match(await text('.dataState'), /^2 von 3 Konten aktuell · Stand (heute|gestern), /)

      // Nobody would see it in the background either.
      await page("document.querySelector('[role=status]').textContent = ''")
      await opened()
      await until('.dataState', /^0 von 3 Banken fertig$/)
      await page(`
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      window.server.finish({ added: 2 })
      await new Promise((r) => setTimeout(r, 2500))`)
      assert.equal(await text(toast), '')
      await page('delete document.hidden')
      await until(toast, /^2 von 3 Konten aktuell · 2 neue Buchungen$/)
      assert.deepEqual(errors, [])
    })

    await bankTest('new bookings carry a circle until their list was opened', async () => {
      await open('overview')
      await page(
        withBanks +
          `
        bank('Nordbank'); bank('Musterbank'); bank('Kartenbank')
        const add = (account, n) => {
          for (let i = 1; i <= n; i++)
            app.data.rows.push({
              account, bankId: 'id' + i, date: app.today, name: 'Testladen', note: 'Test ' + i, amount: -10,
            })
        }
        add('bank0', 3); add('bank1', 100)
        connect()
        server.unseen = app.data.rows
          .filter((r) => r.bankId && !(r.account === 'bank0' && r.bankId === 'id3'))
          .map((r) => r.account + '/' + r.bankId)
        const { refreshBank } = await import('/ui/sync.mjs')
        refreshBank()`,
      )
      // The tab of the bookings counts all of them. It comes first in the page.
      const circles = () =>
        page(`return [...document.querySelectorAll('.newCount')]
        .filter((circle) => circle.checkVisibility())
        .map((circle) => [circle.dataset.new, circle.innerText, circle.getAttribute('aria-label')])`)
      await until('.newCount', /./)
      assert.deepEqual(await circles(), [
        ['@all', '99+', '102 neue Buchungen'],
        ['@daily', '99+', '102 neue Buchungen'],
        ['bank0', '2', '2 neue Buchungen'],
        ['bank1', '99+', '100 neue Buchungen'],
      ])
      assert.equal(
        await page("return document.querySelector('.newCount').closest('button').dataset.act"),
        'goto-transactions',
      )
      const dots = (selector) =>
        page("return document.querySelectorAll('" + selector + " .newDot').length")
      const marks = () => page('return window.server.unseen.length')

      // Looking at a single booking is enough for that one. The page stays as it is.
      const latest = '.homeGrid section'
      assert.equal(await dots(latest), 3)
      await page("document.querySelector('.homeGrid').marker = true")
      await click(latest + ' .row:has(.newDot)')
      assert.match(await text('dialog'), /^Buchung\s/)
      await click('dialog [data-act=close]')
      assert.equal(await dots(latest), 2)
      assert.equal(await page("return document.querySelector('.homeGrid').marker"), true)
      assert.deepEqual(await circles(), [
        ['@all', '99+', '101 neue Buchungen'],
        ['@daily', '99+', '101 neue Buchungen'],
        ['bank0', '1', '1 neue Buchung'],
        ['bank1', '99+', '100 neue Buchungen'],
      ])
      assert.equal(await marks(), 101)

      // The list clears the circle at once, but shows what was new until it is left.
      await click('[data-act=ledger-bank0]')
      assert.equal(await dots('#results'), 1)
      assert.equal(await marks(), 100)
      assert.deepEqual(await circles(), [['@all', '99+', '100 neue Buchungen']])
      await click('#query')
      await keys('Test')
      assert.equal(await dots('#results'), 1)
      await click('[data-act=goto-overview]')
      assert.deepEqual(await circles(), [
        ['@all', '99+', '100 neue Buchungen'],
        ['@daily', '99+', '100 neue Buchungen'],
        ['bank1', '99+', '100 neue Buchungen'],
      ])
      await click('[data-act=ledger-bank0]')
      assert.equal(await dots('#results'), 0)

      // Another device has opened the list in the meantime. A folded group stays folded when
      // that arrives, and its title takes over the number.
      await click('[data-act=goto-overview]')
      await click('.accounts > summary')
      await page(`
      window.server.unseen = ['bank1/id7']
      const { refreshBank } = await import('/ui/sync.mjs')
      refreshBank()
      await new Promise((r) => setTimeout(r, 300))`)
      assert.deepEqual(await circles(), [
        ['@all', '1', '1 neue Buchung'],
        ['@daily', '1', '1 neue Buchung'],
      ])
      await click('.accounts > summary')
      assert.deepEqual(await circles(), [
        ['@all', '1', '1 neue Buchung'],
        ['@daily', '1', '1 neue Buchung'],
        ['bank1', '1', '1 neue Buchung'],
      ])
      // Without a connection the mark returns with the next check instead of getting lost.
      await page("window.server.answers.seen = () => { throw TypeError('NetworkError') }")
      await click('[data-act=ledger-bank1]')
      await click('[data-act=goto-overview]')
      assert.deepEqual(await circles(), [])
      await page(`
      const { refreshBank } = await import('/ui/sync.mjs')
      refreshBank()
      await new Promise((r) => setTimeout(r, 300))`)
      assert.equal((await circles()).length, 3)
      await page('delete window.server.answers.seen')
      await click('[data-act="ledger-@daily"]')
      assert.equal(await marks(), 0)
      assert.deepEqual(errors, [])
    })

    await bankTest('an open list keeps what is new until somebody uses it', async () => {
      await open('overview')
      await page(withBanks + "bank('Nordbank'); connect()")
      await click('[data-act=goto-transactions]')
      const arrive = (...ids) =>
        page(`
        const { app } = await import('/ui/state.mjs')
        const { refreshBank } = await import('/ui/sync.mjs')
        const { server } = window
        for (const bankId of ${JSON.stringify(ids)}) {
          server.state.rows.unshift({
            account: 'bank0', bankId, date: app.today, name: 'Testladen', note: bankId, amount: -10,
          })
          server.unseen = [...server.unseen, 'bank0/' + bankId]
        }
        server.version++
        refreshBank()
        await new Promise((r) => setTimeout(r, 300))`)
      // What the page shows and what the server still keeps for all devices.
      const state = () =>
        page(`return {
        line: document.querySelector('.expenseFilter')?.innerText.replace(/\\s+/g, ' ') ?? null,
        dots: document.querySelectorAll('#results .newDot').length,
        others: !!document.querySelector('#results .row:not(:has(.newDot))'),
        tab: document.querySelector('nav .newCount')?.innerText ?? null,
        kept: window.server.unseen.length,
      }`)
      const line = (n) => n + ' neue Buchungen Nur neue zeigen'
      await arrive('a', 'b', 'c')
      const untouched = { line: line(3), dots: 3, others: true, tab: '3', kept: 3 }
      assert.deepEqual(await state(), untouched)
      // A device that is only switched on and off again does not count as a look either.
      const away = (minutes) =>
        page(`
        const change = (hidden) => {
          Object.defineProperty(document, 'hidden', { value: hidden, configurable: true })
          document.dispatchEvent(new Event('visibilitychange'))
        }
        const { now } = Date
        change(true)
        Date.now = () => now() + ${minutes} * 60000
        change(false)
        Date.now = now
        delete document.hidden
        await new Promise((r) => setTimeout(r, 300))`)
      await away(60)
      assert.deepEqual(await state(), untouched)

      await keys('\uE008')
      const looked = { ...untouched, tab: null, kept: 0 }
      assert.deepEqual(await state(), looked)
      await arrive('d')
      assert.deepEqual(await state(), {
        line: line(4),
        dots: 4,
        others: true,
        tab: '1',
        kept: 1,
      })

      // Only the new ones, also within a search. The tab leads back to the whole list.
      await click('.expenseFilter button')
      const only = {
        line: '4 neue Buchungen Alle zeigen',
        dots: 4,
        others: false,
        tab: null,
        kept: 0,
      }
      assert.deepEqual(await state(), only)
      await click('#query')
      await keys('Miete')
      assert.equal((await state()).line, 'Keine neuen Buchungen Alle zeigen')
      await click('[data-act=goto-transactions]')
      const whole = { ...only, line: line(4), others: true }
      assert.deepEqual(await state(), whole)
      await click('.expenseFilter button')
      await click('.expenseFilter button')
      assert.deepEqual(await state(), whole)

      // A short look at another app belongs to the same visit, a later one does not.
      await click('.expenseFilter button')
      await away(5)
      assert.deepEqual(await state(), only)
      await away(15)
      assert.deepEqual(await state(), { line: null, dots: 0, others: true, tab: null, kept: 0 })
      assert.deepEqual(errors, [])
    })

    await bankTest('new bank data waits while a search is being typed', async () => {
      await open('transactions')
      await page(withBanks + "bank('Nordbank'); connect()")
      await click('#query')
      await keys('Test')
      await page(`
      const { app } = await import('/ui/state.mjs')
      const { refreshBank } = await import('/ui/sync.mjs')
      window.server.state.rows.push({
        id: 'new', account: 'bank0', date: app.today, name: 'Testladen', note: 'Test', amount: -10,
      })
      window.server.version = 2
      refreshBank()
      await new Promise((r) => setTimeout(r, 300))`)
      const field = () =>
        page(
          "const q = document.querySelector('#query'); return [q.value, q === document.activeElement]",
        )
      assert.deepEqual(await field(), ['Test', true])
      assert.doesNotMatch(await text('#results'), /Testladen/)
      // Headless Firefox never focuses the window, so it does not report leaving the field.
      await page(`
      const query = document.querySelector('#query')
      query.blur()
      query.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))`)
      await until('#results', /Testladen/)
      assert.deepEqual(await field(), ['Test', false])
    })

    await bankTest('an edit survives several changes on the server in a row', async () => {
      await open('overview')
      const result = await page(
        withBanks +
          `
        bank('Nordbank')
        connect()
        const { save } = await import('/ui/sync.mjs')
        const { server } = window
        server.answers.save = ({ version, state }) => {
          if (server.version < 4) {
            server.version++
            server.state.rows.push({
              id: 'late' + server.version, account: 'bank0', date: app.today, name: 'Testladen',
              note: 'Test ' + server.version, amount: -10,
            })
            return { error: 'Die Daten haben sich geändert.', status: 409 }
          }
          server.saved = { version, state }
          return { version: ++server.version }
        }
        app.data.accounts.at(-1).name = 'Umbenannt'
        await save('Gespeichert')
        const { version, state } = server.saved
        return {
          version, name: state.accounts.at(-1).name,
          late: state.rows.filter((r) => /^late/.test(r.id)).length,
          toast: document.querySelector('[role=status]').textContent,
        }`,
      )
      assert.deepEqual(result, {
        version: 4,
        name: 'Umbenannt',
        late: 3,
        toast: 'Gespeichert · Synchronisiert',
      })
    })

    await bankTest('a category follows a payment that was booked while it was chosen', async () => {
      await open('overview')
      const saved = await page(
        withBanks +
          `
        const { pendingDialog } = await import('/ui/booking-dialog.mjs')
        const { pendingRows } = await import('/shared/engine.mjs')
        bank('Nordbank')
        const account = app.data.accounts.at(-1)
        const payment = {
          account: account.id, date: app.today, name: 'Testladen', note: '', amount: -1000,
        }
        account.pending = [{ ...payment, pending: true }]
        connect()
        const { server } = window
        server.answers.save = ({ version, state }) => {
          if (version !== server.version)
            return { error: 'Die Daten haben sich geändert.', status: 409 }
          server.state = state
          return { version: ++server.version }
        }
        pendingDialog(pendingRows(app.data, app.today).findIndex((r) => r.account === account.id))
        server.version = 2
        server.state.accounts.at(-1).pending = []
        server.state.rows.unshift({ ...payment, bankId: 'new' })
        const form = document.querySelector('dialog form')
        form.elements.cat.value = 'Geschenke'
        form.elements.remember.checked = false
        form.requestSubmit()
        while (document.querySelector('dialog[open]')) await new Promise((r) => setTimeout(r, 20))
        const { cat, noTraining } = server.state.rows.find((r) => r.bankId === 'new')
        return { cat, noTraining, choices: server.state.pendingChoices }`,
      )
      assert.deepEqual(saved, { cat: 'Geschenke', noTraining: true, choices: [] })
    })
  },
)
