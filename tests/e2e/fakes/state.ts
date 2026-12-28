// Shared state for the Firebase fakes. Tests seed it with window.__seed (addInitScript)
// and inspect/drive it through window.__fake.
export interface FakeUser {
  uid: string
  email: string
  displayName: string
}
type Doc = Record<string, unknown>
interface Seed {
  user?: FakeUser | null
  nextUser?: FakeUser
  popupError?: string
  authHangs?: boolean
  legacyRules?: boolean // events need sign-in: what production enforces until the new rules are published
  roleDelay?: number // ms before a user's own document (their role) loads
  roleError?: string // code with which loading the role fails
  offline?: boolean // no connection when the page opens
  infoBoardRefused?: boolean // rules without the infoBoard section
  docs?: Record<string, Record<string, Doc>>
}
const seed: Seed = (window as unknown as { __seed?: Seed }).__seed ?? {}

export const state = {
  auth: { currentUser: seed.user ?? null },
  authListeners: new Set<(u: FakeUser | null) => void>(),
  authHangs: seed.authHangs ?? false,
  nextUser: seed.nextUser ?? null,
  popupError: seed.popupError ?? null,
  popupCalls: [] as Record<string, string>[],
  legacyRules: seed.legacyRules ?? false,
  infoBoardRefused: seed.infoBoardRefused ?? false,
  roleDelay: seed.roleDelay ?? 0,
  roleError: seed.roleError ?? null,
  offline: seed.offline ?? false,
  setOffline: (() => {}) as (offline: boolean) => void, // set in firestore.ts
  docs: (seed.docs ?? {}) as Record<string, Record<string, Doc>>,
  denied: [] as string[], // every rejected read/write, as "op collection/id"
  /** Another client's change: window.__fake.remote('events', 'e1', {...} or null to delete). Set in firestore.ts. */
  remote: (() => {}) as (col: string, id: string, data: Doc | null) => void,
  writes: [] as { op: string; path: string; data?: Doc }[],
}
export const notifyAuth = () => state.authListeners.forEach((l) => l(state.auth.currentUser))
;(window as unknown as { __fake: unknown }).__fake = state

// Hand-written mirror of firestore.rules. It checks that the UI copes with the
// policy; it is NOT a test of firestore.rules itself (that needs the emulator).
const role = () => state.docs.users?.[state.auth.currentUser?.uid ?? '']?.role
export const allowed = (op: 'read' | 'write', col: string, id: string, anon = false) => {
  if (anon) return op === 'read' && col === 'events' && !state.legacyRules
  if (col === 'infoBoard' && state.infoBoardRefused) return false
  const signedIn = !!state.auth.currentUser
  const mentor = role() === 'mentor'
  const team = mentor || role() === 'teammember'
  if (col === 'users') return mentor || (signedIn && id === state.auth.currentUser!.uid)
  if (op === 'write') return mentor && ['birthdays', 'events', 'settings', 'stream', 'infoBoard'].includes(col)
  if (col === 'events') return signedIn || !state.legacyRules
  if (col === 'birthdays' || col === 'settings' || col === 'stream' || col === 'infoBoard') return team
  if (col === 'timers') return signedIn
  return false
}
