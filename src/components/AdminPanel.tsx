import { useEffect, useState } from 'react'
import { signOut } from 'firebase/auth'
import { auth } from '../firebase/config'
import DataManager, { type DataTab } from './DataManager'
import UserManager from './UserManager'
import StreamManager from './StreamManager'
import './UserManager.css'
import './DataManager.css'
import './AdminPanel.css'

type Tab = DataTab | 'users' | 'stream'

const TABS: { key: Tab; icon: string; label: string; sub: string }[] = [
  { key: 'frc', icon: '🤖', label: 'FRC', sub: 'FRC countdown dates — changes appear on the screens immediately' },
  { key: 'ftc', icon: '⚙️', label: 'FTC', sub: 'FTC countdown dates — changes appear on the screens immediately' },
  { key: 'birthdays', icon: '🎂', label: 'Birthdays', sub: 'Team birthdays — changes appear on the screens immediately' },
  { key: 'stream', icon: '📺', label: 'Stream', sub: 'Choose what the stream screen shows — changes appear immediately' },
  { key: 'users', icon: '👥', label: 'Users', sub: 'Choose what each person can see' },
]

// Single mentor-only entry point: one button, one panel, tabs for everything.
function AdminPanel() {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('frc')

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const current = TABS.find((t) => t.key === tab)!

  return (
    <>
      <button className="users-btn admin-btn" onClick={() => setOpen(true)} title="Admin panel" aria-label="Admin panel">
        ⚙️
      </button>
      {open && (
        <div className="users-overlay" onClick={() => setOpen(false)}>
          <div className="users-modal admin-modal" onClick={(e) => e.stopPropagation()}>
            <aside className="admin-side">
              <h2>Admin</h2>
              <nav>
                {TABS.map((t) => (
                  <button key={t.key} className={t.key === tab ? 'active' : ''} onClick={() => setTab(t.key)}>
                    <span className="admin-ico">{t.icon}</span>
                    {t.label}
                  </button>
                ))}
              </nav>
              <button className="admin-signout" onClick={() => signOut(auth)}>
                <span className="admin-ico">⏻</span>
                Sign out
              </button>
            </aside>
            <section className="admin-main">
              <div className="users-header">
                <div>
                  <h2>{current.label}</h2>
                  <p className="users-sub">{current.sub}</p>
                </div>
                <button className="users-close" onClick={() => setOpen(false)} aria-label="Close">
                  ✕
                </button>
              </div>
              <div className="admin-body">
                {tab === 'users' ? <UserManager /> : tab === 'stream' ? <StreamManager /> : <DataManager tab={tab} />}
              </div>
            </section>
          </div>
        </div>
      )}
    </>
  )
}

export default AdminPanel
