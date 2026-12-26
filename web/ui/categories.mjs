import { categoryName } from '../../shared/category-names.mjs'
import {
  changeLabel,
  families,
  labelNames,
  parentOf,
  rules,
  unnamed,
} from '../../shared/engine.mjs'
import { byName, t } from '../../shared/language.mjs'
import { brandLogos } from '../logos.mjs'
import { providerName, providerSlug } from '../payment-providers.mjs'
import { shopFiles, shopIcon } from '../shop-icons.mjs'
import {
  calmName,
  changeShop,
  findShop,
  normalizeShop,
  paymentTitle,
  removeShop,
  setShopImage,
  shopIndex,
  shopSlug,
} from '../../shared/merchants.mjs'
import { payee, serviceOf } from '../../shared/payment-services.mjs'
import { categoryField } from './category-picker.mjs'
import { $, backLink, backToSettings, btn, dialog, esc, field, icon, modal, pick } from './dom.mjs'
import { pictureField, wirePicture } from './pictures.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'
import { withCircle } from './unseen.mjs'

const imageBadge = (src, look, lazy) =>
  '<span class="logo imageLogo ' +
  look +
  '" aria-hidden="true"><img ' +
  (lazy ? 'loading="lazy" ' : '') +
  'src="' +
  esc(src) +
  '" alt=""></span>'
