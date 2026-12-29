// Finds the payee in the text of a booking. Some banks have no field for it and write everything in
// one line, such as "CARTE 12/03/26 TESTLADEN CB*1234".
import { categoryInfo } from './categories.mjs'
import { special } from './category-names.mjs'
import { latin } from './letters.mjs'
import { isLead } from './payment-services.mjs'
import { cards, debits, details, transfers } from './payment-words.mjs'
import { months, unclearMonths } from './purpose-words.mjs'
import { wordsInPurpose } from './purposes.mjs'

// Capitals and marks do not matter. Every letter keeps its place, so what is found here can be cut
// out of the text itself.
const simplify = (text) =>
  text
    .replace(/[^\0-\x7f]/g, (letter) => {
      const [base] = letter.normalize('NFD').toLowerCase()
      return /\p{Script=Latin}/u.test(base) ? latin(base)[0] : base
    })
    .toLowerCase()
const oneOf = (words) => '(?:' + words.trim().split(/\s+/).join('|') + ')(?!\\p{L})'
const phrases = (words) => oneOf(words).replaceAll('_', '[ .-]*')

// Dates, times, amounts, references and the masked number of a card.
const date =
  '(?:\\d+(?:[.,:/-]\\d+)+\\.?|\\d\\d? ?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\\d*(?!\\p{L}))'
const reference = [
  '(?:[a-z]{2}\\d\\d(?: \\d{4}){2,}(?: \\d{1,3}(?!\\d))?',
  'bic[ .:]+[a-z]{4}[a-z\\d]{4,7}(?!\\p{L})',
  '(?=(?:\\S*?\\d){5})\\S+',
  '(?=(?:\\S*?\\d){3})[\\p{L}\\d]{12,})',
].join('|')
const masked =
  '(?:x\\d{3} \\d(?= )|(?!\\d+x(?![\\dx*]))(?=[\\d.]*[x*])(?:\\.*[\\dx*]){4,}\\.*|\\.\\.\\d{4})(?!\\p{L})'
const cardNumber =
  '(?:cb|cart[ae]|tarjeta|tarj|kaart)[^\\p{L}\\d]*(?:n[^\\p{L}\\d]{1,3}|numero )?(?:\\d|x[\\dx]|\\*)'
const number =
  '(?:(?:cart[ae]|tarjeta|tarj|n|nr|numero|nummer|eur|naar|ora|scad|imp|creditor id)[ .:]*)?' +
  `(?:(?<date>${date})|(?<masked>${masked})|\\d{3,}|k\\d{3}|${reference})` +
  '(?: ?(?:eur|uur|heures|uhr|h)(?!\\p{L}))?'

const links =
  '(?:(?:al?|am|at|au|by|con|da|de|del|di|do|du|el|en|la|met|mit|om|on|par|per|tramite|via|vom|with)[ .:]+)*'
const gap = '[\\s.,;:()|*\\\\/-]*'
const lead = new RegExp(
  `${links}(?:(?<card>${phrases(cards)})|(?<debit>${phrases(debits)})|(?<transfer>${phrases(transfers)})|${phrases(details)}|${number})${gap}`,
  'uy',
)
// After the date a shop can be called "Maestro".
const further = new RegExp(`${links}${number}${gap}`, 'uy')
// The little word in "PAGO EN", "VIR DE" and "PRELEVEMENT 1234 DE:". For a card "DE" belongs to the
// name of the shop, and behind the date other short ones do as well.
const link = '(?:at|bei|bij|chez|hos|presso|zu)\\s+|\\p{L}{2,4}:\\s*'
const beforeShop = new RegExp(`${link}|(?:an?|ao|em|en|to)\\s+`, 'uy')
const behindDate = new RegExp(link, 'uy')
const beforePartner = new RegExp(
  `${link}|(?:aan|an?|ao|auf|da|de|di|do|em|en|for|fra|fran|from|naar|para?|pour|till?|to|van|vers|von|απο)\\s+|p/(?:[ao] )?\\s*`,
  'uy',
)
// These stand right before the payee, wherever that is.
const label = new RegExp(
  [
    '(?:^|[\\s/])(?:naam|name|nome?|nombre|o/c|presso|creditore|creancier|beneficiar\\p{L}+|begunstigde|ordinante|ordenante|empfae?nger|auftraggeber)(?: ?:|(?<=/name)/)\\s*',
    '\\s(?:a favore? d[ei]|/(?:ben|de|frm))\\s+',
  ].join('|'),
  'u',
)

// How somebody paid can also stand behind the payee.
const behind =
  '(?:operazione carta|sepa dd|betaling met|paiement (?:maestro|par|avec)|domiciliation|domiciliering|overschrijving|ordre permanent|\\d{3,} k\\d(?= \\d))(?!\\p{L})|>\\p{L}(?=.*\\d[.]\\d)'
