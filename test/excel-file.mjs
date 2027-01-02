// Writes Excel files for the tests, such as the one Finanzguru exports.
import { crc32, deflateRawSync } from 'node:zlib'

const names = { '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }
const escape = (text) =>
  text.replace(/[&<>"\r]/g, (c) => '&' + (names[c] ?? '#' + c.charCodeAt(0)) + ';')
const place = (i) =>
  (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26))

// The sizes only stand in the list at the end, as in files that are written in one go.
function archive(files) {
  const parts = [],
    list = []
  let at = 0
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text)
    const packed = deflateRawSync(data)
    const head = Buffer.alloc(46)
    head.writeUInt32LE(0x02014b50)
    head.writeUInt16LE(8, 8)
    head.writeUInt16LE(8, 10)
    head.writeUInt32LE(crc32(data), 16)
    head.writeUInt32LE(packed.length, 20)
    head.writeUInt32LE(data.length, 24)
    head.writeUInt16LE(name.length, 28)
    head.writeUInt32LE(at, 42)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(8, 6)
    local.writeUInt16LE(8, 8)
    local.writeUInt16LE(name.length, 26)
    list.push(head, Buffer.from(name))
    parts.push(local, Buffer.from(name), packed)
    at += 30 + name.length + packed.length
  }
  const directory = Buffer.concat(list)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(list.length / 2, 8)
  end.writeUInt16LE(list.length / 2, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...parts, directory, end])
}

// Finanzguru writes its texts into the cells. Excel collects them in a list of their own, which is
// what a file looks like that somebody has saved again.
export function excelFile(lines, { shared = false, date1904 = false } = {}) {
  const texts = []
  const cell = (value, name) => {
    if (value === '') return '<c r="' + name + '"></c>'
    if (typeof value === 'number') return '<c r="' + name + '" s="2" t="n"><v>' + value + '</v></c>'
    if (!shared)
      return '<c r="' + name + '" t="inlineStr"><is><t>' + escape(value) + '</t></is></c>'
    return '<c r="' + name + '" t="s"><v>' + (texts.push(value) - 1) + '</v></c>'
  }
  const rows = lines.map(
    (line, y) =>
      '<row r="' +
      (y + 1) +
      '">' +
      line.map((value, x) => cell(value, place(x) + (y + 1))).join('') +
      '</row>',
  )
  return archive({
    'xl/workbook.xml':
      '<workbook><workbookPr date1904="' +
      date1904 +
      '"/><sheets><sheet name="Buchungen" sheetId="1" r:id="rId3"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
      '<Relationships><Relationship Id="rId1" Target="sharedStrings.xml"/><Relationship Id="rId3" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml':
      '<worksheet><sheetData>' + rows.join('') + '</sheetData></worksheet>',
    'xl/sharedStrings.xml':
      '<sst>' + texts.map((text) => '<si><t>' + escape(text) + '</t></si>').join('') + '</sst>',
  })
}

const titles = {
  date: 'Buchungstag',
  account: 'Referenzkonto',
  title: 'Name Referenzkonto',
  amount: 'Betrag',
  balance: 'Kontostand',
  currency: 'Waehrung',
  name: 'Beguenstigter/Auftraggeber',
  iban: 'IBAN Beguenstigter/Auftraggeber',
  note: 'Verwendungszweck',
  main: 'Analyse-Hauptkategorie',
  sub: 'Analyse-Unterkategorie',
  contract: 'Analyse-Vertrags-ID',
  transfer: 'Analyse-Umbuchung',
  excluded: 'Analyse-Vom frei verfuegbaren Einkommen ausgeschlossen',
  id: 'Buchungs-ID',
  original: 'Referenz-Original-ID',
  tags: 'Tags',
}
const usual = { currency: 'EUR', transfer: 'nein', excluded: 'nein' }
// Days count from 1899-12-30 and amounts are in euros. The latest booking stands first.
export function finanzguruFile(rows, options) {
  const lines = rows
    .map((r, i) => ({ id: 'b' + i, title: 'Girokonto', ...usual, ...r }))
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((r) => ({
      ...r,
      date: (Date.parse(r.date) - Date.parse('1899-12-30')) / 86400000,
      amount: r.amount / 100,
      balance: (r.balance ?? 0) / 100,
    }))
  const fields = Object.keys(titles)
  return excelFile(
    [Object.values(titles), ...lines.map((r) => fields.map((field) => r[field] ?? ''))],
    options,
  )
}
