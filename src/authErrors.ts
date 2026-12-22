// Turns Firebase error codes into something a person can act on. Pure, so it is unit-tested directly.

const codeOf = (e: unknown) => {
  const c = (e as { code?: unknown } | null)?.code
  return typeof c === 'string' ? c : ''
}

export const SCRIPT_TIMEOUT =
  'Google sign-in is not responding. A network filter may be blocking apis.google.com. Allow it or try another network, then reload'

const SIGN_IN: Record<string, string> = {
  'auth/popup-blocked': 'The browser blocked the sign-in window. Allow pop-ups for this site, then try again',
  'auth/unauthorized-domain':
    'This web address is not approved for sign-in. A mentor must add it in Firebase Console → Authentication → Settings → Authorized domains, then reload this page',
  'auth/network-request-failed': 'Could not reach Google. Check the internet connection, then try again. If it repeats, reload the page',
  // A catch-all: the server, the popup or the SDK failed, and Firebase does not pass on which.
  'auth/internal-error':
    'Google sign-in failed and gave no reason. Reload and try again. If it repeats, tell a mentor the time and whether a Google window opened',
  'auth/operation-not-allowed':
    'Google sign-in is turned off for this app. A mentor must enable it in Firebase Console → Authentication → Sign-in method',
  'auth/user-disabled': 'This account has been disabled. Ask a mentor or use another account',
  'auth/web-storage-unsupported': 'The browser is blocking site storage. Allow cookies for this site, then try again',
}

const SCRIPT_BLOCKED =
  'Google sign-in could not start. An ad blocker, privacy extension or network filter may be blocking apis.google.com. Allow it or try another network, then reload'

// Only when https://apis.google.com/js/api.js fails to load does the SDK attach the script's error event
// (tests/e2e/access-real-sdk.test.mjs). Read nothing else from customData: it can hold emails and tokens.
const scriptFailed = (e: unknown) => (e as { customData?: { type?: unknown } } | null)?.customData?.type === 'error'

/** null = nothing to report: the person closed the window, or a newer attempt replaced this one. */
export function signInErrorMessage(e: unknown): string | null {
  const code = codeOf(e)
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return null
  const text = code === 'auth/internal-error' && scriptFailed(e) ? SCRIPT_BLOCKED : SIGN_IN[code]
  return `${text ?? 'Sign-in failed. Please try again'} (${code || 'unknown error'})`
}

export const roleErrorMessage = (e: unknown) =>
  `Your access level could not be loaded, so restricted screens stay hidden. Check the connection and reload (${codeOf(e) || 'unknown error'})`

export function loadErrorMessage(e: unknown, signedIn: boolean): string {
  if (codeOf(e) !== 'permission-denied') return 'Could not load the dates. Check the connection and reload'
  return signedIn ? 'Your account does not have access to this' : 'Sign in with the button at the top to see this'
}
