// The window with all categories and the form of a single one.
import { categoryName } from '../../shared/category-names.mjs'
import { changeLabel, families, labelNames, parentOf, rules } from '../../shared/engine.mjs'
import { byName, t } from '../../shared/language.mjs'
import { removeShop } from '../../shared/merchants.mjs'
import { customColor, dot, familyColor, labelText, paint } from './category-look.mjs'
import { $, backLink, backToSettings, btn, dialog, esc, field, icon, modal, pick } from './dom.mjs'
import { app } from './state.mjs'
import { save } from './sync.mjs'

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
          app.data.pendingChoices &&= app.data.pendingChoices.filter((r) => r.cat !== old)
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
