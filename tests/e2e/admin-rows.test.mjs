import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { MENTOR, docs, inDays, start } from './harness.mjs'

let app
before(async () => (app = await start()))
after(() => app.stop())

const openAdmin = async (options, seed) => {
  const page = await app.open({ user: MENTOR, ...seed }, options)
  await page.getByRole('button', { name: 'Admin panel' }).click()
  await page.locator('.dm-item').first().waitFor()
  return page
}
const titles = (page) => page.locator('.dm-item .dm-title').evaluateAll((els) => els.map((e) => e.value))
const writes = (page) => page.evaluate(() => window.__fake.writes)
const row = (page, id) => page.locator(`[data-id="${id}"]`)
const remote = (page, ...args) => page.evaluate(async (a) => {
  window.__fake.remote(...a)
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))) // let React render it
}, args)

test('typing moves the row to the end once, with focus, caret and view kept', async () => {
  const seed = { docs: docs() }
  for (let i = 0; i < 20; i++) seed.docs.events[`x${i}`] = { board: 'frc', title: `Extra ${i}`, date: inDays(40 + i) }
  const page = await openAdmin(undefined, seed)
  const title = row(page, 'e1').locator('.dm-title')
  await title.click()
  await page.keyboard.press('Home')
  await page.keyboard.type('New ', { delay: 5 })
  assert.equal(await title.inputValue(), 'New FRC Alpha')
  assert.deepEqual(await title.evaluate((e) => [document.activeElement === e, e.selectionStart]), [true, 4])
  assert.equal((await titles(page)).at(-1), 'New FRC Alpha')
  const [box, bar] = [await row(page, 'e1').boundingBox(), await page.locator('.dm-bar').boundingBox()]
  assert.ok(box.y >= 0 && box.y + box.height <= bar.y + 1, 'moved row is visible above the button bar')
  assert.equal(await page.getByRole('heading', { name: 'Unconfirmed changes' }).count(), 1)

  // A second row and other people's changes don't reorder the unconfirmed ones.
  await row(page, 'e3').locator('.dm-date').fill('01/01/2031 10:00')
  await title.focus()
  await page.keyboard.press('End')
  await remote(page, 'events', 'e9', { board: 'frc', title: 'Remote', date: inDays(1) })
  await remote(page, 'events', 'e1', { board: 'frc', title: 'FRC Alpha', date: inDays(500) })
  await page.keyboard.type('!')
  const now = await titles(page)
  assert.equal(now[0], 'Remote')
  assert.deepEqual(now.slice(-2), ['New FRC Alpha!', 'FRC Gamma'])
  assert.deepEqual(await writes(page), [])
  assert.deepEqual(page.errors, [])
  await page.close()
})

test('saving writes only the touched field and the row returns to its place', async () => {
  const page = await openAdmin()
  await row(page, 'e2').locator('.dm-title').fill('Beta 2')
  await remote(page, 'events', 'e2', { board: 'frc', title: 'FRC Beta', date: '2031-01-01T00:00:00.000Z', holdHours: 7 })
  assert.equal(await row(page, 'e2').locator('.dm-hold input').inputValue(), '7')
  await row(page, 'e2').getByRole('button', { name: /Save/ }).click()
  await page.locator('.draft').waitFor({ state: 'detached' })
  assert.deepEqual(await writes(page), [{ op: 'update', path: 'events/e2', data: { title: 'Beta 2' } }])
  assert.deepEqual(await titles(page), ['FRC Alpha', 'FRC Gamma', 'Beta 2'])
  await page.close()
})

test('added row: focused, local until saved, blocked while invalid, Hebrew weekday while typing', async () => {
  const page = await openAdmin()
  await page.getByRole('button', { name: '+ Add date' }).click()
  assert.equal(await page.evaluate(() => document.activeElement.className), 'dm-title')
  await page.keyboard.type('Finals')
  const draft = page.locator('.draft')
  await draft.locator('.dm-date').fill('31/02/2031')
  await draft.getByRole('button', { name: /Save/ }).click()
  assert.match(await draft.getByRole('alert').textContent(), /real date/)
  assert.equal(await draft.locator('.dm-date').inputValue(), '31/02/2031')
  assert.deepEqual(await writes(page), [])
  await draft.locator('.dm-date').fill('22/12/2026 18:00')
  assert.equal(await draft.locator('.dm-heb [dir=rtl]').textContent(), 'יום שלישי, 22 בדצמבר 2026')
  assert.equal(await draft.getByRole('alert').count(), 0)
  await page.keyboard.press('Enter')
  await draft.waitFor({ state: 'detached' })
  const [w, ...more] = await writes(page)
  assert.equal(more.length, 0)
  assert.deepEqual(Object.keys(w.data).sort(), ['board', 'date', 'title'])
  assert.match(w.path, /^events\/auto/)
  await page.close()
})

