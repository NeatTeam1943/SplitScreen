import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { MEMBER, MENTOR, NOBODY, start } from './harness.mjs'

const PHONE = { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true }
let app
before(async () => { app = await start() })
after(() => app.stop())

/** Opens a page, runs fn, then checks that nothing blew up. */
const on = (seed, ctx, fn) => async () => {
  const page = await app.open(seed, ctx)
  try {
    await fn(page)
    assert.deepEqual(page.errors, [], 'no uncaught errors or rejections')
  } finally {
    await page.context().close()
  }
}
const visible = (page, text) => page.getByText(text).first().waitFor({ timeout: 5000 })
const btn = (page, name) => page.getByRole('button', { name })
const timersShown = async (page) => { await visible(page, 'FTC Alpha'); await visible(page, 'FRC Alpha') }
const denied = (page) => page.evaluate(() => window.__fake.denied)
const hasSecret = async (page) => (await page.content()).includes('Secret')
const stream = (page) => page.locator('.screen4')

/** Visible without hovering, whole, inside the viewport and not covered by anything. */
async function assertReachable(page, name) {
  const info = await btn(page, name).evaluate((el) => {
    const r = el.getBoundingClientRect()
    let opacity = 1
    for (let n = el; n; n = n.parentElement) opacity *= Number(getComputedStyle(n).opacity)
    const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)
    return { opacity, inside: r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, hit: el.contains(top), h: r.height }
  })
  assert.equal(info.opacity, 1, `${name} opacity`)
  assert.ok(info.inside && info.hit, `${name} in viewport and clickable: ${JSON.stringify(info)}`)
  return info
}
const assertNoOverflow = async (page) =>
  assert.deepEqual(
    await page.evaluate(() => [document.documentElement, document.querySelector('.topbar'), document.querySelector('.tb-row')].map((e) => e.scrollWidth - e.clientWidth)),
    [0, 0, 0],
  )

test('signed out: timers at once, nothing restricted requested or in the page', on({}, undefined, async (page) => {
  await timersShown(page)
  assert.equal(await page.locator('.locked-screen').filter({ hasText: /Sign in.*mentor must also approve/ }).count(), 2)
  await btn(page, 'Sign in with Google').waitFor()
  assert.equal(await stream(page).count(), 0)
  assert.deepEqual(await denied(page), [])
  assert.equal(await hasSecret(page), false)
  assert.equal(await btn(page, 'Sign out').count(), 0)
  const bar = await page.locator('.topbar').boundingBox()
  const grid = await page.locator('.split-screen').boundingBox()
  assert.ok(grid.y >= bar.y + bar.height - 0.5, 'bar does not cover the timers')
  assert.ok(Math.abs(grid.y + grid.height - 720) < 1, 'grid fills the rest')
}))

test('auth never answering: timers still show, others neutral, sign-in offered after a while', on({ authHangs: true, user: MENTOR }, undefined, async (page) => {
  await timersShown(page)
  assert.equal(await page.locator('.locked-screen').filter({ hasText: 'Checking access' }).count(), 2)
  assert.equal(await stream(page).count(), 0)
  assert.equal(await hasSecret(page), false)
  await btn(page, 'Sign in with Google').waitFor({ timeout: 6000 })
}))

test('role none: neither birthdays nor stream; approval and its withdrawal apply live', on({ user: NOBODY }, undefined, async (page) => {
  await visible(page, "Waiting for a mentor's approval.")
  await timersShown(page)
  assert.equal(await page.locator('.locked-screen').filter({ hasText: "Waiting for a mentor's approval." }).count(), 2)
  assert.equal(await stream(page).count(), 0)
  assert.equal((await page.content()).includes('abcdefghijk'), false, 'stream link not in the page')
  assert.deepEqual(await denied(page), [])
  assert.equal(await hasSecret(page), false)
  assert.equal(await btn(page, /admin/i).count(), 0)
  const setRole = (role) => page.evaluate((r) => window.__fake.remote('users', 'n1', { role: r }), role) // by a mentor elsewhere
  await setRole('teammember')
  await visible(page, /Secret/)
  await stream(page).waitFor()
  assert.equal(await btn(page, /admin/i).count(), 0)
  await setRole('none')
  await stream(page).waitFor({ state: 'detached' })
  assert.equal(await hasSecret(page), false)
}))

test('team member: birthdays and stream, no admin', on({ user: MEMBER }, undefined, async (page) => {
  await visible(page, /Secret/)
  await stream(page).waitFor()
  assert.equal(await btn(page, /admin/i).count(), 0)
  assert.deepEqual(await denied(page), [])
}))

