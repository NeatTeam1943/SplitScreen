import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { signOut } from 'firebase/auth'
import { auth } from '../firebase/config'
import type { DataTab } from '../drafts'
import ConfirmButton from './ConfirmButton'
import DataManager, { type ImportReport } from './DataManager'
import UserManager from './UserManager'
import StreamManager from './StreamManager'
import InfoBoardManager from './InfoBoardManager'
import { useDrafts } from './useDrafts'
import './UserManager.css'
import './DataManager.css'
import './AdminPanel.css'

type Tab = DataTab | 'users' | 'stream' | 'info'

const TABS: { key: Tab; icon: string; label: string; sub: string }[] = [
  { key: 'frc', icon: '🤖', label: 'FRC', sub: 'FRC countdown dates — changes reach the screens after you press Save' },
  { key: 'ftc', icon: '⚙️', label: 'FTC', sub: 'FTC countdown dates — changes reach the screens after you press Save' },
  { key: 'birthdays', icon: '🎂', label: 'Birthdays', sub: 'Team birthdays — changes reach the screens after you press Save' },
  { key: 'stream', icon: '📺', label: 'Stream', sub: 'Choose what the stream screen shows — changes appear immediately' },
  { key: 'info', icon: '📋', label: 'InfoBoard', sub: 'Show the food or תורנים sheet instead of Birthdays or Stream — changes appear immediately' },
  { key: 'users', icon: '👥', label: 'Users', sub: 'Choose what each person can see' },
]

// Single mentor-only entry point: one button, one panel, tabs for everything.
function AdminPanel({ onUnsaved }: { onUnsaved?: (count: number) => void }) {
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<Tab>('frc')
  // Held here because this component stays mounted when the tab changes or the panel closes.
  const drafts = useDrafts()
  const [report, setReport] = useState<ImportReport | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const current = TABS.find((t) => t.key === tab)!
  const unconfirmed = drafts.drafts.length

  // The top bar can sign out or switch user too, which would lose the drafts as well.
  useEffect(() => {
    onUnsaved?.(unconfirmed)
    return () => onUnsaved?.(0)
  }, [onUnsaved, unconfirmed])

  // Reload, close or navigate away: the browser asks first (in its own words). Only registered
  // while there are drafts, so an unattended display is never held up by it.
  const unsaved = unconfirmed > 0
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true // older browsers
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  return (
    <>
      <button className="tb-btn" onClick={() => setOpen(true)} title="Admin panel" aria-label="Admin panel">
        ⚙️ Admin
      </button>
      {open &&
        createPortal(
          <div className="users-overlay admin-overlay" onClick={() => setOpen(false)}>
            <div className="users-modal admin-modal" role="dialog" aria-modal="true" aria-label="Admin" onClick={(e) => e.stopPropagation()}>
              <aside className="admin-side">
                <h2>Admin</h2>
                <nav>
                  {TABS.map((t) => {
                    const n = drafts.drafts.filter((d) => d.tab === t.key).length
                    return (
                      <button
                        key={t.key}
                        className={t.key === tab ? 'active' : ''}
                        aria-current={t.key === tab ? 'page' : undefined}
                        onClick={() => setTab(t.key)}
                      >
                        <span className="admin-ico" aria-hidden="true">
                          {t.icon}
                        </span>
                        {t.label}
                        {n > 0 && (
                          <span className="admin-count" title={`${n} unconfirmed`}>
                            {n}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </nav>
                <ConfirmButton
                  className="admin-signout"
                  ask={`Lose ${unconfirmed} unsaved?`}
                  skip={!unconfirmed}
                  onConfirm={() => signOut(auth)}
                >
                  <span className="admin-ico" aria-hidden="true">
                    ⏻
                  </span>
                  Sign out
                </ConfirmButton>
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
                {/* key: every tab starts scrolled to its top */}
                <div className="admin-body" key={tab}>
                  {tab === 'users' ? (
                    <UserManager />
                  ) : tab === 'stream' ? (
                    <StreamManager />
                  ) : tab === 'info' ? (
                    <InfoBoardManager />
                  ) : (
                    <DataManager tab={tab} drafts={drafts} report={report} setReport={setReport} />
                  )}
                </div>
              </section>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

export default AdminPanel
