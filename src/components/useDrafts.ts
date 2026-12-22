import { useState } from 'react'
import { collection, doc, runTransaction, setDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import type { Birthday, TimerEvent } from '../data'
import { birthdayValues, changedSince, edit, eventValues, newDraft, toWrite, type DataTab, type Draft, type Field, type Values } from '../drafts'

const collectionOf = (tab: DataTab) => (tab === 'birthdays' ? 'birthdays' : 'events')
const valuesOf = (tab: DataTab, id: string, data: object) =>
  tab === 'birthdays' ? birthdayValues({ ...data, id } as Birthday) : eventValues({ ...data, id } as TimerEvent)
export const rowDoc = (tab: DataTab, id: string) => doc(db, collectionOf(tab), id)

/**
 * Writes an edited row only over what the mentor saw. Reads the row from the server first, so a save made
 * with a lost connection fails, instead of waiting and later replacing somebody's newer change.
 */
const update = (d: Draft, seen: Values) =>
  runTransaction(db, async (tx) => {
    const ref = rowDoc(d.tab, d.id)
    const row = await tx.get(ref)
    if (!row.exists()) throw new Error('someone else deleted this row.')
    const server = valuesOf(d.tab, d.id, row.data())
    if (changedSince(d, seen, server)) throw new Error('someone else changed this row a moment ago. Check it and save again.')
    const result = toWrite(d, server)
    if ('error' in result) throw new Error(result.error)
    if (Object.keys(result.data).length) tx.update(ref, result.data)
  })

const reason = (e: unknown) =>
  (e as { code?: string } | null)?.code === 'unavailable' ? 'there is no connection. Try again when it is back.' : e instanceof Error ? e.message : 'unknown error'

/** Unconfirmed rows of all tabs. Nothing reaches Firestore except through save(). */
export function useDrafts() {
  const [drafts, setDrafts] = useState<Draft[]>([])
  const patch = (id: string, p: Partial<Draft>) => setDrafts((ds) => ds.map((d) => (d.id === id ? { ...d, ...p } : d)))
  const discard = (ids: string[]) => setDrafts((ds) => ds.filter((d) => !ids.includes(d.id)))

  const save = async (d: Draft, live?: Values) => {
    if (d.saving) return
    const result = toWrite(d, live)
    if ('error' in result) return patch(d.id, { error: result.error })
    if (!Object.keys(result.data).length) return discard([d.id]) // typed back to what it was
    patch(d.id, { saving: true, error: undefined })
    try {
      await (d.isNew ? setDoc(rowDoc(d.tab, d.id), result.data) : update(d, live ?? d.base))
      discard([d.id])
    } catch (e) {
      patch(d.id, { saving: false, error: `Not saved: ${reason(e)}` })
    }
  }

  return {
    drafts,
    discard,
    save,
    edit: (id: string, tab: DataTab, live: Values | undefined, field: Field, text: string) =>
      setDrafts((ds) => edit(ds, id, tab, live, field, text)),
    /** Adds new rows and returns the id of the first one. */
    add: (rows: { tab: DataTab; edits?: Partial<Values> }[]) => {
      const added = rows.map((r) => newDraft(doc(collection(db, collectionOf(r.tab))).id, r.tab, r.edits))
      setDrafts((ds) => [...ds, ...added])
      return added[0]?.id
    },
  }
}
export type Drafts = ReturnType<typeof useDrafts>
