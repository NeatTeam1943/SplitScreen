import { useState } from 'react'
import { doc, runTransaction } from 'firebase/firestore'
import { useCollection, useNow } from '../data'
import { db } from '../firebase/config'
import { place, readPlacement, thisWeek, todayInIsrael, type InfoError, type InfoKind, type Place } from '../infoBoard'
import { useInfoSheet, type InfoState } from '../infoSheet'
import './UserManager.css'
import './DataManager.css'

const KINDS: { key: InfoKind; label: string }[] = [
  { key: 'food', label: '🍽️ Food' },
  { key: 'duty', label: '🧹 תורנים' },
]
const PLACES: { key: Place | null; label: string }[] = [
  { key: null, label: 'Not shown' },
  { key: 'birthdays', label: 'Instead of Birthdays' },
  { key: 'stream', label: 'Instead of Stream' },
]
const nameOf = (k: InfoKind) => (k === 'food' ? 'Food' : 'תורנים')

const ERRORS: Record<InfoError, string> = {
  db: 'The infoBoard collection could not be read. The current firestore.rules may not be published yet.',
  'no-doc': 'No infoBoard document has this infoName (food, or תורנים).',
  'many-docs': 'More than one infoBoard document has this infoName. Keep one.',
  'no-link': 'The infoBoard document has no sheetLink.',
  'bad-link': 'The sheetLink is not a normal Google Sheets link (docs.google.com/spreadsheets/d/…).',
  offline: 'Google Sheets cannot be reached. It is tried again every minute.',
  denied:
    'Google Sheets does not let this page read the sheet; most likely its sharing is Restricted. Only sheets that anyone with the link may view can be shown. Being approved in this app does not give access to a sheet.',
  missing: 'Google Sheets says this sheet or tab does not exist.',
  unavailable: 'Google Sheets is not available right now. It is tried again every minute.',
  malformed: 'Google Sheets answered with something that is not a table.',
  layout: 'The sheet was read, but its headers are not the expected ones, so nothing is shown rather than something wrong. תורנים needs תאריך, תורנים and מחליפים. Food needs, once each, תאריך and מה מביאים, and twice שם פרטי with שם משפחה beside it.',
}

function Check({ sheet, error, headers }: InfoState) {
  const today = todayInIsrael(useNow(60_000))
  if (!sheet)
    return (
      <p className={error ? 'users-error' : 'users-sub'}>
        {error ? ERRORS[error] : 'Reading the sheet…'}
        {headers && <> Found: <bdi>{headers.join(' | ') || 'no תאריך header in the first 10 rows'}</bdi>.</>}
      </p>
    )
  const n = thisWeek(sheet.entries, today).today.length
  return (
    <>
      {error && <p className="users-error">The last refresh failed; older data is shown. {ERRORS[error]}</p>}
      <p className="users-sub">
        The sheet can be read: {sheet.entries.length} filled rows, {n || 'none'} for today.
      </p>
      <p className="users-sub">Columns shown on the display: {sheet.used}. Check that they are the right ones.</p>
      {sheet.skipped.length > 0 && (
        <p className="users-error">
          Not shown, because the date is missing or not DD/MM/YYYY: row {sheet.skipped.slice(0, 10).join(', ')}
          {sheet.skipped.length > 10 && ` and ${sheet.skipped.length - 10} more`}.
        </p>
      )}
    </>
  )
}

// Mentor-only: which quadrant shows the food or the duty sheet instead of its normal view.
function InfoBoardManager() {
  const [kind, setKind] = useState<InfoKind>('food')
  const info = useInfoSheet(kind)
  const settings = useCollection<{ id: string } & Partial<Record<Place, unknown>>>('settings')
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const now = readPlacement(settings.rows.find((r) => r.id === 'infoBoard'))
  const ready = !settings.loading && !settings.error

  // From the server's current choice, so two mentors don't undo each other, and nothing is saved later by itself.
  const show = async (at: Place | null) => {
    setSaveError(null)
    setSaving(true)
    try {
      const ref = doc(db, 'settings', 'infoBoard')
      await runTransaction(db, async (tx) => {
        tx.set(ref, place(readPlacement((await tx.get(ref)).data()), kind, at))
      })
    } catch (e) {
      setSaveError(`Not saved: ${(e as { code?: string }).code === 'unavailable' ? 'there is no connection.' : e instanceof Error ? e.message : 'unknown error'}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      {(saveError ?? settings.error) && <p className="users-error">{saveError ?? settings.error}</p>}
      <h3 className="users-sub">Content</h3>
      <div className="info-choice" role="group" aria-label="Content">
        {KINDS.map((k) => (
          <button key={k.key} aria-pressed={k.key === kind} onClick={() => setKind(k.key)}>
            {k.label}
          </button>
        ))}
      </div>
      <h3 className="users-sub">Where to show {nameOf(kind)}</h3>
      <div className="info-choice" role="group" aria-label="Where to show it">
        {PLACES.map((p) => {
          const on = p.key ? now[p.key] === kind : now.birthdays !== kind && now.stream !== kind
          const other = p.key && now[p.key] !== kind ? now[p.key] : null
          return (
            <button key={p.label} aria-pressed={ready && on} disabled={!ready || saving || (!!p.key && !info.sheet)} onClick={() => show(p.key)}>
              {p.label}
              {other && <small>replaces {nameOf(other)}</small>}
            </button>
          )
        })}
      </div>
      <p className="users-sub">“Not shown” brings the normal Birthdays or Stream view back; its data is never changed.</p>
      {info.error && !info.sheet && <p className="users-sub">It can be put on the display once its sheet can be read (see below), so that it never replaces a working view with an error.</p>}
      <h3 className="users-sub">Sheet</h3>
      <Check {...info} />
    </>
  )
}

export default InfoBoardManager
