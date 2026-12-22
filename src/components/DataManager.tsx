import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { deleteDoc, doc, setDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { birthdayHoldHours, DEFAULT_HOLD_HOURS, useCollection, useNow, watchRows, type Birthday, type Settings, type TimerEvent } from '../data'
import { hebrewDate, nextBirthday } from '../dates'
import { birthdayValues, eventValues, parseDate, shown, type DataTab, type Draft, type Field, type Values } from '../drafts'
import { planImport, type ImportPlan } from '../importDates'
import { readXlsx } from '../xlsx'
import ConfirmButton from './ConfirmButton'
import { rowDoc, type Drafts } from './useDrafts'
import './UserManager.css'
import './DataManager.css'

export type ImportReport = { file: string } & (
  | { failed: string }
  | { plan: Omit<ImportPlan, 'rows'>; ready: Record<DataTab, number>; sheet: string; otherSheets: string[] }
)

const TAB_NAMES: Record<DataTab, string> = { frc: 'FRC', ftc: 'FTC', birthdays: 'Birthdays' }
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * Like useCollection, but null until the server answered: "not loaded" must not look like "deleted" or "no duplicates".
 * fresh: these are the server's rows now, not what was left when the connection dropped.
 */
function useLive<T>(name: string) {
  const [rows, setRows] = useState<T[] | null>(null)
  const [fresh, setFresh] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(
    () =>
      watchRows<T>(
        db,
        name,
        (r, fromCache) => {
          setRows(r)
          setFresh(!fromCache)
        },
        (e) => {
          setFresh(false)
          setError(e.message)
        },
      ),
    [name],
  )
  return { rows, fresh, error }
}

// Outside the component so React runs it once, when the message appears.
const scrollToError = (el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' })

function RowEditor(props: {
  id: string
  tab: DataTab
  live?: Values
  draft?: Draft
  gone: boolean // someone else deleted the row being edited
  fresh: boolean // otherwise nothing is saved or deleted: it would be done later, over changes nobody saw
  now: Date
  onEdit: (field: Field, text: string) => void
  onSave: (d: Draft) => void
  onCancel: () => void
  onDelete: () => void
}) {
  const { tab, live, draft } = props
  const bday = tab === 'birthdays'
  const v = draft ? shown(draft, live) : live!
  const name = v.title || (bday ? 'new birthday' : 'new date')
  const stored = parseDate(tab, v.date)
  const when = stored ? (bday ? nextBirthday(stored, props.now) : new Date(stored)) : null
  const conflicts = live && draft && !draft.saving ? (['title', 'date', 'hold'] as const).filter((f) => draft.edits[f] !== undefined && live[f] !== draft.base[f] && live[f] !== v[f]) : []

  const input = (field: Field, label: string, placeholder: string) => (
    <input
      className={`dm-${field}`}
      value={v[field]}
      aria-label={label}
      placeholder={placeholder}
      dir={field === 'title' ? 'auto' : 'ltr'}
      inputMode={field === 'hold' ? 'decimal' : undefined}
      autoComplete="off"
      readOnly={draft?.saving}
      onChange={(e) => props.onEdit(field, e.target.value)}
    />
  )

  return (
    <form
      className={`dm-item${draft ? ' draft' : ''}${bday ? ' bday' : ''}`}
      data-id={props.id}
      aria-label={name}
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        if (draft && !props.gone && props.fresh) props.onSave(draft)
      }}
    >
      {input('title', bday ? 'Name' : 'Title', bday ? 'Name' : 'Title')}
      {input('date', 'Date', bday ? 'DD/MM' : 'DD/MM/YYYY HH:mm')}
      <span className="dm-heb">
        {when ? <span dir="rtl">{hebrewDate(when)}</span> : v.date.trim() && 'Not a full date yet'}
        {when && !bday && when < props.now && <span className="dm-past"> Already past</span>}
      </span>
      {!bday && (
        <label className="dm-hold" title="Keep on screen after the date (hours)">
          {input('hold', 'Hours to keep after the date', String(DEFAULT_HOLD_HOURS))}
          <span>h after</span>
        </label>
      )}
      <span className="dm-actions">
        {draft && (
          <>
            <button type="submit" className="dm-save" aria-label={`Save ${name}`} disabled={draft.saving || props.gone || !props.fresh}>
              {draft.saving ? 'Saving…' : '✓ Save'}
            </button>
            <button type="button" className="dm-cancel" aria-label={`Cancel ${name}`} title="Discard these changes" disabled={draft.saving} onClick={props.onCancel}>
              ↩
            </button>
          </>
        )}
        {live && (
          <ConfirmButton className="dm-del" label={`Delete ${name}`} ask="Delete?" disabled={draft?.saving || !props.fresh} onConfirm={props.onDelete}>
            🗑
          </ConfirmButton>
        )}
      </span>
      {props.gone && <p className="dm-msg">Someone else deleted this row. Press ↩ to drop your changes.</p>}
      {conflicts.map((f) => (
        <p className="dm-msg dm-note" key={f}>
          Someone else changed this to “<bdi>{live![f]}</bdi>”. Saving replaces it.
        </p>
      ))}
      {draft?.error && (
        <p className="dm-msg" role="alert" ref={scrollToError}>
          {draft.error}
        </p>
      )}
    </form>
  )
}

