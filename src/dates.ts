// Date parsing/formatting shared by the screens, the admin editor and the Excel import.
// Pure (no imports) so it can be unit-tested directly with `node --test`.

const p2 = (n: number) => String(n).padStart(2, '0')

/** Hours a finished date stays on screen when nothing else is set. */
export const DEFAULT_HOLD_HOURS = 2

/** Real calendar date + time in the device's time zone, or null (rejects 31/02, 25:00 and times skipped by a clock change). */
export function localDate(y: number, mo: number, d: number, h = 0, mi = 0): Date | null {
  const date = new Date(y, mo - 1, d, h, mi)
  const ok = date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d && date.getHours() === h && date.getMinutes() === mi
  return ok ? date : null
}

// Israeli format: DD/MM/YYYY HH:mm (24h). Native date pickers follow the browser
// language and can't be forced, so the editor uses plain text fields.
export const toIsraeli = (iso: string) => {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`
}

/** Returns an ISO string, or '' if the text isn't a valid date. */
export const fromIsraeli = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/)
  if (!m) return ''
  const [d, mo, y, h = 0, mi = 0] = m.slice(1).map((x) => (x === undefined ? undefined : Number(x))) as number[]
  return localDate(y, mo, d, h, mi)?.toISOString() ?? ''
}

/** "MM-DD" if this is a real day (29 Feb allowed), else ''. */
export const monthDay = (mo: number, d: number) =>
  mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(2000, mo, 0).getDate() ? `${p2(mo)}-${p2(d)}` : ''

// Birthdays are stored as "MM-DD" (older entries may be "YYYY-MM-DD").
export const bdayToIsraeli = (s: string) => (s && s.length >= 5 ? `${s.slice(-2)}/${s.slice(-5, -3)}` : '')
export const bdayFromIsraeli = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})[/.](\d{1,2})$/)
  return m ? monthDay(+m[2], +m[1]) : ''
}

const long = new Intl.DateTimeFormat('he-IL', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const short = new Intl.DateTimeFormat('he-IL', { weekday: 'short', day: 'numeric', month: 'short' })
const day = new Intl.DateTimeFormat('he-IL', { weekday: 'long' })

/** e.g. "יום שלישי, 22 בדצמבר 2026" (device time zone, same as the countdown). */
export const hebrewDate = (d: Date) => (isNaN(d.getTime()) ? '' : long.format(d))
/** Compact form for lists, e.g. "יום ג׳, 22 בדצמ׳". */
export const hebrewDateShort = (d: Date) => (isNaN(d.getTime()) ? '' : short.format(d))
/** e.g. "יום שלישי" */
export const hebrewWeekday = (d: Date) => (isNaN(d.getTime()) ? '' : day.format(d))

/** Next occurrence (today included) of a stored birthday; 29 Feb rolls to 1 March like the birthday screen. */
export const nextBirthday = (stored: string, now: Date): Date | null => {
  const [mo, d] = [+stored.slice(-5, -3), +stored.slice(-2)]
  if (!monthDay(mo, d)) return null
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const next = new Date(now.getFullYear(), mo - 1, d)
  return next < today ? new Date(now.getFullYear() + 1, mo - 1, d) : next
}
