import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut as fbSignOut, type User } from 'firebase/auth'
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { roleErrorMessage, SCRIPT_TIMEOUT, signInErrorMessage } from '../authErrors'
import { ROLES, SessionContext, type Role } from '../roles'

const FOUNDING_MENTOR = 'salinas@nimbleway.com' // must match firestore.rules

// Firebase has no timeout of its own for loading Google's script, so without this a network
// filter that swallows the request (or answers with its own page) leaves the button dead, silently.
const SCRIPT_TIMEOUT_MS = 12_000
const googleScriptLoaded = () => !!(window as { gapi?: { load?: unknown } }).gapi?.load

interface RoleState {
  uid: string
  role: Role
  error: string | null
}

// Tracks who is signed in and their role. It never blocks the page: the timers are public,
// and App decides which screens to mount. The real protection is firestore.rules.
function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [roleState, setRoleState] = useState<RoleState | null>(null)
  const [signInError, setSignInError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const attempt = useRef(0) // id of the newest sign-in attempt
  const pending = useRef(false)

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u)
        setReady(true)
        setSignInError(null)
      }),
    [],
  )

  // Create the user doc on first sign-in (role 'none'), then follow the role live.
  useEffect(() => {
    if (!user) return
    const { uid } = user
    const ref = doc(db, 'users', uid)
    let unsub: (() => void) | undefined
    let cancelled = false
    const update = (role: Role, error: unknown = null) => {
      if (!cancelled) setRoleState({ uid, role, error: error ? roleErrorMessage(error) : null })
    }
    ;(async () => {
      let createError: unknown = null
      try {
        const snap = await getDoc(ref)
        if (!snap.exists() && !cancelled) {
          await setDoc(ref, {
            email: user.email ?? '',
            name: user.displayName ?? '',
            role: user.email === FOUNDING_MENTOR ? 'mentor' : 'none',
            createdAt: serverTimestamp(),
          })
        }
      } catch (e) {
        createError = e
        update('none', e)
      }
      if (cancelled) return
      // Subscribe even after a failure: a temporary one (e.g. offline) then heals by itself.
      unsub = onSnapshot(
        ref,
        (s) => {
          const r = s.data()?.role
          update(ROLES.includes(r) ? r : 'none', s.exists() ? null : createError)
        },
        (e) => update('none', e),
      )
    })()
    return () => {
      cancelled = true
      unsub?.()
      setRoleState(null)
    }
  }, [user])

  const signIn = useCallback(async () => {
    if (pending.current) return
    const id = ++attempt.current
    const release = () => {
      if (id !== attempt.current) return
      pending.current = false
      setBusy(false)
    }
    // Firebase reports a closed popup only 8 s later. Focus returning to this page is the earlier
    // hint, so allow a new attempt soon after it (Firebase then cancels the old one).
    let timer: number | undefined
    const onFocus = () => {
      clearTimeout(timer)
      timer = window.setTimeout(release, 1500)
    }
    window.addEventListener('focus', onFocus)
    const scriptTimer = window.setTimeout(() => {
      if (id !== attempt.current || googleScriptLoaded()) return
      setSignInError(SCRIPT_TIMEOUT)
      release()
    }, SCRIPT_TIMEOUT_MS)
    pending.current = true
    setBusy(true)
    setSignInError(null)
    try {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' }) // never silently reuse the last account
      await signInWithPopup(auth, provider)
    } catch (e) {
      if (id === attempt.current) setSignInError(signInErrorMessage(e))
    } finally {
      window.removeEventListener('focus', onFocus)
      clearTimeout(timer)
      clearTimeout(scriptTimer)
      release()
    }
  }, [])

  const clearSignInError = useCallback(() => setSignInError(null), [])
  const signOut = useCallback(() => {
    fbSignOut(auth).catch(() => setSignInError('Could not sign out. Please try again'))
  }, [])

  // Only trust a role that was loaded for this very user; right after switching, it is still the old one's.
  const own = user && roleState?.uid === user.uid ? roleState : null
  return (
    <SessionContext.Provider
      value={{
        status: !ready ? 'loading' : user ? 'signed-in' : 'signed-out',
        user,
        role: own?.role ?? null,
        roleError: own?.error ?? null,
        signInError,
        busy,
        signIn,
        signOut,
        clearSignInError,
      }}
    >
      {children}
    </SessionContext.Provider>
  )
}

export default AuthGate
