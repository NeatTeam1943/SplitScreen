import { useEffect, useState, type ReactNode } from 'react'

/** Asks for a second press ("Delete?") instead of a dialog, which would end fullscreen. */
function ConfirmButton(props: { className: string; label?: string; ask: string; skip?: boolean; disabled?: boolean; onConfirm: () => void; children: ReactNode }) {
  const [asking, setAsking] = useState(false)
  useEffect(() => {
    if (!asking) return
    const t = setTimeout(() => setAsking(false), 4000)
    return () => clearTimeout(t)
  }, [asking])
  return (
    <button
      type="button"
      className={`${props.className}${asking ? ' asking' : ''}`}
      aria-label={asking ? undefined : props.label}
      disabled={props.disabled}
      onBlur={() => setAsking(false)}
      onClick={() => {
        if (asking || props.skip) props.onConfirm()
        setAsking(!asking && !props.skip)
      }}
    >
      {asking ? props.ask : props.children}
    </button>
  )
}

export default ConfirmButton
