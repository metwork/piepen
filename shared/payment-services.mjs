// Payment services collect for many shops, so their own name does not tell who got the money.
import { findShop } from './merchants.mjs'

// The name of a service, with the words of its company name and the address that some banks add. Any
// other word names the shop, as in "SumUp *Testladen".
const serviceName =
  /^\s*(paypal|klarna|stripe|sumup|adyen|mollie|unzer|payone|ratepay)(?:[^\p{L}\d]+(?:\p{L}|\d+|europe|bank|payments?|technology|limited|ltd|pte|inc|gmbh|com|ab|ag|bv|nv|se|publ|et|cie|sarl|sca|deutschland|germany|boulevard|royal|luxembourg)(?![\p{L}\d]))*[^\p{L}\d]*$/iu
// The service if the name says nothing else, such as "paypal" for "PayPal Europe S.a.r.l.".
export const serviceOf = (name) => serviceName.exec(name)?.[1].toLowerCase() || ''

// PayPal names the shop twice, "PP.1234.PP/. Testladen, Ihr Einkauf bei Testladen". The end can be
// cut off, so the first one counts. Some purposes leave out both.
function namedShop(note) {
  const text = (note || '').replace(/\s+/g, ' ')
  const names = [/(?:^|[ /:])\.(.*?), ?ihr ?ei/i, /\bihr einkauf bei([^,/]*)/i].map(
    (pattern) => pattern.exec(text)?.[1].trim() || '',
  )
  return names.find((name) => /[\p{L}\d]/u.test(name)) || ''
}
// Who got the money in the end, or '' if only the payment service is known.
export const payee = (r, s) =>
  serviceOf(r.name) ? namedShop(r.note) || findShop(r, s)?.name || '' : r.name
// The booking as if the shop had been paid directly. Without a shop it goes by the service.
export function paidTo(r, s) {
  const service = serviceOf(r.name)
  return service ? { ...r, name: payee(r, s) || service } : r
}
