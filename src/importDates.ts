// Turns spreadsheet rows into admin drafts. Pure (no zip/XML/DOM), see xlsx.ts for the file reading.
import { DEFAULT_HOLD_HOURS, localDate, monthDay, toIsraeli, bdayToIsraeli } from './dates.ts'
import { parseHold, type DataTab, type Values } from './drafts.ts'

/** A date-formatted number is kept as its serial: it is a wall-clock time without a time zone. */
export type Cell = string | number | { serial: number; date1904: boolean } | { error: string } | undefined
export interface SheetRow {
  row: number // as shown in Excel
  cells: Cell[]
}
export interface ImportRow extends Values {
  tab: DataTab
}
export interface ImportPlan {
  rows: ImportRow[]
  duplicates: number
  errors: { row: number; message: string }[]
  noTime: number
  past: number
  thisYear: number // birthdays whose date is in the current year: maybe really events
  ignored: string[] // columns that weren't used: the header, or the letter if it has none
}

export const MAX_ROWS = 1000

type Column = 'type' | 'name' | 'date' | 'time' | 'hold'
const HEADERS: Record<Column, string[]> = {
  type: ['סוג', 'סוג אירוע', 'סוג האירוע', 'קטגוריה', 'type', 'event type', 'category'],
  name: ['שם', 'שם מלא', 'כותרת', 'אירוע', 'שם האירוע', 'שם אירוע', 'name', 'full name', 'title', 'event', 'event name'],
  date: ['תאריך', 'תאריך האירוע', 'date', 'event date'],
  time: ['שעה', 'שעת התחלה', 'time', 'start time'],
  hold: ['שעות הצגה', 'שעות אחרי', 'hold', 'hold hours', 'hours after'],
}
// Also date columns, but they say the list is about birthdays.
const BIRTHDAY_HEADERS = ['יום הולדת', 'תאריך לידה', 'תאריך יום הולדת', 'birthday', 'birth date', 'birthdate', 'date of birth']