function ReportView({ report, onClose }: { report: ImportReport; onClose: () => void }) {
  const ready = 'failed' in report ? [] : (Object.keys(TAB_NAMES) as DataTab[]).filter((t) => report.ready[t])
  return (
    <div className={`dm-report${'failed' in report ? ' failed' : ''}`} role="status">
      <button type="button" className="users-close" aria-label="Dismiss upload summary" onClick={onClose}>
        ✕
      </button>
      <b dir="auto">{report.file}</b>
      {'failed' in report ? (
        <p>{report.failed}</p>
      ) : (
        <>
          <p>
            {ready.length
              ? `Ready to review: ${ready.map((t) => `${report.ready[t]} in ${TAB_NAMES[t]}`).join(', ')}. Nothing is saved until you press Save.`
              : 'No new rows to add.'}
          </p>
          {report.plan.duplicates > 0 && <p>{plural(report.plan.duplicates, 'duplicate')} skipped.</p>}
          {report.plan.noTime > 0 && <p>{plural(report.plan.noTime, 'event')} had no time and will use 00:00.</p>}
          {report.plan.past > 0 && <p>{plural(report.plan.past, 'event is', 'events are')} already in the past.</p>}
          {report.plan.thisYear > 0 && (
            <p>{plural(report.plan.thisYear, 'birthday has', 'birthdays have')} a date in this year. Check that they are birthdays and not events.</p>
          )}
          {report.plan.ignored.length > 0 && (
            <p>
              Columns not recognised, so not used: {report.plan.ignored.map((h, i) => (
                <span key={i}>
                  {i > 0 && ', '}“<bdi>{h}</bdi>”
                </span>
              ))}
              . Check the types and times below.
            </p>
          )}
          {report.otherSheets.length > 0 && (
            <p>
              Only the sheet “<bdi>{report.sheet}</bdi>” was read, not {report.otherSheets.map((s) => `“${s}”`).join(', ')}.
            </p>
          )}
          {report.plan.errors.length > 0 && (
            <>
              <p>{plural(report.plan.errors.length, 'row')} not imported:</p>
              <ul>
                {report.plan.errors.map((e) => (
                  <li key={e.row}>
                    Row {e.row}: {e.message}
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  )
}

// Mentor-only editor for the timer lists and birthdays.
function DataManager({ tab, drafts: store, report, setReport }: { tab: DataTab; drafts: Drafts; report: ImportReport | null; setReport: (r: ImportReport | null) => void }) {
  const [error, setError] = useState<string | null>(null)
  const [reading, setReading] = useState(false)
  const now = useNow(60_000)
  const events = useLive<TimerEvent>('events')
  const birthdays = useLive<Birthday>('birthdays')
  const settings = useCollection<Settings>('settings', true)
  const bdayHold = birthdayHoldHours(settings.rows)
  const isBirthdays = tab === 'birthdays'

  const run = async (fn: () => Promise<unknown>) => {
    setError(null)
    try {
      await fn()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed')
    }
  }

  const { fresh } = isBirthdays ? birthdays : events
  const loaded = (isBirthdays ? birthdays : events).rows !== null
  // Until then the default would be shown as if it were the saved number.
  const holdKnown = !settings.loading && !settings.error
  const live = new Map<string, Values>(
    isBirthdays
      ? [...(birthdays.rows ?? [])]
          .sort((a, b) => (a.date ?? '').slice(-5).localeCompare((b.date ?? '').slice(-5)))
          .map((b) => [b.id, birthdayValues(b)])
      : (events.rows ?? [])
          .filter((e) => e.board === tab)
          .sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))
          .map((e) => [e.id, eventValues(e)]),
  )
  const drafts = store.drafts.filter((d) => d.tab === tab)
  const drafted = new Set(drafts.map((d) => d.id))
  const savedIds = [...live.keys()].filter((id) => !drafted.has(id))

  // Bring a row that just became a draft (and so moved to the end) into view.
  const list = useRef<HTMLDivElement>(null)
  const reveal = useRef<{ id: string; focus: boolean } | null>(null)
  useLayoutEffect(() => {
    const target = reveal.current
    const row = target && list.current?.querySelector(`[data-id="${CSS.escape(target.id)}"]`)
    if (!row) return
    reveal.current = null
    if (target.focus) row.querySelector('input')?.focus({ preventScroll: true })
    row.scrollIntoView({ block: 'nearest' })
  }, [store.drafts])

  // Reading a file takes a moment; compare with the rows as they are when it's done.
  const latest = useRef({ events, birthdays, drafts: store.drafts })
  useEffect(() => {
    latest.current = { events, birthdays, drafts: store.drafts }
  })

  const upload = async (file: File) => {
    setReading(true)
    try {
      const book = await readXlsx(file)
      const at = latest.current
      const byId = new Map(
        [
          ...(at.events.rows ?? []).map((e) => ({ id: e.id, tab: e.board as DataTab, ...eventValues(e) })),
          ...(at.birthdays.rows ?? []).map((b) => ({ id: b.id, tab: 'birthdays' as const, ...birthdayValues(b) })),
        ].map((r) => [r.id, r]),
      )
      const existing = [...byId.values(), ...at.drafts.map((d) => ({ tab: d.tab, ...shown(d, byId.get(d.id)) }))].map((r) => ({
        ...r,
        hold: r.hold || String(DEFAULT_HOLD_HOURS),
      }))
      const { rows, ...plan } = planImport(book.rows, tab, existing, new Date())
      store.add(rows.map(({ tab, ...edits }) => ({ tab, edits })))
      const ready = { frc: 0, ftc: 0, birthdays: 0 }
      rows.forEach((r) => ready[r.tab]++)
      setReport({ file: file.name, plan, ready, sheet: book.sheet, otherSheets: book.otherSheets })
    } catch (e) {
      setReport({ file: file.name, failed: e instanceof Error ? e.message : 'The file could not be read.' })
    } finally {
      setReading(false)
      list.current?.closest('.admin-body')?.scrollTo({ top: 0 })
    }
  }

  const err = error || events.error || birthdays.error

  const rowOf = (id: string, draft?: Draft) => (
    <RowEditor
      key={id}
      id={id}
      tab={tab}
      live={live.get(id)}
      draft={draft}
      gone={!!draft && !draft.isNew && loaded && !live.has(id)}
      fresh={fresh}
      now={now}
      onEdit={(field, text) => {
        if (!draft) reveal.current = { id, focus: false }
        store.edit(id, tab, live.get(id), field, text)
      }}
      onSave={(d) => store.save(d, live.get(id))}
      onCancel={() => store.discard([id])}
      onDelete={() => run(() => deleteDoc(rowDoc(tab, id)).then(() => store.discard([id])))}
    />
  )
  // One keyed array: a row that becomes a draft is moved within it, not recreated, so it keeps focus and caret.
  const rows = [
    ...savedIds.map((id) => rowOf(id)),
    drafts.length > 0 && (
      <h3 className="dm-heading" key="heading">
        Unconfirmed changes
      </h3>
    ),
    ...drafts.map((d) => rowOf(d.id, d)),
  ]

  return (
    <>
      {err && <p className="users-error">{err}</p>}
      {report && <ReportView report={report} onClose={() => setReport(null)} />}

      {isBirthdays && (
        <label className="dm-hold dm-global">
          <span>Keep every birthday on screen for</span>
          <input
            key={holdKnown ? bdayHold : 'unknown'}
            type="number"
            min={0}
            step="any"
            dir="ltr"
            defaultValue={holdKnown ? bdayHold : ''}
            disabled={!holdKnown || !fresh}
            onBlur={(e) => {
              const n = parseFloat(e.target.value)
              if (!isFinite(n) || n < 0) e.target.value = String(bdayHold)
              else if (n !== bdayHold) run(() => setDoc(doc(db, 'settings', 'birthdays'), { holdHours: n }, { merge: true }))
            }}
          />
          <span>hours after the day starts</span>
        </label>
      )}

      <div className="dm-list" ref={list}>
        {!loaded && !err && <p className="users-sub">Loading… (waiting for the connection)</p>}
        {loaded && !fresh && !err && (
          <p className="users-sub" role="status">
            No connection. You can keep editing; saving works again when it is back.
          </p>
        )}
        {loaded && !live.size && !drafts.length && <p className="users-sub">Nothing here yet.</p>}
        {rows}
      </div>

      <details className="dm-hint">
        <summary>What should the Excel file look like?</summary>
        <p>
          An .xlsx file whose first row names the columns, in any order: <bdi>שם</bdi> / name, <bdi>תאריך</bdi> / date (DD/MM/YYYY
          {isBirthdays && ' or DD/MM'}), and optionally <bdi>שעה</bdi> / time, hold hours, and <bdi>סוג</bdi> / type (FRC, FTC or{' '}
          <bdi>יום הולדת</bdi>). Rows without a type go to the open tab{isBirthdays && ', unless they look like events'}.
        </p>
      </details>

      <div className="dm-bar">
        {drafts.length > 1 && (
          <>
            <button type="button" className="dm-saveall" disabled={!fresh} onClick={() => drafts.forEach((d) => (d.isNew || live.has(d.id)) && store.save(d, live.get(d.id)))}>
              ✓ Save all ({drafts.length})
            </button>
            <ConfirmButton
              className="dm-second"
              ask={`Discard ${drafts.length}?`}
              onConfirm={() => store.discard(drafts.filter((d) => !d.saving).map((d) => d.id))}
            >
              Discard all
            </ConfirmButton>
          </>
        )}
        <button
          type="button"
          className="dm-add"
          onClick={() => {
            const id = store.add([{ tab }])
            reveal.current = { id, focus: true }
          }}
        >
          + Add {isBirthdays ? 'birthday' : 'date'}
        </button>
        <label className={`dm-second dm-upload${reading || !events.rows || !birthdays.rows ? ' off' : ''}`}>
          {reading ? 'Reading…' : 'Upload Excel'}
          <input
            type="file"
            accept=".xlsx"
            disabled={reading || !events.rows || !birthdays.rows}
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = '' // so the same file can be chosen again
              if (file) void upload(file)
            }}
          />
        </label>
      </div>
    </>
  )
}

export default DataManager
