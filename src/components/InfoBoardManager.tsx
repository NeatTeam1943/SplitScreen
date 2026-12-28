import { useState } from 'react'
import { doc, runTransaction } from 'firebase/firestore'
import { useCollection, useNow } from '../data'
import { db } from '../firebase/config'
import { csvUrl, linkTarget, place, readPlacement, thisWeek, todayInIsrael, type InfoDoc, type InfoError, type InfoKind, type Place } from '../infoBoard'
import { readOnce, useInfoSheet, type InfoState } from '../infoSheet'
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
  'no-doc': 'No infoBoard document has this infoName (food, or תורנים). Paste its link below.',
  'many-docs': 'More than one infoBoard document has this infoName. Keep one.',
  'no-link': 'The infoBoard document has no sheetLink. Paste one below.',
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

const saveFailure = (e: unknown) => {
  const code = (e as { code?: string }).code
  if (code === 'unavailable') return 'Not saved: there is no connection.'
  if (code === 'permission-denied') return 'Not saved: Firebase refused it. The current firestore.rules may not be published yet.'
  return `Not saved: ${e instanceof Error ? e.message : 'unknown error'}`
}

// The form is at the bottom of the panel, so its answer could be out of sight.
const reveal = (e: HTMLElement | null) => e?.scrollIntoView({ block: 'nearest' })

/** Replaces the sheet's link. The current one is never shown: whoever has it can open the whole sheet. */
function SheetLink({ kind }: { kind: InfoKind }) {
  const { rows, error, loading } = useCollection<InfoDoc>('infoBoard')
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const link = input.trim()
  const url = csvUrl(link, kind)

  const save = async () => {
    const target = linkTarget(rows, kind)
    if (!url || !target) return setResult({ ok: false, text: `Not saved. ${ERRORS[url ? 'many-docs' : 'bad-link']}` })
    setBusy(true)
    setResult(null)
    try {
      // Checked first, so that a wrong link never replaces a working one.
      const sheet = await readOnce(url, kind)
      if ('error' in sheet) return setResult({ ok: false, text: `Not saved; the previous link stays. ${ERRORS[sheet.error]}` })
      const ref = doc(db, 'infoBoard', target.id)
      await runTransaction(db, async (tx) => {
        tx.set(ref, { ...(await tx.get(ref)).data(), infoName: target.infoName, sheetLink: link })
      })
      setInput('')
      setResult({ ok: true, text: 'Saved. All open screens use the new sheet from now on.' })
    } catch (e) {
      setResult({ ok: false, text: saveFailure(e) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <form className="dm-row info-link" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <input
          dir="ltr"
          aria-label={`New sheet link for ${nameOf(kind)}`}
          placeholder="Paste a new Google Sheets link"
          autoComplete="off"
          value={input}
          onChange={(e) => { setInput(e.target.value); setResult(null) }}
        />
        <button className="dm-add" disabled={!link || busy || loading || !!error}>{busy ? 'Checking…' : 'Save link'}</button>
      </form>
      {result && <p className={result.ok ? 'users-sub' : 'users-error'} role="status" ref={reveal}>{result.text}</p>}
    </>
  )
}

/** Every open screen, on every computer, reads both sheets again at once instead of within five minutes. */
function RefreshAll() {
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const refresh = async () => {
    setBusy(true)
    setResult(null)
    try {
      const ref = doc(db, 'settings', 'infoRefresh')
      // A transaction, so that without a connection it fails instead of being sent later.
      await runTransaction(db, async (tx) => {
        await tx.get(ref)
        tx.set(ref, { at: Date.now() })
      })
      setResult({ ok: true, text: 'Sent. All open screens are reading the food and תורנים sheets again now.' })
    } catch (e) {
      setResult({ ok: false, text: saveFailure(e).replace('Not saved', 'Not sent') })
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="info-choice">
        <button onClick={refresh} disabled={busy}>
          🔄 Update all screens now
          <small>both sheets, on every computer</small>
        </button>
      </div>
      {result && <p className={result.ok ? 'users-sub' : 'users-error'} role="status">{result.text}</p>}
    </>
  )
}

// Mentor-only: which sheet is used, and which quadrant shows the food or the duty sheet instead of its normal view.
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
      setSaveError(saveFailure(e))
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <RefreshAll />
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
      <SheetLink key={kind} kind={kind} />
    </>
  )
}

export default InfoBoardManager