const shopImage = (shop) => (shop && app.data.shopImages?.[shop.id]) || ''
// A lazy icon is only loaded near the visible part of its list.
export function shopBadge(name, shop, { service, image = shopImage(shop), lazy } = {}) {
  if (image) return imageBadge(image, 'full', lazy)
  // Without a picture of the user, icons from web/shops/ come first: the merchant's own, else that
  // of the payment service. Simple Icons logos and then initials fill the rest.
  const brand = shop?.brand
  const slug = [brand && shopSlug(brand), service || providerSlug(name)].find(
    (s) => s && Object.hasOwn(shopFiles, s),
  )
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

// The way back from a merchant leads to the list as it was left: with its search, its filter and at
// the same place.
export function manageShops({ term = '', own = false, top = 0 } = {}) {
  const list = shopIndex(app.data)
    .list.slice()
    .sort((a, b) => Number(!!b.edited) - Number(!!a.edited) || byName(a.name, b.name))
  const counts = new Map()
  for (const r of app.data.rows) {
    const shop = r.amount < 0 && !r.transfer && findShop(r, app.data)
    if (shop) counts.set(shop.id, (counts.get(shop.id) || 0) + 1)
  }
  const assigned = (item) => app.data.tags['shop:' + item.id] || item.cat
  modal(
    t('Manage merchants'),
    backToSettings() +
      btn('newShop', icon('plus') + t('Add merchant'), 'primary') +
      '<input type="search" id="shopQuery" placeholder="' +
      t('Search merchant or category') +
      '" aria-label="' +
      t('Search merchant or category') +
      '">' +
      '<label class="check"><input type="checkbox" id="myShops">' +
      t('Only merchants from my transactions') +
      '</label>' +
      '<small id="shopCount" aria-live="polite"></small><div class="shopList"></div>',
  )
  const box = $('.shopList')
  const search = $('#shopQuery')
  const mine = $('#myShops')
  const open = (item) => {
    const here = { term: search.value, own: mine.checked, top: box.scrollTop }
    shopForm(item, () => manageShops(here))
  }
  function refresh() {
    const q = normalizeShop(search.value)
    const items = list.filter(
      (item) =>
        (!mine.checked || counts.has(item.id)) &&
        normalizeShop(
          [item.name, ...item.aliases, categoryName(assigned(item))].join(' '),
        ).includes(q),
    )
    $('#shopCount').textContent = t('{n} of {all} merchants', {
      n: items.length,
      all: list.length,
    })
    box.innerHTML =
      items
        .map((item, i) =>
          btn(
            'shopItem-' + i,
            shopBadge(item.name, item, { lazy: true }) +
              '<span>' +
              esc(item.name) +
              '<small>' +
              esc(categoryName(assigned(item))) +
              (item.edited ? ' · ' + t('Your own rule') : '') +
              '</small></span>' +
              icon('right'),
            'shopItem',
          ),
        )
        .join('') || '<p>' + t('No matching merchant.') + '</p>'
    box.scrollTop = 0
    box.onclick = (e) => {
      const action = e.target.closest('button')?.dataset.act
      if (action) open(items[Number(action.slice(9))])
    }
  }
  $('[data-act=newShop]').onclick = () => open()
  search.value = term
  mine.checked = own
  search.oninput = mine.onchange = refresh
  refresh()
  box.scrollTop = top
}

function shopForm(item, back) {
  const tag = 'shop:' + item?.id
  const reset = item?.edited || app.data.tags[tag]
  const action = item?.brand ? t('Restore default') : t('Remove merchant')
  const own = shopImage(item)
  const given = {
    shopName: item?.name || '',
    shopCat: app.data.tags[tag] || item?.cat || '',
    aliases: item?.aliases.join(', ') || '',
  }
  const form = modal(
    item ? t('Edit merchant') : t('New merchant'),
    backLink('back', t('Merchants')) +
      pictureField +
      field(t('Display name'), 'shopName', given.shopName, 'required maxlength="90"') +
      '<label>' +
      t('Category') +
      categoryField('shopCat', given.shopCat, t('Please choose')) +
      '</label>' +
      field(
        t('Other spellings (separated by commas)'),
        'aliases',
        given.aliases,
        'maxlength="1000" placeholder="' + t('e.g. Sample Market, Samplemarket') + '"',
      ) +
      '<p>' +
      t(
        'Also applies to earlier debits. What you assigned by hand stays. Names of payment services alone are too general.',
      ) +
      '</p>' +
      (reset ? btn('resetShop', action, 'danger') : ''),
    (f) => {
      let id = item?.id
      const { image } = picture
      // A picture alone makes no rule. That would change the categories of some bookings.
      const onlyImage = item && image !== own && Object.keys(given).every((k) => f[k] === given[k])
      if (!onlyImage) {
        id = changeShop(app.data, id, f.shopName, f.shopCat, f.aliases.split(','))
        if (item) delete app.data.tags[tag]
      }
      setShopImage(app.data, id, image)
      return save(t('Merchant saved'), back)
    },
  )
  $('[data-act=back]').onclick = back
  const { shopName } = form.elements
  const picture = wirePicture(form, own, (image) => shopBadge(shopName.value, item, { image }))
  // Without a picture the letters of the name stand there.
  shopName.oninput = picture.show
  if (reset)
    $('[data-act=resetShop]').onclick = () => {
      modal(
        action + '?',
        backLink('back', t('Edit merchant')) +
          '<p>' +
          (own
            ? t(
                'This removes your merchant rule and your picture for {name}. Your transactions stay.',
                { name: esc(item.name) },
              )
            : t('This removes your merchant rule for {name}. Your transactions stay.', {
                name: esc(item.name),
              })) +
          '</p>',
        () => {
          removeShop(app.data, item.id)
          return save(t('Merchant rule removed'), back)
        },
        action,
      )
      $('[data-act=back]').onclick = () => shopForm(item, back)
    }
}

// Each main category has its own color. The values are in web/styles/base.css, the dark ones in web/styles/settings.css.
const familyColors = {
  Wohnen: ['home', '#0b7f63'],
  'Essen & Trinken': ['food', '#e3a51e'],
  Freizeit: ['leisure', '#b8442c'],
  Mobilität: ['mobility', '#4a93e0'],
  Finanzen: ['finance', '#6d3aa0'],
  Sparen: ['savings', '#b946b9'],
  Einnahmen: ['income', '#5c9a2e'],
  Lifestyle: ['lifestyle', '#3346d3'],
  Versicherungen: ['insurance', '#0b5484'],
  Drogerie: ['drugstore', '#25b5a8'],
  Gesundheit: ['health', '#f15574'],
  Haustiere: ['pets', '#75691a'],
  Kinder: ['kids', '#ed97ca'],
}
// Older versions stored this green even if no color had been chosen.
const legacyColor = '#126354'

function customColor(name) {
  const color = app.data.labels[name]?.color
  return /^#[a-f0-9]{6}$/i.test(color) && color.toLowerCase() !== legacyColor ? color : ''
}

function familyColor(name, parent = parentOf(app.data, name)) {
  return familyColors[parent || name] || ['other', '#7d8a84']
}

export function paint(name) {
  return (
    customColor(name) ||
    customColor(parentOf(app.data, name)) ||
    'var(--cat-' + familyColor(name)[0] + ')'
  )
}

export function labelText(name) {
  const symbol = app.data.labels[name]?.symbol
  return (symbol ? symbol + ' ' : '') + categoryName(name)
}

const dot = (name) => '<i class="catdot" style="background:' + paint(name) + '"></i>'
// A main category with its subcategories. Those only show a color if they have one of their own.
function family(main, children) {
  const entry = (name, content) =>
    '<button type="button" data-cat="' + esc(name) + '">' + content + '</button>'
  const own = (name) => paint(name) !== paint(main)
  return (
    '<div class="catFamily">' +
    entry(main, dot(main) + '<span>' + esc(labelText(main)) + '</span>' + icon('next')) +
    (children.length
      ? '<div>' +
        children
          .map((name) => entry(name, (own(name) ? dot(name) : '') + esc(labelText(name))))
          .join('') +
        '</div>'
      : '') +
    '</div>'
  )
}

// The way back from a category leads to the list as it was left: with its search and at the same
// place.
export function manage({ term = '', top = 0 } = {}) {
  const names = labelNames(app.data).sort((a, b) => byName(categoryName(a), categoryName(b)))
  // Changes from two devices can leave a category without its main category or below a subcategory.
  // It then stands on its own, so none is missing here.
  const parent = (name) => parentOf(app.data, name)
  const alone = (name) => !names.includes(parent(name))
  const mains = names.filter((name) => alone(name) || !alone(parent(name)))
  const inside = (main) => names.filter((name) => parent(name) === main)
  modal(
    t('Categories'),
    backToSettings() +
      '<div class="catTools"><input type="search" id="findCategory" aria-label="' +
      t('Search category') +
      '" placeholder="' +
      t('Search category') +
      '">' +
      '<button type="button" class="primary" data-cat="" aria-label="' +
      t('New category') +
      '">' +
      icon('plus') +
      t('New') +
      '</button></div>' +
      '<div class="catFamilies">' +
      mains.map((main) => family(main, inside(main))).join('') +
      '</div><p id="noCategories" hidden>' +
      t('No matching category.') +
      '</p>',
  )
  const search = $('#findCategory')
  const list = $('.catFamilies')
  // A main category that matches keeps all of its subcategories.
  search.oninput = () => {
    const typed = search.value.trim().toLowerCase()
    const matches = (el) => el.textContent.toLowerCase().includes(typed)
    for (const row of list.children) {
      const [main, ...children] = row.querySelectorAll('button')
      for (const child of children) child.hidden = !matches(main) && !matches(child)
      row.hidden = !matches(main) && children.every((child) => child.hidden)
    }
    list.hidden = [...list.children].every((row) => row.hidden)
    $('#noCategories').hidden = !list.hidden
  }
  search.value = term
  search.oninput()
  dialog.scrollTop = top
  $('dialog form').onclick = (e) => {
    const name = e.target.closest('[data-cat]')?.dataset.cat
    if (name === undefined) return
    const here = { term: search.value, top: dialog.scrollTop }
    labelForm(name, () => manage(here))
  }
}

function labelForm(old, back) {
  const builtin = Object.hasOwn(rules, old) || Object.hasOwn(families, old)
  const parents = labelNames(app.data).filter((k) => !parentOf(app.data, k) && k !== old)
  const children = old && labelNames(app.data).some((k) => parentOf(app.data, k) === old)
  const color = customColor(old) || customColor(parentOf(app.data, old)) || familyColor(old)[1]
  modal(
    old ? t('Edit category') : t('New category'),
    backLink('back', t('Categories')) +
      field(
        t('Name'),
        'labelName',
        categoryName(old),
        'maxlength="40" required ' + (builtin ? 'readonly' : ''),
      ) +
      (children
        ? '<p>' + t('Main category with subcategories') + '</p>'
        : '<label>' +
          t('Belongs to') +
          pick(
            'parent',
            {
              '': t('Main category of its own'),
              ...Object.fromEntries(parents.map((k) => [k, categoryName(k)])),
            },
            parentOf(app.data, old),
          ) +
          '</label>') +
      field(t('Color'), 'color', color, 'type="color"') +
      field(t('Symbol or emoji'), 'symbol', app.data.labels[old]?.symbol || '', 'maxlength="8"') +
      (old && !builtin ? btn('delLabel', t('Delete category'), 'danger') : ''),
    (f) => {
      changeLabel(app.data, old, builtin ? old : f.labelName.trim(), {
        parent: f.parent || '',
        color: f.color === color ? app.data.labels[old]?.color || '' : f.color,
        symbol: f.symbol.trim(),
      })
      app.filter = app.expenseSelection = ''
      return save(t('Category saved'), back)
    },
  )
  $('[data-act=back]').onclick = back
  if (old && !builtin)
    $('[data-act="delLabel"]').onclick = () => {
      modal(
        t('Delete category?'),
        backLink('back', t('Edit category')) +
          '<p>' +
          t('Its transactions are categorized again. Subcategories become main categories.') +
          '</p>',
        () => {
          for (const r of app.data.rows) if (r.cat === old) delete r.cat
          for (const plan of Object.values(app.data.plans)) if (plan.cat === old) delete plan.cat
          for (const k of Object.keys(app.data.tags))
            if (app.data.tags[k] === old) delete app.data.tags[k]
          for (const item of Object.values(app.data.labels))
            if (item.parent === old) item.parent = ''
          for (const [id, shop] of Object.entries(app.data.shops || {}))
            if (shop.cat === old) removeShop(app.data, id)
          delete app.data.labels[old]
          if (app.data.budgets) delete app.data.budgets[old]
          app.filter = app.expenseSelection = ''
          return save(t('Category deleted'), back)
        },
        t('Delete'),
      )
      $('[data-act=back]').onclick = () => labelForm(old, back)
    }
}
