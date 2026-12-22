interface Props {
  icon: string
  title: string
  /** Why it is hidden; omitted while that is still being worked out. */
  reason?: string
}

/** Shown in place of a screen the visitor may not see. It never receives any of that screen's data. */
function LockedScreen({ icon, title, reason }: Props) {
  return (
    <div className="screen locked-screen">
      <div className="locked-icon" aria-hidden="true">{reason ? '🔒' : icon}</div>
      <div className="locked-title">{title}</div>
      <div className="locked-reason">{reason ?? 'Checking access…'}</div>
    </div>
  )
}

export default LockedScreen
