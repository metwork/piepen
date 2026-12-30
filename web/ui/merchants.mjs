// The window with all merchants and the form of a single one.
import { categoryName } from '../../shared/category-names.mjs'
import { byName, countryName, number, t } from '../../shared/language.mjs'
import {
  changeShop,
  findShop,
  normalizeShop,
  removeShop,
  setShopCategory,
  setShopImage,
  shopIndex,
} from '../../shared/merchants.mjs'
import { categoryField } from './category-picker.mjs'
import {
  $,
  backLink,
  backToSettings,
  btn,
  dialog,
  esc,
  field,
  icon,
  modal,
  offerSaving,
  saveButton,
} from './dom.mjs'
import { pictureField, wirePicture } from './pictures.mjs'
import { shopBadge, shopImage } from './shops.mjs'
import { app } from './state.mjs'
import { inTurn, save, waitForSaving } from './sync.mjs'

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
  // Only the country tells merchants of the same name apart.
  const names = Map.groupBy(list, (item) => item.name)
  const place = ({ name, country }) =>
    country && names.get(name).length > 1 ? ' · ' + countryName(country) : ''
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
      n: number(items.length),
      all: number(list.length),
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
              esc(categoryName(assigned(item)) + place(item)) +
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

// With a draft the window takes up what was typed before saving the category failed.
function shopForm(item, back, draft) {
  const tag = 'shop:' + item?.id
  const action = item?.brand ? t('Restore default') : t('Remove merchant')
  const saved = {
    shopName: item?.name || '',
    shopCat: app.data.tags[tag] || item?.cat || '',
    aliases: item?.aliases.join(', ') || '',
    image: shopImage(item),
  }
  const value = { ...saved, ...draft }
  const form = modal(
    item ? t('Edit merchant') : t('New merchant'),
    backLink('back', t('Merchants')) +
      pictureField +
      field(t('Display name'), 'shopName', value.shopName, 'required maxlength="90"') +
      '<label>' +
      t('Category') +
      categoryField('shopCat', value.shopCat, item ? '' : t('Please choose')) +
      '</label>' +
      field(
        t('Other spellings (separated by commas)'),
        'aliases',
        value.aliases,
        'maxlength="1000" placeholder="' + t('e.g. Sample Market, Samplemarket') + '"',
      ) +
      '<p>' +
      t(
        'Also applies to earlier debits. What you assigned by hand stays. Names of payment services alone are too general.',
      ) +
      '</p>' +
      (item ? btn('resetShop', action, 'danger') : ''),
    (f) => {
      let id = item?.id
      // A picture alone makes no rule. That would change the categories of some bookings.
      if (!item || Object.keys(changes()).some((name) => name !== 'image')) {
        id = changeShop(app.data, id, f.shopName, f.shopCat, f.aliases.split(','))
        if (item) delete app.data.tags[tag]
      }
      setShopImage(app.data, id, picture.image)
      return save(t('Merchant saved'), back)
    },
  )
  $('[data-act=back]').onclick = back
  const { shopName, shopCat } = form.elements
  const picture = wirePicture(form, value.image, (image) =>
    shopBadge(shopName.value, item, { image }),
  )
  // Without a picture the letters of the name stand there.
  shopName.oninput = picture.show
  const choices = () => ({ ...Object.fromEntries(new FormData(form)), image: picture.image })
  const changes = () =>
    Object.fromEntries(Object.entries(choices()).filter(([name, v]) => v !== saved[name]))
  // A new merchant is saved in one piece.
  if (!item) return

  const { id } = item
  const reset = $('[data-act=resetShop]')
  const showReset = () => (reset.hidden = !(app.data.shops?.[id] || app.data.tags[tag]))
  reset.onclick = () => {
    const top = dialog.scrollTop
    modal(
      action + '?',
      backLink('back', t('Edit merchant')) +
        '<p>' +
        (saved.image
          ? t(
              'This removes your merchant rule and your picture for {name}. Your transactions stay.',
              { name: esc(item.name) },
            )
          : t('This removes your merchant rule for {name}. Your transactions stay.', {
              name: esc(item.name),
            })) +
        '</p>',
      () => {
        removeShop(app.data, id)
        return save(t('Merchant rule removed'), back)
      },
      action,
    )
    $('[data-act=back]').onclick = () => {
      dialog.replaceChildren(form)
      dialog.scrollTop = top
    }
  }
  // The category is saved as soon as it is chosen. All the rest can still be half typed, so it waits
  // for the button. Whoever takes the category back leaves nothing behind.
  const first = { cat: saved.shopCat, rule: app.data.shops?.[id], choice: app.data.tags[tag] }
  shopCat.onchange = () =>
    inTurn(() => {
      const cat = shopCat.value
      if (cat === saved.shopCat) return
      if (cat === first.cat) {
        app.data.shops = { ...app.data.shops, [id]: first.rule }
        if (!first.rule) delete app.data.shops[id]
        if (first.choice) app.data.tags[tag] = first.choice
      } else setShopCategory(app.data, id, cat)
      return save(t('Category saved'), (failed) => {
        if (!failed) {
          saved.shopCat = cat
          return showReset()
        }
        // The window shows what is really set, and what has been typed.
        shopCat.value = saved.shopCat
        const now = shopIndex(app.data).list.find((x) => x.id === id)
        return now ? shopForm(now, back, changes()) : back()
      })
    })
  // A click into a field counts as a change, so the window does not jump while somebody types.
  form.oninput = form.onclick = ({ target }) => {
    if (target.matches('input[name]')) offerSaving(target)
  }
  waitForSaving(form, '.primary, [data-act=back], [data-act=resetShop]')
  showReset()
  saveButton(form).hidden = !Object.keys(changes()).length
}
