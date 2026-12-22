import { createContext, useContext } from 'react'
import type { User } from 'firebase/auth'

export type Role = 'none' | 'teammember' | 'mentor'

export const ROLES: Role[] = ['none', 'teammember', 'mentor']

export const ROLE_LABELS: Record<Role, string> = {
  none: 'Nothing',
  teammember: 'Team member',
  mentor: 'Mentor',
}

export interface Session {
  /** 'loading' until Firebase reports whether somebody is signed in. */
  status: 'loading' | 'signed-out' | 'signed-in'
  user: User | null
  /** Role of exactly this `user`; null while unknown (signed out, or still loading). */
  role: Role | null
  /** Friendly message when the role could not be loaded (the role is then 'none'). */
  roleError: string | null
  signInError: string | null
  /** A sign-in popup is being opened or is open. */
  busy: boolean
  /** Opens Google's account chooser. While signed in this switches user; cancelling keeps the current one. */
  signIn: () => void
  signOut: () => void
  clearSignInError: () => void
}

const noop = () => {}
export const SessionContext = createContext<Session>({
  status: 'loading',
  user: null,
  role: null,
  roleError: null,
  signInError: null,
  busy: false,
  signIn: noop,
  signOut: noop,
  clearSignInError: noop,
})

export const useSession = () => useContext(SessionContext)

/** A mentor has approved this person: birthdays and the stream need this, a sign-in is not enough. */
export const isApproved = (r: Role | null) => r === 'teammember' || r === 'mentor'
export const canManageUsers = (r: Role | null) => r === 'mentor'
