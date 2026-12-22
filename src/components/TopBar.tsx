import { useEffect, useState } from 'react'
import { useFullscreen } from '../fullscreen'
import { useInstall } from '../install'
import { canManageUsers, ROLE_LABELS, useSession } from '../roles'
import AdminPanel from './AdminPanel'
import ConfirmButton from './ConfirmButton'
import './TopBar.css'

/** False at first, true once `ms` have passed. */
function useAfter(ms: number) {
  const [done, setDone] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setDone(true), ms)
    return () => clearTimeout(t)
  }, [ms])
  return done
}

function TopBar() {
  const { status, user, role, roleError, signInError, busy, signIn, signOut, clearSignInError } = useSession()
  const fullscreen = useFullscreen()
  const install = useInstall()
  const slow = useAfter(4000)
  const [unsaved, setUnsaved] = useState(0)
  const [dismissed, setDismissed] = useState<string | null>(null)
  const error = signInError ?? (roleError === dismissed ? null : roleError)
  const dismiss = () => (signInError ? clearSignInError() : setDismissed(roleError))
  const name = user?.displayName || user?.email || 'Signed in'

  return (
    <header className="topbar">
      <div className="tb-row">
        <div className="tb-info">
          {user ? (
            <div className="tb-user" title={user.email ?? undefined}>
              <span className="tb-name" dir="auto">{name}</span>
              {user.email && user.email !== name && <span className="tb-email">{user.email}</span>}
              <span className="tb-role">
                {role === null ? 'Checking access…' : role === 'none' ? 'Waiting for approval' : ROLE_LABELS[role]}
              </span>
            </div>
          ) : (
            <span className="tb-brand">Split Screen</span>
          )}
        </div>
        <div className="tb-tools">
          {install && (
            <button className="tb-btn" onClick={install} aria-label="Install app" title="Install as an app on this device">
              ⤓<span className="tb-wide"> Install app</span>
            </button>
          )}
          {fullscreen.state !== 'unavailable' && (
            <button
              className={`tb-btn ${fullscreen.refused && fullscreen.state === 'off' ? 'tb-attention' : ''}`}
              onClick={fullscreen.toggle}
            >
              {fullscreen.state === 'on' ? (
                '⛶ Exit full screen'
              ) : fullscreen.refused ? (
                <>⛶ <span className="tb-wide">Tap for full</span><span className="tb-narrow">Full</span> screen</>
              ) : (
                '⛶ Full screen'
              )}
            </button>
          )}
        </div>
        <div className="tb-account">
          {canManageUsers(role) && <AdminPanel onUnsaved={setUnsaved} />}
          {user ? (
            <>
              <ConfirmButton className="tb-btn" ask={`Lose ${unsaved} unsaved?`} skip={!unsaved} disabled={busy} onConfirm={signIn}>Switch user</ConfirmButton>
              <ConfirmButton className="tb-btn" ask={`Lose ${unsaved} unsaved?`} skip={!unsaved} onConfirm={signOut}>Sign out</ConfirmButton>
            </>
          ) : status === 'signed-out' || slow ? (
            <button className="tb-btn tb-primary" onClick={signIn} disabled={busy}>Sign in with Google</button>
          ) : (
            <span className="tb-role">Checking sign-in…</span>
          )}
        </div>
      </div>
      {error && (
        <div className="tb-error" role="alert">
          <span>{error}</span>
          <button className="tb-btn" onClick={dismiss} aria-label="Dismiss message">✕</button>
        </div>
      )}
    </header>
  )
}

export default TopBar
