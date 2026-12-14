import { useEffect, useState, type ReactNode } from 'react'
import { signOut } from 'firebase/auth'
import { auth } from '../firebase/config'
import DataManager, { type DataTab } from './DataManager'
import UserManager from './UserManager'
import StreamManager from './StreamManager'
import './UserManager.css'
import './DataManager.css'
import './AdminPanel.css'

type Tab = DataTab | 'users' | 'stream'

const TABS: { key: Tab; icon: ReactNode; label: string; sub: string }[] = [
  {
    key: 'frc',
    icon: <img src={`${import.meta.env.BASE_URL}neat-rivet.png`} alt="" className="admin-logo-ico" aria-hidden="true" />,
    label: 'FRC',
    sub: 'FRC countdown dates — changes appear on the screens immediately',
  },
  {
    key: 'ftc',
    icon: <img src={`${import.meta.env.BASE_URL}mechanic-logo.png`} alt="" className="admin-logo-ico" aria-hidden="true" />,
    label: 'FTC',
    sub: 'FTC countdown dates — changes appear on the screens immediately',
  },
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
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="3" />
          <circle cx="12" cy="12" r="6.8" />
          <path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.28 5.28l1.56 1.56M17.16 17.16l1.56 1.56M18.72 5.28l-1.56 1.56M6.84 17.16l-1.56 1.56" />
        </svg>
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
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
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