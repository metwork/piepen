// Who got the money of a booking in the end.
import { findShop } from './merchants.mjs'
import { namedShop, serviceOf } from './payment-services.mjs'

// The payee, or '' if only the payment service is known.
export const payee = (r, s) =>
  serviceOf(r.name) ? namedShop(r.note) || findShop(r, s)?.name || '' : r.name
// The booking as if the shop had been paid directly. Without a shop it goes by the service.
export function paidTo(r, s) {
  const service = serviceOf(r.name)
  return service ? { ...r, name: payee(r, s) || service } : r
}
