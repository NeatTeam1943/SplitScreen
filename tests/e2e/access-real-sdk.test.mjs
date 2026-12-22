// Uses the REAL Firebase SDK (no fakes) with every external host cut off, to pin down what "auth/internal-error"
// can mean here: Google's helper script could not be loaded, or something later failed without saying what.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

const { chromium } = createRequire(import.meta.url)('playwright')

test('apis.google.com blocked: real SDK gives auth/internal-error (or nothing at all); the app explains both', async () => {
  const cacheDir = await mkdtemp(join(tmpdir(), 'splitscreen-vite-'))
  const server = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)), cacheDir, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
  let browser
  try {
    await server.listen()
    browser = await chromium.launch()
    const ctx = await browser.newContext()
    const blocked = []
    await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => { blocked.push(r.request().url()); return r.abort('blockedbyclient') })
    const page = await ctx.newPage()
    let popups = 0
    page.on('popup', () => popups++)
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/`)
    await page.getByRole('button', { name: 'Sign in with Google' }).click()
    const text = await page.getByRole('alert').innerText()
    assert.match(text, /ad blocker.*\(auth\/internal-error\)/)
    assert.ok(blocked.some((u) => u.startsWith('https://apis.google.com/js/api.js')), 'the SDK asked for the Google script')
    assert.ok(!blocked.some((u) => u.includes('identitytoolkit')), 'it failed before contacting the project')
    assert.equal(popups, 0, 'the sign-in window never opened')

    // A filter that answers with its own page instead: the SDK then waits forever without any error.
    await ctx.route('https://apis.google.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<html>Blocked</html>' }))
    await page.reload()
    await page.clock.install()
    await page.getByRole('button', { name: 'Sign in with Google' }).click()
    await page.waitForTimeout(500)
    assert.equal(await page.getByRole('alert').count(), 0)
    await page.clock.fastForward(12_000)
    await page.getByRole('alert').getByText(/not responding.*apis\.google\.com/).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Sign in with Google' }).isEnabled(), true)

    // The script loads (a stand-in with the calls the SDK makes), but the project answers with an internal error:
    // the same code, and no blocker to blame.
    await ctx.route('https://apis.google.com/**', (r) => r.fulfill({ contentType: 'text/javascript', body: `
      window.gapi = { load(_, o) {
        const frame = { restyle: async () => {}, ping: (f) => (f(), Promise.resolve()), register() {}, send: (t, m, f) => setTimeout(() => f([{ webStorageSupport: true }]), 20) }
        gapi.iframes = { Iframe() {}, CROSS_ORIGIN_IFRAMES_FILTER: {}, getContext: () => ({ open: async (_, f) => f(frame) }) }
        setTimeout(o.callback)
      } }
      { const name = new URL(document.currentScript.src).searchParams.get('onload'); setTimeout(() => window[name]()) }` }))
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    let answer = { status: 400, json: { error: { code: 400, message: 'INTERNAL_ERROR' } } }
    await ctx.route('https://identitytoolkit.googleapis.com/**', (r) => r.fulfill({ headers, ...(r.request().method() === 'OPTIONS' ? { status: 204 } : answer) }))
    const retry = await ctx.newPage()
    const attempt = async () => {
      await retry.getByRole('button', { name: 'Sign in with Google' }).click()
      return retry.getByRole('alert').innerText()
    }
    await retry.goto(page.url())
    assert.match(await attempt(), /gave no reason.*\(auth\/internal-error\)/)
    // The SDK remembers that answer until the page is loaded again, hence "Reload" in the message.
    answer = { status: 200, json: { projectId: 'synthetic', authorizedDomains: ['other.example'] } }
    await retry.getByRole('button', { name: 'Dismiss message' }).click()
    assert.match(await attempt(), /\(auth\/internal-error\)/)
    await retry.reload()
    assert.match(await attempt(), /not approved for sign-in.*\(auth\/unauthorized-domain\)/)
  } finally {
    await browser?.close()
    await server.close()
    await rm(cacheDir, { recursive: true, force: true })
  }
})