test('mentor: birthdays and admin', on({ user: MENTOR }, undefined, async (page) => {
  await visible(page, /Secret/)
  await btn(page, /admin/i).waitFor()
}))

test('first sign-in creates a role-none account', on({ nextUser: { uid: 'new1', email: 'x@example.com', displayName: 'New' } }, undefined, async (page) => {
  await btn(page, 'Sign in with Google').click()
  await visible(page, "Waiting for a mentor's approval.")
  assert.equal(await page.evaluate(() => window.__fake.docs.users.new1.role), 'none')
  assert.deepEqual(await page.evaluate(() => window.__fake.popupCalls), [{ prompt: 'select_account' }])
}))

test('rules not published yet: friendly message, timers recover on sign-in without reload', on({ legacyRules: true, nextUser: NOBODY }, undefined, async (page) => {
  await visible(page, 'Sign in with the button at the top to see this')
  assert.equal(await page.getByText(/insufficient permissions/i).count(), 0)
  await btn(page, 'Sign in with Google').click()
  await timersShown(page)
  assert.equal(await page.getByText('Sign in with the button at the top').count(), 0)
}))

test('sign out hides restricted screens at once and keeps the timers', on({ user: MENTOR }, undefined, async (page) => {
  await visible(page, /Secret/)
  await btn(page, 'Sign out').click()
  await btn(page, 'Sign in with Google').waitFor()
  assert.equal(await hasSecret(page), false)
  assert.equal(await stream(page).count(), 0)
  await timersShown(page)
  assert.deepEqual(await denied(page), [])
}))

test('switching mentor -> none never shows the new user the old role', on({ user: MENTOR, nextUser: NOBODY, roleDelay: 300 }, undefined, async (page) => {
  await visible(page, /Secret/)
  await page.evaluate((name) => {
    window.__leaks = []
    new MutationObserver(() => {
      const t = document.body.textContent
      if (t.includes(name) && (t.includes('Secret') || /Admin|⚙️/.test(t) || document.querySelector('.screen4'))) window.__leaks.push(t)
    }).observe(document.body, { childList: true, subtree: true, characterData: true })
  }, NOBODY.displayName)
  await btn(page, 'Switch user').click()
  await page.locator('.locked-screen').getByText('Checking access').first().waitFor()
  await visible(page, "Waiting for a mentor's approval.")
  assert.deepEqual(await page.evaluate(() => window.__leaks), [])
  assert.deepEqual(await denied(page), [])
  assert.deepEqual(await page.evaluate(() => window.__fake.popupCalls), [{ prompt: 'select_account' }])
}))

test('cancelling the switch keeps the current user, quietly', on({ user: MEMBER, popupError: 'auth/popup-closed-by-user' }, undefined, async (page) => {
  await visible(page, /Secret/)
  await btn(page, 'Switch user').click()
  await page.waitForFunction(() => window.__fake.popupCalls.length === 1)
  await btn(page, 'Switch user').and(page.locator(':enabled')).waitFor()
  await visible(page, 'Team Member')
  await visible(page, /Secret/)
  assert.equal(await page.getByRole('alert').count(), 0)
}))

test('sign-in failure is explained, dismissible, and can be retried', on({ popupError: 'auth/internal-error', nextUser: MEMBER }, undefined, async (page) => {
  await btn(page, 'Sign in with Google').click()
  await page.getByRole('alert').getByText(/gave no reason.*\(auth\/internal-error\)/).waitFor()
  await timersShown(page)
  await btn(page, 'Dismiss message').click()
  assert.equal(await page.getByRole('alert').count(), 0)
  await page.evaluate(() => { window.__fake.popupError = null })
  await btn(page, 'Sign in with Google').click()
  await visible(page, /Secret/)
}))

test('a double click opens one popup', on({ popupError: 'auth/popup-blocked' }, undefined, async (page) => {
  await btn(page, 'Sign in with Google').evaluate((b) => { b.click(); b.click() })
  await page.getByRole('alert').waitFor()
  assert.equal(await page.evaluate(() => window.__fake.popupCalls.length), 1)
}))

