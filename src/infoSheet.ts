import { useEffect, useState } from 'react'
import { useCollection } from './data'
import { csvUrl, findLink, parseCsv, readSheet, type InfoDoc, type InfoError, type InfoKind, type InfoSheet } from './infoBoard'

const REFRESH_MS = 5 * 60_000
const RETRY_MS = 60_000
const TIMEOUT_MS = 20_000

/** Google answers, but not in a way this page may read (a Restricted sheet leads to its sign-in page)? */
const reachable = (url: string, signal: AbortSignal) =>
  fetch(url, { signal, mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' }).then(
    () => true,
    () => false,
  )

interface Failure {
  error: InfoError
  headers?: string[] // with 'layout': what was found instead
}

/**
 * Never puts the link in a message or the page: whoever has it can open the whole sheet (if its sharing allows).
 * The browser's own developer console does show the address of a failed request; a page can't prevent that.
 */
async function load(url: string, kind: InfoKind, signal: AbortSignal): Promise<InfoSheet | Failure> {
  let res: Response
  let text: string
  try {
    // No cookies: this only works for sheets that are viewable by link, and asks for nothing more.
    res = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' })
    if (res.status === 401 || res.status === 403 || new URL(res.url).hostname === 'accounts.google.com') return { error: 'denied' }
    if (res.status === 404 || res.status === 410) return { error: 'missing' }
    if (!res.ok) return { error: 'unavailable' }
    if (!/^text\/csv\b/i.test(res.headers.get('content-type') ?? '')) return { error: 'malformed' }
    text = await res.text()
  } catch {
    // Browsers don't say why, so ask again without wanting to read the answer.
    return { error: (await reachable(url, signal)) ? 'denied' : 'offline' }
  }
  const rows = parseCsv(text)
  if (!rows) return { error: 'malformed' }
  const sheet = readSheet(rows, kind)
  return 'headers' in sheet ? { error: 'layout', headers: sheet.headers } : sheet
}

export interface InfoState {
  sheet: InfoSheet | null
  /** With a sheet: the last refresh failed, and the sheet is the last good one. Not kept once access is refused. */
  error: InfoError | null
  headers?: string[]
}

/** Reads a sheet once, e.g. to check a new link before it is saved. */
export function readOnce(url: string, kind: InfoKind) {
  return load(url, kind, AbortSignal.timeout(TIMEOUT_MS))
}

/** The sheet of this content, refreshed every few minutes and whenever a mentor asks for it. Mount only for approved people. */
export function useInfoSheet(kind: InfoKind): InfoState {
  const { rows, error, loading } = useCollection<InfoDoc>('infoBoard')
  const settings = useCollection<{ id: string; at?: unknown }>('settings')
  // Changes when a mentor presses "Update all screens now" on any computer (settings/infoRefresh).
  const asked = settings.rows.find((r) => r.id === 'infoRefresh')?.at
  const found = findLink(rows, kind)
  const url = 'link' in found ? csvUrl(found.link, kind) : null
  const [state, setState] = useState<(InfoState & { url: string }) | null>(null)

  useEffect(() => {
    if (!url || settings.loading) return // or the sheet would be read twice at the start
    let alive = true
    let timer: number
    let abort: AbortController
    const run = async () => {
      abort = new AbortController()
      const timeout = window.setTimeout(() => abort.abort(), TIMEOUT_MS)
      const r = await load(url, kind, abort.signal)
      clearTimeout(timeout)
      if (!alive) return
      const failed = 'error' in r
      setState((old) => ('error' in r ? { url, sheet: old?.url === url && r.error !== 'denied' && r.error !== 'missing' ? old.sheet : null, ...r } : { url, sheet: r, error: null }))
      timer = window.setTimeout(run, failed ? RETRY_MS : REFRESH_MS)
    }
    void run()
    return () => {
      alive = false
      abort.abort()
      clearTimeout(timer)
    }
  }, [url, kind, asked, settings.loading])

  if (error) return { sheet: null, error: 'db' }
  if (loading) return { sheet: null, error: null }
  if ('error' in found) return { sheet: null, error: found.error }
  if (!url) return { sheet: null, error: 'bad-link' }
  return state?.url === url ? { sheet: state.sheet, error: state.error, headers: state.headers } : { sheet: null, error: null }
}
