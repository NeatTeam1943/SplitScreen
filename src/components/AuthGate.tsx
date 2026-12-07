import { useEffect, useState, type ReactNode } from 'react'
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { RoleContext, ROLES, type Role } from '../roles'
import NeatStrips from './NeatStrips'
import './AuthGate.css'

const FOUNDING_MENTOR = 'salinas@nimbleway.com' // must match firestore.rules

// Cosmetic only: the real protection is firestore.rules, which enforces roles server-side.
function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [role, setRole] = useState<Role | null>(null)

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u)
        setReady(true)
        if (!u) setRole(null)
      }),
    [],
  )

  // Create the user doc on first sign-in (role 'none'), then follow the role live.
  useEffect(() => {
    if (!user) return
    const ref = doc(db, 'users', user.uid)
    let unsub: (() => void) | undefined
    let cancelled = false
    ;(async () => {
      try {
        const snap = await getDoc(ref)
        if (!snap.exists()) {
          await setDoc(ref, {
            email: user.email ?? '',
            name: user.displayName ?? '',
            role: user.email === FOUNDING_MENTOR ? 'mentor' : 'none',
            createdAt: serverTimestamp(),
          })
        }
        if (cancelled) return
        unsub = onSnapshot(
          ref,
          (s) => {
            const r = s.data()?.role
            setRole(ROLES.includes(r) ? r : 'none')
          },
          (e) => setError(e.message),
        )
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not load your role')
        setRole('none')
      }
    })()
    return () => {
      cancelled = true
      unsub?.()
    }
  }, [user])

  const login = async () => {
    setError(null)
    try {
      await signInWithPopup(auth, new GoogleAuthProvider())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed')
    }
  }

  if (!ready) return <div className="auth-gate" />
  if (user) {
    if (!role) return <div className="auth-gate" />
    return <RoleContext.Provider value={role}>{children}</RoleContext.Provider>
  }

  return (
    <div className="auth-gate">
      <NeatStrips />
      <div className="auth-card">
        <h1>Split Screen</h1>
        <p>Sign in to continue</p>
        <button onClick={login}>Sign in with Google</button>
        {error && <p className="auth-error">{error}</p>}
      </div>
    </div>
  )
}

export function SignOutButton() {
  return (
    <button className="signout-btn" onClick={() => signOut(auth)} title="Sign out">
      ⏻
    </button>
  )
}

export default AuthGate
