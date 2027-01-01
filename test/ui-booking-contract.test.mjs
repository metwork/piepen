// Creating a contract in the booking window, starting with a payment outside all contracts.
import assert from 'node:assert/strict'
import { mainDialog, saving, uiTest, windowMessage, withBookings } from './ui-app.mjs'

uiTest(
  'choosing a contract from a booking',
  async ({ bookingTest, page, chosen, click, visible, until, errors, resize, typed, keys }) => {
    const bookingPage = (script) => page(withBookings + script)
    const assign = async (value) => {
      await click('.txAssignment')
      await click('[data-assignment="' + value + '"]')
    }
    const cycle = '[name=cycle]'
    const create = async () => {
      await click('.txContractBox summary')
      await assign('new')
    }

    await bookingTest('search on a phone only offers contracts that fit this booking', async () => {
      try {
        await resize(320, 620)
        const id = await bookingPage(`
          const add = (account, amount, title) => setContract(app.data, null, {
            account, amount, name: title, title, start: day(app.today, 6), interval: 3, cat: '',
          })
          add('savings', -4200, 'Testverein Zweitkonto')
          add('main', 4200, 'Testverein Einnahmen')
          const id = add('main', -123456, 'Testverein für Sport & gemeinschaftliche Freizeitgestaltung')
          show(booking({ contractId: 'none' }))
          return id`)
        await click('.txContractBox summary')
        await click('.txAssignment')
        const current = () =>
          bookingPage("return q('.contractPicker [aria-current]').dataset.assignment")
        assert.equal(await current(), 'none')
        await click('.contractPicker .gear')
        assert.equal(await visible(saving), false)
        await click('.txAssignment')
        await typed('.contractSearch input', 'Kein Treffer')
        assert.equal(await visible('.contractChoices p'), true)
        await typed('.contractSearch input', 'TESTVEREIN')
        const result = await bookingPage(`
          const list = q('.contractChoices')
          const rows = [...list.querySelectorAll('button')].filter((el) => el.checkVisibility())
          return [list.scrollWidth <= list.clientWidth, rows.map((el) => el.dataset.assignment),
            rows[0].querySelector('small').innerText, rows[0].querySelector('b').innerText]`)
        assert.deepEqual(result.slice(0, 2), [true, [id]])
        assert.match(result[2], /^Vierteljährlich · /)
        assert.match(result[3], /^-1\.234,56\s€$/)
        await keys('\uE007')
        assert.equal(await visible('.contractPicker'), false)
        assert.equal(await visible(saving), true)
        assert.equal(await visible(cycle), false)
        assert.equal(
          await bookingPage("return q('.txContractBox summary span:nth-child(2)').innerText"),
          'Vierteljährlich',
        )
        await click('.txAssignment')
        assert.equal(await current(), id)
        await keys('\uE00C')
        assert.equal(await visible('.contractPicker'), false)
        await click(saving)
        assert.equal(
          await bookingPage("return app.data.rows.find((r) => r.name === 'Testladen').contractId"),
          id,
        )
      } finally {
        await resize()
      }
    })

    await bookingTest(
      'a payment previously left out starts a yearly contract in one save',
      async () => {
        await bookingPage(`
        show(booking({ name: 'Testverein', amount: -6000, date: month(app.today, -6, 15),
          cat: 'Mitgliedschaft', contractId: 'none' }))`)
        await create()
        const choices = await bookingPage(`
        const cycle = q('#cycle')
        return [q('.txAssignment').innerText, cycle.validity.valueMissing,
          [...cycle.options].map((o) => o.value)]`)
        assert.deepEqual(choices, ['Neuen Vertrag erstellen', true, ['', '1', '2', '3', '6', '12']])
        await click(saving)
        assert.equal(await visible(mainDialog), true)
        await chosen(cycle, '12')
        await click(saving)
        assert.equal(await visible(mainDialog), false)
        const saved = await bookingPage(`
        const r = app.data.rows.find((x) => x.name === 'Testverein')
        show(r)
        q('.txAssignment').click()
        const c = app.active.find((x) => x.rows.includes(r))
        return [c.name, c.amount, c.account, c.cat, c.interval, c.next === month(r.date, 12),
          r.contractId || '', q('#cycle').value, !!q('[data-assignment=new]')]`)
        assert.deepEqual(saved, [
          'Testverein',
          -6000,
          'main',
          'Mitgliedschaft',
          12,
          true,
          '',
          '12',
          false,
        ])
      },
    )

    await bookingTest('returning to automatic discards the new interval', async () => {
      await bookingPage('show(booking())')
      await create()
      await chosen(cycle, '3')
      await assign('')
      const restored = await bookingPage(`
        return [q('#cycle').required, q('#cycle').value, !!q('#cycle option[value="0"]')]`)
      assert.deepEqual(restored, [false, '', true])
      await click(saving)
      assert.equal(
        await bookingPage("return app.active.some((c) => c.name === 'Testladen')"),
        false,
      )
    })

    await bookingTest('a category waits for save and a transfer cancels creation', async () => {
      await bookingPage('show(booking())')
      await create()
      await chosen(cycle, '1')
      await chosen('#cat', 'Mitgliedschaft')
      assert.equal(await visible(saving), true)
      assert.equal(
        await bookingPage("return app.active.some((c) => c.name === 'Testladen')"),
        false,
      )
      await click('.txMore summary')
      await click('[name=transfer]')
      await until(windowMessage, /^Buchung gespeichert/)
      const saved = await bookingPage(`
        const r = app.data.rows.find((x) => x.name === 'Testladen')
        return [r.transfer, r.contractId || '', q('#cycle').required, app.data.cycles['testladen|-1'] || 0]`)
      assert.deepEqual(saved, [true, '', false, 0])
    })

    await bookingTest(
      'a new contract leaves another one with the same partner in place',
      async () => {
        await bookingPage(`
        for (let i = 1; i <= 6; i++) booking({ date: month(app.today, -i, 3) })
        app.data.cycles['testladen|-1'] = 1
        show(booking({ amount: -4900, date: month(app.today, -1, 21) }))`)
        await create()
        await chosen(cycle, '6')
        await click(saving)
        const contracts = await bookingPage(`
        return app.active.filter((c) => c.name === 'Testladen').sort((a,b) => a.interval - b.interval)
          .map((c) => [c.amount, c.interval, c.rows.length])`)
        assert.deepEqual(contracts, [
          [-1000, 1, 6],
          [-4900, 6, 1],
        ])
      },
    )
    assert.deepEqual(errors, [])
  },
)