test('role that cannot be loaded: visible message, treated as none', on({ user: MENTOR, roleError: 'unavailable' }, undefined, async (page) => {
  await page.getByRole('alert').getByText(/access level could not be loaded.*unavailable/).waitFor()
  await visible(page, 'Your access could not be checked.')
  assert.equal(await btn(page, /admin/i).count(), 0)
  assert.equal(await hasSecret(page), false)
  await btn(page, 'Dismiss message').click()
  assert.equal(await page.getByRole('alert').count(), 0)
  await visible(page, 'Your access could not be checked.')
}))

for (const [label, ctx] of [['1280', undefined], ['360', PHONE]]) {
  test(`account buttons need no hover and fit at ${label}px`, on({ user: MENTOR }, ctx, async (page) => {
    await btn(page, /admin/i).waitFor()
    for (const name of ['Switch user', 'Sign out']) {
      const { h } = await assertReachable(page, name)
      if (ctx) assert.ok(h >= 44, 'tap target')
    }
    await assertNoOverflow(page)
    await btn(page, 'Sign out').click()
    await btn(page, 'Sign in with Google').waitFor()
    await assertReachable(page, 'Sign in with Google')
    await assertNoOverflow(page)
  }))
}

// Chromium itself refuses the attempt on load and allows it after a click, so nothing is simulated in the first test.
const withFullscreen = async (script) => {
  const ctx = await app.browser.newContext()
  await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort())
  await ctx.addInitScript(() => { window.__seed = { docs: {} } })
  await ctx.addInitScript(script)
  const page = await ctx.newPage()
  page.errors = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  await page.goto(app.url)
  return page
}
test('fullscreen: tries on load; when refused, one tap enters; toggle follows changes', async () => {
  const page = await withFullscreen(() => {
    const real = Element.prototype.requestFullscreen
    window.__tries = 0
    Element.prototype.requestFullscreen = function () {
      window.__tries++
      return real.call(this)
    }
  })
  await btn(page, /Tap for full screen/).waitFor()
  assert.ok((await page.evaluate(() => window.__tries)) >= 1)
  await page.locator('.split-screen').click({ position: { x: 20, y: 20 } }) // other clicks are left alone
  assert.equal(await page.evaluate(() => !!document.fullscreenElement), false)
  await btn(page, /Tap for full screen/).click()
  await btn(page, 'Exit full screen').waitFor()
  assert.equal(await page.evaluate(() => document.fullscreenElement === document.documentElement), true)
  await assertReachable(page, 'Sign in with Google')
  await page.evaluate(() => document.exitFullscreen()) // e.g. Esc
  await btn(page, /Full screen/).click()
  await btn(page, 'Exit full screen').click()
  await btn(page, /Full screen/).waitFor()
  assert.deepEqual(page.errors, [])
  await page.context().close()
})
test('fullscreen: no button where the API is missing (iPhone)', async () => {
  const page = await withFullscreen(() => {
    Object.defineProperty(Document.prototype, 'fullscreenEnabled', { get: () => undefined })
    delete Element.prototype.requestFullscreen
  })
  await btn(page, 'Sign in with Google').waitFor()
  assert.equal(await btn(page, /full screen/i).count(), 0)
  assert.deepEqual(page.errors, [])
  await page.context().close()
})

test('install button appears when the browser offers it and opens its dialog', on({}, PHONE, async (page) => {
  assert.equal(await btn(page, 'Install app').count(), 0)
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true })
    e.prompt = async () => { window.__prompted = true }
    window.dispatchEvent(e)
  })
  await btn(page, 'Sign in with Google').waitFor()
  await btn(page, 'Install app').waitFor()
  await assertNoOverflow(page)
  await btn(page, 'Install app').click()
  assert.equal(await page.evaluate(() => window.__prompted), true)
  assert.equal(await btn(page, 'Install app').count(), 0)
}))

test('opened without a connection: says loading, not "no dates", then recovers', on({ offline: true }, undefined, async (page) => {
  await page.locator('.cd-ftc').getByText('Loading…').waitFor()
  assert.equal(await page.getByText(/No upcoming/).count(), 0)
  await page.evaluate(() => window.__fake.setOffline(false))
  await timersShown(page)
}))

test('really no dates: says so', on({ docs: { events: {} } }, undefined, (page) => visible(page, 'No upcoming FTC dates')))

test('rules published while a signed-out display is open: it recovers by itself', on({ legacyRules: true }, undefined, async (page) => {
  await page.clock.install()
  await page.reload()
  await visible(page, 'Sign in with the button at the top to see this')
  await page.evaluate(() => { window.__fake.legacyRules = false })
  await page.clock.fastForward(61_000)
  await timersShown(page)
}))
