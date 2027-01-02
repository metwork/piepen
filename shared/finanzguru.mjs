// Reads the export of Finanzguru, an Excel file with one line for each booking.
import { depositCategory, families } from './categories.mjs'
import { special } from './category-names.mjs'
import { cents, validDate } from './dates.mjs'
import { t } from './language.mjs'
import { normalizeShop } from './merchants.mjs'
import { unnamed } from './rows.mjs'
import { readSheet, sheetDay } from './workbook.mjs'

// Finanzguru writes umlauts as two letters in some places and not in others.
const fold = normalizeShop
const compact = (number) => number.replaceAll(' ', '').toUpperCase()
const columns = {
  date: 'Buchungstag',
  account: 'Referenzkonto',
  title: 'Name Referenzkonto',
  amount: 'Betrag',
  balance: 'Kontostand',
  currency: 'Währung',
  name: 'Begünstigter/Auftraggeber',
  iban: 'IBAN Begünstigter/Auftraggeber',
  note: 'Verwendungszweck',
  main: 'Analyse-Hauptkategorie',
  sub: 'Analyse-Unterkategorie',
  contract: 'Analyse-Vertrags-ID',
  transfer: 'Analyse-Umbuchung',
  excluded: 'Analyse-Vom frei verfügbaren Einkommen ausgeschlossen',
  id: 'Buchungs-ID',
  original: 'Referenz-Original-ID',
  tags: 'Tags',
}
const required = ['date', 'account', 'amount', 'name', 'note']

// What Piepen calls the categories that have another name in Finanzguru. All others are found by
// their name or by the one of their main category.
const renamed = {
  Gehalt: ['Lohn / Gehalt'],
  'Rente & Pension': ['Rente/Pension'],
  'Staatliche Leistungen': ['Elterngeld', 'Leistungen der Bundesagentur für Arbeit'],
  Restaurants: ['Lieferservice'],
  'Steuern & Abgaben': ['Steuern'],
  Spenden: ['Spende'],
  'Digitale Dienste': ['Cloud-Dienste', 'In-App-Käufe'],
  Streaming: ['Musik & Podcasts', 'Serien & Filme', 'Prime-Mitgliedschaft'],
  Elektronik: ['Elektrohandel'],
  'Arzt & Behandlung': ['Ärztliche Behandlung'],
  Tierarzt: ['Tierärztliche Behandlung'],
  'Tanken & Laden': ['Tanken', 'Laden'],
  'Taxi & Sharing': ['Taxi', 'Sharing / Gemietet'],
  'Strom & Gas': ['Strom', 'Gas'],
  Rundfunkbeitrag: ['Rundfunkgebühren'],
  'Baumarkt & Einrichtung': ['Bauen / Renovieren', 'Einrichtung'],
}
const names = new Map(
  [
    ...Object.entries(families).flatMap(([main, list]) => [main, ...list].map((x) => [x, x])),
    ...Object.entries(renamed).flatMap(([cat, list]) => list.map((x) => [x, cat])),
  ].map(([name, cat]) => [fold(name), cat]),
)
// What does not count there: transfers, and what somebody has excluded.
const isLeftOut = (r) => r.transfer === 'ja' || r.excluded === 'ja'
// Such a booking does not count here either. Without a category that says something, Piepen looks
// for one itself.
function categoryOf(r, parts) {
  if (r.transfer === 'ja' || parts.every(isLeftOut)) return special.transfer
  const cat = names.get(fold(r.sub)) || names.get(fold(r.main)) || ''
  return cat === special.other ? '' : cat
}
// Excel can store 0.29 as 0.28999999999999998.
const amountOf = (text) => (Number.isFinite(+text) ? Math.round(+text * 100) : cents(text))

// Returns the bookings with the latest first. The parts of a split booking are left out, because
// the whole one stands in the file as well.
export async function readExport(buffer) {
  const { rows, epoch } = await readSheet(buffer).catch(() => {
    throw Error(t('This is not an Excel file.'))
  })
  const [head = [], ...lines] = rows
  const titles = Array.from(head, (title) => fold(title))
  const place = Object.entries(columns).map(([field, title]) => [
    field,
    titles.indexOf(fold(title)),
  ])
  const missing = place.find(([field, at]) => at < 0 && required.includes(field))
  if (missing)
    throw Error(
      t('This is not an export from Finanzguru. The column “{name}” is missing.', {
        name: columns[missing[0]],
      }),
    )
  const list = lines
    .map((line) => {
      const r = Object.fromEntries(place.map(([field, at]) => [field, (line[at] ?? '').trim()]))
      return { ...r, date: sheetDay(r.date, epoch) }
    })
    .filter((r) => validDate(r.date) && r.account && r.amount)
  if (list.length && list[0].date < list.at(-1).date) list.reverse()
  const ids = new Set(list.map((r) => r.id).filter(Boolean))
  // The whole of a split booking is always excluded there, because its parts count.
  const parts = Map.groupBy(list, (r) => r.original)
  const partsOf = (r) => (r.id && parts.get(r.id)) || [r]
  return list
    .filter((r) => !ids.has(r.original))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((r) => {
      const row = {
        date: r.date,
        account: compact(r.account),
        title: r.title,
        amount: amountOf(r.amount),
        balance: r.balance && amountOf(r.balance),
        foreign: !['', 'EUR'].includes(r.currency),
        name: r.name || r.note || unnamed,
        iban: compact(r.iban),
        note: r.note,
        contract: r.contract,
        memo: r.tags,
      }
      return { ...row, cat: depositCategory(categoryOf(r, partsOf(r)), row) }
    })
}
