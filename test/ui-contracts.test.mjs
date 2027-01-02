// The window of a contract, also for a new one.
import assert from 'node:assert/strict'
import {
  mainDialog,
  saving,
  spaced,
  uiTest,
  withBookings,
  withContracts,
  withPayPal,
  withPurchases,
} from './ui-app.mjs'

uiTest(
  'the window of a contract',
  async ({ page, click, keys, open, resize, errors, text, until, visible, bookingTest }) => {
    await bookingTest('a contract keeps its name without the account it began with', async () => {
      await open('accounts')
      await page(
        withPayPal +
          `
        noBookings()
        app.data.accounts.push({ id: 'old', name: 'Testkonto', kind: 'Girokonto', balance: 0 })
        for (let i = 0; i < 8; i++)
          booking({
            name: 'Musterwerk',
            amount: -2000,
            date: month(day(app.today, -5), -i),
            account: i < 3 ? 'main' : 'old',
          })
        const { partnerKey } = await import('/shared/engine.mjs')
        app.data.plans[partnerKey(app.data.rows.at(-1), app.data)] = { title: 'Mein Name' }
        prepare(app.data)
        render()`,
      )
      const contracts = () =>
        page(withBookings + 'return app.active.map((c) => [c.name, c.rows.length])')
      assert.deepEqual(await contracts(), [['Mein Name', 8]])
      await click('main [data-act=account-old]')
      await click('dialog [data-act=remove-old]')
      await click(saving)
      await until('[role=status]', /^Konto entfernt/)
      assert.deepEqual(await contracts(), [['Mein Name', 3]])
      assert.deepEqual(errors, [])
    })

    await bookingTest('the contract window changes its bookings on save', async () => {
      await open('contracts')
      const result = await page(
        withContracts +
          `
        openRent({ confirmed: true })
        const { id } = contract(rent)
        const own = () => contract(rent).rows.length
        const seen = [[count().split('\\n')[0].split(' ')[0], ...states()]]
        const older = q('[data-act=olderBookings]')
        const label = older.textContent
        drop(1)
        drop(3)
        document.querySelectorAll('[data-pay^="restore-"]')[1].click()
        take('REWE 54,62')
        seen.push([count().split('\\n')[0].split(' ')[0], ...states()])
        older.click()
        const all = [older.hidden, states()[0]]
        const before = own()
        const error = submit()
        const rewe = app.data.rows.find((r) => r.name === 'REWE' && r.amount === -5462)
        const saved = {
          before,
          after: own(),
          rewe: rewe.contractId === id,
          out: app.data.rows.filter((r) => r.contractId === 'none').map((r) => r.name),
        }

        // The booking of the other partner goes back there, not out of every contract.
        openContract(rent)
        document.querySelector('[data-pay="drop-' + app.data.rows.indexOf(rewe) + '"]').click()
        submit()
        return { seen, label, all, error, saved, back: [own(), 'contractId' in rewe] }`,
      )
      assert.deepEqual(result, {
        seen: [
          ['13', { kept: 6 }, {}],
          ['13', { added: 1, kept: 5, removed: 1 }, { candidate: 1 }],
        ],
        label: '7 ältere',
        all: [true, { added: 1, kept: 12, removed: 1 }],
        error: false,
        saved: { before: 13, after: 13, rewe: true, out: ['Lena und Jonas Muster'] },
        back: [12, false],
      })
    })

    await bookingTest('a booking for a later day counts at once', async () => {
      const withLater =
        withContracts +
        `
      const { cents } = await import('/shared/engine.mjs')
      const book = (extra) => {
        const r = booking({ date: day(app.today, 1), ...extra })
        app.data.rows.sort((a, b) => b.date.localeCompare(a.date))
        prepare(app.data)
        render()
        return r
      }
    `
      await open('overview')
      const { start, paid, bought, sameMonth } = await page(
        withLater +
          `
        const panel = (title) =>
          [...document.querySelectorAll('main section')].find((el) => el.innerText.startsWith(title)).innerText
        const state = () => ({
          free: cents(q('.freeValue').innerText),
          latest: panel('Letzte Buchungen').includes('Netflix'),
          due: panel('Anstehende Zahlungen').includes('Netflix'),
        })
        app.data.availableUntil = 'month'
        render()
        const start = state()
        const { name, amount, next } = contract('Netflix')
        book({ name, amount, date: next })
        const paid = state()
        const r = book({ amount: -5000 })
        return { start, paid, bought: state(), sameMonth: r.date.slice(0, 7) === app.today.slice(0, 7) }`,
      )
      assert.deepEqual([start.latest, start.due], [false, true])
      assert.deepEqual(paid, { free: start.free, latest: true, due: false })
      assert.equal(bought.free, start.free - (sameMonth ? 5000 : 0))

      await open('forecast')
      const balances = await page(
        withLater +
          `
        const balances = () => [-1, 0, 1].map((n) => window.graph.find((p) => p.date === day(app.today, n)).balance)
        const before = balances()
        book({ amount: -5000 })
        return balances().map((v, i) => v - before[i])`,
      )
      assert.deepEqual(balances, [5000, 0, 0], 'the balance of today contains it')

      await open('contracts')
      const added = await page(
        withLater +
          `
        book({ name: 'Testfirma', amount: -1500 })
        openContract('Spotify Premium')
        const { id } = contract('Spotify Premium')
        take('Testfirma')
        const error = submit()
        return [error, app.active.find((c) => c.id === id).rows.map((r) => r.name).slice(0, 2)]`,
      )
      assert.deepEqual(added, [false, ['Testfirma', 'Spotify Premium']])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract keeps at least one booking', async () => {
      await open('contracts')
      const errors = await page(
        withContracts +
          `
        const empty = (name) => {
          openContract(name)
          while (q('.contractBookings [data-pay^="drop-"]')) drop(0)
          return [count(), submit()]
        }
        const { id } = contract('Netflix')
        app.data.cycles[id] = 1
        const result = [empty('Spotify Premium'), empty('Netflix')]
        return [...result, app.data.rows.some((r) => r.contractId), app.data.cycles]`,
      )
      const [open1, open2, touched, cycles] = errors
      const error = 'Ein Vertrag braucht mindestens eine Buchung. '
      assert.deepEqual(open1, ['Keine', error + 'Mit „Kein Vertrag“ lehnst du ihn ab.'])
      assert.deepEqual(open2, [
        'Keine',
        error + 'Mit „Vertrag entfernen“ nimmst du ihn aus der Planung.',
      ])
      assert.equal(touched, false, 'a mistake changes nothing')
      assert.equal(Object.keys(cycles).length, 1)
    })

    const next = '.signinForm > .primary'
    await bookingTest('the contract window shows what saving leads to', async () => {
      await open('contracts')
      const { unknown, ...outcomes } = await page(
        withContracts +
          `
        const fresh = structuredClone(app.data)
        const outcome = async (start, act) => {
          app.data = structuredClone(fresh)
          start()
          const first = header()
          act()
          const shown = header()
          const error = submit()
          if (error) return error
          planForm(app.active.find((c) => c.manual))
          return [first, shown, header()]
        }
        const byHand = () => {
          const start = day(app.today, 10)
          setContract(app.data, undefined, {
            name: 'Direktbank', title: '', account: 'main', amount: -25000, start, interval: 1,
          })
          openContract('Direktbank')
        }
        const cancelled = () => {
          openRent({ confirmed: true })
          app.data.plans[contract(rent).id] = { end: day(app.today, 1) }
          openContract(rent)
        }
        const lately = () => {
          openRent()
          contract(rent).rows[0].date = day(app.today, -2)
          openContract(rent)
        }
        // Never the day the rent is due on anyway.
        const other = String(((+day(app.today, -5).slice(8) + 12) % 28) + 1)
        const fixed = () => {
          openRent({ confirmed: true })
          app.data.plans[contract(rent).id] = { dom: +other }
          openContract(rent)
          unknown = q('[name=dom]').options[0].text
        }
        let unknown
        const cases = {
          interval: [openRent, () => set('interval', '3')],
          day: [openRent, () => set('dom', other)],
          automatic: [fixed, () => set('dom', '0')],
          amount: [openRent, () => set('planned', '850')],
          ending: [openRent, () => (press('addEnd'), set('end', day(app.today, 1)))],
          ended: [openRent, () => (press('addEnd'), set('end', day(app.today, -1)))],
          resumed: [cancelled, () => press('clearEnd')],
          less: [openRent, () => drop(0)],
          // The newest booking came later than the others, which moves the day of all.
          late: [lately, () => drop(0)],
          more: [() => (booking({ amount: -100000 }), openRent()), () => take('Testladen')],
          ownAmount: [byHand, () => set('planned', '300')],
          ownStart: [byHand, () => set('start', day(app.today, 20))],
          ownDirection: [byHand, () => set('direction', 'in')],
          ownPartner: [byHand, () => set('partner', 'Musterbank')],
        }
        const results = {}
        for (const [name, run] of Object.entries(cases)) results[name] = await outcome(...run)
        return { ...results, unknown }`,
      )
      assert.equal(unknown, 'Automatisch', 'a fixed day hides the automatic one')
      for (const [name, [first, shown, saved]] of Object.entries(spaced(outcomes))) {
        assert.deepEqual(shown, saved, name)
        assert.notDeepEqual(shown, first, name)
      }
      const shown = (name) => spaced(outcomes)[name][1]
      const [late, usual] = spaced(outcomes).late.map((window) => window[4])
      for (const label of [late, usual]) assert.match(label, /^Automatisch · \d+\.$/)
      assert.notEqual(late, usual)
      assert.equal(shown('amount')[2], '-850,00 €')
      assert.equal(shown('less')[2], '-900,00 €')
      assert.equal(shown('ownAmount')[2], '-300,00 €')
      assert.equal(shown('ownDirection')[2], '+250,00 €')
      // The name of the contract stays, only its own partner changes it.
      const [name, , amount, category] = shown('more')
      assert.deepEqual(
        [name, amount, category],
        ['Lena und Jonas Muster', '-1.000,00 €', 'Sonstiges'],
      )
      assert.equal(shown('ownPartner')[0], 'Musterbank')
      const [next, ending, ended, resumed] = ['day', 'ending', 'ended', 'resumed'].map(
        (name) => shown(name)[1],
      )
      assert.match(next, /^Nächste Zahlung \d+\. /)
      assert.match(resumed, /^Nächste Zahlung \d+\. /)
      assert.match(ending, /^Gekündigt zum \d+\. /)
      assert.match(ended, /^Beendet am \d+\. /)
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract can only be saved after a change', async () => {
      await open('contracts')
      await page(withContracts + 'openRent({ confirmed: true })')
      assert.equal(await text(mainDialog + ' h2'), 'Vertrag')
      for (const selector of [
        '.contractBookings > summary',
        '[data-act=olderBookings]',
        '[data-act=addBooking]',
        '#contractSearch',
      ])
        await click(selector)
      await keys('Testladen\uE007')
      assert.equal(await visible(saving), false, 'looking around changes nothing')

      // The button comes along before anybody types, so the window does not jump.
      await click('[data-act=rename]')
      assert.deepEqual([await visible('[name=title]'), await visible(saving)], [true, true])
      await keys('Wohnung')
      await click('[data-act=addEnd]')
      assert.equal(await visible('[name=end]'), true)
      await click('[data-act=clearEnd]')
      assert.deepEqual(
        [await visible('[name=end]'), await visible('[data-act=addEnd]')],
        [false, true],
      )
      await click(saving)
      await until('[role=status]', /^Vertrag gespeichert/)
      const saved = 'return Object.values(app.data.plans).map(({ title, end }) => [title, end])'
      assert.deepEqual(await page(withContracts + saved), [['Wohnung', '']])

      await page(withContracts + "openContract('Wohnung')")
      assert.equal(await visible(saving), false)
      await click('[name=planned]')
      assert.equal(await visible(saving), true)
      await keys('850')
      await click(saving)
      await until('[role=status]', /^Vertrag gespeichert/)
      const [planned, field] = await page(
        withContracts +
          `
        openContract('Wohnung')
        set('planned', '-12,5')
        return [Object.values(app.data.plans)[0].amount, q('[name=planned]').value]`,
      )
      assert.deepEqual([planned, spaced(field)], [85000, '12,50 €'])
      assert.deepEqual(errors, [])
    })

    await bookingTest(
      'a contract keeps the automatic name unless it gets another one',
      async () => {
        await open('contracts')
        const seen = await page(
          withContracts +
            `
        const raw = 'Spotify Premium'
        const { id } = contract(raw)
        const partner = () =>
          [...document.querySelectorAll('.txBox > .txRow')]
            .map((row) => row.innerText.split('\\n'))
            .find(([label]) => label === 'Empfänger')?.at(-1)
        const names = () => [q('.nameHead strong').innerText, partner() || '', app.data.plans[id]?.title]
        const rename = (name) => {
          press('rename')
          set('title', name)
          submit()
          openContract(app.data.plans[id].title || raw)
          return names()
        }
        openContract(raw)
        const first = names()
        const automatic = q('[name=title]').placeholder
        press('confirmPlan')
        openContract(raw)
        return {
          first, automatic, confirmed: names(), own: rename('Musik für alle'), empty: rename(' '), same: rename('Spotify'),
        }`,
        )
        assert.deepEqual(seen, {
          first: ['Spotify', '', null],
          automatic: 'Spotify',
          confirmed: ['Spotify', '', ''],
          own: ['Musik für alle', 'Spotify Premium', 'Musik für alle'],
          empty: ['Spotify', '', ''],
          same: ['Spotify', '', ''],
        })
      },
    )

    await bookingTest('a contract is found again after looking at a booking', async () => {
      await open('contracts')
      const state = `
      const state = () => {
        const { title, interval, dom } = q('dialog form').elements
        return [
          q('dialog h2').textContent,
          title.checkVisibility() && title.value, interval.value, dom.value,
          ...states(), q('#contractSearch').value, ...header(),
          q('.contractBookings').open, q('dialog form > .primary').checkVisibility(),
        ]
      }`
      const [before, booked, after] = await page(
        withContracts +
          state +
          `
        openRent({ confirmed: true })
        q('.contractBookings').open = true
        press('rename')
        set('title', 'Wohnung')
        set('interval', '3')
        set('dom', '7')
        drop(1)
        take('REWE 54,62')
        const before = state()
        const form = q('dialog form')
        q('[data-pay^="open-"]').click()
        const booked = [q('dialog h2').textContent, q('[data-act=bookingBack]').textContent]
        press('bookingBack')
        return [before, booked, [...state(), q('dialog form') === form]]`,
      )
      assert.deepEqual(booked, ['Buchung', 'Zurück zum Vertrag'])
      assert.deepEqual(after, [...before, true])

      // Saving the booking leads back as well, with everything that was chosen before.
      const wait = `
      const saveBooking = async () => {
        const form = q('dialog form')
        form.requestSubmit()
        while (q('dialog form') === form && q('dialog').open) await new Promise((r) => setTimeout(r, 20))
      }`
      const [returned, kept] = await page(
        withContracts +
          state +
          wait +
          `
        q('[data-pay^="open-"]').click()
        q('[name=memo]').value = 'Für Lena'
        await saveBooking()
        const returned = state()
        submit()
        const { id, rows, interval, dom, name } = contract('Wohnung')
        return [returned, { name, interval, dom, rows: rows.length, memo: rows[0].memo }]`,
      )
      // Only the search is a new one.
      const search = 6
      assert.deepEqual(returned, before.with(search - 1, {}).with(search, ''))
      assert.deepEqual(kept, { name: 'Wohnung', interval: 3, dom: 7, rows: 13, memo: 'Für Lena' })

      const gone = await page(
        withContracts +
          wait +
          `
        openContract('Netflix')
        q('[data-pay^="open-"]').click()
        set('cycle', '0')
        await saveBooking()
        return [q('dialog').open, !!contract('Netflix')]`,
      )
      assert.deepEqual(gone, [false, false])
      assert.deepEqual(errors, [])
    })

    await bookingTest('two steps lead back from the other side to a contract', async () => {
      const titles = await page(
        withContracts +
          `
        openRent({ confirmed: true })
        const r = contract(rent).rows[0]
        booking({ account: 'savings', date: r.date, amount: -r.amount })
        openContract(rent)
        q('[data-pay="open-' + app.data.rows.indexOf(r) + '"]').click()
        q('[name=transfer]').click()
        await new Promise((done) => setTimeout(done))
        press('openPair')
        const back = () => {
          const label = q('[data-act=bookingBack]').innerText
          press('bookingBack')
          return label
        }
        return [back(), q('[name=transfer]').checked, back(), q('dialog h2').innerText]`,
      )
      assert.deepEqual(titles, ['Zurück zur Buchung', true, 'Zurück zum Vertrag', 'Vertrag'])
    })

    await bookingTest('a contract that is not confirmed asks for it first', async () => {
      await open('contracts')
      const question = '.contractAsk'
      const known = () =>
        page(withContracts + "return [contract('Spotify Premium')?.manual, app.data.rows.length]")
      const [, bookings] = await known()
      await page(withContracts + "openContract('Spotify Premium')")
      assert.match(
        await text(question),
        /^Ist das ein Vertrag\?\n+Regelmäßig.* Bekannter Abo-Anbieter\.\n+Kein Vertrag\nBestätigen$/,
      )
      await page(withContracts + "set('interval', '3')")
      assert.equal(await text(saving), 'Speichern und bestätigen')
      assert.equal(await text('[data-act=removePlan]'), null)
      await click('[data-act=confirmPlan]')
      await until('[role=status]', /^Vertrag gespeichert/)
      assert.deepEqual(await known(), [true, bookings])

      await page(withContracts + "openContract('Spotify Premium')")
      assert.equal(await text(question), null)
      assert.equal(await text('[data-act=removePlan]'), 'Vertrag entfernen')
      // The window comes back as it was left, also with something that is not saved yet.
      await click('[data-act=addEnd]')
      await click('[data-act=removePlan]')
      assert.equal(await text(mainDialog + ' h2'), 'Vertrag entfernen?')
      await click('[data-act=contractBack]')
      assert.equal(await text(mainDialog + ' h2'), 'Vertrag')
      assert.equal(await visible('[name=end]'), true)
      assert.deepEqual(await known(), [true, bookings])
      const place = await page(
        withContracts +
          `
        const box = q('dialog')
        box.style.maxHeight = '320px'
        box.scrollTop = box.scrollHeight
        const before = box.scrollTop
        press('removePlan')
        press('contractBack')
        const moved = box.scrollTop - before
        box.style.maxHeight = ''
        return [before > 0, moved]`,
      )
      assert.deepEqual(place, [true, 0])
      await click('[data-act=removePlan]')
      await click(saving)
      await until('[role=status]', /^Vertrag entfernt · Buchungen bleiben erhalten/)
      assert.deepEqual(await known(), [null, bookings])

      await page(withContracts + "openContract('Netflix')")
      await click('[data-act=rejectPlan]')
      await until('[role=status]', /^Kein Vertrag · Buchungen bleiben erhalten/)

      // Payments of an owner are only a suggestion, so nothing is scheduled yet.
      const [own, confirmed] = await page(
        withContracts +
          `
        app.data.ownerNames = ['Alex Beispiel']
        for (let i = 1; i <= 4; i++)
          booking({ name: 'Alex Beispiel', amount: 5000, date: month(day(app.today, 9), -i) })
        openContract('Alex Beispiel')
        const own = [q('.contractAsk p').textContent, header()[1]]
        set('interval', '1')
        return [own, header()[1]]`,
      )
      assert.deepEqual(own, ['Mögliche Zahlung zwischen eigenen Konten.', 'Noch nicht eingeplant'])
      assert.match(confirmed, /^Nächste Zahlung /)
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract entered by hand has the same window', async () => {
      await open('contracts')
      const shown = `
      return [...document.querySelectorAll('form > .txBox .txRow')]
        .filter((row) => row.checkVisibility())
        .map((row) => row.children[0].textContent)`
      const lines = (name) =>
        page(withContracts + 'openContract(' + JSON.stringify(name) + ')' + shown)
      assert.deepEqual(await lines('Spotify Premium'), [
        'Kategorie',
        'Betrag',
        'Turnus',
        'Tag im Monat',
        'Vertragsende',
        'Konto',
        'Buchungen',
      ])
      await click(mainDialog + ' [data-act=close]')
      await click('[data-act=newPlan]')
      assert.deepEqual(await page(shown), [
        'Empfänger',
        'Betrag',
        'Turnus',
        'Erste Zahlung',
        'Vertragsende',
        'Konto',
        'Kategorie',
        'Buchungen',
      ])
      assert.equal(await text('[data-act=removePlan]'), null, 'nothing to delete yet')
      await page(
        withContracts +
          "for (const [name, value] of Object.entries({ partner: 'Direktbank', title: 'Bausparen', planned: '250' })) set(name, value)",
      )
      await click(saving)
      await until('[role=status]', /^Vertrag gespeichert/)
      assert.deepEqual(await lines('Bausparen'), [
        'Kategorie',
        'Betrag',
        'Turnus',
        'Erste Zahlung',
        'Vertragsende',
        'Konto',
        'Empfänger',
        'Richtung',
        'Buchungen',
      ])
      assert.equal(await visible(saving), false)

      const seen = await page(
        withContracts +
          `
        const tries = {}
        const attempt = (values) => {
          for (const [name, value] of Object.entries(values)) set(name, value)
          return submit()
        }
        tries.nobody = attempt({ direction: 'in', partner: ' ' })
        tries.nothing = attempt({ partner: 'Musterbank', planned: '0' })
        tries.never = attempt({ planned: '250', start: '' })
        const label = q('[name=partner]').closest('label').firstChild.textContent
        take('Rückerstattung')
        tries.fine = attempt({ planned: '300', start: day(app.today, 5) })
        const c = contract('Bausparen')
        const { source, amount } = app.data.plans[c.id]
        const rows = c.rows.map((r) => r.name)
        return { tries, label, source, amount, rows, plans: Object.keys(app.data.plans).length }`,
      )
      assert.deepEqual(seen, {
        tries: {
          nobody: 'Bitte den Absender angeben.',
          nothing: 'Bitte einen Betrag größer als null angeben.',
          never: 'Bitte die erste Zahlung angeben.',
          fine: false,
        },
        label: 'Absender',
        source: { name: 'Musterbank', account: 'main', amount: 30000 },
        amount: 30000,
        rows: ['Rückerstattung'],
        plans: 1,
      })

      await page(withContracts + "openContract('Bausparen')")
      await click('[data-act=removePlan]')
      assert.equal(await text(mainDialog + ' h2'), 'Vertrag löschen?')
      await click(saving)
      await until('[role=status]', /^Vertrag gelöscht/)
      const left =
        "return [Object.keys(app.data.plans).length, app.data.rows.some((r) => r.contractId), !!contract('Bausparen')]"
      assert.deepEqual(await page(withContracts + left), [0, false, false])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a new contract says at the top what is still missing', async () => {
      await open('contracts')
      const top = async () => spaced(await page(withContracts + 'return header().slice(0, 4)'))
      await click('[data-act=newPlan]')
      assert.equal(await text(mainDialog + ' h2'), 'Vertrag hinzufügen')
      const empty = ['Neuer Vertrag', 'Empfänger und Betrag fehlen noch', '', 'Automatisch']
      assert.deepEqual(await top(), empty)
      assert.deepEqual(
        [await visible('[data-act=rename] svg'), await visible(saving)],
        [false, true],
      )
      await click(saving)
      assert.equal(await text('dialog [role=alert]'), 'Bitte den Empfänger angeben.')

      // The partner can be typed right away, and the header follows every letter.
      await click(mainDialog + ' [data-act=close]')
      await click('[data-act=newPlan]')
      await keys('Stadtkasse')
      assert.deepEqual(await top(), ['Stadtkasse', 'Betrag fehlt noch', '', 'Sonstiges'])
      await click('[name=planned]')
      await keys('45,')
      await until('.nameHead small', /^Nächste Zahlung \d+\. /)
      assert.equal((await top())[2], '-45,00 €')
      await click('[name=direction][value=in]')

      const seen = await page(
        withContracts +
          `
        const label = () => q('[name=partner]').closest('label').firstChild.textContent
        const after = (act) => (act(), [...header().slice(0, 4), label()])
        const start = day(app.today, 1)
        const income = after(() => {})
        const undated = after(() => set('start', ''))
        const partner = after(() => set('partner', ' '))
        set('planned', '')
        const all = after(() => {})
        set('planned', '45')
        set('partner', 'Stadtkasse')
        setContract(app.data, undefined, { name: 'Stadtkasse', account: 'main', amount: 4500, start, interval: 1, cat: '', title: '' })
        const twin = after(() => set('start', start))
        return { income, undated, partner, all, twin, error: submit() }`,
      )
      const { income, ...rest } = spaced(seen)
      const [name, next, ...others] = income
      assert.deepEqual([name, ...others], ['Stadtkasse', '+45,00 €', 'Einnahmen', 'Absender'])
      assert.match(next, /^Nächste Zahlung /)
      assert.deepEqual(rest, {
        undated: ['Stadtkasse', 'Erste Zahlung fehlt noch', '+45,00 €', 'Einnahmen', 'Absender'],
        partner: [
          'Neuer Vertrag',
          'Absender und Erste Zahlung fehlen noch',
          '+45,00 €',
          'Automatisch',
          'Absender',
        ],
        all: [
          'Neuer Vertrag',
          'Absender, Betrag und Erste Zahlung fehlen noch',
          '',
          'Automatisch',
          'Absender',
        ],
        twin: [
          'Stadtkasse',
          'Dieser Vertrag existiert bereits.',
          '+45,00 €',
          'Einnahmen',
          'Absender',
        ],
        error: 'Dieser Vertrag existiert bereits.',
      })
      assert.deepEqual(errors, [])
    })

    // Bookings that are too irregular for a contract, and some that nobody should be offered.
    const withMusic =
      withContracts +
      `
    const partner = () => q('[name=partner]')
    const type = (value) => {
      partner().value = value
      partner().dispatchEvent(new Event('input', { bubbles: true }))
      return offers()
    }
    const offers = () => [...document.querySelectorAll('[data-partner]')].map((el) => el.innerText)
    const choose = (value) => {
      type(value)
      q('[data-partner]').click()
      const { account, direction, planned, start, interval } = q('dialog form').elements
      return [partner().value, account.value, direction.value, planned.value, start.value, interval.value]
    }
    const newContract = () => q('main [data-act=newPlan]').click()
    const music = 'Musikschule Muster'
    const lessons = () => app.data.rows.filter((r) => r.name === music)
    const addMusic = () => {
      for (const [i, days] of [15, 33, 55].entries())
        booking({ name: music, amount: -4500 - 100 * i, date: day(app.today, -days) })
      booking({ name: 'Musikhaus Muster', account: 'card', amount: -8900, date: day(app.today, -41) })
      booking({ name: 'Musikgarten Muster', amount: -1500, date: day(app.today, -60) })
      booking({ name: 'Haus der Musik', amount: -1200, date: day(app.today, -2) })
      booking({ name: 'Konzertkasse', amount: -2000, date: day(app.today, 3) })
      transferOf('Musikkasse')
      booking({ name: 'PayPal Europe S.a.r.l.', note: 'Ihr Einkauf bei Apple Services', amount: -299 })
      booking({ name: unnamed, amount: -700 })
      prepare(app.data)
      render()
      newContract()
    }
  `
    await bookingTest('a new contract offers partners of earlier bookings', async () => {
      await open('contracts')
      const seen = await page(
        withMusic +
          `
        addMusic()
        const found = Object.fromEntries(
          ['m', 'MU', 'der musik', 'konz', 'musikk', 'spotify', 'bankb', 'apple s', 'paypal'].map((term) => [term, type(term)]),
        )
        // The header does not wait until nobody types.
        type('Musikg')
        const typed = header().slice(0, 2)
        const chosen = ['musiks', 'musikh', 'konz', 'kleina', 'apple s'].map(choose)
        const dates = [-15, -41, 3, -4, 0].map((n) => day(app.today, n))
        return { found, typed, chosen, dates, header: header().slice(0, 4), count: count(), left: offers() }`,
      )
      const names = (term) => seen.found[term].map((entry) => entry.split('\n')[0])
      assert.match(
        spaced(seen.found['MU'][0]),
        /^Musikschule Muster\nZuletzt \d+\. \S+ · Girokonto\n-45,00 €$/,
      )
      // Names that begin with the letters come first, however old their booking is.
      assert.deepEqual(names('MU'), [
        'Musikschule Muster',
        'Musikhaus Muster',
        'Musikgarten Muster',
      ])
      assert.deepEqual(names('der musik'), ['Haus der Musik'])
      // The bank can book for a later day.
      assert.deepEqual(names('konz'), ['Konzertkasse'])
      for (const term of ['m', 'musikk', 'spotify', 'bankb'])
        assert.deepEqual(names(term), [], term)
      assert.deepEqual(names('apple s'), ['Apple Services', 'Apple Store'])
      assert.deepEqual(names('paypal'), ['Apple Services'])
      assert.deepEqual(seen.typed, ['Musikg', 'Betrag fehlt noch'])
      const [lesson, shop, concert, sale, today] = seen.dates
      assert.deepEqual(spaced(seen.chosen), [
        ['Musikschule Muster', 'main', 'out', '45,00 €', lesson, '1'],
        ['Musikhaus Muster', 'card', 'out', '89,00 €', shop, '1'],
        ['Konzertkasse', 'main', 'out', '20,00 €', concert, '1'],
        ['Kleinanzeigen', 'main', 'in', '245,00 €', sale, '1'],
        // The bank only knows the payment service, so its name would not lead to the booking.
        ['Apple Services', 'main', 'out', '2,99 €', today, '1'],
      ])
      const [name, next, amount, kind] = spaced(seen.header)
      assert.deepEqual([name, amount, kind], ['Apple Services', '-2,99 €', 'Digitale Dienste'])
      assert.match(next, /^Nächste Zahlung /)
      assert.match(seen.count, /^Eine\n/)
      assert.deepEqual(seen.left, [])

      // They go with whatever comes next, but only once its click has arrived.
      const list = '.knownPartners'
      await page(withMusic + "type('mu')")
      assert.equal(await visible(list), true)
      await click('[data-act=addEnd]')
      assert.deepEqual([await visible(list), await visible('[name=end]')], [false, true])
      await page(withMusic + "type('mu')")
      await click('[name=partner]')
      assert.equal(await visible(list), true)
      await page(withMusic + "type('mu'); set('planned', '12')")
      assert.equal(await visible(list), false)
      assert.deepEqual(errors, [])
    })

    await bookingTest('a new contract shows its bookings before it is saved', async () => {
      await open('contracts')
      const seen = await page(
        withMusic +
          `
        addMusic()
        // Without an amount the latest bookings are offered first.
        press('addBooking')
        const offered = [...document.querySelectorAll('.contractAdd [data-pay^="take-"]')]
          .map((el) => app.data.rows[el.dataset.pay.split('-')[1]])
        const debits = app.data.rows.filter((r) => r.amount < 0 && !r.transfer)
        const latest = offered.length === 6 && offered.every((r, i) => r === debits[i])
        q('dialog').close()
        newContract()
        choose('musiks')
        const now = () => [count().split('\\n')[0].split(' ')[0], ...states()]
        q('.contractBookings').open = true
        const notes = [...document.querySelectorAll('.contractBookings small')].map((el) => el.innerText)
        const first = now()
        drop(0)
        const less = now()
        // What was taken out only counts for its own partner.
        set('partner', 'Direktbank')
        const other = now()
        set('partner', music)
        const back = now()
        take('REWE 54,62')
        press('rename')
        set('title', 'Geige')
        window.lesson = lessons()[1]
        return { notes, latest, first, less, other, back, more: now() }`,
      )
      const { notes, ...rest } = seen
      // The line of a booking has nothing to add.
      assert.match(notes.join(), /^Zuletzt \d+\. \S+$/)
      assert.deepEqual(rest, {
        latest: true,
        first: ['3', { kept: 3 }, {}],
        less: ['2', { removed: 1, kept: 2 }, {}],
        other: ['Keine', {}, {}],
        back: ['2', { removed: 1, kept: 2 }, {}],
        more: ['3', { added: 1, removed: 1, kept: 2 }, { candidate: 1 }],
      })

      // A booking that is changed on the way leads back to the same contract.
      const saved = await page(
        withMusic +
          `
        const state = () => {
          const { title, partner, planned } = q('dialog form').elements
          return [q('dialog h2').innerText, title.value, partner.value, planned.value, count(), ...states()]
        }
        const before = state()
        q('[data-pay="open-' + app.data.rows.indexOf(window.lesson) + '"]').click()
        const label = q('[data-act=bookingBack]').innerText
        press('bookingBack')
        const looked = state()
        q('[data-pay="open-' + app.data.rows.indexOf(window.lesson) + '"]').click()
        q('[name=memo]').value = 'Probestunde'
        const form = q('dialog form')
        form.requestSubmit()
        while (q('dialog form') === form) await new Promise((r) => setTimeout(r, 20))
        const after = state()
        const error = submit()
        const { rows, name } = contract('Geige')
        return {
          before, label, looked, after, error, name,
          rows: rows.map((r) => [r.name, r.memo || '']),
          out: app.data.rows.filter((r) => r.contractId === 'none').map((r) => [r.name, r.amount]),
        }`,
      )
      assert.equal(saved.label, 'Zurück zum Vertrag')
      assert.deepEqual(saved.looked, saved.before)
      // Only the search for another booking starts anew.
      assert.deepEqual(saved.after, saved.before.with(-1, {}))
      assert.equal(saved.error, false)
      assert.deepEqual(saved.rows, [
        ['REWE', ''],
        ['Musikschule Muster', 'Probestunde'],
        ['Musikschule Muster', ''],
      ])
      assert.deepEqual(saved.out, [['Musikschule Muster', -4500]])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a booking that left a contract can start another one', async () => {
      await open('contracts')
      const seen = await page(
        withMusic +
          `
        openRent({ confirmed: true })
        drop(0)
        submit()
        newContract()
        const now = () => [count().split('\\n')[0], ...states()]
        const amount = choose('lena')[3]
        const taken = now()
        set('partner', 'Direktbank')
        const other = now()
        choose('lena')
        const again = now()
        drop(0)
        const without = now()
        choose('lena')
        submit()
        const rows = app.active.filter((c) => c.name === rent).map((c) => c.rows.map((r) => r.amount))
        rows.sort((a, b) => b.length - a.length)
        return { amount, taken, other, again, without, rows }`,
      )
      const one = ['Eine', { added: 1 }, {}]
      const none = ['Keine', {}, {}]
      assert.deepEqual(spaced(seen), {
        amount: '950,00 €',
        taken: one,
        other: none,
        again: one,
        without: none,
        rows: [Array(12).fill(-90000), [-95000]],
      })
    })

    await bookingTest('a new contract leaves a confirmed one its bookings', async () => {
      await open('contracts')
      const seen = await page(
        withMusic +
          `
        openRent({ confirmed: true })
        q('dialog').close()
        newContract()
        set('partner', rent)
        set('planned', '900')
        set('start', month(day(app.today, -5), 1))
        press('rename')
        set('title', 'Garage')
        const found = count().split('\\n')[0]
        submit()
        const rows = () =>
          ['Garage', rent].map((name) => app.active.find((c) => c.name === name)?.rows.length)
        const both = rows()
        openContract('Garage')
        press('removePlan')
        submit()
        return { found, both, left: rows() }`,
      )
      assert.deepEqual(seen, { found: 'Keine', both: [0, 13], left: [null, 13] })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a new contract only keeps what differs from its partner', async () => {
      await open('contracts')
      const seen = await page(
        withMusic +
          `
        addMusic()
        const plan = () => {
          const [[id, { title, source, cat }]] = Object.entries(app.data.plans)
          delete app.data.plans[id]
          delete app.data.cycles[id]
          return [title, source.name, cat, app.data.rows.some((r) => r.contractId)]
        }
        const create = (act) => {
          render()
          newContract()
          act()
          submit()
          return plan()
        }
        const same = create(() => (choose('musiks'), press('rename')))
        const own = create(() => (choose('musiks'), press('rename'), set('title', 'Geige')))
        const cleared = create(() => {
          choose('musiks')
          press('rename')
          set('title', '')
          window.automatic = q('[name=title]').placeholder
        })
        // The booking of the first partner is none of the second one.
        const moved = create(() => (choose('musiks'), drop(0), set('partner', 'Direktbank')))
        return { same, own, cleared, automatic: window.automatic, moved }`,
      )
      assert.deepEqual(seen, {
        same: ['', 'Musikschule Muster', '', false],
        own: ['Geige', 'Musikschule Muster', '', false],
        cleared: ['', 'Musikschule Muster', '', false],
        automatic: 'Musikschule Muster',
        moved: ['', 'Direktbank', '', false],
      })
    })

    await bookingTest('a new contract fits on a narrow screen and hides amounts', async () => {
      await open('contracts')
      await resize(320, 700)
      const [wide, hidden] = await page(
        withMusic +
          `
        app.hidden = true
        addMusic()
        const tooWide = () => {
          const box = q('dialog')
          return box.scrollWidth > box.clientWidth
        }
        const wide = [tooWide()]
        const offered = type('musik').join()
        wide.push(tooWide())
        choose('musiks')
        const { planned } = q('dialog form').elements
        const hidden = [offered, q('dialog').innerText, planned.value, getComputedStyle(planned).webkitTextSecurity]
        set('partner', 'Förderverein der Musikschule und des Orchesters Musterstadt e.V.')
        set('start', '')
        wide.push(tooWide())
        return [wide, hidden]`,
      )
      // Once it is left, a long name can be read from its beginning.
      const scrolled = () => page("return document.querySelector('[name=partner]').scrollLeft > 0")
      await click('[name=partner]')
      await keys('Chor ')
      const typing = await scrolled()
      await click('[name=planned]')
      const left = await scrolled()
      await resize()
      assert.deepEqual([typing, left], [true, false])
      assert.deepEqual(wide, [false, false, false])
      const [offered, shown, ...amount] = spaced(hidden)
      for (const words of [offered, shown]) {
        assert.match(words, /•••• €/)
        assert.doesNotMatch(words, /45,00|89,00/)
      }
      assert.deepEqual(amount, ['45,00 €', 'disc'])
    })

    await bookingTest('the bookings of a contract show what saving leads to', async () => {
      await open('contracts')
      const seen = await page(
        withContracts +
          `
        // A change elsewhere leaves them as they are.
        const others = {}
        for (const c of [...app.active, ...app.suggestions]) {
          planForm(c)
          set('interval', String(c.interval))
          others[c.name] = Object.keys(states()[0])
        }

        // By its name one booking belongs to the contract, another one was assigned to it.
        const start = day(app.today, 10)
        const id = setContract(app.data, undefined, {
          name: 'Direktbank', title: 'Bausparen', account: 'main', amount: -25000, start, interval: 1,
        })
        booking({ name: 'Direktbank', amount: -25000, date: month(start, -1) })
        booking({ name: 'Testladen', amount: -25000, date: month(start, -2), contractId: id })
        // An older one from a file is out again, but still leads to the contract.
        const older = booking({
          name: 'Testladen', amount: -25000, date: month(start, -3), fileContract: id, contractId: 'none',
        })
        openContract('Bausparen')
        const lines = () =>
          [...document.querySelectorAll('.contractBookings .contractPayment')].map((line) => [
            line.dataset.state, line.querySelector('small')?.textContent,
          ])
        const direction = q('[name=direction]').type
        const before = lines()
        set('partner', 'Musterbank')
        const after = lines()
        const leads = [older.fileContract === id]
        submit()
        leads.push(older.fileContract === contract('Bausparen').id)
        const names = (title) => contract(title).rows.map((r) => r.name)
        const rows = names('Bausparen')
        // With the same partner as its contract now, it would come back on its own.
        openContract('Bausparen')
        set('partner', 'Testladen')
        submit()
        openContract('Bausparen')
        const own = lines()
        drop(0)
        submit()
        const none = names('Bausparen')

        // The bank has two names for this partner. Either booking would come back on its own.
        const name = 'NETFLIX.COM'
        const extra = setContract(app.data, undefined, {
          name, title: 'Kino', account: 'main', amount: -5000, start, interval: 1,
        })
        const kino = ['Netflix International B.V.', name].map((name, i) =>
          booking({ name, amount: -5000, date: month(start, -1 - i), contractId: extra }),
        )
        openContract('Kino')
        drop(0)
        const left = lines()
        submit()
        const out = kino.map((r) => r.contractId === 'none')
        return { others, direction, before, after, leads, rows, own, none, left, kino: names('Kino'), out }`,
      )
      assert.equal(Object.keys(seen.others).length, 8)
      for (const [name, kinds] of Object.entries(seen.others))
        assert.deepEqual(kinds, ['kept'], name)
      assert.equal(seen.direction, 'hidden', 'the bookings tell the direction')
      assert.deepEqual(seen.before, [
        ['kept', null],
        ['kept', 'Testladen'],
      ])
      assert.deepEqual(seen.after, [
        ['removed', 'Wird entfernt'],
        ['kept', 'Testladen'],
      ])
      assert.deepEqual(seen.leads, [true, true], 'the identifier only changes with saving')
      assert.deepEqual(seen.rows, ['Testladen'])
      assert.deepEqual([seen.own, seen.none], [[['kept', null]], []])
      assert.deepEqual(seen.left, [
        ['removed', 'Wird entfernt'],
        ['kept', null],
      ])
      assert.deepEqual([seen.kino, seen.out], [['NETFLIX.COM'], [true, false]])
    })

    await bookingTest('a contract behind PayPal carries the name of its shop', async () => {
      await open('contracts')
      const seen = await page(
        withContracts +
          withPurchases +
          `
        noBookings()
        const last = day(app.today, -5)
        // One of the payments went to another shop at the same price.
        for (let i = 0; i < 6; i++)
          bought(i === 2 ? 'Musterwerk' : 'Testdienst', { amount: -1400, date: month(last, -i) })
        for (let i = 0; i < 6; i++) booking({ name: 'Stadtwerke Muster', amount: -900, date: month(last, -i) })
        for (let i = 0; i < 6; i++) booking({ name: 'Musikschule Muster', amount: -4500, date: month(last, -i) })
        prepare(app.data)
        render()
        const review = q('main [data-act="goto-review"] small').textContent
        bought('Testladen', { amount: -1500, date: day(app.today, -20) })
        bought('Testdienst', { amount: -9900, date: day(app.today, -40) })
        app.data.cycles[service.toLowerCase() + '|-1'] = 1
        prepare(app.data)
        app.contractOrder = 'name'
        render()
        app.contractOrder = 'interval'
        const names = [...document.querySelectorAll('main .contract')].map(title)
        const c = app.active.find((x) => x.amount === -1400)
        const { dayItems } = await import('/ui/chart.mjs')
        const box = document.createElement('div')
        box.innerHTML = dayItems({ events: [c], estimates: [{ name: 'Lebensmittel', amount: -500 }] })
        const days = [...box.querySelectorAll('.dayitem span')].map((el) => el.firstChild.textContent.trim())
        planForm(c)
        const top = [icon(q('.nameHead')), q('.nameHead strong').innerText]
        const details = (list) => [...list.children].map((line) => line.querySelector('small')?.textContent ?? '')
        const [own] = document.querySelectorAll('.contractList')
        const mixed = details(own)
        press('addBooking')
        const offered = details(document.querySelectorAll('.contractList')[1])
        return { names, review, days, top, mixed, offered: offered.slice(0, 2) }`,
      )
      assert.deepEqual(seen, {
        names: ['Musikschule Muster', 'Stadtwerke Muster', 'Testdienst'],
        review: 'Testdienst · Stadtwerke Muster · Musikschule Muster',
        days: ['Testdienst', 'Lebensmittel'],
        top: ['paypal', 'Testdienst'],
        mixed: ['', '', 'Musterwerk', '', '', ''],
        // Purchases at the same shop come first, then the closest amounts.
        offered: ['Testdienst · Girokonto', 'Testladen · Girokonto'],
      })
      // Each shop can become a contract of its own. It keeps the name the bank knows.
      const started = await page(
        withMusic +
          `
        q('dialog').close()
        newContract()
        const found = type('paypal').map((entry) => entry.split('\\n')[0])
        const [name] = choose('testl')
        const other = q('.contractList .contractPayment small')?.textContent
        return [found, name, header()[0], other]`,
      )
      assert.deepEqual(started, [
        ['Testladen', 'Testdienst'],
        'PayPal Europe S.a.r.l. et Cie S.C.A',
        'Testladen',
        null,
      ])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a contract shows no hidden amount', async () => {
      await open('contracts')
      const [shown, veiled] = await page(
        withContracts +
          `
        app.hidden = true
        openRent({ confirmed: true })
        app.data.plans[contract(rent).id] = { amount: 87600 }
        openContract(rent)
        q('.contractBookings').open = true
        press('addBooking')
        const { planned } = q('dialog form').elements
        return [q('dialog').innerText, [planned.value, getComputedStyle(planned).webkitTextSecurity]]`,
      )
      assert.doesNotMatch(shown, /900|950|876/)
      assert.match(shown, /••••\s€/)
      assert.deepEqual(spaced(veiled), ['876,00 €', 'disc'])
    })
  },
)
