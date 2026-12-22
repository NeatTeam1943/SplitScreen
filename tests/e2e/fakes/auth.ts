// In-memory stand-in for 'firebase/auth' (aliased in tests/e2e/vite.config.ts).
import { state, notifyAuth, type FakeUser } from './state'

export type User = FakeUser
export const getAuth = () => state.auth
export class GoogleAuthProvider {
  params: Record<string, string> = {}
  setCustomParameters(p: Record<string, string>) {
    this.params = p
    return this
  }
}
export const onAuthStateChanged = (_a: unknown, cb: (u: FakeUser | null) => void) => {
  state.authListeners.add(cb)
  if (!state.authHangs) queueMicrotask(() => state.authListeners.has(cb) && cb(state.auth.currentUser))
  return () => void state.authListeners.delete(cb)
}
export const signInWithPopup = async (_a: unknown, provider: GoogleAuthProvider) => {
  state.popupCalls.push(provider.params)
  if (state.popupError) throw Object.assign(new Error(`Firebase: Error (${state.popupError}).`), { code: state.popupError })
  state.auth.currentUser = state.nextUser
  notifyAuth()
}
export const signOut = async () => {
  state.auth.currentUser = null
  notifyAuth()
}
