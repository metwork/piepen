// The name and the icon under which the partner of a booking stands in every list.
import { unnamed } from '../../shared/engine.mjs'
import { t } from '../../shared/language.mjs'
import { calmName, findShop, paymentTitle, shopSlug } from '../../shared/merchants.mjs'
import { payee } from '../../shared/payees.mjs'
import { serviceOf } from '../../shared/payment-services.mjs'
import { brandLogos } from '../logos.mjs'
import { providerName, providerSlug } from '../payment-providers.mjs'
import { shopFiles, shopIcon } from '../shop-icons.mjs'
import { esc } from './dom.mjs'
import { app } from './state.mjs'
import { withCircle } from './unseen.mjs'

const imageBadge = (src, look, lazy) =>
  '<span class="logo imageLogo ' +
  look +
  '" aria-hidden="true"><img ' +
  (lazy ? 'loading="lazy" ' : '') +
  'src="' +
  esc(src) +
  '" alt=""></span>'
export const shopImage = (shop) => (shop && app.data.shopImages?.[shop.id]) || ''
// A lazy icon is only loaded near the visible part of its list.
export function shopBadge(name, shop, { service, image = shopImage(shop), lazy } = {}) {
  if (image) return imageBadge(image, 'full', lazy)
  // Without a picture of the user, icons from web/shops/ come first: the merchant's own, else that
  // of the payment service. Simple Icons logos and then initials fill the rest. Merchants of the same
  // name in several countries have icons under their identifiers.
  const brand = shop?.brand
  const slug = [
    brand && shopSlug(shop.id),
    brand && shopSlug(brand),
    service || providerSlug(name),
  ].find((s) => s && Object.hasOwn(shopFiles, s))
  if (slug) return imageBadge(shopIcon(slug), shopFiles[slug], lazy)
  const logo = brand && Object.hasOwn(brandLogos, brand) && brandLogos[brand]
  if (logo) {
    const [hex, path] = logo
    const [r, g, b] = hex.match(/../g).map((x) => parseInt(x, 16))
    const bg = 0.299 * r + 0.587 * g + 0.114 * b > 170 ? '#172e30' : '#fff'
    return (
      '<span class="logo shopLogo" aria-hidden="true" style="background:' +
      bg +
      '"><svg viewBox="0 0 24 24" fill="#' +
      hex +
      '"><path d="' +
      path +
      '"/></svg></span>'
    )
  }
  const letters = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((x) => x[0])
    .join('')
    .toUpperCase()
  return '<span class="logo initials" aria-hidden="true">' + esc(letters || '?') + '</span>'
}

// Without any name from the bank a booking is stored under a German one.
export const bookedName = (r) => (r.name === unnamed ? t('Bank transaction') : r.name)
export function shopTitle(r) {
  if (r.transfer || app.data.plans?.[r.id]?.title) return bookedName(r)
  if (r.amount < 0) {
    if (/^kontoführung$|kontof(ü|ue)hrungspreis/i.test(r.name)) return t('Account fee')
    if (/^paypal/i.test(r.name) && /apple services/i.test(r.note || '')) return 'Apple Services'
    const shop = findShop(r, app.data)
    if (shop) return shop.name
  }
  const service = serviceOf(r.name)
  if (service) return calmName(payee(r, app.data)) || providerName(service)
  return r.amount < 0 ? paymentTitle(bookedName(r)) : bookedName(r)
}
// A shop that Piepen does not know gets the icon of the payment service in front of it.
export function bookingBadge(r, name = shopTitle(r)) {
  const shop = !r.transfer && r.amount < 0 && findShop(r, app.data)
  return shopBadge(name, shop, { service: !shop && serviceOf(r.name) })
}

export const shopLine = (r, mark = '') =>
  withCircle(bookingBadge(r), mark) + '<span>' + esc(shopTitle(r))
// Names are compared without spaces, signs and capitals.
export const letters = (name) => name.toLowerCase().replace(/[^\p{L}\d]/gu, '')
