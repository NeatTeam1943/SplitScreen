// Leaving with unconfirmed rows: reload/close warns, and so do the top bar's sign-out and switch user.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { MENTOR, NOBODY, start } from './harness.mjs'

let app
before(async () => (app = await start()))
after(() => app.stop())

const edited = async (options) => {
  const page = await app.open({ user: MENTOR, nextUser: NOBODY }, options)
  page.dialogs = []
  page.answer = 'dismiss'
  page.on('dialog', (d) => (page.dialogs.push(d.type()), d[page.answer]()))
  await page.getByRole('button', { name: 'Admin panel' }).click()
  await title(page).pressSequentially('!')
  return page
}
const title = (page) => page.locator('[data-id="e1"] .dm-title')
const btn = (page, name) => page.locator('.topbar').getByRole('button', { name })
const closePanel = (page) => page.getByRole('button', { name: 'Close', exact: true }).click()

test('reload warns; staying keeps the draft, leaving reloads', async () => {
  const page = await edited()
  await closePanel(page) // drafts are kept, and still protected, while the panel is closed
  await page.reload({ timeout: 1500 }).catch(() => {}) // "stay" makes the reload never happen
  assert.deepEqual(page.dialogs, ['beforeunload'])
  await page.getByRole('button', { name: 'Admin panel' }).click()
  assert.equal(await title(page).inputValue(), '!FRC Alpha')
  page.answer = 'accept'
  await page.reload()
  assert.equal(page.dialogs.length, 2)
  await page.close()
})

for (const how of ['Save', 'Cancel'])
  test(`no warning once nothing is unsaved (${how})`, async () => {
    const page = await edited()
    await page.locator('[data-id="e1"]').getByRole('button', { name: new RegExp(how) }).click()
    await page.locator('.draft').waitFor({ state: 'detached' })
    await page.reload()
    assert.deepEqual(page.dialogs, [])
    await page.close()
  })

for (const viewport of [{ width: 1280, height: 720 }, { width: 360, height: 640 }])
  test(`top bar sign-out and switch user ask first with unsaved rows (${viewport.width}px)`, async () => {
    const page = await edited({ viewport })
    await closePanel(page)
    const user = () => page.evaluate(() => window.__fake.auth.currentUser?.uid ?? null)
    for (const name of ['Switch user', 'Sign out']) {
      await btn(page, name).click()
      await btn(page, 'Lose 1 unsaved?').waitFor()
      assert.equal(await user(), 'm1')
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'fits')
      await page.locator('.topbar').evaluate(() => document.activeElement.blur())
    }
    await btn(page, 'Sign out').click()
    await btn(page, 'Lose 1 unsaved?').click()
    await btn(page, 'Sign in with Google').waitFor()
    assert.equal(await user(), null)
    await page.reload() // the drafts are gone, so nothing is left to warn about
    assert.deepEqual(page.dialogs, [])
    await page.close()
  })
