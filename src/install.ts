import { useSyncExternalStore } from 'react'

// Chromium only; not in TypeScript's DOM types.
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>
}

// Captured at module level: the event can fire before React has mounted.
let pending: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const set = (e: InstallPromptEvent | null) => {
  pending = e
  listeners.forEach((l) => l())
}
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault() // show our own button instead of the browser's banner
  set(e as InstallPromptEvent)
})
window.addEventListener('appinstalled', () => set(null))

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => void listeners.delete(l)
}

const installed = () => ['standalone', 'fullscreen', 'minimal-ui'].some((m) => matchMedia(`(display-mode: ${m})`).matches && !document.fullscreenElement)

/** A function that opens the browser's install dialog, or null when installing isn't on offer. */
export function useInstall() {
  const event = useSyncExternalStore(subscribe, () => pending)
  if (!event || installed()) return null
  return () => {
    set(null) // each event can only be used once
    event.prompt().catch(() => {})
  }
}