/** Lower case, without niqqud, direction marks, quotes, "(notes)" or extra spaces. */
export const norm = (c: Cell) =>
  typeof c !== 'string'
    ? ''
    : c
        .normalize('NFKC')
        .replace(/[\u0591-\u05bd\u05bf-\u05c7\u200e\u200f\u202a-\u202e\u2066-\u2069"'״׳*:]/g, '')
        .replace(/\(.*?\)/g, ' ')
        .replace(/[\s_\u05be-]+/g, ' ')
        .trim()
        .toLowerCase()

const isBlank = (c: Cell) => c === undefined || (typeof c === 'string' && !c.trim())
const p2 = (n: number) => String(n).padStart(2, '0')

interface Wall {
  y: number
  mo: number
  d: number
  time?: [number, number]
}

/** Excel serial → wall-clock date. Excel's 1900 calendar has a 29 Feb 1900 that never existed (serial 60). */
export function serialToWall(serial: number, date1904: boolean): Wall | null {
  if (!isFinite(serial) || serial < (date1904 ? 0 : 1)) return null
  const seconds = Math.round(serial * 86400)
  const day = Math.floor(seconds / 86400)
  if (!date1904 && day === 60) return null
  const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, day < 60 ? 31 : 30)
  const t = new Date(epoch + day * 864e5) // UTC only as a calendar, so no time zone is involved
  const minutes = Math.floor((seconds % 86400) / 60)
  const wall: Wall = { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate() }
  return seconds % 86400 ? { ...wall, time: [Math.floor(minutes / 60), minutes % 60] } : wall
}

const TIME = String.raw`(\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?`
const DMY = new RegExp(String.raw`^(\d{1,2})([/.-])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?:[\s,]+${TIME})?$`)
const ISO = new RegExp(String.raw`^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s]+${TIME})?$`)
const TIME_ONLY = new RegExp(`^${TIME}$`)

const timeOf = (h?: string, mi?: string): Wall['time'] => (h === undefined ? undefined : [+h, +mi!])
const clean = (s: string) => s.replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim()

/** year -1: not given; year < 100: two digits. Throws a message for the user. */
function parseDateCell(c: Cell): Wall {
  if (typeof c === 'number') throw 'the date is a plain number; format the cell as a date in Excel'
  if (typeof c === 'object') {
    if ('error' in c) throw `the date cell has ${c.error}`
    const w = serialToWall(c.serial, c.date1904)
    if (!w) throw 'the date is not valid'
    return w
  }
  const s = clean(c ?? '')
  let m = s.match(ISO)
  if (m) return { y: +m[1], mo: +m[2], d: +m[3], time: timeOf(m[4], m[5]) }
  m = s.match(DMY)
  if (m) return { d: +m[1], mo: +m[3], y: m[4] ? +m[4] : -1, time: timeOf(m[5], m[6]) }
  throw `can't read the date "${s}"; use DD/MM/YYYY`
}

function parseTimeCell(c: Cell): [number, number] | undefined {
  if (isBlank(c)) return undefined
  if (typeof c === 'object' && 'error' in c) throw `the time cell has ${c.error}`
  if (typeof c === 'object') {
    const min = Math.floor(Math.round((c.serial % 1) * 86400) / 60)
    return [Math.floor(min / 60) % 24, min % 60]
  }
  const m = typeof c === 'string' ? clean(c).match(TIME_ONLY) : null
  if (!m) throw `can't read the time "${c}"; use HH:mm`
  return [+m[1], +m[2]]
}

const NEED_PROGRAM = 'a competition needs its program: write FRC or FTC in the type column'
function parseType(c: Cell, open: DataTab, birthdayList: boolean): DataTab {
  if (isBlank(c)) {
    if (birthdayList && open !== 'birthdays') throw 'this looks like a birthday list: upload it on the Birthdays tab, or fill in the type'
    return open
  }
  const t = norm(c)
  if (['birthday', 'birthdays', 'יום הולדת', 'ימי הולדת'].includes(t)) return 'birthdays'
  const m = t.match(/^(?:(?:תחרות|אירוע|competition|event) )?(frc|ftc)(?: (?:competition|event))?$/)
  if (m) return m[1] as DataTab
  if (['competition', 'competitions', 'תחרות', 'תחרויות'].includes(t)) {
    if (open === 'birthdays') throw NEED_PROGRAM
    return open
  }
  throw `unknown type "${typeof c === 'string' ? c.trim() : 'value'}"; use FRC, FTC or birthday (יום הולדת)`
}

function parseText(c: Cell): string {
  if (typeof c === 'object') throw 'error' in c ? `the name cell has ${c.error}` : 'the name is a date'
  const s = String(c ?? '').replace(/\s+/g, ' ').trim()
  if (!s) throw 'the name is missing'
  return s
}

function parseHoldCell(c: Cell): string {
  if (isBlank(c)) return ''
  const n = typeof c === 'object' ? null : parseHold(String(c))
  if (n === null) throw 'hold hours must be a number, 0 or more'
  return String(n)
}

const columnLetter = (i: number): string => (i > 25 ? columnLetter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))

/** Finds the header row (a title above it is fine) and which column is which. */
function findColumns(rows: SheetRow[]) {
  for (const [i, r] of rows.slice(0, 10).entries()) {
    const found = new Map<Column, number>()
    let twice = ''
    let birthdayList = false
    const ignored: string[] = []
    r.cells.forEach((c, col) => {
      const h = norm(c)
      const isBday = BIRTHDAY_HEADERS.includes(h)
      const key = isBday ? 'date' : (Object.keys(HEADERS) as Column[]).find((k) => HEADERS[k].includes(h))
      if (!key) {
        if (typeof c === 'string' && c.trim()) ignored.push(c.trim())
        return
      }
      if (found.has(key)) twice = key
      found.set(key, col)
      birthdayList ||= isBday
    })
    if (!found.has('name') || !found.has('date')) continue
    if (twice) throw new Error(`Two columns could be the ${twice}. Keep only one of them and upload again.`)
    // Columns that hold something but have no name to report.
    const data = rows.slice(i + 1)
    const unnamed = new Set<number>()
    for (const { cells } of data)
      cells.forEach((c, col) => {
        const head = r.cells[col]
        if (!isBlank(c) && (isBlank(head) || typeof head !== 'string')) unnamed.add(col)
      })
    ignored.push(...[...unnamed].sort((a, b) => a - b).map((col) => `column ${columnLetter(col)}`))
    return { found, birthdayList, ignored, data }
  }
  throw new Error('No header row found. The first row must name the columns: שם / name and תאריך / date.')
}

