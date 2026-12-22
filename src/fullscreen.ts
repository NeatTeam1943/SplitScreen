import { useEffect, useState, useSyncExternalStore } from 'react'

const appMode = window.matchMedia('(display-mode: fullscreen)')

function subscribe(cb: () => void) {
  document.addEventListener('fullscreenchange', cb)
  appMode.addEventListener('change', cb)
  return () => {
    document.removeEventListener('fullscreenchange', cb)
    appMode.removeEventListener('change', cb)
  }
}

type State = 'unavailable' | 'on' | 'off'
function getState(): State {
  if (document.fullscreenElement) return 'on'
  // No API (iPhone Safari), or the installed app / F11 already fills the screen and a page can't undo that.
  return !document.fullscreenEnabled || appMode.matches ? 'unavailable' : 'off'
}

/** Resolves to whether it worked; never rejects. */
async function request() {
  try {
    await document.documentElement.requestFullscreen()
    return true
  } catch {
    return false
  }
}

/**
 * Tries to enter full screen when the page opens. Browsers normally refuse without
 * a tap; `refused` then asks the UI to offer a prominent one-tap button.
 */
export function useFullscreen() {
  const state = useSyncExternalStore(subscribe, getState)
  const [refused, setRefused] = useState(false)
  useEffect(() => {
    if (getState() !== 'off') return
    request().then((ok) => !ok && setRefused(true))
  }, [])
  const toggle = async () => {
    if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
    else if (await request()) setRefused(false)
  }
  return { state, refused, toggle }
}
