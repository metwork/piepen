// Accounts, bank connections and what is known about them.
import assert from 'node:assert/strict'
import { message, saves, saving, spaced, uiTest, withBanks } from './ui-app.mjs'

uiTest(
  'accounts and banks',
  async ({ page, click, keys, open, resize, errors, text, until, visible, bankTest }) => {
    await bankTest(
      'banks that need something stand above the others with their reason',
      async () => {
        await open('accounts')
        await page(
          withBanks +
            `
        bank('Nordbank')
        bank('Musterbank', { failedCount: 1, pausedUntil: Date.now() + 26 * hour }, 30)
        bank('Kartenbank', { consent: 'ending', until: iso(9 * 24) })
        bank('Stadtkasse', { failedCount: 1, nextSync: Date.now() + hour }, 2)
        Object.assign(app.links[3].accounts[0], {
          failed: true,
          failure: { stage: 'balance', status: 408, message: 'The request took too long.' },
        })
        bank('Direktbank', { consent: 'ended' })
        bank('Talerbank')
        bank('Sparbank')
        connect()`,
        )
        assert.match(await text('.bankOverview'), /^4 von 7 Konten aktuell\sZuletzt heute, /)
        const rows = await page(
          "return [...document.querySelectorAll('.bankList > .bankRow')].map((r) => r.innerText.replace(/\\s+/g, ' '))",
        )
        assert.equal(rows.length, 4)
        assert.match(rows[0], /^Musterbank Abruflimit erreicht, weiter ab /)
        assert.match(
          rows[1],
          /^Stadtkasse Die Zeit für die Anfrage ist abgelaufen\. Nächster Versuch (morgen )?gegen \d\d:\d\d\.$/,
        )
        assert.equal(rows[2], 'Direktbank Freigabe beendet Erneuern')
        assert.match(rows[3], /^Kartenbank Freigabe endet am .* Erneuern$/)
        assert.equal(await text('[data-fold=banks] > summary'), '3 weitere Banken\nAlle aktuell')
        assert.equal(await text('[data-fold=banks] .bankRow'), '')
        await click('[data-fold=banks] > summary')
        assert.match(await text('[data-fold=banks] .bankRow'), /^Nordbank\sStand heute, /)
        // The details keep the time of the last data, also after a failed fetch.
        await click('[data-fold=bank-bank3] > summary')
        assert.match(
          await text('[data-fold=bank-bank3] .bankAccountStatus'),
          /Letzter erfolgreicher Abruf · .*Saldo · HTTP 408 · Die Zeit für die Anfrage ist abgelaufen\./s,
        )
        // The button lies on top of the row and must not fold it out.
        await page(
          "window.server.answers.renew = () => ({ error: 'Diese Bank ist nicht mehr verfügbar.', status: 400 })",
        )
        await click('.bankRow > [data-act=renew-bank4]')
        assert.match(
          await text('dialog'),
          /^Freigabe erneuern[\s\S]*Lesezugriff für Direktbank erneut/,
        )
        await click('dialog .primary')
        assert.equal(await text('dialog [role=alert]'), 'Diese Bank ist nicht mehr verfügbar.')
        assert.equal(
          await page("return document.querySelector('[data-fold=bank-bank4]').open"),
          false,
        )
      },
    )

    await bankTest('a bank shows the icon of its country', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
        bank('Raiffeisenbank Musterstadt', { country: 'AT' })
        bank('Raiffeisenbank Musterstadt', { country: 'DE' })
        bank('Testbank', { country: 'AT' })
        connect()`,
      )
      const icons = await page(`
        const icons = []
        for (const row of document.querySelectorAll('.bankRow')) {
          const image = row.querySelector('img')
          await image?.decode()
          icons.push(image ? new URL(image.src).pathname : 'none')
        }
        return icons`)
      assert.deepEqual(icons, ['/banks/raiffeisen.png', '/banks/vr.png', 'none'])
    })

    const accountNames = () => page("return (await import('/ui/state.mjs')).app.data.accountNames")
    await bankTest('an excluded account shows what is known and takes another name', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
        bank('Nordbank')
        bank('Kartenbank', {
          until: '2099-06-14T10:00:00Z',
          accounts: [
            { id: 'bank1', name: 'Kartenbank' },
            {
              id: 'travel', name: 'Alex Beispiel · a1b2',
              diagnostics: [{ at: Date.now() - 72 * hour, status: 422, message: 'Test' }],
            },
          ],
        })
        app.data.excludedBankIds = ['travel']
        connect()
        const about = {
          type: 'CARD', label: 'Kreditkarte', product: 'Visa', holder: 'Alex Beispiel', number: '4711',
        }
        window.asked = []
        window.server.answers.describeAccount = ({ id }) => {
          window.asked.push(id)
          return window.asked.length > 1
            ? { about, iban: '' }
            : { status: 502, error: 'Im Moment nicht.' }
        }` +
          saves,
      )
      const entry = '.inactiveBanks .excludedAccount'
      // One line per fact, for example "Bank: Kartenbank".
      const facts = () =>
        page(
          "return [...document.querySelectorAll('dialog .txFacts .txRow')].map((r) => r.innerText.replace('\\n', ': '))",
        )
      await click('.inactiveBanks > summary')
      assert.equal(await text(entry), 'Alex Beispiel · a1b2\nKartenbank')

      // The bank does not answer at first. What Piepen knows itself stands there anyway.
      await click(entry)
      await until('.accountNote', /^Im Moment nicht\.$/)
      assert.equal(await visible('.accountNote'), true)
      const [name, consent, last, ...others] = await facts()
      assert.deepEqual(
        [name, consent, others],
        ['Bank: Kartenbank', 'Freigabe: Bis 14.06.2099', []],
      )
      assert.match(last, /^Letzter Abruf: \d+\. \S+( \d{4})?, \d\d:\d\d\nHTTP 422 · Test$/)
      await click('dialog [data-act=close]')

      // The second time it does. After that nothing is asked again.
      await click(entry)
      const known = [
        'Bank: Kartenbank',
        'Kontoart: Kartenkonto',
        'Bezeichnung: Kreditkarte',
        'Produkt: Visa',
        'Kartennummer: Endet auf 4711',
        'Inhaber: Alex Beispiel',
        'Freigabe: Bis 14.06.2099',
        last,
      ]
      assert.deepEqual(await facts(), known)
      assert.deepEqual([await visible('.accountNote'), await visible(saving)], [false, false])
      await page('document.querySelector("dialog").close()')
      assert.equal(await text(entry), 'Alex Beispiel · a1b2\nKartenbank · Kartenkonto')
      await click(entry)
      assert.deepEqual(await facts(), known)
      assert.deepEqual(await page('return window.asked'), ['travel', 'travel'])

      await click('dialog [data-act=rename]')
      await keys('Reisekarte')
      await click(saving)
      await until('[role=status]', /^Name gespeichert/)
      assert.deepEqual(await accountNames(), { travel: 'Reisekarte' })
      assert.equal(await text(entry), 'Reisekarte\nKartenbank · Kartenkonto', 'still unfolded')

      // Left empty it is called what the bank calls it.
      await click(entry)
      assert.equal(await text('.nameHead strong'), 'Reisekarte')
      await click('dialog [data-act=rename]')
      await keys('\ue003')
      await click(saving)
      await until(entry, /^Alex Beispiel · a1b2\nKartenbank · Kartenkonto$/)
      assert.deepEqual(await accountNames(), {})

      // A name that was typed but not saved is not lost when the account comes back.
      await click(entry)
      await click('dialog [data-act=rename]')
      await keys('Urlaub')
      await click('dialog [data-act=reactivate]')
      await until('[role=status]', /^Konto aktiviert\. Beim nächsten Bankabruf/)
      assert.deepEqual(await page('return window.server.state.excludedBankIds'), [])
      assert.deepEqual(await accountNames(), { travel: 'Urlaub' })
      assert.equal(await visible('.inactiveBanks'), false)
      await click('[data-fold=bank-bank1] > summary')
      assert.match(
        await text('[data-fold=bank-bank1]'),
        /Konto Kartenbank\n[^]*\nUrlaub\nNoch kein erfolgreicher Abruf/,
      )
      assert.deepEqual(errors, [])
    })

    await bankTest('a late answer about an account does not draw the page again', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
        bank('Nordbank', {
          until: '2099-06-14T10:00:00Z',
          accounts: [{ id: 'bank0', name: 'Nordbank' }, { id: 'joint', name: 'Testkonto' }],
        })
        app.data.excludedBankIds = ['joint']
        connect()
        window.asked = 0
        window.server.answers.describeAccount = () => {
          window.asked++
          return new Promise((answer) => (window.answer = answer))
        }`,
      )
      await click('.inactiveBanks > summary')
      await click('[data-act=excluded-joint]')
      await click('dialog [data-act=close]')
      const undisturbed = await page(`
      const list = document.querySelector('.inactiveBanks')
      window.answer({ about: { label: 'Haushalt', product: 'Haushalt' }, iban: '' })
      await new Promise((r) => setTimeout(r, 50))
      return list.isConnected`)
      assert.equal(undisturbed, true)
      // The answer is known now. The product is the same as the label, and there is no number.
      await click('[data-act=excluded-joint]')
      assert.equal(
        await text('dialog .txFacts'),
        'Bank\nNordbank\nBezeichnung\nHaushalt\nIBAN\nNennt die Bank nicht\nFreigabe\nBis 14.06.2099',
      )
      assert.equal(await page('return window.asked'), 1)
    })

    await bankTest('a removed account stands in the list under the name it had', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
        bank('Nordbank'); bank('Musterbank')
        app.data.accounts.at(-1).name = 'Musterbank'
        connect()` +
          saves,
      )
      for (const id of ['bank0', 'bank1']) {
        await click('main [data-act=account-' + id + ']')
        await click('dialog [data-act=remove-' + id + ']')
        await click(saving)
        await until('[role=status]', /^Konto entfernt/)
        await page("document.querySelector('[role=status]').textContent = ''")
      }
      // Only a name that differs from the one of the bank is kept.
      assert.deepEqual(await accountNames(), { bank0: 'Konto Nordbank' })
      await click('.inactiveBanks > summary')
      assert.equal(
        await text('.inactiveBanks'),
        'Ausgeschlossene Konten (2)\nKonto Nordbank\nNordbank\nMusterbank\nMusterbank',
      )
    })

    await bankTest(
      'bank details separate diagnostics and allow excluding only missing accounts',
      async () => {
        await open('accounts')
        const result = await page(`
      const { app } = await import('/ui/state.mjs')
      const { render } = await import('/ui/render.mjs')
      const error={stage:'transactions',mode:'regular',durationMs:1250,page:2,status:422,code:'PSU_HEADER_INVALID',at:Date.now(),message:'Test'}
      app.links=[{name:'Testbank',id:'bank',until:'2099-12-31',failedCount:1,nextSync:Date.now()+3600000,
        accounts:[app.data.accounts[0],{id:'missing',name:'Zweitkonto',failed:true,retryStages:['transactions'],retryDue:Date.now()+900000,failure:error,diagnostics:[error]}]}]
      render()
      return document.querySelectorAll('[data-act^="excludeBank-"]').length`)
        assert.equal(result, 1)
        await click('.bankSchedule > summary')
        await click('.bankDiagnostics summary')
        assert.match(
          await page("return document.querySelector('.bankDiagnostics ol').innerText"),
          /1,25 s[\s\S]*Buchungen \(Seite 2\)/,
        )
        assert.match(
          await page("return document.querySelector('.bankSchedule').innerText"),
          /Automatischer Neuversuch .*Buchungen/,
        )
        assert.match(
          await page("return document.querySelector('.bankSchedule').innerText"),
          /Zweitkonto[^]*Nächster Abruf · .*\nFreigabe bis .*\s+Freigabe erneuern\s+Verbindung trennen\s+Diagnoseprotokoll[^]*PSU_HEADER_INVALID$/,
          'the log comes last',
        )
        assert.equal(
          await page(
            "return document.querySelector('.bankDiagnostics ol').innerText.includes('PSU_HEADER_INVALID')",
          ),
          true,
        )
        assert.equal(
          await page("return document.querySelector('[data-act=excludeBank-missing]').innerText"),
          'Vom Abruf ausschließen',
        )
      },
    )

    await bankTest(
      'partial accounts show separate dates and no invented zero balance',
      async () => {
        await open('accounts')
        const result = await page(`
      const { app }=await import('/ui/state.mjs')
      const { render }=await import('/ui/render.mjs')
      const a=app.data.accounts[0]
      Object.assign(a,{bank:true,updated:'2026-03-01T10:00:00',balanceAt:null,transactionsAt:'2026-03-01T10:00:00',partial:'balance',balance:0})
      app.links=[{name:'Testbank',id:'partial',until:'2099-12-31',failedCount:1,accounts:[a]}]
      render()
      return document.querySelector('.accountEntry').innerText`)
        assert.match(result, /Teilweise synchronisiert/)
        assert.doesNotMatch(result, /0,00/)
        await click('.bankSchedule > summary')
        assert.match(
          await page("return document.querySelector('.bankAccountStatus').innerText"),
          /Saldo · noch nicht abgerufen.*Buchungen · 01.03./s,
        )
      },
    )

    await bankTest('the window of an account is saved after a change', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
        bank('Nordbank')
        bank('Musterbank')
        const [first, second] = app.data.accounts.filter((a) => a.bank)
        first.pending = [
          { name: 'Testladen', amount: -2375, date: app.today, note: '' },
          { name: 'Testfirma', amount: -4810, date: app.today, note: '' },
        ]
        first.balanceType = 'ITBD'
        Object.assign(second, { balanceAt: iso(-30), partial: 'balance' })
        connect()` +
          saves,
      )
      const line = '[data-act=account-bank0]'
      const facts = () =>
        page(`
        return [...document.querySelectorAll('dialog .txBox div.txRow')].map((row) =>
          row.innerText.replace(/\\s+/g, ' '))`)
      const pending = '2 Umsätze · -71,85 €'
      assert.equal(spaced(await text(line)), 'Konto Nordbank\n2 vorgemerkte Umsätze\n1,00 €')
      await click(line)
      assert.match(await text('dialog .txSummary'), /Konto Nordbank\s+Nordbank · Stand heute, /)
      assert.deepEqual(spaced(await facts()), [
        'Vorgemerkt ' + pending + ' Im Kontostand noch nicht abgezogen',
      ])
      assert.equal(await visible(saving), false)

      // Not every bank says whether its balance contains the reservations.
      for (const [type, amount, expected] of [
        ['ITAV', -2375, pending + ' Im Kontostand schon abgezogen'],
        ['OTHR', -2375, pending],
        ['CLBD', 9810, '2 Umsätze · +50,00 € Im Kontostand noch nicht enthalten'],
      ]) {
        await page(`
        const { app } = await import('/ui/state.mjs')
        const a = app.data.accounts.find((a) => a.id === 'bank0')
        a.balanceType = '${type}'
        a.pending[0].amount = ${amount}
        document.querySelector('dialog').close()`)
        await click(line)
        assert.deepEqual(spaced(await facts()), ['Vorgemerkt ' + expected])
      }

      await click('dialog [data-act=rename]')
      await keys('Haushalt')
      await click(saving)
      await until(message, /^Konto gespeichert/)
      assert.match(await text(line), /^Haushalt\s/)
      // Left empty it is called what the bank calls it.
      await click(line)
      await click('dialog [data-act=rename]')
      await keys('\ue003')
      await page(`
      const kind = document.querySelector('dialog [name=kind]')
      kind.value = 'Sparkonto'
      kind.dispatchEvent(new Event('change', { bubbles: true }))`)
      await click(saving)
      await until('.accountBlock:last-child', /^Sparkonten \(2\)[^]*\nNordbank\s/)

      // Only a fetch that was cut short gives balance and bookings a time of their own.
      await click('[data-act=account-bank1]')
      const [held, bookings] = await facts()
      assert.equal(held, 'Vorgemerkt Keine Umsätze')
      assert.match(
        bookings,
        /^Buchungen Stand heute, \d\d:\d\d$|^Buchungen Stand gestern, \d\d:\d\d$/,
      )
      await click('dialog [data-act=close]')

      // One window sorts all accounts, group by group.
      const order = () =>
        page(
          "return [...document.querySelectorAll('.accountEntry .acct > span:nth-child(2)')].map((el) => el.firstChild.textContent)",
        )
      const before = await order()
      await click('[data-act=sortAccounts]')
      await page(`
      const [first] = document.querySelectorAll('#accountOrder select')
      first.selectedIndex = 1
      first.dispatchEvent(new Event('change', { bubbles: true }))`)
      await click(saving)
      await until(message, /^Reihenfolge gespeichert/)
      assert.deepEqual(await order(), [before[1], before[0], ...before.slice(2)])
      assert.deepEqual(errors, [])
    })

    await bankTest('an account shows its number and copies it without gaps', async () => {
      await open('accounts')
      await page(
        withBanks +
          `
        bank('Nordbank')
        bank('Kartenbank', {
          accounts: [
            { id: 'bank1', name: 'Kartenbank' },
            { id: 'joint', name: 'Testkonto', about: { label: 'Haushalt', iban: '4712' } },
          ],
        })
        app.data.accounts.find((a) => a.id === 'bank0').iban = 'DE00123456780000004711'
        app.data.excludedBankIds = ['joint']
        connect()
        const { about } = app.links[1].accounts[1]
        window.asked = 0
        window.server.answers.describeAccount = () =>
          window.asked++
            ? { about, iban: 'DE00123456780000004712' }
            : { status: 502, error: 'Im Moment nicht.' }
        navigator.clipboard.writeText = async (text) => { window.copied = text }`,
      )
      const number = 'dialog .txNumber'
      const copy = async () => {
        await click(number + ' button')
        await until('dialog .settingsFeedback', /^Kopiert$/)
        return page('return window.copied')
      }
      const close = () => page("document.querySelector('dialog').close()")
      await click('[data-act=account-bank0]')
      assert.equal(await text(number), 'DE00 1234 5678 0000 0047 11')
      assert.equal(await copy(), 'DE00123456780000004711')
      assert.equal(await visible(saving), false, 'copying is no change')
      await close()
      await click('[data-act=account-bank1]')
      assert.equal(await visible(number), false, 'the bank told no number')
      await close()

      // For an excluded account the bank is asked. Without an answer all stays as it was.
      const facts = 'dialog .txFacts'
      await click('.inactiveBanks > summary')
      await click('[data-act=excluded-joint]')
      await page('await new Promise((r) => setTimeout(r, 50))')
      assert.match(await text(facts), /\nIBAN\nEndet auf 4712\n/)
      assert.equal(await visible('.accountNote'), false)
      await close()
      for (let i = 0; i < 2; i++) {
        await click('[data-act=excluded-joint]')
        await until(number, /^DE00 1234 5678 0000 0047 12$/)
        assert.equal(await copy(), 'DE00123456780000004712')
        await close()
      }
      assert.equal(await page('return window.asked'), 2)

      // The longest number there is still fits on the smallest phone.
      try {
        await resize(320, 700)
        await page(`
        const { app } = await import('/ui/state.mjs')
        app.data.accounts.find((a) => a.id === 'bank0').iban = 'MT00' + 'W'.repeat(30)`)
        await click('[data-act=account-bank0]')
        const space = await page(`
        const dialog = document.querySelector('dialog')
        const button = dialog.querySelector('.txNumber button').getBoundingClientRect()
        return [dialog.scrollWidth - dialog.clientWidth, button.width, button.height]`)
        assert.deepEqual(space, [0, 40, 40])
      } finally {
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    await bankTest('a closed account leaves the sums and keeps its bookings', async () => {
      // In the demo no bank is asked, so the switch does not speak of it.
      await open('accounts')
      await click('[data-act=account-card]')
      assert.equal(
        await text('dialog .txToggle'),
        'Konto als geschlossen markieren\nEs zählt dann nicht mehr zum Gesamtsaldo. Die Buchungen bleiben erhalten.',
      )
      await page(
        withBanks +
          `
        const { day, prepare, setContract } = await import('/shared/engine.mjs')
        document.querySelector('dialog').close()
        app.data.accounts = []
        app.data.rows = []
        bank('Nordbank')
        bank('Musterbank', { failedCount: 1, nextSync: Date.now() + hour })
        bank('Kartenbank')
        const message = 'The bank cannot find this account.'
        const failure = { stage: 'balance', status: 404, code: 'ACCOUNT_DOES_NOT_EXIST', message }
        Object.assign(app.links[1].accounts[0], { failed: true, failure })
        const book = (account, days) =>
          app.data.rows.push({ account, date: day(app.today, -days), name: 'Testladen', note: '', amount: -1000 })
        book('bank0', 5); book('bank1', 40); book('bank1', 75)
        setContract(prepare(app.data), undefined, {
          name: 'Vermieter Muster', account: 'bank1', amount: -60000, start: day(app.today, 9), interval: 1,
        })
        connect()
        // What the server says about the connection follows from the saved state.
        const links = JSON.stringify(app.links)
        window.server.answers.save = ({ state }) => {
          const { server } = window
          Object.assign(server, { state, links: JSON.parse(links) })
          if (state.accounts.find((a) => a.id === 'bank1').closed) {
            server.links[1].failedCount = 0
            server.links[1].accounts = [{ id: 'bank1', name: 'Musterbank', failed: false }]
          }
          return { version: ++server.version }
        }`,
      )
      const blocks = async () =>
        spaced(
          await page(
            "return [...document.querySelectorAll('.accountBlock')].map((b) => b.innerText.replace(/\\n+/g, ' | '))",
          ),
        )
      const lastMonth = (days) =>
        page(`
        const { day } = await import('/shared/engine.mjs')
        const { app } = await import('/ui/state.mjs')
        return new Date(day(app.today, -${days})).toLocaleDateString('de-DE', {
          month: 'long', year: 'numeric', timeZone: 'UTC',
        })`)
      const opened = [
        'Tägliche Konten (3) | Konto Nordbank | 1,00 € | Konto Musterbank | 1,00 € | Konto Kartenbank | 1,00 €',
      ]
      const closed = [
        'Tägliche Konten (2) | Konto Nordbank | 1,00 € | Konto Kartenbank | 1,00 €',
        'Geschlossen (1) | Konto Musterbank | 2 Buchungen bis ' + (await lastMonth(40)),
      ]
      assert.deepEqual(await blocks(), opened)
      assert.match(await text('.bankOverview'), /^2 von 3 Konten aktuell/)

      // Where the bank does not know the account, it can be marked right away.
      await click('[data-fold=bank-bank1] > summary')
      await click('.bankAccountStatus [data-act=closeAccount-bank1]')
      await until(message, /^Konto als geschlossen markiert/)
      await until('.bankOverview', /^Alle Konten aktuell/)
      assert.deepEqual(await blocks(), closed)
      assert.equal(spaced(await text('.balanceHeader strong')), '2,00 €')
      assert.equal(await visible('.retryBank'), false)

      // The switch in its window takes it back, and marks it as well.
      const flip = async () => {
        await click('[data-act=account-bank1]')
        assert.equal(await visible(saving), false)
        await click('dialog .txToggle input')
        await click(saving)
      }
      await flip()
      await until(message, /^Konto wieder geöffnet/)
      await until('.bankOverview', /^2 von 3 Konten aktuell/)
      assert.deepEqual(await blocks(), opened)
      await flip()
      await until(message, /^Konto als geschlossen markiert/)
      assert.deepEqual(await blocks(), closed)
      await click('[data-act=account-bank1]')
      assert.match(await text('dialog .txToggle'), /\nPiepen ruft es dann nicht mehr ab und zählt/)
      await click('dialog [data-act=close]')
      assert.equal(
        await page("return window.server.state.accounts.find((a) => a.id === 'bank1').balance"),
        100,
      )
      // Other changes in the window do not touch the mark.
      await click('[data-act=account-bank1]')
      await click('dialog [data-act=rename]')
      await keys('Altes Konto')
      await click(saving)
      await until(message, /^Konto gespeichert/)
      assert.match((await blocks())[1], /^Geschlossen \(1\) \| Altes Konto \| 2 Buchungen/)

      // Sorting offers the open ones and leaves the closed one in its place.
      await click('[data-act=sortAccounts]')
      assert.equal(await page("return document.querySelectorAll('.orderRow').length"), 2)
      await page(`
      const [first] = document.querySelectorAll('#accountOrder select')
      first.selectedIndex = 1
      first.dispatchEvent(new Event('change', { bubbles: true }))`)
      await click(saving)
      await until(message, /^Reihenfolge gespeichert/)
      assert.deepEqual(
        await page('return window.server.state.accounts.map((a) => [a.id, !!a.closed])'),
        [
          ['bank2', false],
          ['bank0', false],
          ['bank1', true],
        ],
      )

      // Its bookings are still there. Everything about money of today leaves it out.
      const offered = (id) =>
        page("return [...document.querySelector('#" + id + "').options].map((o) => o.text)")
      await open('overview')
      assert.doesNotMatch(await text('main'), /Altes Konto/)
      await open('transactions')
      assert.deepEqual((await offered('accountFilter')).slice(3), [
        'Konto Kartenbank',
        'Konto Nordbank',
        'Altes Konto (geschlossen)',
      ])
      await page(`
      const filter = document.querySelector('#accountFilter')
      filter.value = 'bank1'
      filter.dispatchEvent(new Event('change', { bubbles: true }))`)
      await until('#results', /Testladen[^]*Testladen/)
      await open('forecast')
      assert.deepEqual(await offered('scope'), [
        'Alle Konten',
        'Konto Kartenbank',
        'Konto Nordbank',
      ])
      // A contract that was planned for it keeps it. A new one cannot take it.
      await open('contracts')
      await click('[data-act=newPlan]')
      assert.deepEqual(await offered('account'), ['Konto Kartenbank', 'Konto Nordbank'])
      // Not even with a partner that was last paid from it.
      await page(`
      const { app } = await import('/ui/state.mjs')
      const { day } = await import('/shared/engine.mjs')
      const old = { account: 'bank1', date: day(app.today, -41), name: 'Musikschule Muster', amount: -4500 }
      app.data.rows.push({ ...old, note: '' })`)
      await click('dialog [name=partner]')
      await keys('musiksch')
      await click('.knownPartners button')
      assert.deepEqual(
        await page(
          "return ['partner', 'account'].map((n) => document.querySelector('dialog [name=' + n + ']').value)",
        ),
        ['Musikschule Muster', 'bank2'],
      )
      await click('dialog [data-act=close]')
      await click('main [data-act^=plan-]')
      assert.deepEqual(await offered('account'), [
        'Konto Kartenbank',
        'Konto Nordbank',
        'Altes Konto (geschlossen)',
      ])
      assert.equal(await page("return document.querySelector('#account').value"), 'bank1')
      assert.deepEqual(errors, [])
    })
  },
)