test('cancel, failed save, tab switches and reopening', async () => {
  const page = await openAdmin()
  await row(page, 'e1').locator('.dm-title').fill('Oops')
  await row(page, 'e1').getByRole('button', { name: /Cancel/ }).click()
  assert.deepEqual(await titles(page), ['FRC Alpha', 'FRC Beta', 'FRC Gamma'])

  await row(page, 'e1').locator('.dm-title').fill('Keep me')
  await page.getByRole('button', { name: /Birthdays/ }).click()
  await row(page, 'b1').locator('.dm-date').fill('29/2')
  assert.match(await row(page, 'b1').locator('.dm-heb').textContent(), /יום .*(29 בפברואר|1 במרץ)/)
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Admin panel' }).click()
  assert.equal(await row(page, 'b1').locator('.dm-date').inputValue(), '29/2')
  await page.getByRole('button', { name: /FRC 1$/ }).click()
  assert.equal(await row(page, 'e1').locator('.dm-title').inputValue(), 'Keep me')

  await page.evaluate(() => (window.__fake.docs.users.m1.role = 'none')) // writes are now refused
  await row(page, 'e1').getByRole('button', { name: /Save/ }).click()
  assert.match(await row(page, 'e1').getByRole('alert').textContent(), /Not saved: Missing or insufficient/)
  assert.equal(await row(page, 'e1').locator('.dm-title').inputValue(), 'Keep me')
  await page.evaluate(() => (window.__fake.docs.users.m1.role = 'mentor'))
  await row(page, 'e1').getByRole('button', { name: /Save/ }).click()
  await page.locator('.draft').waitFor({ state: 'detached' })
  assert.equal((await writes(page)).length, 1)
  await page.close()
})

test('someone else deletes or changes the row being edited', async () => {
  const page = await openAdmin()
  await row(page, 'e1').locator('.dm-title').fill('Mine')
  await remote(page, 'events', 'e1', { board: 'frc', title: 'Theirs', date: inDays(3) })
  assert.match(await row(page, 'e1').textContent(), /Someone else changed this to “Theirs”/)
  await remote(page, 'events', 'e1', null)
  assert.match(await row(page, 'e1').textContent(), /Someone else deleted/)
  assert.equal(await row(page, 'e1').locator('.dm-title').inputValue(), 'Mine')
  assert.ok(await row(page, 'e1').getByRole('button', { name: /Save/ }).isDisabled())
  await page.close()
})

test('save all, discard all, and delete asks first', async () => {
  const page = await openAdmin()
  await row(page, 'e1').locator('.dm-title').fill('One')
  assert.equal(await page.getByRole('button', { name: /Save all/ }).count(), 0)
  await row(page, 'e2').locator('.dm-title').fill('')
  await page.getByRole('button', { name: 'Save all (2)' }).click()
  await row(page, 'e2').getByRole('alert').waitFor()
  assert.deepEqual((await writes(page)).map((w) => w.data), [{ title: 'One' }]) // the invalid one stays
  await row(page, 'e3').locator('.dm-title').fill('Three')
  await page.getByRole('button', { name: 'Discard all' }).click()
  await page.getByRole('button', { name: 'Discard 2?' }).click()
  assert.deepEqual(await titles(page), ['One', 'FRC Beta', 'FRC Gamma'])

  await row(page, 'e3').getByRole('button', { name: /Delete/ }).click()
  assert.equal((await writes(page)).length, 1)
  await row(page, 'e3').getByRole('button', { name: 'Delete?' }).click()
  await row(page, 'e3').waitFor({ state: 'detached' })
  assert.deepEqual((await writes(page)).at(-1).op, 'delete')
  await page.close()
})

