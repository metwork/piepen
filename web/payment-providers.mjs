// Payment services that appear as the payee when the actual merchant is unknown. Their icons
// ship in web/shops/ like merchant icons. Earlier entries win.
export const providers = [
  {
    slug: 'paypal',
    name: 'PayPal',
    site: 'www.paypal.com/de/home',
    icons: ['https://www.paypalobjects.com/marketing/web/icons/monogram/pp258.png'],
    match: /paypal/i,
  },
  {
    slug: 'klarna',
    name: 'Klarna',
    site: 'www.klarna.com/de/',
    match: /klarna|sofort\s*(gmbh|ag|ueberweisung|überweisung)/i,
  },
  { slug: 'stripe', name: 'Stripe', site: 'stripe.com/de', match: /\bstripe\b/i },
  { slug: 'sumup', name: 'SumUp', site: 'www.sumup.com/de-de/', match: /\bsumup\b/i },
  { slug: 'adyen', name: 'Adyen', site: 'www.adyen.com', match: /\badyen\b/i },
  { slug: 'mollie', name: 'Mollie', site: 'www.mollie.com/de', match: /\bmollie\b/i },
  { slug: 'unzer', name: 'Unzer', site: 'www.unzer.com/de/', match: /\bunzer\b|heidelpay/i },
  { slug: 'payone', name: 'PAYONE', site: 'www.payone.com/DE-de', match: /\bpayone\b/i },
  { slug: 'ratepay', name: 'Ratepay', site: 'www.ratepay.com', match: /\bratepay\b/i },
  {
    slug: 'amazon-pay',
    name: 'Amazon Pay',
    site: 'pay.amazon.de',
    match: /amazon\s*pay(ments)?\b/i,
  },
  {
    slug: 'google-pay',
    name: 'Google Pay',
    site: 'pay.google.com',
    match: /google\s*pay(ment)?\b/i,
  },
  {
    slug: 'apple-pay',
    name: 'Apple Pay',
    site: 'www.apple.com/de/apple-pay/',
    match: /apple\s*pay\b/i,
  },
  { slug: 'computop', name: 'Computop', site: 'www.computop.com', match: /\bcomputop\b/i },
  {
    slug: 'worldline',
    name: 'Worldline',
    site: 'worldline.com',
    match: /\bworldline\b|\bsix payment/i,
  },
  { slug: 'nexi', name: 'Nexi', site: 'www.nexi.de', match: /\bnexi\b|concardis|\bnets\b/i },
  { slug: 'wero', name: 'Wero', site: 'wero-wallet.eu', match: /\bwero\b/i },
  { slug: 'payu', name: 'PayU', site: 'corporate.payu.com', match: /\bpayu\b/i },
  { slug: 'paysafe', name: 'Paysafecard', site: 'www.paysafecard.com/de', match: /paysafe/i },
  { slug: 'skrill', name: 'Skrill', site: 'www.skrill.com', match: /\bskrill\b/i },
]
export const providerSlug = (name) => providers.find((p) => p.match.test(name))?.slug
