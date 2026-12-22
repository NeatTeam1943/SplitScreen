import { useState } from 'react'
import { collection, doc, setDoc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase/config'
import { edit, newDraft, toWrite, type DataTab, type Draft, type Field, type Values } from '../drafts'

const collectionOf = (tab: DataTab) => (tab === 'birthdays' ? 'birthdays' : 'events')
export const rowDoc = (tab: DataTab, id: string) => doc(db, collectionOf(tab), id)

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
      await (d.isNew ? setDoc : updateDoc)(rowDoc(d.tab, d.id), result.data)
      discard([d.id])
    } catch (e) {
      patch(d.id, { saving: false, error: `Not saved: ${e instanceof Error ? e.message : 'unknown error'}` })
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
