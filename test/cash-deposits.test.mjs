// Cash that is paid in has a category of its own: how Piepen recognizes it, what an import says about
// it, and what happens to older data.
import test from 'node:test'
import assert from 'node:assert/strict'
import { category, categoryInfo, learn, parentOf, prepare } from '../shared/engine.mjs'
import { readExport } from '../shared/finanzguru.mjs'
import { finanzguruFile } from './excel-file.mjs'

const deposit = 'Bargeldeinzahlung'
const booking = (note, amount, more) => ({
  account: 'main',
  date: '2026-12-01',
  amount,
  // Without anybody on the other side the bank repeats the purpose.
  name: note,
  note,
  ...more,
})
const received = (note, more) => booking(note, 50000, more)
const older = (rows, more) =>
  prepare({
    shopSchema: 10,
    accounts: [{ id: 'main', name: 'Girokonto', kind: 'Girokonto', balance: 100000 }],
    rows,
    tags: {},
    cycles: {},
    plans: {},
    ...more,
  })
const categories = (s) => s.rows.map((r) => category(r, s))

test('Cash that is paid in is told apart from other money', () => {
  const s = older([])
  assert.equal(parentOf(s, deposit), 'Einnahmen')
  for (const [note, expected] of [
    ['Bareinzahlung', deposit],
    ['BARGELDEINZAHLUNG 03.12.', deposit],
    ['SB-Einzahlung vom 03.12.2026 um 10:15', deposit],
    ['Einzahlung bar', deposit],
    ['Einzahlung am Geldautomaten', deposit],
    ['EINZAHLUNG GAA MUSTERSTADT', deposit],
    ['Münzgeldeinzahlung', deposit],
    ['Eigenerlag', deposit],
    // Anybody can write these.
    ['Einzahlung', 'Einnahmen'],
    ['Einzahlung Barbara', 'Einnahmen'],
    ['Danke für das Bargeld', 'Einnahmen'],
    ['Geldautomat Storno', 'Einnahmen'],
    // What the money is for says more than how it came.
    ['Bareinzahlung Miete Mai', 'Mieteinnahmen'],
  ])
    assert.equal(category(received(note), s), expected, note)
  assert.equal(category(booking('Geldautomat Einzahlung', -2000), s), 'Bargeld')
})

test('An import calls it cash or something general', async () => {
  const cases = [
    ['Sonstiges', 'Bargeld', 'Alex Beispiel', 5000, deposit],
    ['Finanzen', 'Sonstige Finanzausgaben', 'SB-Einzahlung', 5000, deposit],
    ['Einnahmen', 'Sonstige Einnahmen', 'Bareinzahlung', 5000, deposit],
    ['Sonstiges', 'Bargeld', 'Geldautomat Storno', 5000, 'Bargeld'],
    ['Sonstiges', 'Bargeld', 'Geldautomat', -5000, 'Bargeld'],
    ['Einnahmen', 'Sonstige Einnahmen', 'Alex Beispiel', 5000, 'Einnahmen'],
    ['Finanzen', 'Sonstige Finanzausgaben', 'Alex Beispiel', 5000, 'Finanzen'],
    ['Einnahmen', 'Mieteinnahmen', 'Bareinzahlung', 5000, 'Mieteinnahmen'],
  ]
  const file = finanzguruFile(
    cases.map(([main, sub, name, amount]) => ({
      account: 'DE00123456780000004711',
      date: '2026-12-01',
      amount,
      name,
      main,
      sub,
    })),
  )
  const rows = await readExport(file.buffer.slice(file.byteOffset, file.byteOffset + file.length))
  assert.deepEqual(
    rows.map((r) => r.cat),
    cases.map((x) => x.at(-1)),
  )
})

test('Deposits of earlier versions move to the new category', () => {
  const s = older([
    received('Bareinzahlung'),
    received('Bareinzahlung', { cat: 'Einnahmen' }),
    received('Bareinzahlung', { fileCat: 'Finanzen' }),
    received('Danke', { name: 'Alex Beispiel', cat: 'Bargeld' }),
    received('Danke', { name: 'Alex Beispiel', fileCat: 'Bargeld' }),
    // A withdrawal that was canceled, and what is something else.
    received('Geldautomat Storno', { cat: 'Bargeld' }),
    received('Danke', { name: 'Alex Beispiel', cat: 'Einnahmen' }),
    received('Bareinzahlung', { cat: 'Shopping' }),
    booking('Geldautomat', -5000, { cat: 'Bargeld' }),
  ])
  assert.deepEqual(categories(s), [
    ...Array(5).fill(deposit),
    'Bargeld',
    'Einnahmen',
    'Shopping',
    'Bargeld',
  ])
})

test('Rules and contracts for deposits move as well', () => {
  const s = older(
    [
      received('Einzahlung am Geldautomaten', { name: 'Musterbank' }),
      received('Danke', { name: 'Alex Beispiel' }),
      received('Danke', { name: 'Lena Muster' }),
      booking('Danke', -5000, { name: 'Lena Muster' }),
      received('Danke', { name: 'Jonas Muster' }),
    ],
    {
      tags: {
        'musterbank|+': 'Einnahmen',
        'alex beispiel': 'Bargeld',
        'lena muster': 'Bargeld',
        'jonas muster|+': 'Einnahmen',
      },
      plans: {
        'testladen|1': { cat: 'Bargeld' },
        'testladen|-1': { cat: 'Bargeld' },
      },
    },
  )
  assert.deepEqual(
    { ...s.tags },
    {
      'musterbank|+': deposit,
      'alex beispiel|+': deposit,
      // This one is for payments as well.
      'lena muster': 'Bargeld',
      'jonas muster|+': 'Einnahmen',
    },
  )
  assert.deepEqual(
    Object.values(s.plans).map((plan) => plan.cat),
    [deposit, 'Bargeld'],
  )
  assert.equal(categoryInfo(s.rows[0], s).learned, true)
})

test('An own category of this name keeps its looks, and the user decides from now on', () => {
  const own = { parent: '', color: '#112233' }
  const s = older([received('Bareinzahlung')], { labels: { [deposit]: { ...own } } })
  assert.deepEqual(s.labels[deposit], own)
  assert.equal(s.shopSchema, 12)
  s.rows[0].cat = 'Einnahmen'
  const other = received('Danke', { name: 'Alex Beispiel' })
  s.rows.push(other)
  learn(s, other, 'Bargeld')
  prepare(s)
  assert.deepEqual(categories(s), ['Einnahmen', 'Bargeld'])
})
