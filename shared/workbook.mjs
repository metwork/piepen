// Reads the first sheet of an Excel file. Such a file is a zip archive of XML files, and every
// browser can unpack those on its own.
import { day } from './dates.mjs'

// No part of a real file is larger. It only stops a broken one.
const largest = 300e6

// The archive lists its files at the end.
function archive(buffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  let end = bytes.length - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw Error('No zip archive')
  const files = new Map()
  let at = view.getUint32(end + 16, true)
  for (let left = view.getUint16(end + 10, true); left; left--) {
    const [name, extra, comment] = [28, 30, 32].map((field) => view.getUint16(at + field, true))
    const start = view.getUint32(at + 42, true)
    const data = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
    files.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), {
      packed: view.getUint16(at + 10, true) !== 0,
      size: view.getUint32(at + 24, true),
      bytes: bytes.subarray(data, data + view.getUint32(at + 20, true)),
    })
    at += 46 + name + extra + comment
  }
  return async (name) => {
    const file = files.get(name)
    if (!file) return ''
    if (file.size > largest) throw Error('Too large')
    const stream = new Blob([file.bytes]).stream()
    return new Response(
      file.packed ? stream.pipeThrough(new DecompressionStream('deflate-raw')) : stream,
    ).text()
  }
}

const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const plain = (xml) =>
  xml
    .replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, name) =>
      hex || number
        ? String.fromCodePoint(hex ? parseInt(hex, 16) : +number)
        : (entities[name] ?? all),
    )
    // Excel writes characters that XML does not allow in this way.
    .replace(/_x([\da-f]{4})_/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
const attribute = (tag, name) => new RegExp('\\b' + name + '="([^"]*)"').exec(tag)?.[1] ?? ''
// A text can consist of several pieces, each with a look of its own.
const pieces = (xml) =>
  [...xml.matchAll(/<t\b[^>]*?(?:\/>|>(.*?)<\/t>)/gs)].map(([, text]) => plain(text || '')).join('')
// "C" is the third column.
const column = (name) => [...name].reduce((n, letter) => n * 26 + letter.charCodeAt(0) - 64, 0) - 1

// The lines of the sheet as lists of texts, and the day its dates count from.
export async function readSheet(buffer) {
  const read = archive(buffer)
  const book = await read('xl/workbook.xml')
  const links = await read('xl/_rels/workbook.xml.rels')
  const id = attribute(/<sheet\b[^>]*>/.exec(book)?.[0], '\\w+:id')
  const link = links.match(/<Relationship\b[^>]*>/g)?.find((tag) => attribute(tag, 'Id') === id)
  if (!link) throw Error('No sheet')
  const target = attribute(link, 'Target')
  const sheet = await read(target.startsWith('/') ? target.slice(1) : 'xl/' + target)
  // Files that were saved in Excel keep their texts in one list for all cells.
  const shared = [
    ...(await read('xl/sharedStrings.xml')).matchAll(/<si\b[^>]*?(?:\/>|>(.*?)<\/si>)/gs),
  ].map(([, text]) => pieces((text || '').replace(/<rPh\b.*?<\/rPh>/gs, '')))
  const rows = []
  for (const [, line] of sheet.matchAll(/<row\b[^>]*>(.*?)<\/row>/gs)) {
    const cells = []
    for (const [, tag, content] of line.matchAll(/<c\b([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)) {
      if (!content) continue
      const type = /\bt="(\w+)"/.exec(tag)?.[1]
      const value = /<v\b[^>]*>(.*?)<\/v>/s.exec(content)?.[1] ?? ''
      cells[column(/\br="([A-Z]+)/.exec(tag)?.[1] ?? '')] =
        type === 's' ? shared[+value] : type === 'inlineStr' ? pieces(content) : plain(value)
    }
    rows.push(cells)
  }
  const later = /^(?:1|true)$/.test(attribute(/<workbookPr\b[^>]*>/.exec(book)?.[0], 'date1904'))
  return { rows, epoch: later ? '1904-01-01' : '1899-12-30' }
}
// Excel counts the days. A file from another program can hold a text instead.
export function sheetDay(value, epoch) {
  if (/^\d+(?:\.\d+)?$/.test(value)) return day(epoch, Math.floor(+value))
  const german = /^(\d\d)\.(\d\d)\.(\d{4})/.exec(value)
  return german ? german.slice(1).reverse().join('-') : value.slice(0, 10)
}
