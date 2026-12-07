import { useEffect, useState, type ReactNode } from 'react'
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth'
import { auth } from '../firebase/config'
import NimbleStrips from './NimbleStrips'
import './AuthGate.css'

// Cosmetic only: the real protection is firestore.rules, which enforces the same list server-side.
function AuthGate({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u)
        setReady(true)
      }),
    [],
  )

  const login = async () => {
    setError(null)
    try {
      await signInWithPopup(auth, new GoogleAuthProvider())
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed')
    }
  }

  if (!ready) return <div className="auth-gate" />
  if (user) return <>{children}</>

  return (
    <div className="auth-gate">
      <NimbleStrips />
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