const keyOf = (r: ImportRow) => JSON.stringify([r.tab, r.title.replace(/\s+/g, ' ').trim(), r.date])

/** Throws an Error if the sheet as a whole can't be used; row problems are listed in `errors`. */
export function planImport(sheet: SheetRow[], open: DataTab, existing: ImportRow[], now: Date): ImportPlan {
  const filled = sheet.filter((r) => r.cells.some((c) => !isBlank(c)))
  const { found, birthdayList, ignored, data } = findColumns(filled)
  if (data.length > MAX_ROWS) throw new Error(`The sheet has ${data.length} rows; the limit is ${MAX_ROWS}. Split the file.`)
  const plan: ImportPlan = { rows: [], duplicates: 0, errors: [], noTime: 0, past: 0, thisYear: 0, ignored }
  const seen = new Map(existing.map((r) => [keyOf(r), r.hold]))

  for (const { row, cells } of data) {
    const at = (c: Column) => (found.has(c) ? cells[found.get(c)!] : undefined)
    // Columns we don't know may hold notes; a row with nothing of ours in it isn't an entry.
    if ([...found.values()].every((c) => isBlank(cells[c]))) continue
    try {
      const tab = parseType(at('type'), open, birthdayList)
      const title = parseText(at('name'))
      if (isBlank(at('date'))) throw 'the date is missing'
      const w = parseDateCell(at('date'))
      const out: ImportRow = { tab, title, date: '', hold: '' }
      let when: Date | null = null
      let time: Wall['time']
      let thisYear = false
      if (tab === 'birthdays') {
        // Without a type or a birthday header the row is only a birthday because of the open tab, so check it could be one.
        if (isBlank(at('type')) && !birthdayList) {
          // 00:00 is what exports add to a plain date, so it says nothing.
          const timed = [w.time, parseTimeCell(at('time'))].some((t) => t && (t[0] || t[1]))
          const twoDigits = w.y >= 0 && w.y < 100
          const year = twoDigits ? w.y + (2000 + w.y > now.getFullYear() + 10 ? 1900 : 2000) : w.y // "75" is 1975, "31" is 2031
          if (timed || !isBlank(at('hold')) || year > now.getFullYear())
            throw 'this looks like an event, not a birthday: write FRC, FTC or birthday (יום הולדת) in the type column'
          // Excel completes a typed "15/03" with the current year, so this can be either.
          thisYear = year === now.getFullYear()
        }
        const md = w.y > 99 ? localDate(w.y, w.mo, w.d, 12) && monthDay(w.mo, w.d) : monthDay(w.mo, w.d)
        if (!md) throw 'the date is not a real day'
        out.date = bdayToIsraeli(md)
      } else {
        if (w.y < 0) throw 'the year is missing'
        if (w.y < 100) throw 'write the year with 4 digits'
        const t = parseTimeCell(at('time'))
        if (t && w.time && String(t) !== String(w.time)) throw 'the date and time columns give different times'
        time = t ?? w.time
        const [h, mi] = time ?? [0, 0]
        when = localDate(w.y, w.mo, w.d, h, mi)
        if (!when)
          throw h < 24 && mi < 60 && localDate(w.y, w.mo, w.d, 12)
            ? `${p2(h)}:${p2(mi)} doesn't exist that day (clock change)`
            : 'the date or time is not real'
        out.date = toIsraeli(when.toISOString())
        out.hold = parseHoldCell(at('hold'))
      }
      const key = keyOf(out)
      if (seen.has(key)) {
        if (out.hold && out.hold !== seen.get(key)) throw 'already exists with different hold hours; edit the existing row instead'
        plan.duplicates++
        continue
      }
      seen.set(key, out.hold || String(DEFAULT_HOLD_HOURS))
      plan.rows.push(out)
      if (thisYear) plan.thisYear++
      if (when && !time) plan.noTime++
      if (when && when < now) plan.past++
    } catch (e) {
      if (typeof e !== 'string') throw e
      plan.errors.push({ row, message: e })
    }
  }
  return plan
}
