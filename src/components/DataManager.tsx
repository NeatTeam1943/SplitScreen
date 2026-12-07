import { useState } from 'react'
import { addDoc, collection, deleteDoc, doc, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import {
  birthdayHoldHours,
  DEFAULT_HOLD_HOURS,
  useCollection,
  type Birthday,
  type Board,
  type Settings,
  type TimerEvent,
} from '../data'
import './UserManager.css'
import './DataManager.css'

export type DataTab = Board | 'birthdays'

// Israeli format: DD/MM/YYYY HH:mm (24h). Native date pickers follow the browser
// language and can't be forced, so these are plain text fields.
const p2 = (n: number) => String(n).padStart(2, '0')
const toIsraeli = (iso: string) => {
  const d = new Date(iso)
  if (isNaN(d.getTime())) return ''
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`
}
// Returns an ISO string, or '' if the text isn't a valid date.
const fromIsraeli = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/)
  if (!m) return ''
  const [d, mo, y, h = 0, mi = 0] = m.slice(1).map(Number)
  const date = new Date(y, mo - 1, d, h, mi)
  const ok = date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d && h < 24 && mi < 60
  return ok ? date.toISOString() : ''
}
// Birthdays are stored as "MM-DD" (older entries may be "YYYY-MM-DD").
const bdayToIsraeli = (s: string) => (s && s.length >= 5 ? `${s.slice(-2)}/${s.slice(-5, -3)}` : '')
const bdayFromIsraeli = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})[/.](\d{1,2})$/)
  if (!m) return ''
  const d = +m[1], mo = +m[2]
  const ok = mo >= 1 && mo <= 12 && d >= 1 && d <= new Date(2000, mo, 0).getDate()
  return ok ? `${p2(mo)}-${p2(d)}` : ''
}

// Mentor-only editor for the timer lists and birthdays.
function DataManager({ tab }: { tab: DataTab }) {
  const [error, setError] = useState<string | null>(null)
  const events = useCollection<TimerEvent>('events', true)
  const birthdays = useCollection<Birthday>('birthdays', true)

  const run = async (fn: () => Promise<unknown>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed')
    }
  }

  const settings = useCollection<Settings>('settings', true)
  const bdayHold = birthdayHoldHours(settings.rows)
  const isBirthdays = tab === 'birthdays'
  const birthdayRows = [...birthdays.rows].sort((a, b) =>
    (a.date ?? '').slice(-5).localeCompare((b.date ?? '').slice(-5)),
  )
  const eventRows = events.rows.filter((e) => e.board === tab).sort((a, b) => a.date.localeCompare(b.date))
  const empty = isBirthdays ? birthdayRows.length === 0 : eventRows.length === 0

  const add = () =>
    run(() =>
      isBirthdays
        ? addDoc(collection(db, 'birthdays'), { name: 'New person', date: '01-01' })
        : addDoc(collection(db, 'events'), {
            board: tab,
            title: 'New date',
            date: new Date(Date.now() + 7 * 864e5).toISOString(),
          }),
    )

  const err = error || events.error || birthdays.error

  return (
    <>
    {err && <p className="users-error">{err}</p>}

    {isBirthdays && (
      <label className="dm-hold dm-global">
        <span>Keep every birthday on screen for</span>
        <input
          key={bdayHold}
          type="number"
          min={0}
          step="any"
          dir="ltr"
          defaultValue={bdayHold}
          onBlur={(e) => {
            const n = parseFloat(e.target.value)
            if (!isFinite(n) || n < 0) e.target.value = String(bdayHold)
            else if (n !== bdayHold)
              run(() => setDoc(doc(db, 'settings', 'birthdays'), { holdHours: n }, { merge: true }))
          }}
        />
        <span>hours after the day starts</span>
      </label>
    )}

    <div className="dm-list">
      {empty && <p className="users-sub">Nothing here yet.</p>}
      {isBirthdays
        ? birthdayRows.map((b) => (
            <div className="dm-row" key={b.id}>
              <input
                key={b.name}
                defaultValue={b.name}
                dir="auto"
                placeholder="Name"
                onBlur={(e) =>
                  e.target.value !== b.name &&
                  run(() => updateDoc(doc(db, 'birthdays', b.id), { name: e.target.value }))
                }
              />
              <input
                key={b.date}
                defaultValue={bdayToIsraeli(b.date)}
                placeholder="DD/MM"
                dir="ltr"
                onBlur={(e) => {
                  const v = bdayFromIsraeli(e.target.value)
                  if (!v) e.target.value = bdayToIsraeli(b.date)
                  else if (v !== b.date) run(() => updateDoc(doc(db, 'birthdays', b.id), { date: v }))
                }}
              />
              <button className="dm-del" onClick={() => run(() => deleteDoc(doc(db, 'birthdays', b.id)))}>
                🗑
              </button>
            </div>
          ))
        : eventRows.map((ev) => (
            <div className="dm-row" key={ev.id}>
              <input
                key={ev.title}
                defaultValue={ev.title}
                dir="auto"
                placeholder="Title"
                onBlur={(e) =>
                  e.target.value !== ev.title &&
                  run(() => updateDoc(doc(db, 'events', ev.id), { title: e.target.value }))
                }
              />
              <input
                key={ev.date}
                defaultValue={toIsraeli(ev.date)}
                placeholder="DD/MM/YYYY HH:mm"
                dir="ltr"
                onBlur={(e) => {
                  const v = fromIsraeli(e.target.value)
                  if (!v) e.target.value = toIsraeli(ev.date)
                  else if (v !== ev.date) run(() => updateDoc(doc(db, 'events', ev.id), { date: v }))
                }}
              />
              <label className="dm-hold" title="Keep on screen after the date (hours)">
                <input
                  key={ev.holdHours}
                  type="number"
                  min={0}
                  step="any"
                  dir="ltr"
                  defaultValue={ev.holdHours ?? DEFAULT_HOLD_HOURS}
                  onBlur={(e) => {
                    const n = parseFloat(e.target.value)
                    if (!isFinite(n) || n < 0) e.target.value = String(ev.holdHours ?? DEFAULT_HOLD_HOURS)
                    else if (n !== (ev.holdHours ?? DEFAULT_HOLD_HOURS))
                      run(() => updateDoc(doc(db, 'events', ev.id), { holdHours: n }))
                  }}
                />
                <span>h after</span>
              </label>
              <button className="dm-del" onClick={() => run(() => deleteDoc(doc(db, 'events', ev.id)))}>
                🗑
              </button>
            </div>
          ))}
    </div>

    <button className="dm-add" onClick={add}>
      + Add {isBirthdays ? 'birthday' : 'date'}
    </button>
    </>
  )
}

export default DataManager
