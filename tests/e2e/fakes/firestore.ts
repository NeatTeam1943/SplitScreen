// In-memory stand-in for 'firebase/firestore' (aliased in tests/e2e/vite.config.ts).
import { allowed, state } from './state'

type Data = Record<string, unknown>
type Ref = { col: string; id?: string; anon?: boolean } // anon: through an app without auth
type Sub = { ref: Ref; next: (s: unknown) => void; meta: boolean }
const subs = new Set<Sub>()

export const getFirestore = (app: { name: string }) => ({ anon: app.name === 'public-timers' })
export const serverTimestamp = () => 'now'
export const collection = (db: { anon: boolean }, col: string): Ref => ({ col, anon: db.anon })
export const doc = (a: Ref | object, col?: string, id?: string): Ref =>
  col ? { col, id } : { col: (a as Ref).col, id: `auto${Math.random().toString(36).slice(2)}` }

const deny = (op: string, ref: Ref) => {
  state.denied.push(`${op} ${ref.col}/${ref.id ?? '*'}`)
  return Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' })
}
const docSnap = (col: string, id: string) => {
  const d = state.docs[col]?.[id]
  return { id, exists: () => !!d, data: () => (d ? { ...d } : undefined), metadata: { fromCache: state.offline } }
}
const snap = (r: Ref, cached = false) =>
  r.id ? docSnap(r.col, r.id) : { docs: state.offline && !cached ? [] : Object.keys(state.docs[r.col] ?? {}).map((id) => docSnap(r.col, id)), metadata: { fromCache: state.offline } }

const roleFailure = (ref: Ref) =>
  ref.col === 'users' && ref.id && state.roleError ? Object.assign(new Error('failed'), { code: state.roleError }) : null

type Next = (s: never) => void
type Err = (e: Error) => void
export const onSnapshot = (ref: Ref, ...args: [Next, Err?] | [object, Next, Err?]) => {
  const [next, err] = (typeof args[0] === 'function' ? args : args.slice(1)) as [Next, Err?]
  const failure = roleFailure(ref)
  if (failure) {
    queueMicrotask(() => err?.(failure))
    return () => {}
  }
  const sub: Sub = { ref, next: next as Sub['next'], meta: typeof args[0] === 'object' }
  // Like the real SDK: a rejected listener is dead and never recovers by itself.
  if (!allowed('read', ref.col, ref.id ?? '', ref.anon)) {
    const e = deny('read', ref)
    queueMicrotask(() => err?.(e))
    return () => {}
  }
  subs.add(sub)
  queueMicrotask(() => subs.has(sub) && sub.next(snap(ref)))
  return () => void subs.delete(sub)
}
export const getDoc = async (ref: Ref) => {
  if (ref.col === 'users' && state.roleDelay) await new Promise((r) => setTimeout(r, state.roleDelay))
  const failure = roleFailure(ref)
  if (failure) throw failure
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
  !state.offline && subs.forEach((s) => s.ref.col === ref.col && (!s.ref.id || s.ref.id === ref.id) && s.next(snap(s.ref)))
// Offline, new listeners get an empty cached snapshot, as from the real SDK; existing ones that asked
// for metadata changes get their rows again, marked fromCache.
state.setOffline = (offline) => {
  state.offline = offline
  subs.forEach((s) => (!offline || s.meta) && s.next(snap(s.ref, true)))
}
state.remote = (col, id, data) => {
  if (data) (state.docs[col] ??= {})[id] = data
  else delete state.docs[col]?.[id]
  notify({ col, id })
}
export const setDoc = (ref: Ref, data: Data, o?: { merge?: boolean }) => write('set', ref, data, o?.merge)
export const updateDoc = (ref: Ref, data: Data) => write('update', ref, data, true)
// Reads the server, never the cache, and fails without a connection.
export const runTransaction = async <T>(_db: unknown, fn: (tx: object) => Promise<T>) => {
  if (state.offline) throw Object.assign(new Error('unavailable'), { code: 'unavailable' })
  const writes: (() => Promise<void>)[] = []
  const result = await fn({
    get: getDoc,
    update: (r: Ref, d: Data) => void writes.push(() => write('update', r, d, true)),
    set: (r: Ref, d: Data) => void writes.push(() => write('set', r, d)),
  })
  for (const w of writes) await w()
  return result
}
export const deleteDoc = (ref: Ref) => write('delete', ref)
export const addDoc = async (ref: Ref, data: Data) => {
  const r = doc(ref)
  await write('add', r, data)
  return r
}
