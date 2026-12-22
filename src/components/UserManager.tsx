import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, updateDoc } from 'firebase/firestore'
import { auth, db } from '../firebase/config'
import { ROLES, ROLE_LABELS, type Role } from '../roles'
import './UserManager.css'

interface UserRow {
  uid: string
  email: string
  name: string
  role: Role
}

const initials = (u: UserRow) =>
  (u.name || u.email || '?')
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('')

// Mentor-only panel: lists every user and lets the mentor change their role.
function UserManager() {
  const [users, setUsers] = useState<UserRow[]>([])
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState<string | null>(null)

  useEffect(() => {
    return onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...d.data(), uid: d.id }) as UserRow)
        rows.sort((a, b) => (a.email || '').localeCompare(b.email || ''))
        setUsers(rows)
      },
      (e) => setError(e.message),
    )
  }, [])

  const changeRole = async (uid: string, role: Role) => {
    setError(null)
    setSaving(uid)
    try {
      await updateDoc(doc(db, 'users', uid), { role })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to change role')
    } finally {
      setSaving(null)
    }
  }

  return (
    <>
    {error && <p className="users-error">{error}</p>}

    <div className="users-list">
      {users.map((u) => {
        const isMe = u.uid === auth.currentUser?.uid
        return (
          <div className="user-row" key={u.uid}>
            <div className={`user-avatar role-${u.role}`}>{initials(u)}</div>
            <div className="user-info">
              <div className="user-name">
                {u.name || '—'}
                {isMe && <span className="user-you">you</span>}
              </div>
              <div className="user-email">{u.email}</div>
            </div>
            <select
              className={`role-select role-${u.role}`}
              value={u.role}
              disabled={isMe || saving === u.uid}
              onChange={(e) => changeRole(u.uid, e.target.value as Role)}
            >
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
        )
      })}
    </div>

    <div className="users-legend">
      <span><b>Nothing</b> – timers only</span>
      <span><b>Team member</b> – + birthdays and stream</span>
      <span><b>Mentor</b> – + manage users</span>
    </div>
    </>
  )
}

export default UserManager
