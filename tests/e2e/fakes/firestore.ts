// In-memory stand-in for 'firebase/firestore' (aliased in tests/e2e/vite.config.ts).
import { allowed, state } from './state'

type Data = Record<string, unknown>
type Ref = { col: string; id?: string }
type Sub = { ref: Ref; next: (s: unknown) => void }
const subs = new Set<Sub>()

export const getFirestore = () => ({})
export const serverTimestamp = () => 'now'
export const collection = (_db: unknown, col: string): Ref => ({ col })
export const doc = (a: Ref | object, col?: string, id?: string): Ref =>
  col ? { col, id } : { col: (a as Ref).col, id: `auto${Math.random().toString(36).slice(2)}` }

const deny = (op: string, ref: Ref) => {
  state.denied.push(`${op} ${ref.col}/${ref.id ?? '*'}`)
  return Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })
}
const docSnap = (col: string, id: string) => {
  const d = state.docs[col]?.[id]
  return { id, exists: () => !!d, data: () => (d ? { ...d } : undefined) }
}
const snap = (r: Ref) =>
  r.id ? docSnap(r.col, r.id) : { docs: Object.keys(state.docs[r.col] ?? {}).map((id) => docSnap(r.col, id)) }

export const onSnapshot = (ref: Ref, next: (s: never) => void, err?: (e: Error) => void) => {
  const sub: Sub = { ref, next: next as Sub['next'] }
  // Like the real SDK: a rejected listener is dead and never recovers by itself.
  if (!allowed('read', ref.col, ref.id ?? '')) {
    const e = deny('read', ref)
    queueMicrotask(() => err?.(e))
    return () => {}
  }
  subs.add(sub)
  queueMicrotask(() => subs.has(sub) && sub.next(snap(ref)))
  return () => void subs.delete(sub)
}
export const getDoc = async (ref: Ref) => {
  if (!allowed('read', ref.col, ref.id!)) throw deny('read', ref)
  return docSnap(ref.col, ref.id!)
}
const write = async (op: string, ref: Ref, data?: Data, merge = false) => {
  if (!allowed('write', ref.col, ref.id!)) throw deny(op, ref)
  const col = (state.docs[ref.col] ??= {})
  if (op === 'update' && !col[ref.id!]) throw new Error('No document to update')
  if (op === 'delete') delete col[ref.id!]
  else col[ref.id!] = merge ? { ...col[ref.id!], ...data } : { ...data }
  state.writes.push({ op, path: `${ref.col}/${ref.id}`, data })
  notify(ref)
}
const notify = (ref: Ref) =>
  subs.forEach((s) => s.ref.col === ref.col && (!s.ref.id || s.ref.id === ref.id) && s.next(snap(s.ref)))
state.remote = (col, id, data) => {
  if (data) (state.docs[col] ??= {})[id] = data
  else delete state.docs[col]?.[id]
  notify({ col, id })
}
export const setDoc = (ref: Ref, data: Data, o?: { merge?: boolean }) => write('set', ref, data, o?.merge)
export const updateDoc = (ref: Ref, data: Data) => write('update', ref, data, true)
export const deleteDoc = (ref: Ref) => write('delete', ref)
export const addDoc = async (ref: Ref, data: Data) => {
  const r = doc(ref)
  await write('add', r, data)
  return r
}
