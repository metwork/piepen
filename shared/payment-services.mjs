// Payment services collect for many shops, so their own name does not tell who got the money.

// The name of a service, with the words of its company name and the address that some banks add. Any
// other word names the shop, as in "SumUp *Testladen".
const serviceName =
  /^\s*(?:sg )?(paypal|klarna|stripe|sumup|adyen|mollie|unzer|payone|ratepay|vr[ -]payment)(?:[^\p{L}\d]+(?:\p{L}|\d+|europe|bank|payments?|technology|limited|ltd|pte|inc|gmbh|com|ab|ag|bv|nv|se|publ|et|cie|sarl|sca|deutschland|germany|boulevard|royal|luxembourg)(?![\p{L}\d]))*[^\p{L}\d]*$/iu
// The service if the name says nothing else, such as "paypal" for "PayPal Europe S.a.r.l.".
export const serviceOf = (name) => serviceName.exec(name)?.[1].toLowerCase().replace(' ', '-') || ''
// Whether a name begins with a service, whatever follows. Its payments need not belong together.
export const viaService = (name) => /^(paypal|klarna|stripe|sumup)\b/i.test(name)

// PayPal names the shop twice, "PP.1234.PP/. Testladen, Ihr Einkauf bei Testladen". The end can be
// cut off, so the first one counts. The purpose of a card payment starts with the shop, followed by
// its address and the time, "Testladen/Musterweg 1/Musterstadt/DE 15.03.2026 um 12:30:45".
const shopNames = [
  /(?:^|[ /])\.(.*?), ?ihr ?ei/i,
  /\bihr einkauf bei([^,/]*)/i,
  /^([^/]+)\/.*\/[a-z]{2,3} ?\d\d[.-]\d\d[.-]\d{4}(?: um |T)\d/i,
]
// What somebody wrote as the purpose. Some banks put the numbers of a mandate before it.
export const purposeText = (note) =>
  (note || '').replace(/\s+/g, ' ').replace(/^.*remittanceinformation: ?/i, '')
// Some purposes leave out the shop.
export function namedShop(note) {
  const text = purposeText(note)
  const names = shopNames.map((pattern) => pattern.exec(text)?.[1].trim() || '')
  return names.find((name) => /[\p{L}\d]/u.test(name)) || ''
}

// What banks put before the name of a shop: how somebody paid, and short names of services as in
// "SQ *Testladen". Without marks, which statements leave out.
const leads = [
  'visa mastercard maestro debit credit card payment purchase contactless pos to at',
  'girocard kartenzahlung debitkartenzahlung debitkartenumsatz kartenumsatz kaufumsatz',
  'carte cb achat paiement par facture pagamento acquisto carta su con',
  'compra compras pago tarjeta tarj en cartao bea betaalpas betaalautomaat betaling',
  'kortkop kortkob kortkjop varekjop varekob dankort nota korttiosto',
  'platnosc karta zakup platba kartou nakup vasarlas kartya plata cumparare kupovina agora',
  'paypal klarna stripe sumup zettle izettle iz sq sp tst nya nyx mollie adyen payu gopay ccv crv hpy www',
]
  .join(' ')
  .replaceAll(' ', '|')
// Numbers, also those of a card such as "1234XXXXXXXX5678", say as little.
const lead = new RegExp(`^(?:\\d*x*\\d*|${leads})$`)
export const isLead = (word) => lead.test(word)
const onlyLeads = new RegExp(
  `^(?=.*\\p{L})(?:(?:\\d+|${leads})(?![\\p{L}\\d])[^\\p{L}\\d]*)+$`,
  'iu',
)
// The text that starts with the shop. With a name such as "Kartenzahlung" that is the purpose.
export function shopText(r) {
  if (serviceOf(r.name)) return namedShop(r.note)
  return onlyLeads.test(r.name) ? r.note || '' : r.name
}
