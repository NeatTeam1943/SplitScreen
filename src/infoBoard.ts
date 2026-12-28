// InfoBoard: which sheet, where it shows, and how its rows are read. Pure (no Firebase/DOM) so it can be
// unit-tested directly with `node --test`; the network part is in infoSheet.ts.
import { norm } from './importDates.ts'

export type InfoKind = 'food' | 'duty'
export type Place = 'birthdays' | 'stream'
/** What replaces each quadrant; null leaves the normal view. Stored in settings/infoBoard. */
export type Placement = Record<Place, InfoKind | null>

export const isKind = (v: unknown): v is InfoKind => v === 'food' || v === 'duty'
export const readPlacement = (d: Partial<Record<Place, unknown>> | undefined): Placement => ({
  birthdays: isKind(d?.birthdays) ? d.birthdays : null,
  stream: isKind(d?.stream) ? d.stream : null,
})
/** Shows `kind` in `place` (or nowhere). It is only ever in one place; the other content keeps its own. */
export const place = (now: Placement, kind: InfoKind, at: Place | null): Placement => ({
  birthdays: at === 'birthdays' ? kind : now.birthdays === kind ? null : now.birthdays,
  stream: at === 'stream' ? kind : now.stream === kind ? null : now.stream,
})

export interface InfoDoc {
  id: string
  infoName?: unknown
  sheetLink?: unknown
}
const NAMES: Record<InfoKind, string[]> = { food: ['food', 'אוכל'], duty: ['תורנים', 'duty'] }

export type InfoError =
  | 'db' // the infoBoard collection could not be read
  | 'no-doc'
  | 'many-docs'
  | 'no-link'
  | 'bad-link'
  | 'offline' // Google Sheets can't be reached
  | 'denied' // it can, but won't let this page read the sheet: Restricted
  | 'missing'
  | 'unavailable'
  | 'malformed' // an answer, but not a table (e.g. a sign-in page)
  | 'layout' // a table without the expected headers

const docsOf = (docs: InfoDoc[], kind: InfoKind) => docs.filter((d) => typeof d.infoName === 'string' && NAMES[kind].includes(norm(d.infoName)))

/** Where a new link for this content is saved: its one document, or a new one. Null if there are several. */
export function linkTarget(docs: InfoDoc[], kind: InfoKind): { id: string; infoName: string } | null {
  const found = docsOf(docs, kind)
  if (found.length > 1) return null
  return found.length ? { id: found[0].id, infoName: String(found[0].infoName) } : { id: kind, infoName: NAMES[kind][0] }
}

/** The one document for this content. Never picks between two. */
export function findLink(docs: InfoDoc[], kind: InfoKind): { link: string } | { error: InfoError } {
  const found = docsOf(docs, kind)
  if (found.length !== 1) return { error: found.length ? 'many-docs' : 'no-doc' }
  const link = found[0].sheetLink
  if (typeof link !== 'string' || !link.trim()) return { error: 'no-link' }
  return { link: link.trim() }
}

// Only these columns are ever requested, so other tables beside them are not even downloaded.
const COLUMNS: Record<InfoKind, { last: string; count: number }> = { duty: { last: 'D', count: 4 }, food: { last: 'I', count: 9 } }

/** CSV address for a normal Google Sheets link, or null for anything else. */
export function csvUrl(link: string, kind: InfoKind): string | null {
  let u: URL
  try {
    u = new URL(link)
  } catch {
    return null
  }
  const id = u.pathname.match(/^\/(?:a\/[^/]+\/)?spreadsheets\/(?:u\/\d+\/)?d\/([\w-]{20,})(?:\/|$)/)?.[1]
  if (u.protocol !== 'https:' || u.hostname !== 'docs.google.com' || !id) return null
  const gid = new URLSearchParams(u.hash.slice(1)).get('gid') ?? u.searchParams.get('gid')
  // Without a gid Google uses the first tab.
  const tab = gid && /^\d+$/.test(gid) ? `&gid=${gid}` : ''
  return `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${tab}&range=A1:${COLUMNS[kind].last}`
}

/** RFC 4180. Null if a quote is never closed (a cut-off answer). */
export function parseCsv(text: string): string[][] | null {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  const s = text.replace(/^\ufeff/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (s[i + 1] === '"') cell += s[++i]
      else quoted = false
    } else if (c === '"' && !cell) quoted = true
    else if (c === ',') {
      row.push(cell)
      cell = ''
    } else if (c === '\n') {
      rows.push([...row, cell.replace(/\r$/, '')])
      row = []
      cell = ''
    } else cell += c
  }
  if (quoted) return null
  if (cell || row.length) rows.push([...row, cell.replace(/\r$/, '')])
  return rows
}

export interface Entry {
  day: string // YYYY-MM-DD, a calendar day without a time zone
  people: string[]
  /** Food: what they bring. Duty: the substitutes. */
  extra: string
}
export interface InfoSheet {
  entries: Entry[]
  /** Sheet row numbers that hold something but no readable date. */
  skipped: number[]
  /** Which columns were used. */
  used: string
}