const certain = new RegExp(`\\s(?:${cardNumber}|${behind})|,pas\\d`, 'u')
const ending = new RegExp(
  [
    '\\s{2}|[|\\\\]|//|\\s[-/]\\s|\\s/\\p{L}|,(?!\\d)|/(?:remi|marf|csid|iban|eref)/|\\s[^\\s\\d:]+ ?:|\\s[a-z]{4}\\+',
    `\\s(?:(?:(?:am|del|on|op|vom) |[(])?${date}|${reference}|${cardNumber}|${behind})`,
    '\\s(?:n|no|nr|op|ref\\p{L}*|fact\\p{L}*|fatt\\p{L}*|contrat\\p{L}*|client\\p{L}*|klantnr)[^\\p{L}\\d]*\\d{3}',
    '\\s(?:concepto|causale|contactless|motif|id mandato|mandato|mandat|mandaat|numero(?=\\W+(?:d[ei] |\\d))|n\\W+recibo|met \\S*kaart|\\d\\d \\d\\d bq)(?!\\p{L})',
  ].join('|'),
  'u',
)
// No name begins like this, so some other words of the bank are left.
const unclear =
  /^(?:aux?|avec|con|dal(?:la)?|met|mit|nel(?:la)?|op|per|por|sobre|sul?(?:la)?|sur|uber)\s/u

const matchAt = (pattern, text, index) => {
  pattern.lastIndex = index
  return pattern.exec(text)
}
// Where the payee begins, and how it was paid.
function beginning(plain) {
  const named = label.exec(plain)
  if (named) return { start: named.index + named[0].length, kind: 'transfer' }
  let start = /^[\s(]*/.exec(plain)[0].length
  let kind, dated, last
  for (let hit; (hit = matchAt(dated ? further : lead, plain, start)); start += hit[0].length) {
    last = hit.groups
    kind ||= ['card', 'debit', 'transfer'].find((x) => last[x]) || (last.masked && 'card')
    dated ||= last.date
  }
  if (!kind) return
  const shop = last.date || last.masked ? behindDate : beforeShop
  start += matchAt(kind === 'card' ? shop : beforePartner, plain, start)?.[0].length ?? 0
  // The shop behind a service, as in "SUMUP *TESTLADEN".
  const service = matchAt(/(\p{L}+)[ _]*\*+\s*/uy, plain, start)
  if (service && isLead(service[1])) start += service[0].length
  return { start, kind }
}

// What Piepen knows about a text on its own.
const judge = (name, note, amount = -1) => categoryInfo({ name, note, amount }, { tags: {} })
function endsWithPurpose(text) {
  const found = [...wordsInPurpose({ name: '', note: text }), judge('', text), judge('', text, 1)]
  return found.some(({ match }) => match && text.toLowerCase().endsWith(match.toLowerCase()))
}
// "LOYER MARS" is the same every month. After other words some months can be a name, as in "Rossi
// Marco".
const month = new RegExp(
  `(?:\\s${oneOf('da? de di du for fur mes mese mois par per pour uz van von voor za')})*(?:^|\\s)(?:(?<clear>${oneOf(months)})|${oneOf(unclearMonths)})(?<year>[ .]*(?:20)?\\d\\d)?`,
  'gu',
)
function untilMonth(name, kind) {
  for (const { index, groups } of simplify(name).matchAll(month)) {
    const before = name.slice(0, index)
    const clear = groups.clear || groups.year || kind === 'debit'
    if ((kind && clear) || endsWithPurpose(before)) return before
  }
  return name
}
// What the bank does itself has no payee. In a debit only the first word tells, because others charge
// a "Cotisation" as well.
const byBank = (text) => [special.cash, 'Bankgebühren'].includes(judge(text, text).cat)
function find(text) {
  const plain = simplify(text)
  const { start = 0, kind = certain.test(plain) && 'card' } = beginning(plain) || {}
  let name = text.slice(start)
  if (kind) name = name.slice(0, ending.exec(plain.slice(start))?.index)
  const rest = untilMonth(name, kind)
  // A shop can be named after a month, but not only after that.
  if (kind !== 'card' || !rest) name = rest
  if (name === text) return ''
  name = name.replace(/^[\s.,;:*/-]+|[\s,;:*/(+-]+$/g, '')
  if (kind && unclear.test(simplify(name))) return ''
  const said = !kind || kind === 'card' ? text : name.split(/\s/)[0]
  return /\p{L}{2}/u.test(name) && !byBank(said) ? name : ''
}
const known = new Map()
// Returns the payee as it stands in the text, or '' if nothing in it tells for certain.
export function payeeInText(text) {
  if (!known.has(text)) known.set(text, find(text))
  return known.get(text)
}
// The name that a booking gets. Banks without a field for the payee repeat their text there.
export const payeeOf = (r) => (r.name === r.note && payeeInText(r.note)) || r.name
