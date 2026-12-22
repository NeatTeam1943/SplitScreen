// Unconfirmed edits in the admin panel. Pure, so it can be unit-tested with `node --test`.
import type { Birthday, Board, TimerEvent } from './data'
import { DEFAULT_HOLD_HOURS, bdayFromIsraeli, bdayToIsraeli, fromIsraeli, toIsraeli } from './dates.ts'

export type DataTab = Board | 'birthdays'

/** A row as the text shown in its fields. hold: '' = the default. */
export interface Values {
  title: string
  date: string
  hold: string
}
export type Field = keyof Values

export interface Draft {
  id: string // document id; chosen up front for new rows, so a retried save can't create a second one
  tab: DataTab
  isNew: boolean
  base: Values // what the user saw when they started editing
  edits: Partial<Values> // only the fields the user touched
  error?: string
  saving?: boolean
}

export const eventValues = (e: TimerEvent): Values => ({
  title: e.title ?? '',
  date: toIsraeli(e.date),
  hold: e.holdHours === undefined ? '' : String(e.holdHours),
})
export const birthdayValues = (b: Birthday): Values => ({ title: b.name ?? '', date: bdayToIsraeli(b.date), hold: '' })

export const newDraft = (id: string, tab: DataTab, edits: Partial<Values> = {}): Draft => ({
  id,
  tab,
  isNew: true,
  base: { title: '', date: '', hold: '' },
  edits,
})

/** What the row shows: touched fields keep the user's text, the others follow the live row. */
export const shown = (d: Draft, live?: Values): Values => ({ ...(live ?? d.base), ...d.edits })

/** Applies a keystroke. Order is "first touched" and never changes afterwards. */
export function edit(drafts: Draft[], id: string, tab: DataTab, live: Values | undefined, field: Field, text: string): Draft[] {
  const old = drafts.find((d) => d.id === id)
  if (!old) return live ? [...drafts, { id, tab, isNew: false, base: live, edits: { [field]: text } }] : drafts
  if (old.saving) return drafts
  const base = live && old.edits[field] === undefined ? { ...old.base, [field]: live[field] } : old.base
  const next = { ...old, base, edits: { ...old.edits, [field]: text }, error: undefined }
  return drafts.map((d) => (d === old ? next : d))
}

export const parseDate = (tab: DataTab, text: string) => (tab === 'birthdays' ? bdayFromIsraeli(text) : fromIsraeli(text))

/** Hours as a number, or null if it isn't one (≥ 0). */
export const parseHold = (text: string) => {
  const t = text.trim().replace(',', '.')
  return /^\d+(\.\d+)?$|^\.\d+$/.test(t) ? Number(t) : null
}

/** Whether a field this draft edits is different on the server from what was on screen: then ask again before replacing it. */
export const changedSince = (d: Draft, seen: Values, server: Values) =>
  (Object.keys(d.edits) as Field[]).some((f) => server[f] !== seen[f])

/**
 * The Firestore fields to write (all for a new row, otherwise only those that differ from the row as it
 * is now), or why it can't be saved.
 */
export function toWrite(d: Draft, live: Values = d.base): { data: Record<string, unknown> } | { error: string } {
  const v = shown(d)
  const bday = d.tab === 'birthdays'
  const changed = (f: Field) => d.isNew || (d.edits[f] !== undefined && d.edits[f] !== live[f])
  const data: Record<string, unknown> = d.isNew && !bday ? { board: d.tab } : {}
  if (changed('title')) {
    const title = v.title.trim()
    if (!title) return { error: `Enter a ${bday ? 'name' : 'title'}.` }
    data[bday ? 'name' : 'title'] = title
  }
  if (changed('date')) {
    const date = parseDate(d.tab, v.date)
    if (!date)
      return { error: bday ? 'Enter a real date as DD/MM, e.g. 15/03.' : 'Enter a real date as DD/MM/YYYY HH:mm, e.g. 05/03/2027 18:30.' }
    if (d.isNew || date !== parseDate(d.tab, live.date)) data.date = date
  }
  if (!bday && changed('hold') && !(d.isNew && !v.hold.trim())) {
    const hold = v.hold.trim() ? parseHold(v.hold) : DEFAULT_HOLD_HOURS // cleared: back to the default
    if (hold === null) return { error: 'Hours after must be a number, 0 or more.' }
    data.holdHours = hold
  }
  return { data }
}
