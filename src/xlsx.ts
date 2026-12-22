// Minimal .xlsx reader (zip + XML, both with browser built-ins). Reads the first visible sheet.
import type { Cell, SheetRow } from './importDates.ts'

export const MAX_FILE = 5 * 1024 * 1024
const MAX_INFLATED = 20 * 1024 * 1024 // all parts together
const MAX_COLUMNS = 256

export interface Workbook {
  sheet: string
  rows: SheetRow[]
  otherSheets: string[] // visible, not read
}

const corrupt = () => new Error('This file is damaged or is not a real .xlsx file.')

function openZip(buf: ArrayBuffer) {
  const view = new DataView(buf)
  const bytes = new Uint8Array(buf)
  let end = buf.byteLength - 22
  const stop = Math.max(0, end - 0xffff)
  while (end >= stop && view.getUint32(end, true) !== 0x06054b50) end--
  if (end < stop) throw corrupt()

  const entries = new Map<string, { flags: number; method: number; packed: number; size: number; at: number }>()
  let p = view.getUint32(end + 16, true)
  for (let n = view.getUint16(end + 10, true); n > 0; n--) {
    if (view.getUint32(p, true) !== 0x02014b50) throw corrupt()
    const nameLen = view.getUint16(p + 28, true)
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen))
    entries.set(name.toLowerCase(), {
      flags: view.getUint16(p + 8, true),
      method: view.getUint16(p + 10, true),
      packed: view.getUint32(p + 20, true),
      size: view.getUint32(p + 24, true),
      at: view.getUint32(p + 42, true),
    })
    p += 46 + nameLen + view.getUint16(p + 30, true) + view.getUint16(p + 32, true)
  }

  let budget = MAX_INFLATED
  /** The part's XML, or null if there is no such part. */
  return async (path: string): Promise<Document | null> => {
    const e = entries.get(path.replace(/^\//, '').toLowerCase())
    if (!e) return null
    if (e.flags & 1) throw new Error('This file is password-protected. Remove the password and upload again.')
    if (view.getUint32(e.at, true) !== 0x04034b50 || (e.method !== 0 && e.method !== 8)) throw corrupt()
    const start = e.at + 30 + view.getUint16(e.at + 26, true) + view.getUint16(e.at + 28, true)
    if (start + e.packed > buf.byteLength) throw corrupt()
    let stream: ReadableStream<Uint8Array> = new Blob([bytes.subarray(start, start + e.packed)]).stream()
    if (e.method === 8) stream = stream.pipeThrough(new DecompressionStream('deflate-raw') as ReadableWritablePair<Uint8Array, Uint8Array>)

    // Count real output, not the declared size: a zip bomb lies about it.
    const decoder = new TextDecoder()
    const reader = stream.getReader()
    let text = ''
    let size = 0
    for (;;) {
      const { done, value } = await reader.read().catch(() => {
        throw corrupt()
      })
      if (done) break
      size += value.byteLength
      budget -= value.byteLength
      if (budget < 0) {
        void reader.cancel().catch(() => {})
        throw new Error('This file is too large once unpacked.')
      }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
    if (size !== e.size || /<!DOCTYPE/i.test(text)) throw corrupt()
    const xml = new DOMParser().parseFromString(text, 'application/xml')
    if (xml.getElementsByTagName('parsererror').length) throw corrupt()
    return xml
  }
}

// Prefixes and even namespaces differ between producers, so match on local names.
const all = (n: Document | Element, name: string) => [...n.getElementsByTagNameNS('*', name)]
const child = (n: Element, name: string) => [...n.children].find((c) => c.localName === name)
const isOn = (v: string | null) => v === '1' || v === 'true'

/** Text of a shared/inline string: all its runs, without phonetic hints. */
const richText = (n: Element) =>
  all(n, 't')
    .filter((t) => (t.parentNode as Element).localName !== 'rPh')
    .map((t) => t.textContent)
    .join('')
    .replace(/_x([0-9a-f]{4})_/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))

async function relationships(part: (p: string) => Promise<Document | null>, source: string) {
  const slash = source.lastIndexOf('/') + 1
  const xml = await part(`${source.slice(0, slash)}_rels/${source.slice(slash)}.rels`)
  return (xml ? all(xml, 'Relationship') : []).map((r) => ({
    id: r.getAttribute('Id'),
    type: (r.getAttribute('Type') ?? '').split('/').pop(),
    path: new URL(r.getAttribute('Target') ?? '', `http://x/${source}`).pathname.slice(1),
  }))
}

/** For each cell style: is it a date/time format? */
function dateStyles(xml: Document | null): boolean[] {
  const cellXfs = xml && all(xml, 'cellXfs')[0]
  if (!cellXfs) return []
  const custom = new Map(all(xml, 'numFmt').map((f) => [Number(f.getAttribute('numFmtId')), f.getAttribute('formatCode') ?? '']))
  return [...cellXfs.children].map((xf) => {
    const id = Number(xf.getAttribute('numFmtId'))
    const code = custom.get(id)
    if (code === undefined) return (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58)
    // Drop literals and [Red]/[$-40D] sections; [h] style durations still count.
    return /[dmyhs]/i.test(code.replace(/"[^"]*"|\\.|_.|\*.|\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, ''))
  })
}

async function readWorkbook(buf: ArrayBuffer): Promise<Workbook> {
  const part = openZip(buf)
  const main = (await relationships(part, '')).find((r) => r.type === 'officeDocument')?.path ?? 'xl/workbook.xml'
  const workbook = await part(main)
  if (!workbook) throw corrupt()
  const rels = await relationships(part, main)

  const visible = all(workbook, 'sheet')
    .filter((s) => (s.getAttribute('state') ?? 'visible') === 'visible')
    .map((s) => {
      const id = [...s.attributes].find((a) => a.localName === 'id' && a.namespaceURI)?.value
      return { name: s.getAttribute('name') ?? '', rel: rels.find((r) => r.id === id) }
    })
    .filter((s) => s.rel?.type === 'worksheet')
  if (!visible.length) throw new Error('This file has no visible sheet.')
  const sheet = await part(visible[0].rel!.path)
  if (!sheet) throw corrupt()

  const optional = async (type: string) => {
    const r = rels.find((x) => x.type === type)
    return r ? part(r.path) : null
  }
  const stringsXml = await optional('sharedStrings')
  const strings = stringsXml ? all(stringsXml, 'si').map(richText) : []
  const isDate = dateStyles(await optional('styles'))
  const date1904 = all(workbook, 'workbookPr').some((p) => isOn(p.getAttribute('date1904')))

  const cellValue = (c: Element): Cell => {
    const type = c.getAttribute('t') ?? 'n'
    if (type === 'inlineStr') return richText(c)
    const v = child(c, 'v')?.textContent ?? ''
    if (!v) return type !== 'str' && child(c, 'f') ? { error: 'a formula without a saved result; open and save the file in Excel' } : undefined
    if (type === 's') {
      if (!(Number(v) in strings)) throw corrupt()
      return strings[Number(v)]
    }
    if (type === 'e') return { error: `an Excel error (${v})` }
    if (type === 'b') return isOn(v) ? 'TRUE' : 'FALSE'
    if (type !== 'n') return v // str, and d (ISO text)
    const n = Number(v)
    if (!isFinite(n)) throw corrupt()
    return isDate[Number(c.getAttribute('s') ?? 0)] ? { serial: n, date1904 } : n
  }

  const rows: SheetRow[] = []
  let row = 0
  for (const r of all(sheet, 'row')) {
    row = Number(r.getAttribute('r')) || row + 1
    const cells: Cell[] = []
    let col = -1
    for (const c of r.children) {
      if (c.localName !== 'c') continue
      // Empty cells are simply left out of the file, so the position comes from "C5".
      const ref = c.getAttribute('r')?.match(/^[A-Z]+/)?.[0]
      col = ref ? [...ref].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1 : col + 1
      if (col >= MAX_COLUMNS) break
      const value = cellValue(c)
      if (value !== undefined) cells[col] = value
    }
    if (cells.length) rows.push({ row, cells: Array.from(cells) })
  }
  return { sheet: visible[0].name, rows, otherSheets: visible.slice(1).map((s) => s.name) }
}

/** Reads the first visible sheet. Every rejection carries a message meant for the user. */
export async function readXlsx(file: File): Promise<Workbook> {
  if (file.size > MAX_FILE) throw new Error('The file is larger than 5 MB.')
  const buf = await file.arrayBuffer()
  const head = new Uint8Array(buf, 0, Math.min(4, buf.byteLength)).join()
  if (head === '208,207,17,224') {
    // Old binary container: a real .xls, or a password-protected .xlsx wrapped in one.
    if (new TextDecoder('utf-16le').decode(buf.slice(0, buf.byteLength & ~1)).includes('EncryptedPackage'))
      throw new Error('This file is password-protected. Remove the password and upload again.')
    throw new Error('This is an old .xls file. In Excel choose Save As → Excel Workbook (.xlsx) and upload that.')
  }
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Only .xlsx files can be uploaded. In Excel choose Save As → Excel Workbook (.xlsx).')
  if (typeof DecompressionStream === 'undefined') throw new Error('This browser is too old to read Excel files. Please update it.')
  try {
    return await readWorkbook(buf)
  } catch (e) {
    throw e instanceof RangeError || e instanceof TypeError ? corrupt() : e // offsets pointing outside the file
  }
}
