// The texts of the app are written in English in the code, and every other language has a file in
// shared/languages. This checks that the two belong together.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { parsers } from 'prettier/plugins/babel'
import { explain } from '../server/bank-diagnostics.mjs'
import { labelNames } from '../shared/categories.mjs'
import { categoryName, english } from '../shared/category-names.mjs'
import { cents } from '../shared/dates.mjs'
import {
  byName,
  languages,
  listed,
  locale,
  ordinal,
  plural,
  setLanguage,
  t,
  translator,
} from '../shared/language.mjs'

const root = new URL('../', import.meta.url)
const modules = (folder) =>
  readdirSync(new URL(folder, root))
    .filter((name) => name.endsWith('.mjs'))
    .map((name) => folder + name)
const interfaceFiles = ['web/app.mjs', ...modules('web/ui/')]
const serverFiles = ['server.mjs', ...modules('server/')]
const files = [...interfaceFiles, ...serverFiles, ...modules('shared/'), ...modules('scripts/')]
const translations = new Map()
for (const file of modules('shared/languages/'))
  translations.set(file, (await import(new URL(file, root))).default)

// Calls visit with every node of a file and with the nodes around it, the closest first.
function walk(node, visit, around = []) {
  if (Array.isArray(node)) return node.forEach((x) => walk(x, visit, around))
  if (typeof node?.type !== 'string') return
  visit(node, around)
  for (const [key, value] of Object.entries(node))
    if (!['loc', 'comments', 'tokens', 'errors'].includes(key))
      walk(value, visit, [node, ...around])
}
// The texts that an expression can stand for.
function literals(node) {
  if (node?.type === 'StringLiteral') return [node.value]
  if (node?.type === 'ConditionalExpression')
    return [node.consequent, node.alternate].flatMap(literals)
  if (node?.type === 'MemberExpression' && node.object.type === 'ObjectExpression')
    return node.object.properties.flatMap((p) => literals(p.value))
  return []
}
const isCall = (node) => /^(Call|New)Expression$/.test(node.type)
const nameOf = (call) => call?.callee.name ?? call?.callee.property?.name
const translates = (call) => ['t', 'plural'].includes(nameOf(call))

// Every text with the names of the values it is shown with. What is not written into the call, like
// a message of the server, has none.
const texts = new Map()
const add = (text, values) => texts.set(text, [...(texts.get(text) || []), values])
// Where t() gets a text that stands elsewhere, and words that are shown without t().
const elsewhere = new Set()
const loose = []
// Names and keys that are the same in every language.
const untranslated = [
  'Allowed redirect URLs',
  'Application ID',
  'Apple Services',
  'ArrowLeft',
  'ArrowRight',
  'CompressionStream',
  'Email for data protection matters',
  'Enable Banking',
  'End',
  'Enter',
  'Escape',
  'Home',
  'Notification',
  'Picture without a size',
  'Piepen',
  'Piepen.csv',
  'Production',
  'PushManager',
  'Sandbox',
  'Sparkonto',
]
for (const file of files) {
  const code = readFileSync(new URL(file, root), 'utf8')
  const { program } = await parsers.babel.parse(code, { originalText: code })
  walk(program, (node, around) => {
    if (isCall(node) && translates(node)) {
      const [first, ...rest] = node.arguments
      const several = nameOf(node) === 'plural'
      const [shown, values] = several ? [rest.slice(0, 2), rest[2]] : [[first], rest[0]]
      const written = values ? values.properties : []
      const names = written?.every((p) => p.type === 'ObjectProperty')
        ? [...written.map((p) => p.key.name), ...(several ? ['n'] : [])]
        : null
      const found = shown.flatMap(literals)
      for (const text of found) add(text, names)
      if (!found.length) elsewhere.add(file)
    }
    const call = around.find(isCall)
    const words = { StringLiteral: node.value, TemplateElement: node.value?.raw }[node.type]
    if (!words || around[0].key === node || translates(call)) return
    // The server answers with whole sentences. Others only stand in its log.
    const sentence = /^\p{Lu}.*\.$/u.test(words)
    const logged = ['Error', 'log', 'warn'].includes(nameOf(call))
    if (serverFiles.includes(file) && sentence && !logged) add(words, null)
    if (file.startsWith('shared/') && sentence) loose.push(file + ':' + node.loc.start.line)
    // The example has bookings from Germany in every language.
    if (!interfaceFiles.includes(file) || file.endsWith('/state.mjs')) return
    // What is left of the HTML without its tags.
    const shown = words.replace(/<[^>]*>?|^[^<]*"[^<]*>|&\w+;/g, ' ').trim()
    if (/(^|[\s·(„“])\p{Lu}\p{Ll}/u.test(shown) && !untranslated.includes(shown))
      loose.push(file + ':' + node.loc.start.line + ' ' + shown)
  })
}
add(explain({}).message, null)
for (const text of Object.values(english)) add(text, null)

test('Every text can be translated and is there in every language', () => {
  assert.deepEqual(loose, [], 'shown without t()')
  // What a notification says, the names of categories, ordinal numbers and answers of the server.
  assert.deepEqual([...elsewhere].sort(), [
    'server/access.mjs',
    'shared/category-names.mjs',
    'shared/language.mjs',
    'web/ui/bank-status.mjs',
    'web/ui/sync.mjs',
  ])
  const others = Object.keys(languages).filter((id) => id !== 'en')
  assert.deepEqual(
    [...translations.keys()].sort(),
    others.map((id) => 'shared/languages/' + id + '.mjs').sort(),
  )
  for (const [file, known] of translations) {
    const missing = [...texts.keys()].filter((text) => !Object.hasOwn(known, text))
    assert.deepEqual(missing, [], 'missing in ' + file)
    const left = Object.keys(known).filter((text) => !texts.has(text))
    assert.deepEqual(left, [], 'no longer used in ' + file)
  }
})

test('Every value a text shows is there in every language', () => {
  const holes = (text) => new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))
  for (const [text, uses] of texts)
    for (const names of uses) {
      const given = names ? new Set(names) : holes(text)
      for (const shown of [text, ...[...translations.values()].map((known) => known[text] ?? '')])
        assert.deepEqual([...holes(shown).difference(given)], [], shown)
    }
})

