// REAL Firebase SDK on a phone profile; Google's hosts are answered by local stubs, nothing leaves
// the machine. On phones the SDK loads https://apis.google.com/js/api.js before auth is ready, and
// Firestore waits for auth. The public timers must not depend on that script.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { inDays } from './harness.mjs'

const { chromium, devices } = createRequire(import.meta.url)('playwright')
let server, browser, cacheDir, url
before(async () => {
  cacheDir = await mkdtemp(join(tmpdir(), 'splitscreen-vite-'))
  server = await createServer({ root: fileURLToPath(new URL('../..', import.meta.url)), cacheDir, server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
  await server.listen()
  url = `http://127.0.0.1:${server.httpServer.address().port}/`
  browser = await chromium.launch()
})
after(async () => {
  await browser?.close()
  await server?.close()
  await rm(cacheDir, { recursive: true, force: true })
})

const events = [
  { id: 'a', board: 'frc', title: 'Phone FRC', date: inDays(5) },
  { id: 'b', board: 'ftc', title: 'Phone FTC', date: inDays(6) },
]
const now = new Date().toISOString()
const DB = 'projects/splitscreen-8f8b3/databases/(default)'

// Just enough of Firestore's streaming protocol (WebChannel) to answer one listen on `events`.
function firestoreStub(listens) {
  return async (route) => {
    const req = route.request()
    const cors = { 'access-control-allow-origin': new URL(url).origin, 'access-control-allow-credentials': 'true', 'access-control-expose-headers': 'x-http-session-id' }
    const chunk = (v) => ((s) => `${Buffer.byteLength(s)}\n${s}`)(JSON.stringify(v))
    if (req.method() === 'POST') {
      const body = new URLSearchParams(req.postData() ?? '')
      const data = JSON.parse(body.get('req0___data__') ?? 'null')
      if (data?.addTarget) listens.push({ collection: data.addTarget.query.structuredQuery.from[0].collectionId, headers: body.get('headers') ?? '' })
      const sid = `sid${listens.length}`
      return route.fulfill({ headers: cors, contentType: 'text/plain', body: chunk(new URL(req.url()).searchParams.has('SID') ? [1, 0, 0] : [[0, ['c', sid, '', 8, 12, 30000]]]) })
    }
    const seen = Number(new URL(req.url()).searchParams.get('AID') ?? 0)
    if (seen > 0) return // long poll: nothing new
    const messages = [
      { targetChange: { targetChangeType: 'ADD', targetIds: [2] } },
      ...events.map(({ id, ...f }) => ({
        documentChange: {
          document: { name: `${DB}/documents/events/${id}`, fields: Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { stringValue: v }])), createTime: now, updateTime: now },
          targetIds: [2],
        },
      })),
      { targetChange: { targetChangeType: 'CURRENT', targetIds: [2], resumeToken: 'AAAA', readTime: now } },
      { targetChange: { targetChangeType: 'NO_CHANGE', targetIds: [], resumeToken: 'AAAA', readTime: now } },
    ]
    return route.fulfill({ headers: cors, contentType: 'text/plain', body: chunk(messages.map((m, i) => [i + 1, [m]])) })
  }
}

async function phone(googleScript) {
  const ctx = await browser.newContext({ ...devices['Pixel 7'] })
  const listens = []
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort())
  await ctx.route('https://firestore.googleapis.com/**', firestoreStub(listens))
  let scriptAsked = false
  await ctx.route('https://apis.google.com/**', (r) => { scriptAsked = true; return googleScript(r) })
  const page = await ctx.newPage()
  await page.goto(url)
  return { ctx, page, listens, scriptAsked: () => scriptAsked }
}

test('timers load on a phone even when the Google sign-in script never answers', async () => {
  const p = await phone(() => new Promise(() => {}))
  await p.page.getByText('Phone FRC').waitFor({ timeout: 10_000 })
  await p.page.getByText('Phone FTC').waitFor()
  assert.ok(p.scriptAsked(), 'the phone code path (script requested at startup) was exercised')
  assert.deepEqual([...new Set(p.listens.map((l) => l.collection))], ['events'], 'no restricted data requested')
  assert.ok(p.listens.every((l) => !/authorization/i.test(l.headers)), 'read as a signed-out visitor')
  await p.ctx.close()
})

test('phone sign-in still opens the Google window with the account chooser', async () => {
  // A stand-in for Google's iframe helper: enough for the SDK to reach the point where it opens the window.
  const gapi = `(() => {
    const iframe = { restyle: async () => {}, ping: (cb) => { cb(); return Promise.resolve() }, register() {}, send: (type, _m, cb) => setTimeout(() => { try { cb([{ [type]: true }]) } catch { /* the SDK always throws after a successful reply; the real helper swallows it */ } }) }
    window.gapi = { load: (_n, o) => o.callback(), iframes: { Iframe: function () {}, CROSS_ORIGIN_IFRAMES_FILTER: {}, getContext: () => ({ open: (_o, cb) => cb(iframe) }) } }
    window[new URL(document.currentScript.src).searchParams.get('onload')]()
  })()`
  const p = await phone((r) => r.fulfill({ contentType: 'text/javascript', body: gapi }))
  await p.ctx.route('https://identitytoolkit.googleapis.com/**', (r) =>
    r.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: { authorizedDomains: ['127.0.0.1'] } }))
  let opened
  const handler = new Promise((r) => (opened = r))
  await p.ctx.route('https://splitscreen-8f8b3.firebaseapp.com/**', (r) => {
    opened(new URL(r.request().url()))
    return r.fulfill({ contentType: 'text/html', body: 'stub' })
  })
  await p.page.getByText('Phone FRC').waitFor()
  await Promise.all([
    p.page.waitForEvent('popup', { timeout: 10_000 }),
    p.page.getByRole('button', { name: 'Sign in with Google' }).tap(),
  ])
  const { pathname, searchParams: q } = await handler
  assert.equal(pathname, '/__/auth/handler')
  assert.equal(q.get('providerId'), 'google.com')
  assert.equal(JSON.parse(q.get('customParameters')).prompt, 'select_account')
  assert.equal(await p.page.getByRole('alert').count(), 0)
  await p.ctx.close()
})
