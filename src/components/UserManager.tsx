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

// Mentor-only panel: lists every user and lets the mentor change their role.
function UserManager() {
  const [open, setOpen] = useState(false)
  const [users, setUsers] = useState<UserRow[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    return onSnapshot(
      collection(db, 'users'),
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...d.data(), uid: d.id }) as UserRow)
        rows.sort((a, b) => (a.email || '').localeCompare(b.email || ''))
        setUsers(rows)
      },
      (e) => setError(e.message),
    )
  }, [open])

  const changeRole = async (uid: string, role: Role) => {
    setError(null)
    try {
      await updateDoc(doc(db, 'users', uid), { role })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to change role')
    }
  }

  return (
    <>
      <button className="users-btn" onClick={() => setOpen(true)} title="Manage users">
        👥
      </button>
      {open && (
        <div className="users-overlay" onClick={() => setOpen(false)}>
          <div className="users-modal" onClick={(e) => e.stopPropagation()}>
            <div className="users-header">
              <h2>Users</h2>
              <button onClick={() => setOpen(false)}>✕</button>
            </div>
            {error && <p className="users-error">{error}</p>}
            <table>
              <tbody>
                {users.map((u) => (
                  <tr key={u.uid}>
                    <td>
                      <div>{u.name || '—'}</div>
                      <small>{u.email}</small>
                    </td>
                    <td>
                      <select
                        value={u.role}
                        disabled={u.uid === auth.currentUser?.uid}
                        onChange={(e) => changeRole(u.uid, e.target.value as Role)}
                      >
                        {ROLES.map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  )
}

export default UserManager