test('Texts, numbers and lists follow the language', async (test) => {
  test.after(() => setLanguage('en'))
  const examples = () => [
    t('Accounts'),
    t('Balance|fetched'),
    t('{done} of {total} banks done', { done: 2, total: 5 }),
    plural(1, '{n} account', '{n} accounts'),
    plural(1200, '{n} account', '{n} accounts'),
    [1, 2, 3, 4, 11, 21].map(ordinal).join(' '),
    listed(['A', 'B', 'C']),
  ]
  assert.deepEqual(examples(), [
    'Accounts',
    'Balance',
    '2 of 5 banks done',
    '1 account',
    '1,200 accounts',
    '1st 2nd 3rd 4th 11th 21st',
    'A, B and C',
  ])
  await setLanguage('de')
  assert.deepEqual(examples(), [
    'Konten',
    'Saldo',
    '2 von 5 Banken fertig',
    '1 Konto',
    '1.200 Konten',
    '1. 2. 3. 4. 11. 21.',
    'A, B und C',
  ])
  assert.deepEqual(['Zoo', 'Äpfel', 'Bus'].sort(byName), ['Äpfel', 'Bus', 'Zoo'])
  // A language that does not exist, for example one of a later version.
  await setLanguage('xx')
  assert.equal(t('Accounts'), 'Accounts')
  // The server translates single texts without changing the language of the others.
  const inGerman = await translator('de')
  assert.deepEqual([inGerman('Accounts'), t('Accounts')], ['Konten', 'Accounts'])
})

test('Amounts can be entered as they are shown', async (test) => {
  test.after(() => setLanguage('en'))
  for (const language of Object.keys(languages)) {
    await setLanguage(language)
    assert.ok(locale, 'the way ' + language + ' writes numbers')
    for (const amount of [5, 1250, -123456, 123456700]) {
      const shown = (amount / 100).toLocaleString(locale, { style: 'currency', currency: 'EUR' })
      assert.equal(cents(shown), amount, shown)
    }
    // The other notation is understood as long as it is clear.
    for (const text of ['1.234,50', '1,234.50', '1234,5', '1234.50'])
      assert.equal(cents(text), 123450, language + ' ' + text)
  }
  assert.throws(() => cents('1,234'), { message: 'Ungültiger Betrag' })
  await setLanguage('en')
  assert.equal(cents('1,234'), 123400)
  assert.throws(() => cents('1.234'), { message: 'Invalid amount' })
})

test('Built-in categories are stored in German and shown in both languages', async (test) => {
  test.after(() => setLanguage('en'))
  const builtIn = labelNames({ labels: {} })
  assert.deepEqual(Object.keys(english).sort(), builtIn.toSorted())
  const shown = builtIn.map(categoryName)
  assert.equal(new Set(shown).size, builtIn.length, 'every name is clear')
  assert.equal(categoryName('Lebensmittel'), 'Groceries')
  assert.equal(categoryName('Muster'), 'Muster', 'own categories keep their name')
  await setLanguage('de')
  assert.deepEqual(builtIn.map(categoryName), builtIn)
})
