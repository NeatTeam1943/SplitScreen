import { useEffect, useState } from 'react'
import { collection, onSnapshot, type Firestore } from 'firebase/firestore'
import { loadErrorMessage } from './authErrors'
import { DEFAULT_HOLD_HOURS } from './dates'
import { db, publicDb } from './firebase/config'
import { useSession } from './roles'

export type Board = 'frc' | 'ftc'

export interface TimerEvent {
  id: string
  board: Board
  title: string
  date: string // ISO instant
  holdHours?: number // keep on screen this long after the date (default 2)
}

export interface Birthday {
  id: string
  name: string
  date: string // "MM-DD" or "YYYY-MM-DD"
}

const NO_ROWS: never[] = []

/**
 * Live rows of a collection, starting with the server's first answer. Without a connection Firestore
 * first reports an empty collection from its cache; taken at face value that reads as "nothing
 * planned" on the screens and "somebody deleted this row" in the editor. When the connection is lost
 * later, the same rows are reported again with fromCache set.
 */
export function watchRows<T>(from: Firestore, name: string, onRows: (rows: T[], fromCache: boolean) => void, onError: (e: Error) => void) {
  let answered = false
  // Metadata changes are needed to hear that a collection really is empty.
  return onSnapshot(
    collection(from, name),
    { includeMetadataChanges: true },
    (snap) => {
      answered ||= !snap.metadata.fromCache
      if (answered) onRows(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as T), snap.metadata.fromCache)
    },
    onError,
  )
}

/**
 * Live rows of a collection. Firestore ends a listener for good once it is refused, so this
 * subscribes again after a minute and whenever the signed-in user changes, and never returns rows (or an error)
 * that belonged to another user. The timers' dates are public, so those stay up meanwhile.
 */
export function useCollection<T>(name: string, enabled = true) {
  const uid = useSession().user?.uid ?? null
  const [state, setState] = useState<{ name: string; uid: string | null; rows: T[]; error: string | null } | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    if (!enabled) return
    let retry: number | undefined
    const stop = watchRows<T>(
      db,
      name,
      (rows) => setState({ name, uid, rows, error: null }),
      (e) => {
        setState({ name, uid, rows: [], error: loadErrorMessage(e, uid !== null) })
        retry = window.setTimeout(() => setAttempt((n) => n + 1), 60_000) // e.g. until the rules are published
      },
    )
    return () => {
      stop()
      clearTimeout(retry)
    }
  }, [name, enabled, uid, attempt])
  const current = state?.name === name && state.uid === uid
  const usable = current || (state?.name === name && name === 'events')
  const rows: T[] = usable ? state.rows : NO_ROWS
  return { rows, error: current ? state.error : null, loading: enabled && !current && rows.length === 0 }
}

/**
 * Dates for the two public timers. Read as a signed-out visitor, so they never wait for sign-in.
 * If that is refused (e.g. the current firestore.rules are not published yet), read them as the
 * signed-in user instead, and keep trying, so an unattended display recovers by itself.
 */
export function useTimerEvents() {
  const [rows, setRows] = useState<TimerEvent[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let retry: number | undefined
    const stop = watchRows<TimerEvent>(
      publicDb,
      'events',
      (r) => {
        setRows(r)
        setFailed(false)
      },
      () => {
        setFailed(true)
        retry = window.setTimeout(() => setAttempt((n) => n + 1), 60_000)
      },
    )
    return () => {
      stop()
      clearTimeout(retry)
    }
  }, [attempt])
  const own = useCollection<TimerEvent>('events', failed)
  return failed ? own : { rows: rows ?? NO_ROWS, error: null, loading: rows === null }
}

export interface Upcoming {
  id: string
  title: string
  target: Date
  /** How long after the target it stays on screen showing "ended". */
  holdMs: number
}

export { DEFAULT_HOLD_HOURS }
const HOUR_MS = 60 * 60 * 1000
const holdToMs = (h: unknown) => (typeof h === 'number' && isFinite(h) && h >= 0 ? h : DEFAULT_HOLD_HOURS) * HOUR_MS

/** Global "keep after" (hours) for birthdays, stored in settings/birthdays. */
export interface Settings {
  id: string
  holdHours?: number
}
export const birthdayHoldHours = (rows: Settings[]) => {
  const h = rows.find((r) => r.id === 'birthdays')?.holdHours
  return typeof h === 'number' && h >= 0 ? h : DEFAULT_HOLD_HOURS
}

/** Events that haven't happened yet (or ended within their hold window), soonest first. */
export function upcomingEvents(events: TimerEvent[], board: Board, now: Date): Upcoming[] {
  return events
    .filter((e) => e.board === board)
    .map((e) => ({ id: e.id, title: e.title, target: new Date(e.date), holdMs: holdToMs(e.holdHours) }))
    .filter((e) => !isNaN(e.target.getTime()) && e.target.getTime() > now.getTime() - e.holdMs)
    .sort((a, b) => a.target.getTime() - b.target.getTime())
}

const parseMD = (s: string): [number, number] | null => {
  const p = s.split('-').map(Number)
  const [m, d] = p.length === 2 ? p : [p[1], p[2]]
  return m >= 1 && m <= 12 && d >= 1 && d <= 31 ? [m - 1, d] : null
}

/** Next occurrence of each birthday; people sharing a day are merged into one entry. */
export function upcomingBirthdays(birthdays: Birthday[], now: Date, holdHours = DEFAULT_HOLD_HOURS): Upcoming[] {
  const holdMs = holdHours * HOUR_MS
  const byTarget = new Map<number, string[]>()
  for (const b of birthdays) {
    const md = parseMD(b.date ?? '')
    if (!md) continue
    let t = new Date(now.getFullYear(), md[0], md[1])
    if (t.getTime() + holdMs <= now.getTime()) t = new Date(now.getFullYear() + 1, md[0], md[1])
    byTarget.set(t.getTime(), [...(byTarget.get(t.getTime()) ?? []), b.name])
  }
  return [...byTarget.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([t, names]) => ({ id: String(t), title: joinNames(names), target: new Date(t), holdMs }))
}

/** "A", "A & B", "A, B & C" — sorted so the order doesn't flip between loads. */
function joinNames(names: string[]) {
  const n = [...names].sort((a, b) => a.localeCompare(b))
  return n.length < 3 ? n.join(' & ') : `${n.slice(0, -1).join(', ')} & ${n[n.length - 1]}`
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const i = setInterval(() => setNow(new Date()), intervalMs)
    return () => clearInterval(i)
  }, [intervalMs])
  return now
}

export const pad = (n: number) => String(n).padStart(2, '0')

export function splitDiff(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  return {
    days: Math.floor(s / 86400),
    hours: Math.floor((s % 86400) / 3600),
    minutes: Math.floor((s % 3600) / 60),
    seconds: s % 60,
  }
}