const tidy = (s = '') => s.replace(/[\u200b-\u200f\ufeff\u202a-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim()
const utc = (day: string) => new Date(`${day}T00:00:00Z`) // UTC only as a calendar
const addDays = (day: string, n: number) => new Date(utc(day).getTime() + n * 864e5).toISOString().slice(0, 10)

/** "22/12/2026" → "2026-12-22"; '' if it isn't a real day. */
export function sheetDay(text: string): string {
  const m = tidy(text).match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (!m) return ''
  const day = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  const d = utc(day)
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day ? day : ''
}

interface Columns {
  date: number
  used: string // for the mentor, e.g. "date A, names D+E and F+G, brings I"
  read: (cells: string[]) => Omit<Entry, 'day'>
}
const letter = (i: number) => String.fromCharCode(65 + i)
/** Every position of a header; an optional number tells repeated ones apart ("שם פרטי 2"). */
const find = (h: string[], names: string[]) => h.flatMap((t, i) => (names.includes(t.replace(/[? ]*\d*$/, '')) ? [i] : []))

const DATE = ['תאריך', 'date']
const FIRST = ['שם פרטי', 'שם', 'פרטי', 'first name', 'name']
const LAST = ['שם משפחה', 'משפחה', 'surname', 'last name', 'family name']
const BRINGS = ['מה מביאים', 'מה מביא', 'מה מביאה', 'מביאים', 'מביא', 'מה להביא', 'אוכל', 'האוכל', 'מאכל', 'what they bring', 'brings', 'food']

// Headers must match exactly, and nothing may be missing or double. A CSV doesn't say which columns are hidden,
// so a looser match could put a hidden column (allergies, say) on the wall, or drop a person without a word.
function dutyColumns(h: string[]): Columns | null {
  const [[date, ...d], [names, ...n], [subs, ...s]] = [find(h, DATE), find(h, ['תורנים']), find(h, ['מחליפים'])]
  if ([date, names, subs].includes(undefined as never) || d.length || n.length || s.length) return null
  return {
    date,
    used: `date ${letter(date)}, תורנים ${letter(names)}, מחליפים ${letter(subs)}`,
    read: (c) => ({ people: tidy(c[names]).split(/[+\uff0b]/).map(tidy).filter(Boolean), extra: tidy(c[subs]) }),
  }
}
function foodColumns(h: string[]): Columns | null {
  const [dates, first, last, brings] = [DATE, FIRST, LAST, BRINGS].map((names) => find(h, names))
  // Two people, each a first name with its surname right beside it.
  if (dates.length !== 1 || brings.length !== 1 || first.length !== 2 || last.length !== 2 || first.some((f, i) => last[i] !== f + 1)) return null
  return {
    date: dates[0],
    used: `date ${letter(dates[0])}, names ${first.map((f) => `${letter(f)}+${letter(f + 1)}`).join(' and ')}, brings ${letter(brings[0])}`,
    read: (c) => ({ people: first.map((f) => tidy(`${c[f] ?? ''} ${c[f + 1] ?? ''}`)).filter(Boolean), extra: tidy(c[brings[0]]) }),
  }
}

/** Reads to the end of the sheet, whatever its length. If the expected headers are not there: the ones that are. */
export function readSheet(rows: string[][], kind: InfoKind): InfoSheet | { headers: string[] } {
  const cut = rows.map((r) => r.slice(0, COLUMNS[kind].count))
  // Duty headers are in row 1, food's in row 4; a few rows of slack in case a title row is added.
  const heads = cut.slice(0, 10).map((r) => r.map(norm))
  for (const [at, h] of heads.entries()) {
    const columns = kind === 'duty' ? dutyColumns(h) : foodColumns(h)
    if (!columns) continue
    const sheet: InfoSheet = { entries: [], skipped: [], used: columns.used }
    cut.slice(at + 1).forEach((cells, i) => {
      const e = columns.read(cells)
      if (!e.people.length && !e.extra) return // nothing planned: blank, or a date filled in ahead
      const text = cells[columns.date] ?? ''
      const day = sheetDay(text)
      if (day) sheet.entries.push({ day, ...e })
      else if (!DATE.includes(norm(text))) sheet.skipped.push(at + 2 + i) // not the headers repeated
    })
    return sheet
  }
  const at = heads.findIndex((h) => find(h, DATE).length)
  return { headers: at < 0 ? [] : cut[at].flatMap((c, i) => (tidy(c) ? [`${letter(i)} ${tidy(c)}`] : [])) }
}

const israelDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' })
/** Today in Israel, whatever the device's clock zone: the sheets are written in Israeli calendar days. */
export const todayInIsrael = (now: Date) => {
  const p = Object.fromEntries(israelDay.formatToParts(now).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}

/** Today's entries, and those of the days left until Saturday (the Israeli week starts on Sunday). */
export function thisWeek(entries: Entry[], today: string) {
  const saturday = addDays(today, 6 - utc(today).getUTCDay())
  const rest = entries.filter((e) => e.day > today && e.day <= saturday).sort((a, b) => a.day.localeCompare(b.day))
  return { today: entries.filter((e) => e.day === today), rest }
}

const long = new Intl.DateTimeFormat('he-IL', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
const weekday = new Intl.DateTimeFormat('he-IL', { timeZone: 'UTC', weekday: 'long' })
export const dayLong = (day: string) => long.format(utc(day))
/** e.g. "רביעי", "שבת" */
export const dayName = (day: string) => weekday.format(utc(day)).replace(/^יום /, '')
