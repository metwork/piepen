// Merchants, the shops behind payment services and the list of categories.
import assert from 'node:assert/strict'
import { sleep } from './firefox.mjs'
import { mainDialog, saves, saving, uiTest, withBanks, withPayPal } from './ui-app.mjs'

uiTest(
  'merchants and the list of categories',
  async ({
    t,
    page,
    click,
    keys,
    open,
    resize,
    errors,
    text,
    until,
    visible,
    typed,
    chosen,
    bankTest,
    bookingTest,
    chooseFile,
    chooseCategory,
    walk,
  }) => {
    await bookingTest('the shop behind PayPal stands for the payment service', async () => {
      const seen = await page(
        withPayPal +
          `
        addPurchases()
        const all = listed()
        show(app.data.rows[0])
        const opened = [icon(q('.txSummary')), q('.txSummary strong').innerText, ...facts()]
        q('dialog').close()
        app.query = 'paypal europe'
        render()
        const found = listed().length
        app.query = ''
        // A merchant of the user goes by its letters, like the ones without an icon.
        changeShop(app.data, null, 'Buchladen Muster', 'Geschenke', ['Musterwerk'])
        render()
        const known = listed()[3]
        removeShop(app.data, '@buchladen muster')
        return { all, opened, found, known }`,
      )
      const refund = ['Testladen', 'paypal']
      assert.deepEqual(seen, {
        all: [
          ['Testladen', 'paypal'],
          ['Testladen', 'paypal'],
          ['Testladen', 'T'],
          ['Musterwerk', 'paypal'],
          ...Array(3).fill(['PayPal', 'paypal']),
          ['Netflix', 'netflix'],
          refund,
        ],
        opened: [
          'paypal',
          'Testladen',
          'Von: Girokonto',
          'An: PayPal Europe S.a.r.l. et Cie S.C.A',
          'Zweck: Testladen, Ihr Einkauf bei Testladen',
        ],
        found: 7,
        known: ['Buchladen Muster', 'BM'],
      })
      // What somebody bought there directly belongs to the same shop.
      for (const [n, title] of [
        [0, 'Testladen · 4'],
        [4, 'PayPal · 3'],
      ]) {
        await page(withPayPal + 'show(app.data.rows[' + n + '])')
        assert.match(await text('.merchantTrend'), new RegExp('Alle ' + title.slice(-1) + ' Buch'))
        await click('[data-act=merchantHistory]')
        assert.equal(await text('.expenseFilter'), title + '\nFilter zurücksetzen')
        const names = await page(withPayPal + 'return listed().map(([name]) => name)')
        assert.deepEqual(names, Array(+title.slice(-1)).fill(title.slice(0, -4)))
      }

      const year = await page(
        withPayPal +
          `
        noBookings()
        bought('Testladen', { amount: -2000 })
        bought('Musterwerk', { amount: -3000 })
        bought('')
        prepare(app.data)
        const { yearPage } = await import('/ui/insights.mjs')
        const box = document.createElement('div')
        box.innerHTML = yearPage()
        const lines = box.querySelectorAll('section:last-of-type .compareRow span')
        return [...lines].map((el) => el.firstChild.textContent)`,
      )
      assert.deepEqual(year, ['Musterwerk', 'Testladen', 'PayPal'])
      assert.deepEqual(errors, [])
    })

    await bookingTest('a card payment stands for the shop as well', async () => {
      const seen = await page(
        withPayPal +
          `
        noBookings()
        const time = 'DE 15.03.2026 um 12:30:45 Uhr 12345678/123456/ECTL'
        const card = (name, shop) =>
          booking({ name, note: shop && shop + '/Musterweg 1/Musterstadt/' + time })
        card('Adyen N.V.', 'CAFE MUSTER')
        card('SG VR Payment GmbH', 'Testladen')
        card('SG VR Payment GmbH', '')
        prepare(app.data)
        render()
        const all = listed()
        show(app.data.rows[2])
        const { cat } = q('dialog form').elements
        cat.value = 'Bildung'
        cat.dispatchEvent(new Event('change', { bubbles: true }))
        return { all, others: q('.txOthers').innerText }`,
      )
      assert.deepEqual(seen, {
        all: [
          ['Cafe Muster', 'adyen'],
          ['Testladen', 'vr-payment'],
          ['VR Payment', 'vr-payment'],
        ],
        others: 'Auch für andere VR-Payment-Buchungen ohne Händler\nNur diese Buchung',
      })
      assert.deepEqual(errors, [])
    })

    await bookingTest('a category chosen behind PayPal stays with its shop', async () => {
      const others = '.txOthers'
      const reopen = (n) => page(withPayPal + 'show(app.data.rows[' + n + '])')
      const checked = () => page("return document.querySelector('[name=remember]').checked")
      const state = async () => [await text(others), await checked()]
      const saved = async () => {
        await click('dialog [data-act=close]')
        return page(withPayPal + 'return categories()')
      }
      await page(withPayPal + 'addPurchases()')
      const open = await page(withPayPal + 'return categories()')

      await reopen(0)
      await chooseCategory('bekleidung')
      const shop = 'Auch für andere Buchungen von Testladen\n3 weitere und alle künftigen'
      assert.deepEqual(await state(), [shop, true])
      const chosen = { ...open, Testladen: Array(4).fill('Bekleidung') }
      assert.deepEqual(await saved(), chosen)

      // Without a shop the others only follow when the user says so.
      const group = 'PayPal-Buchungen ohne Händler'
      await reopen(4)
      const confirming = 'Auch andere ' + group + ' bestätigen\nNur diese Buchung'
      assert.deepEqual(await state(), [confirming, false])
      await chooseCategory('drogerie')
      const single = 'Auch für andere ' + group + '\nNur diese Buchung'
      assert.deepEqual(await state(), [single, false])
      const [, second, third] = open.PayPal
      assert.deepEqual(await saved(), { ...chosen, PayPal: ['Drogerie', second, third] })

      await reopen(5)
      await chooseCategory('drogerie')
      await click(others + ' input')
      const spread = single.replace('Nur diese Buchung', '1 weitere und alle künftigen')
      assert.deepEqual(await state(), [spread, true])
      // The switch keeps what somebody chose there.
      await chooseCategory('restaurants')
      assert.deepEqual(await state(), [spread, true])
      const PayPal = ['Drogerie', 'Restaurants', 'Restaurants']
      assert.deepEqual(await saved(), { ...chosen, PayPal })
      assert.deepEqual(errors, [])
    })

    // Each main category with its subcategories, as far as they are visible.
    const families = () =>
      page(`
      return [...document.querySelectorAll('.catFamily')]
        .map((family) =>
          [...family.querySelectorAll('button')]
            .filter((el) => el.checkVisibility())
            .map((el) => el.innerText.trim()),
        )
        .filter((names) => names.length)`)
    await bankTest('categories stand below their main category and are found again', async () => {
      await open('transactions')
      await page(
        withBanks +
          `
        bank('Nordbank')
        // Up to date, so nothing is migrated.
        app.data.shopSchema = 11
        app.data.labels = {
          Verein: { parent: 'Freizeit', color: '#e3a51e', symbol: '🎭' },
          // Such as after changes on two devices.
          Garten: { parent: 'Gibt es nicht', color: '', symbol: '' },
          Beet: { parent: 'Garten', color: '', symbol: '' },
          Halle: { parent: 'Verein', color: '', symbol: '' },
        }
        connect()` +
          saves,
      )
      const place = () =>
        page(
          "return [document.querySelector('#findCategory').value, Math.round(document.querySelector('dialog').scrollTop)]",
        )
      const saved = (name) =>
        page('return window.server.state.labels[' + JSON.stringify(name) + '] ?? null')
      try {
        await resize(390, 700)
        await click('[data-act=settings]')
        await walk('prefCategories')
        const all = await families()
        const known = await page(`
        const { app } = await import('/ui/state.mjs')
        const { labelNames, parentOf } = await import('/shared/engine.mjs')
        return labelNames(app.data).map((name) => [name, parentOf(app.data, name)])`)
        const shown = all.flatMap(([main, ...names]) => [
          [main, { Garten: 'Gibt es nicht', Halle: 'Verein' }[main] ?? ''],
          ...names.map((name) => [name.replace('🎭 ', ''), main]),
        ])
        assert.deepEqual(shown.sort(), known.sort(), 'each category once, below its main category')
        // Only a category with a color of its own has a dot.
        assert.deepEqual(
          await page(
            "return [...document.querySelectorAll('.catFamily > div button:has(i)')].map((el) => el.dataset.cat)",
          ),
          ['Verein'],
        )

        await typed('#findCategory', 'VER')
        assert.deepEqual(await families(), [
          ['Freizeit', 'Veranstaltungen', '🎭 Verein'],
          ['Lifestyle', 'Hosting & Server'],
          ['Versicherungen'],
        ])
        await typed('#findCategory', 'freiz')
        assert.deepEqual(await families(), [all.find(([main]) => main === 'Freizeit')])
        await typed('#findCategory', 'xyz')
        assert.deepEqual([await families(), await visible('#noCategories')], [[], true])

        // Back from a category the search is still there.
        await typed('#findCategory', 'ver')
        await click('[data-cat=Verein]')
        assert.equal(await text('dialog h2'), 'Kategorie bearbeiten')
        assert.deepEqual(await walk('back'), ['Kategorien'])
        assert.deepEqual([await place(), (await families()).length], [['ver', 0], 3])

        // Saving leads back to the same place.
        await typed('#findCategory', '')
        await page("document.querySelector('dialog').scrollTop = 700")
        await page("document.querySelector('[data-cat=Sport]').click()")
        await page("document.querySelector('[name=symbol]').value = '⚽'")
        await click(saving)
        await until('dialog .settingsFeedback', /^Kategorie gespeichert · Synchronisiert$/)
        assert.deepEqual(await place(), ['', 700])
        assert.equal(await text('[data-cat=Sport]'), '⚽ Sport')
        assert.equal((await saved('Sport')).symbol, '⚽')

        await click('.catTools button')
        assert.equal(await text('dialog h2'), 'Neue Kategorie')
        await click('[name=labelName]')
        await keys('Testgarten')
        await click(saving)
        await until('[data-cat=Testgarten]', /^Testgarten$/)
        assert.ok(await saved('Testgarten'))

        await page(`
        const { app } = await import('/ui/state.mjs')
        const payment = { account: 'main', date: app.today, name: 'Testladen', amount: -1000 }
        app.data.pendingChoices = [{ ...payment, cat: 'Verein' }]`)
        await click('[data-cat=Verein]')
        assert.deepEqual(await walk('delLabel', 'back', 'delLabel'), [
          'Kategorie löschen?',
          'Kategorie bearbeiten',
          'Kategorie löschen?',
        ])
        await click(saving)
        await until('dialog .settingsFeedback', /^Kategorie gelöscht · Synchronisiert$/)
        assert.equal(await text('dialog h2'), 'Kategorien')
        assert.deepEqual([await text('[data-cat=Verein]'), await saved('Verein')], [null, null])
        assert.deepEqual(await page('return window.server.state.pendingChoices'), [])
      } finally {
        await resize()
      }
      assert.deepEqual(errors, [])
    })

    await t.test('the list of merchants loads only the icons in view', async () => {
      await open('overview')
      // Goes to one of the icons and shows whether those in view have arrived, and few of the others.
      const icons = (index) =>
        page(`
        const list = document.querySelector('.shopList')
        const all = [...list.querySelectorAll('img')]
        all.at(${index}).scrollIntoView({ block: 'center' })
        const inView = all.filter((img) => {
          const { top, bottom } = img.getBoundingClientRect()
          const box = list.getBoundingClientRect()
          return bottom > box.top && top < box.bottom
        })
        const loaded = (img) => img.naturalWidth > 0
        for (let i = 0; i < 100 && !inView.every(loaded); i++)
          await new Promise((done) => setTimeout(done, 50))
        const { length } = all.filter(loaded)
        return { complete: inView.length > 0 && inView.every(loaded), few: length < all.length / 4 }`)
      await click('[data-act=settings]')
      await walk('manageShops')
      assert.deepEqual(await icons(0), { complete: true, few: true })
      assert.deepEqual(await icons(-1), { complete: true, few: true })
      // The country only stands where another merchant has the same name.
      const hints = () =>
        page("return [...document.querySelectorAll('.shopList small')].map((x) => x.innerText)")
      await typed('#shopQuery', 'jumbo')
      assert.deepEqual(await hints(), [
        'Baumarkt & Einrichtung · Schweiz',
        'Lebensmittel · Niederlande',
        'Kinder · Griechenland',
      ])
      assert.match(await text('#shopCount'), /^3 von \d\.\d{3} Händlern$/)
      await typed('#shopQuery', 'praxis')
      assert.deepEqual(await hints(), ['Baumarkt & Einrichtung'])
      await click('dialog [data-act=close]')
      assert.deepEqual(errors, [])
    })
    await bankTest('merchants are found again where the list was left', async () => {
      await open('transactions')
      await page(withBanks + "bank('Nordbank'); connect()" + saves)
      const place = () =>
        page(`
        const [query, mine, list] = ['#shopQuery', '#myShops', '.shopList'].map((x) => document.querySelector(x))
        return [query.value, mine.checked, Math.round(list.scrollTop)]`)
      await click('[data-act=settings]')
      await walk('manageShops')
      await page("document.querySelector('.shopList').scrollTop = 500")
      assert.deepEqual(await walk('shopItem-20', 'back'), [
        'Händler bearbeiten',
        'Händler verwalten',
      ])
      assert.deepEqual(await place(), ['', false, 500])

      assert.deepEqual(await walk('newShop'), ['Neuer Händler'])
      await click('[name=shopName]')
      await keys('Testladen')
      await click('[data-for=shopCat]')
      await keys('lebensm\uE007')
      await click(saving)
      await until('dialog .settingsFeedback', /^Händler gespeichert · Synchronisiert$/)
      assert.deepEqual(await place(), ['', false, 500])

      // The filter and the search stay as well.
      await click('#myShops')
      const own = await text('#shopCount')
      await walk('shopItem-0', 'back')
      assert.deepEqual([await place(), await text('#shopCount')], [['', true, 0], own])
      await click('#myShops')
      await typed('#shopQuery', 'testlad')
      assert.deepEqual(await walk('shopItem-0', 'resetShop', 'back', 'resetShop'), [
        'Händler bearbeiten',
        'Händler entfernen?',
        'Händler bearbeiten',
        'Händler entfernen?',
      ])
      await click(saving)
      await until('dialog .settingsFeedback', /^Händlerregel entfernt · Synchronisiert$/)
      assert.deepEqual(await place(), ['testlad', false, 0])
      assert.equal(await text('.shopList'), 'Kein passender Händler.')
      assert.deepEqual(errors, [])
    })

    await bankTest('a merchant takes a picture of the user', async () => {
      await open('transactions')
      await page(
        withBanks +
          `
        bank('Nordbank')
        app.data.rows = ['Spotify', 'Testladen'].map((name) => ({
          account: 'bank0', date: app.today, name, note: '', amount: -1000,
        }))
        app.data.plans = {}
        connect()` +
          saves,
      )
      const badge = 'dialog .ownPicture img'
      const source = (selector) =>
        page("return document.querySelector('" + selector + "')?.getAttribute('src') ?? null")
      const drawing = (content, size = 'width="300" height="200"') =>
        Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" ${size}>${content}</svg>`)
      // Chooses a picture and returns the colors of its icon at the given places.
      const choose = async (bytes, ...places) => {
        const before = await source(badge)
        await chooseFile(bytes, 'choosePicture', 'image/svg+xml')
        for (let i = 0; i < 40 && (await source(badge)) === before; i++) await sleep(50)
        return page(`
        const image = document.querySelector('${badge}')
        await image.decode()
        const canvas = document.createElement('canvas')
        const pen = canvas.getContext('2d')
        pen.drawImage(image, 0, 0)
        const color = ([x, y]) => [...pen.getImageData(x, y, 1, 1).data.subarray(0, 3)].join(' ')
        return [image.naturalWidth + 'x' + image.naturalHeight, ...${JSON.stringify(places)}.map(color)]`)
      }
      const [red, white, dark] = ['255 0 0', '255 255 255', '23 46 48']
      const kept = () =>
        page('const { shops, shopImages } = window.server.state; return { shops, shopImages }')

      await click('[data-act=settings]')
      await walk('manageShops')
      await typed('#shopQuery', 'spotify')
      await walk('shopItem-0')
      const standard = await text('dialog .ownPicture')
      assert.equal(standard, 'Eigenes Bild auswählen')
      await chooseFile(Buffer.from('Test'), 'choosePicture', 'image/png')
      const message = 'dialog .ownPicture [role=alert]'
      await until(
        message,
        /^Dieses Bild lässt sich nicht öffnen\. Nimm eine JPG- oder PNG-Datei\.$/,
      )
      assert.equal(await page("return document.querySelector('" + saving + "').disabled"), false)

      // A logo stays complete: with a margin on white, or up to the edge on its own color.
      const block = '<rect width="300" height="200" fill="red"/>'
      const oval = '<ellipse cx="150" cy="100" rx="150" ry="100" fill="red"/>'
      // In the middle, inside and outside of the margin on the left, and at the top.
      const spots = [
        [48, 48],
        [13, 48],
        [6, 48],
        [48, 3],
      ]
      assert.deepEqual(await choose(drawing(oval), ...spots), ['96x96', red, red, white, white])
      assert.equal(await text(message), '')
      const yellow = '<rect width="300" height="200" fill="#ff0"/>' + oval
      const ground = '255 255 0'
      assert.deepEqual(await choose(drawing(yellow), ...spots), ['96x96', red, red, red, ground])
      // One in white would not show on white.
      const bright = oval.replace('red', '#fff')
      assert.deepEqual(await choose(drawing(bright), ...spots), ['96x96', white, white, dark, dark])
      // An app icon fills the square up to its round corners.
      const round = '<rect width="200" height="200" rx="40" fill="red"/>'
      const square = 'width="200" height="200"'
      assert.deepEqual(await choose(drawing(round, square), ...spots, [0, 0]), [
        '96x96',
        red,
        red,
        red,
        red,
        white,
      ])
      // The middle of a photo fills it as well.
      const photo =
        '<rect width="100" height="200" fill="blue"/><rect x="100" width="200" height="200" fill="red"/>'
      const [, left, right, top] = await choose(drawing(photo), [3, 48], [92, 48], [48, 3])
      assert.match(left, /^\d \d 25\d$/)
      for (const color of [right, top]) assert.match(color, /^25\d \d \d$/)
      // A drawing without a size of its own keeps its shape.
      const [, ...cross] = await choose(
        drawing('<path d="M10 0h4v24h-4zM0 10h24v4H0z" fill="red"/>', 'viewBox="0 0 24 24"'),
        [14, 48],
        [81, 48],
        [48, 14],
        [48, 81],
      )
      assert.deepEqual(cross, [red, red, red, red])

      // The picture alone makes no rule, and it shows wherever the merchant does.
      await choose(drawing(block))
      const own = await source(badge)
      assert.match(own, /^data:image\/png;base64,/)
      assert.equal(await text('dialog .ownPicture'), 'Bild ändern\nBild entfernen')
      await click(saving)
      await until('dialog .settingsFeedback', /^Händler gespeichert · Synchronisiert$/)
      assert.deepEqual(await kept(), { shopImages: { spotify: own } })
      assert.equal(await source('dialog .shopItem img'), own)
      assert.equal(await text('dialog .shopItem small'), 'Streaming')
      await click('dialog [data-act=close]')
      assert.equal(await source('#results .logo img'), own)
      await click('#results [data-act^=edit-]')
      assert.equal(await source('dialog .logo img'), own)
      await click('dialog [data-act=close]')

      // It goes away again on its own.
      await click('[data-act=settings]')
      await walk('manageShops')
      await typed('#shopQuery', 'spotify')
      await walk('shopItem-0')
      await click('dialog [data-act=removePicture]')
      assert.equal(await text('dialog .ownPicture'), standard)
      await click(saving)
      await until('dialog .settingsFeedback', /^Händler gespeichert/)
      assert.deepEqual(await kept(), { shopImages: {} })

      // A new merchant shows its letters until it has a picture. An error of the form stands at
      // the form and leaves the picture in place.
      await walk('newShop')
      await typed('[name=shopName]', 'Spotify')
      assert.equal(await text('dialog .ownPicture .logo'), 'S')
      await choose(drawing(block))
      await click('[data-for=shopCat]')
      await keys('lebensm\uE007')
      await click(saving)
      await until(mainDialog + ' form > [role=alert]', /^Bereits vergeben an Spotify\.$/)
      assert.equal(await text(message), '')
      await typed('[name=shopName]', 'Testladen')
      assert.equal(await source(badge), own)
      await click(saving)
      await until('dialog .settingsFeedback', /^Händler gespeichert/)
      assert.deepEqual(await kept(), {
        shops: { '@testladen': { name: 'Testladen', cat: 'Lebensmittel', aliases: [] } },
        shopImages: { '@testladen': own },
      })
      await typed('#shopQuery', 'testladen')
      await walk('shopItem-0', 'resetShop')
      assert.equal(
        await text('dialog p:not([role=alert])'),
        'Deine Händlerregel und dein Bild für Testladen werden entfernt. Deine Buchungen bleiben erhalten.',
      )
      await click(saving)
      await until('dialog .settingsFeedback', /^Händlerregel entfernt/)
      assert.deepEqual(await kept(), { shops: {}, shopImages: {} })
      assert.deepEqual(errors, [])
    })
  },
)
