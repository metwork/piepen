// Three-way merge of two edits of the same saved state. A device saves the whole
// state, so a bank sync or another device in between would otherwise reject the edit.
// Only a value that both sides changed differently is a conflict.

// The server derives these values. When both sides differ, its version is current.
const serverOwned = new Set([
  'archive',
  'balance',
  'balanceType',
  'balanceAt',
  'transactionsAt',
  'partial',
  'shortDays',
  'ml',
  'mlStats',
  'pending',
  'pendingReport',
  'syncThrough',
  'updated',
])

export class MergeConflict extends Error {
  constructor(path) {
    super('Conflicting changes at ' + path)
    this.path = path
  }
}

const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)

function equal(a, b) {
  if (a === b) return true
  if (Array.isArray(a))
    return Array.isArray(b) && a.length === b.length && a.every((v, i) => equal(v, b[i]))
  if (!isObject(a) || !isObject(b)) return false
  const keys = Object.keys(a).filter((k) => a[k] !== undefined)
  return (
    keys.length === Object.keys(b).filter((k) => b[k] !== undefined).length &&
    keys.every((k) => equal(a[k], b[k]))
  )
}

// Array items are matched by a stable identity, so additions on both sides survive.
// The same new item added on both sides counts once, like any identical change.
function identity(item) {
  if (!isObject(item)) return JSON.stringify(item)
  if (typeof item.id === 'string') return 'id:' + item.id
  if (typeof item.account === 'string' && typeof item.date === 'string')
    return JSON.stringify(
      item.bankId
        ? [item.account, item.bankId]
        : [item.account, item.date, item.name, item.amount, item.note ?? ''],
    )
  return JSON.stringify(item)
}
function index(list) {
  const seen = new Map(),
    items = new Map()
  for (const item of list) {
    const key = identity(item)
    const n = (seen.get(key) || 0) + 1
    seen.set(key, n)
    items.set(key + '#' + n, item)
  }
  return items
}

function mergeArrays(base, mine, theirs, path) {
  const [b, m, t] = [base, mine, theirs].map(index)
  // Keep the order of the side that reordered, otherwise the newer one.
  const reordered = !equal(
    [...m.keys()].filter((k) => b.has(k)),
    [...b.keys()].filter((k) => m.has(k)),
  )
  const order = [...new Set([...(reordered ? m : t).keys(), ...t.keys(), ...m.keys()])]
  const result = []
  for (const key of order) {
    const value = mergeValue(b.get(key), m.get(key), t.get(key), path + '[' + key + ']', '')
    if (value !== undefined) result.push(value)
  }
  return result
}

function mergeValue(base, mine, theirs, path, key) {
  if (equal(mine, theirs) || equal(base, mine)) return theirs
  if (equal(base, theirs)) return mine
  if (serverOwned.has(key)) return theirs
  if (isObject(mine) && isObject(theirs)) {
    const from = isObject(base) ? base : {}
    const result = {}
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const value = mergeValue(from[k], mine[k], theirs[k], path + '.' + k, k)
      if (value !== undefined) result[k] = value
    }
    return result
  }
  if (Array.isArray(mine) && Array.isArray(theirs))
    return mergeArrays(Array.isArray(base) ? base : [], mine, theirs, path)
  throw new MergeConflict(path)
}

// Returns the merged state, or throws MergeConflict.
export function mergeStates(base, mine, theirs) {
  return mergeValue(base, mine, theirs, 'state', '')
}