for (const viewport of [{ width: 360, height: 640 }, { width: 640, height: 360 }])
  test(`phone ${viewport.width}x${viewport.height}: everything reachable, nothing overflows`, async () => {
    const page = await openAdmin({ viewport, hasTouch: true, isMobile: true })
    const inView = async (loc, label) => {
      await loc.scrollIntoViewIfNeeded()
      const b = await loc.boundingBox()
      assert.ok(b && b.x >= 0 && b.y >= 0 && b.x + b.width <= viewport.width + 0.5 && b.y + b.height <= viewport.height + 0.5, `${label} ${JSON.stringify(b)}`)
      assert.ok(b.width >= 40 && b.height >= 40, `${label} too small ${JSON.stringify(b)}`)
      // and nothing is on top of it
      assert.ok(await loc.evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e.contains(t) || t?.contains(e) }), `${label} is covered`)
    }
    const side = await page.locator('.admin-side').boundingBox()
    assert.ok(side.height <= 56)
    for (const tab of ['FRC', 'FTC', 'Birthdays', 'Stream', 'Users']) {
      const button = page.locator('.admin-side nav button', { hasText: tab })
      await inView(button, tab)
      await button.click()
      await page.locator(tab === 'Users' ? '.user-row' : tab === 'Stream' ? '.dm-row' : '.dm-item').first().waitFor()
      await inView(page.getByRole('dialog').getByRole('button', { name: 'Sign out' }), 'sign out')
      await inView(page.getByRole('button', { name: 'Close' }), 'close')
      if (!['Stream', 'Users'].includes(tab)) {
        await inView(page.getByRole('button', { name: /\+ Add/ }), 'add')
        await inView(page.locator('.dm-upload'), 'upload')
        await page.locator('.dm-item .dm-title').first().fill('A long name to edit')
        assert.ok(await page.locator('.dm-date').evaluateAll((els) => els.every((e) => e.scrollWidth <= e.clientWidth)), 'whole date is readable')
        for (const el of await page.locator('.dm-item.draft').locator('input, button').all()) await inView(el, `${tab} ${await el.getAttribute('aria-label')}`)
      } else for (const el of await page.locator('.admin-body').locator('input, button, select').all()) await inView(el, tab)
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/admin-${tab}-${viewport.width}.png` })
      const wide = await page.evaluate(() => [...document.querySelectorAll('.admin-modal, .admin-modal *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && !['INPUT', 'SPAN', 'SELECT'].includes(e.tagName) && getComputedStyle(e).display !== 'inline' && !e.matches('.user-email')).map((e) => `${e.tagName}.${e.className}`))
      assert.deepEqual(wide, [], `${tab} overflows sideways`)
      const small = await page.locator('.admin-modal input:not([type=file])').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)).filter((s) => s < 16))
      assert.deepEqual(small, [])
    }
    await page.close()
  })

test('losing the connection does not make saved rows look deleted', async () => {
  const page = await openAdmin()
  await row(page, 'e1').locator('.dm-title').fill('Edited')
  await page.evaluate(() => window.__fake.setOffline(true))
  await page.locator('.admin-side nav button', { hasText: 'FTC' }).click() // subscribes again, and only gets the empty cache
  await page.locator('.admin-side nav button', { hasText: 'FRC' }).click()
  await page.getByText('waiting for the connection').waitFor()
  assert.equal(await page.getByText('Someone else deleted').count(), 0)
  assert.equal(await page.getByText('Nothing here yet').count(), 0)
  assert.equal(await page.locator('.dm-upload input').isDisabled(), true, 'no upload while duplicates cannot be detected')
  assert.equal(await row(page, 'e1').locator('.dm-title').inputValue(), 'Edited')
  await page.evaluate(() => window.__fake.setOffline(false))
  await row(page, 'e2').waitFor()
  assert.equal(await page.locator('.dm-upload input').isEnabled(), true)
  await row(page, 'e1').getByRole('button', { name: /Save/ }).click()
  await page.locator('.draft').waitFor({ state: 'detached' })
  assert.deepEqual(await writes(page), [{ op: 'update', path: 'events/e1', data: { title: 'Edited' } }])
  await page.close()
})

const offline = (page, on) => page.evaluate((v) => window.__fake.setOffline(v), on)
const save = (page, id) => row(page, id).getByRole('button', { name: /^Save/ })

test('connection lost while editing: nothing can be saved or deleted until it is back, and then the other change is shown', async () => {
  const page = await openAdmin()
  await row(page, 'e1').locator('.dm-title').fill('Mine')
  await row(page, 'e2').locator('.dm-title').fill('Mine too')
  await offline(page, true)
  await page.getByText('No connection. You can keep editing').waitFor()
  assert.equal(await row(page, 'e3').count(), 1, 'rows stay on screen')
  const blocked = async () => {
    for (const b of [save(page, 'e1'), page.getByRole('button', { name: /Save all/ })]) assert.equal(await b.isDisabled(), true)
    await row(page, 'e1').locator('.dm-title').press('Enter')
  }
  await blocked()
  assert.equal(await row(page, 'e3').getByRole('button', { name: /Delete/ }).isDisabled(), true)
  // Leaving the tab and coming back subscribes again: now the rows aren't known at all.
  await page.locator('.admin-side nav button', { hasText: 'FTC' }).click()
  await page.locator('.admin-side nav button', { hasText: 'FRC' }).click()
  await page.getByText('waiting for the connection').waitFor()
  await blocked()
  await remote(page, 'events', 'e1', { board: 'frc', title: 'Theirs', date: inDays(10) })
  assert.deepEqual(await writes(page), [])
  await offline(page, false)
  await row(page, 'e1').getByText(/Someone else changed this to “Theirs”/).waitFor()
  await save(page, 'e1').click()
  await row(page, 'e1').and(page.locator('.draft')).waitFor({ state: 'detached' })
  assert.deepEqual((await writes(page)).map((w) => w.data), [{ title: 'Mine' }])
  await page.close()
})

test('a change this page has not heard of yet is never replaced silently', async () => {
  const page = await openAdmin()
  const server = (id, data) => page.evaluate(([i, d]) => { if (d) window.__fake.docs.events[i] = d; else delete window.__fake.docs.events[i] }, [id, data]) // without telling the listeners
  await row(page, 'e1').locator('.dm-title').fill('Mine')
  await server('e1', { board: 'frc', title: 'Theirs', date: inDays(10) })
  await save(page, 'e1').click()
  assert.match(await row(page, 'e1').getByRole('alert').textContent(), /someone else changed this row/)
  // another field changed: no clash, and it is kept
  await row(page, 'e2').locator('.dm-title').fill('Beta 2')
  await server('e2', { board: 'frc', title: 'FRC Beta', date: inDays(20), holdHours: 9 })
  await save(page, 'e2').click()
  await row(page, 'e2').and(page.locator('.draft')).waitFor({ state: 'detached' })
  await row(page, 'e3').locator('.dm-title').fill('Gone')
  await server('e3', null)
  await save(page, 'e3').click()
  assert.match(await row(page, 'e3').getByRole('alert').textContent(), /deleted this row/)
  assert.deepEqual(await writes(page), [{ op: 'update', path: 'events/e2', data: { title: 'Beta 2' } }])
  assert.equal(await page.evaluate(() => window.__fake.docs.events.e2.holdHours), 9)
  assert.deepEqual(page.errors, [])
  await page.close()
})

test('connection lost but not noticed yet: the save fails visibly instead of waiting to happen later', async () => {
  const page = await openAdmin()
  await row(page, 'e1').locator('.dm-title').fill('Mine')
  await page.evaluate(() => (window.__fake.offline = true))
  await save(page, 'e1').click()
  assert.match(await row(page, 'e1').getByRole('alert').textContent(), /no connection/)
  assert.equal(await save(page, 'e1').isEnabled(), true)
  assert.deepEqual(await writes(page), [])
  await page.close()
})

test('clearing the hours over somebody else\'s number saves the default', async () => {
  const page = await openAdmin()
  const hold = row(page, 'e1').locator('.dm-hold input')
  await hold.fill('3')
  await hold.fill('')
  await remote(page, 'events', 'e1', { board: 'frc', title: 'FRC Alpha', date: inDays(10), holdHours: 5 })
  await row(page, 'e1').getByText(/Saving replaces it/).waitFor()
  await save(page, 'e1').click()
  await page.locator('.draft').waitFor({ state: 'detached' })
  assert.deepEqual(await writes(page), [{ op: 'update', path: 'events/e1', data: { holdHours: 2 } }])
  await page.close()
})

test('opened without a connection: birthday hours, users and stream say they are loading, not a made-up value', async () => {
  const page = await openAdmin()
  await offline(page, true)
  const tab = (t) => page.locator('.admin-side nav button', { hasText: t }).click()
  const hours = page.locator('.dm-global input')
  await tab('Birthdays')
  assert.deepEqual([await hours.inputValue(), await hours.isDisabled()], ['', true])
  await page.evaluate(() => { window.__fake.docs.stream = {} })
  await tab('Stream')
  await page.getByText('Now showing: Loading…').waitFor()
  await tab('Users')
  await page.getByText('waiting for the connection').waitFor()
  await offline(page, false)
  await page.locator('.user-row').first().waitFor()
  await tab('Stream')
  await page.getByText('Automatic (The Blue Alliance)').waitFor()
  await tab('Birthdays')
  await page.waitForFunction(() => document.querySelector('.dm-global input')?.value === '24')
  assert.equal(await hours.isEnabled(), true)
  await page.close()
})
