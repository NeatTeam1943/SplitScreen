// InfoBoard with an invented sheet; nothing here reaches Google.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { start, docs, MEMBER, MENTOR, NOBODY } from './harness.mjs'

let app
before(async () => { app = await start() })
after(() => app.stop())

const ID = { duty: 'SYNTHETIC-duty-0000000000', food: 'SYNTHETIC-food-0000000000' }
const link = (k) => `https://docs.google.com/spreadsheets/d/${ID[k]}/edit#gid=5`
const NOW = '2026-12-21T22:30:00Z' // already Tuesday 22 Dec in Israel
const DUTY = `תאריך,תורנים,בוצע,מחליפים
21/12/2026,אתמול,TRUE,
22/12/2026,אלפא + בטא,,גמא
23/12/2026,דלתא,,
26/12/2026,אפסילון+זטא,,
27/12/2026,שבוע הבא,,
`
const FOOD = `כותרת,,,,,,,,
,,,,,,,,
,,,,,,,,
תאריך,יום,מזהה,שם פרטי,שם משפחה,שם פרטי,שם משפחה,הערה,מה מביאים
22/12/2026,שלישי,1,אלפא,ראשון,בטא,שני,נסתר,"פיצה, מיץ"
21/12/2026,שני,2,אתמול,אתמול,,,,עבר
23/12/2026,רביעי,2,גמא,שלישי,דלתא,,נסתר,סלט
25/12/2026,שישי,2,,,,,,עוגה
26/12/2026,שבת,2,אפסילון,רביעי,,,,
27/12/2026,ראשון,2,שבוע הבא,,,,,רחוק
`
const csv = (body) => (r) => r.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body })
const sheets = (r) => csv(r.request().url().includes(ID.duty) ? DUTY : FOOD)(r)
const infoDocs = (placement, over = {}) => {
  const d = docs()
  return { ...d, infoBoard: { a: { infoName: 'תורנים', sheetLink: link('duty') }, b: { infoName: 'food', sheetLink: link('food') } }, settings: { ...d.settings, ...(placement && { infoBoard: placement }) }, ...over }
}
const open = async (seed, sheet = sheets, viewport = { width: 1280, height: 720 }) => {
  const requested = []
  const page = await app.open(seed, { viewport, timezoneId: 'America/New_York' }, (r) => { requested.push(r.request().url()); return sheet(r) })
  await page.clock.setFixedTime(new Date(NOW))
  await page.reload()
  requested.length = 0
  return Object.assign(page, { requested })
}
const left = (p) => p.locator('.bottom-left')
const right = (p) => p.locator('.bottom-right')

test('not configured: the normal views, and the sheet is not touched', async () => {
  const page = await open({ user: MEMBER, docs: infoDocs() })
  await left(page).getByText(/Secret/).first().waitFor()
  await right(page).locator('.screen4').waitFor()
  assert.deepEqual(page.requested, [])
  await page.close()
})

for (const [who, user] of [['signed out', undefined], ['not approved', NOBODY]])
  test(`${who}: no InfoBoard data, link or request`, async () => {
    const page = await open({ user, docs: infoDocs({ birthdays: 'food', stream: 'duty' }) })
    await page.getByText('FTC Alpha').first().waitFor()
    await page.waitForTimeout(500)
    assert.equal(await page.locator('.locked-screen').count(), 2)
    assert.equal(await page.locator('.info').count(), 0)
    assert.deepEqual(page.requested, [])
    assert.deepEqual(await page.evaluate(() => window.__fake.denied), [])
    await page.close()
  })

test('food instead of Birthdays, duty instead of Stream: today in Israel, rest of the week, link kept out of the page', async () => {
  const page = await open({ user: MEMBER, docs: infoDocs({ birthdays: 'food', stream: 'duty' }) })
  await left(page).getByText('אלפא ראשון + בטא שני').waitFor()
  const food = await left(page).textContent()
  assert.match(food, /מביאים: פיצה, מיץ/)
  assert.doesNotMatch(food, /אתמול|עבר|שבוע הבא|רחוק|נסתר/)
  assert.deepEqual(await left(page).locator('.info-row').allTextContents(), ['רביעיגמא שלישי + דלתאסלט', 'שישיעוגה', 'שבתאפסילון רביעי'])
  assert.match(food, /יום שלישי, 22 בדצמבר/)
  await right(page).locator('.info-today').getByText('אלפא + בטא').waitFor()
  assert.match(await right(page).locator('.info-today').textContent(), /מחליפים: גמא/)
  assert.deepEqual(await right(page).locator('.info-row').allTextContents(), ['רביעידלתא', 'שבתאפסילון + זטא'])
  assert.equal(await page.locator('.screen4').count(), 0)
  assert.equal((await page.content()).includes('SYNTHETIC'), false)
  assert.ok(page.requested.length && page.requested.every((u) => /gid=5&range=A1:[DI]$/.test(u)), page.requested.join())
  assert.deepEqual(page.errors, [])
  await page.close()
})

test('food: nothing for today still shows the rest of the week, and an empty week says so', async () => {
  const page = await open({ user: MEMBER, docs: infoDocs({ birthdays: 'food' }) }, csv(FOOD.replace(/^22.*\n/m, '')))
  await left(page).getByText('לא נמצא רישום אוכל להיום').waitFor()
  assert.equal(await left(page).locator('.info-week .info-row').count(), 3)
  await page.clock.setFixedTime(new Date('2026-12-26T10:00:00Z')) // Saturday
  await left(page).getByText('אין רישום אוכל נוסף השבוע').waitFor({ timeout: 20000 })
  assert.equal(await left(page).locator('.info-week').count(), 0)
  await page.close()
})

test('an address without spaces is broken, not cut off, and does not shrink or break the names', async () => {
  const url = 'x' + 'a'.repeat(120)
  const sizes = []
  for (const dish of ['סלט', url]) {
    const page = await open({ user: MEMBER, docs: infoDocs({ birthdays: 'food' }) }, csv(FOOD.replace('סלט', dish)))
    await left(page).locator('.info-row .info-extra').first().waitFor()
    const m = await left(page).locator('.info').evaluate((e) => {
      const box = e.getBoundingClientRect()
      return {
        over: [...e.querySelectorAll('.info-extra')].filter((x) => { const b = x.getBoundingClientRect(); return b.left < box.left || b.right > box.right || b.bottom > box.bottom }).length,
        lines: [...e.querySelectorAll('.info-person bdi')].map((x) => x.getClientRects().length),
        size: parseFloat(getComputedStyle(e.querySelector('.info-row')).fontSize),
      }
    })
    assert.equal(m.over, 0)
    assert.ok(m.lines.every((n) => n === 1), JSON.stringify(m))
    sizes.push(m.size)
    await page.close()
  }
  assert.ok(sizes[1] >= sizes[0] * 0.7, sizes.join())
})

test('a wall display that cannot fit everything says so', async () => {
  const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) }, csv('תאריך,תורנים,בוצע,מחליפים\n' + '22/12/2026,אלפא + בטא,,גמא\n'.repeat(40)))
  await right(page).locator('.info-more').waitFor()
  await page.close()
})

test('phone: scrolling to the end stays there', async () => {
  const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) }, csv(FULL), { width: 390, height: 844 })
  await page.clock.setFixedTime(new Date('2026-12-20T08:00:00Z'))
  await page.reload()
  const info = right(page).locator('.info')
  await right(page).locator('.info-row').nth(5).waitFor()
  await info.evaluate((e) => e.scrollTo(0, e.scrollHeight))
  await page.setViewportSize({ width: 390, height: 830 }) // e.g. the address bar appears
  await page.waitForTimeout(400)
  assert.ok(await info.evaluate((e) => e.scrollTop > 100 && e.scrollHeight - e.clientHeight - e.scrollTop < 40))
  await page.close()
})

test('after midnight in Israel the day moves on by itself', async () => {
  const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) })
  await right(page).locator('.info-today').getByText('אלפא + בטא').waitFor()
  await page.clock.setFixedTime(new Date('2026-12-22T22:00:05Z'))
  await right(page).locator('.info-today').getByText('דלתא').waitFor({ timeout: 20000 })
  await page.close()
})

const html = (status) => (r) => r.fulfill({ status, contentType: 'text/html', headers: { 'access-control-allow-origin': '*' }, body: '<html>Sign in</html>' })
const signIn = (r) => r.fulfill({ status: 200, contentType: 'text/html', headers: { 'access-control-allow-origin': 'https://accounts.google.com' }, body: '<html>Sign in</html>' }) // (without the header Playwright would add a permissive one)
for (const [name, sheet, text] of [
  ['offline', (r) => r.abort(), /אין חיבור ל-Google Sheets/],
  ['Restricted: a sign-in page the browser may not read', signIn, /אין הרשאה לקרוא את הגיליון/],
  ['Restricted: refused outright', html(403), /אין הרשאה לקרוא את הגיליון/],
  ['deleted', html(404), /לא נמצא/],
  ['Google down', html(503), /אינו זמין/],
  ['a web page instead of a table', html(200), /תשובה לא תקינה/],
  ['cut-off table', csv('תאריך,"תור'), /תשובה לא תקינה/],
  ['other headers', csv('a,b\n1,2\n'), /מבנה הגיליון השתנה/],
  ['empty sheet', csv(''), /מבנה הגיליון השתנה/],
  ['headers only', csv('תאריך,תורנים,בוצע,מחליפים\n'), /לא נמצאו תורנים להיום.*אין תורנים נוספים השבוע/],
])
  test(`sheet problem: ${name}`, async () => {
    const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) }, sheet)
    await right(page).locator('.info-empty').filter({ hasNotText: 'טוען' }).waitFor()
    assert.match(await right(page).textContent(), text)
    await left(page).getByText(/Secret/).first().waitFor() // the other quadrant is unaffected
    assert.deepEqual(page.errors, [])
    await page.close()
  })

for (const [name, infoBoard, text] of [
  ['no document', {}, /לא הוגדר גיליון/],
  ['two documents', { a: { infoName: 'תורנים', sheetLink: link('duty') }, b: { infoName: 'תורנים', sheetLink: link('food') } }, /יותר מגיליון אחד/],
  ['no link', { a: { infoName: 'תורנים' } }, /חסר קישור/],
  ['foreign link', { a: { infoName: 'תורנים', sheetLink: 'https://evil.example/spreadsheets/d/x' } }, /אינו תקין/],
])
  test(`document problem: ${name}`, async () => {
    const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }, { infoBoard }) })
    await right(page).getByText(text).waitFor()
    assert.deepEqual(page.requested, [])
    await page.close()
  })

for (const viewport of [{ width: 1280, height: 720 }, { width: 360, height: 640 }])
  test(`admin at ${viewport.width}px: choose, move, swap and bring the normal views back`, async () => {
    const page = await open({ user: MENTOR, docs: infoDocs() }, sheets, viewport)
    const press = (name) => page.getByRole('button', { name, exact: false }).click()
    await press('Admin panel')
    await press('InfoBoard')
    await page.getByText('The sheet can be read: 6 filled rows, 1 for today.').waitFor()
    const saved = () => page.evaluate(() => window.__fake.docs.settings.infoBoard)
    await press('Instead of Birthdays')
    await left(page).locator('.info-food').waitFor()
    await right(page).locator('.screen4').waitFor()
    await press('תורנים')
    await press('Instead of Stream')
    await right(page).locator('.info-duty').waitFor()
    assert.deepEqual(await saved(), { birthdays: 'food', stream: 'duty' })
    await press('Instead of Birthdays') // takes food's place
    await right(page).locator('.screen4').waitFor()
    assert.deepEqual(await saved(), { birthdays: 'duty', stream: null })
    if (viewport.width === 360) {
      const tabs = await page.locator('.admin-side nav button').evaluateAll((els) => els.map((e) => [e.textContent, e.scrollWidth - e.clientWidth]))
      assert.deepEqual(tabs.filter(([, over]) => over > 0), [], 'tab labels fit')
    }
    await press('Not shown')
    await left(page).getByText(/Secret/).first().waitFor()
    assert.deepEqual(await saved(), { birthdays: null, stream: null })
    const { birthdays, stream } = await page.evaluate(() => window.__fake.docs)
    assert.deepEqual([birthdays, stream], [docs().birthdays, docs().stream], 'underlying data untouched')
    assert.equal((await page.content()).includes('SYNTHETIC'), false)
    assert.deepEqual(page.errors, [])
    await page.close()
  })

test('admin: rows without a readable date are pointed out', async () => {
  const page = await open({ user: MENTOR, docs: infoDocs() }, csv(FOOD + 'soon,,,אלפא,,,,,\n'))
  await page.getByRole('button', { name: 'Admin panel' }).click()
  await page.getByRole('button', { name: 'InfoBoard' }).click()
  await page.getByText(/DD\/MM\/YYYY: row 11\./).waitFor()
  await page.close()
})

const LONG = 'שם ארוך במיוחד לבדיקה'
const FULL = 'תאריך,תורנים,בוצע,מחליפים\n' + [20, 21, 22, 23, 24, 25, 26].map((d) => `${d}/12/2026,${LONG} + ${LONG} + ${LONG},,${LONG}`).join('\n')
const SHORT = (s) => s.replaceAll(LONG, 'אלפא')
const FULL_FOOD = FOOD.split('\n').slice(0, 4).join('\n') + '\n' + [20, 21, 22, 23, 24, 25, 26].map((d) => `${d}/12/2026,,,${LONG},${LONG},${LONG},${LONG},,"${LONG}, ${LONG}"`).join('\n')
for (const [width, height] of [[1920, 1032], [1280, 720], [1000, 900]])
  for (const [names, of] of [['long', (s) => s], ['short', SHORT]])
    test(`a full week of ${names} names is shown whole, nothing covered, at ${width}x${height}`, async () => {
      const page = await open({ user: MEMBER, docs: infoDocs({ birthdays: 'food', stream: 'duty' }) }, (r) => csv(r.request().url().includes(ID.duty) ? of(FULL) : of(FULL_FOOD))(r), { width, height })
      await page.clock.setFixedTime(new Date('2026-12-20T08:00:00Z'))
      await page.reload()
      await page.locator('.info-row').nth(11).waitFor()
      const info = await page.locator('.info').evaluateAll((els) => els.map((e) => {
        const box = e.getBoundingClientRect()
        const parts = [...e.children].filter((c) => !c.matches('.strips, .info-more'))
        const covered = parts.flatMap((a, i) => parts.slice(i + 1).filter((b) => { const [p, q] = [a, b].map((x) => x.getBoundingClientRect()); return Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1 }).map((b) => `${a.className} / ${b.className}`))
        const out = parts.flatMap((c) => [c, ...c.querySelectorAll('*')]).filter((c) => { const b = c.getBoundingClientRect(); return b.top < box.top - 1 || b.bottom > box.bottom + 1 || b.left < box.left - 1 || b.right > box.right + 1 })
        return { out: out.map((c) => c.className), covered, fit: e.style.getPropertyValue('--fit') }
      }))
      for (const i of info) assert.deepEqual([i.out, i.covered], [[], []], JSON.stringify(info))
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/full-${names}-${width}.png` })
      await page.close()
    })

for (const [width, height] of [[390, 844], [360, 640], [844, 390]])
  for (const [names, of] of [['long', (s) => s], ['short', SHORT]])
    test(`phone ${width}x${height}, ${names} names: no text under 14px, every entry can be scrolled to, other panels stay`, async () => {
      const ctx = { viewport: { width, height }, hasTouch: true, isMobile: true }
      const page = await app.open({ user: MEMBER, docs: infoDocs({ birthdays: 'food', stream: 'duty' }) }, ctx, (r) => csv(r.request().url().includes(ID.duty) ? of(FULL) : of(FULL_FOOD))(r))
      await page.clock.setFixedTime(new Date('2026-12-20T08:00:00Z'))
      await page.reload()
      await page.locator('.info-row').nth(11).waitFor()
      const timers = () => page.locator('.cd-frc, .cd-ftc').evaluateAll((els) => els.map((e) => JSON.stringify(e.getBoundingClientRect())))
      const before = await timers()
      for (const side of [left(page), right(page)]) {
        const info = side.locator('.info')
        const m = await info.evaluate((e) => ({
          small: [...e.querySelectorAll('*')].filter((c) => [...c.childNodes].some((n) => n.nodeType === 3 && n.data.trim()) && parseFloat(getComputedStyle(c).fontSize) < 14).map((c) => c.className),
          sideways: e.scrollWidth - e.clientWidth,
          scrolls: e.scrollHeight - e.clientHeight > 4,
          rows: e.querySelectorAll('.info-row').length,
        }))
        assert.deepEqual([m.small, m.sideways, m.rows], [[], 0, 6], JSON.stringify(m))
        if (names === 'long') assert.ok(m.scrolls)
        assert.equal(await side.locator('.info-more').isVisible(), m.scrolls, 'says there is more')
        const reached = await info.evaluate((e) => [...e.querySelectorAll('.info-entry, .info-row')].every((r) => {
          r.scrollIntoView({ block: 'end' })
          const [a, b] = [r, e].map((x) => x.getBoundingClientRect())
          return a.bottom <= b.bottom + 1 && a.left >= b.left - 1 && a.right <= b.right + 1
        }))
        assert.ok(reached)
        await info.evaluate((e) => e.scrollTo(0, e.scrollHeight))
        await side.locator('.info-more').waitFor({ state: 'hidden' })
      }
      assert.deepEqual(await timers(), before)
      await page.close()
    })

test('a wall display never needs scrolling', async () => {
  const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) }, csv(FULL), { width: 1920, height: 1080 })
  await right(page).locator('.info-row').first().waitFor()
  assert.deepEqual(await right(page).locator('.info').evaluate((e) => [getComputedStyle(e).overflowY, e.tabIndex]), ['hidden', -1])
  assert.equal(await right(page).locator('.info-more').isVisible(), false)
  await page.close()
})

test('admin: a placement keeps what another mentor just chose, and is not saved later when offline', async () => {
  const page = await open({ user: MENTOR, docs: infoDocs() })
  const press = (name) => page.getByRole('button', { name }).click()
  const saved = () => page.evaluate(() => window.__fake.docs.settings.infoBoard)
  await press('Admin panel')
  await press('InfoBoard')
  await page.getByText('can be read').waitFor()
  await page.evaluate(() => { window.__fake.docs.settings.infoBoard = { birthdays: null, stream: 'duty' } }) // not heard of here yet
  await press('Instead of Birthdays')
  await left(page).locator('.info-food').waitFor()
  assert.deepEqual(await saved(), { birthdays: 'food', stream: 'duty' })
  await page.evaluate(() => { window.__fake.offline = true })
  await press('Not shown')
  await page.getByText('Not saved: there is no connection.').waitFor()
  assert.deepEqual(await saved(), { birthdays: 'food', stream: 'duty' })
  await page.close()
})

test('one Restricted and one link-viewable sheet: only the first fails, for a mentor too, and the admin panel says why', async () => {
  const page = await open({ user: MENTOR, docs: infoDocs({ birthdays: 'food', stream: 'duty' }) }, (r) => (r.request().url().includes(ID.duty) ? signIn(r) : sheets(r)))
  await left(page).getByText('אלפא ראשון + בטא שני').waitFor()
  await right(page).getByText(/אין הרשאה לקרוא את הגיליון/).waitFor()
  await page.getByRole('button', { name: 'Admin panel' }).click()
  await page.getByRole('button', { name: 'InfoBoard' }).click()
  await page.getByText('can be read').waitFor()
  await page.getByRole('button', { name: 'תורנים', exact: false }).first().click()
  await page.getByText(/most likely its sharing is Restricted.*Being approved in this app does not give access/).waitFor()
  assert.equal((await page.content()).includes('SYNTHETIC'), false)
  await page.close()
})

for (const [name, then, kept] of [['becomes Restricted: its data is removed', signIn, false], ['cannot be reached for a while: the last data stays, with a note', (r) => r.abort(), true]])
  test(`a sheet that ${name}`, async () => {
    let answer = csv(DUTY)
    const page = await app.open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) }, undefined, (r) => answer(r))
    await page.clock.install({ time: new Date(NOW) })
    await page.reload()
    const names = right(page).locator('.info-today').getByText('אלפא + בטא')
    await names.waitFor()
    answer = then
    await page.clock.runFor(5 * 60_000 + 1000)
    await right(page).getByText(kept ? /העדכון האחרון נכשל/ : /אין הרשאה לקרוא את הגיליון/).waitFor()
    assert.equal(await names.count(), kept ? 1 : 0)
    // today's people, the substitute and the rest of the week, anywhere in the page
    const html = await page.content()
    for (const name of ['אלפא', 'בטא', 'גמא', 'דלתא', 'אפסילון', 'זטא']) assert.equal(html.includes(name), kept, name)
    answer = csv(DUTY)
    await page.clock.runFor(61_000)
    await right(page).locator('.info-note, .info-empty').waitFor({ state: 'detached' })
    await names.waitFor()
    await page.close()
  })

test('a row for today whose date cannot be read is not reported as "nobody"', async () => {
  const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) }, csv('תאריך,תורנים,בוצע,מחליפים\n22/12/26,אלפא,,\n'))
  await right(page).getByText('שורות בגיליון ללא תאריך תקין: 1').waitFor()
  await right(page).getByText('לא נמצאו תורנים להיום').waitFor()
  await page.close()
})

test('other headers: the mentor sees which ones were found', async () => {
  const page = await open({ user: MENTOR, docs: infoDocs() }, csv('תאריך,יום,מי\n22/12/2026,שלישי,סודי\n'))
  await page.getByRole('button', { name: 'Admin panel' }).click()
  await page.getByRole('button', { name: 'InfoBoard' }).click()
  await page.getByText('Found: A תאריך | B יום | C מי.').waitFor()
  assert.equal((await page.content()).includes('סודי'), false)
  await page.close()
})

test('approval withdrawn or signed out: the names leave the page at once, also while a sheet is loading', async () => {
  for (const loading of [false, true]) {
    let release = () => {}
    const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) }, (r) => (loading ? new Promise((go) => (release = go)).then(() => csv(DUTY)(r)).catch(() => {}) : csv(DUTY)(r)))
    await right(page).getByText(loading ? 'טוען' : 'אלפא + בטא').waitFor()
    if (loading) await page.evaluate(() => window.__fake.remote('users', 't1', { role: 'none' }))
    else await page.getByRole('button', { name: 'Sign out' }).click()
    await page.locator('.locked-screen').nth(1).waitFor()
    release()
    await page.waitForTimeout(300)
    assert.equal((await page.content()).includes('אלפא'), false)
    assert.deepEqual(page.errors, [])
    await page.close()
  }
})

test('the sheet link changes: only the new sheet shows, even if the old one answers late', async () => {
  let release
  const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) }, (r) =>
    r.request().url().includes(ID.duty) ? new Promise((go) => (release = go)).then(() => csv(DUTY)(r)).catch(() => {}) : csv(DUTY.replaceAll('אלפא', 'חדש'))(r))
  await right(page).getByText('טוען').waitFor()
  await page.evaluate((l) => window.__fake.remote('infoBoard', 'a', { infoName: 'תורנים', sheetLink: l }), link('food'))
  await right(page).getByText('חדש + בטא').waitFor()
  release()
  await page.waitForTimeout(300)
  assert.equal((await page.content()).includes('אלפא'), false)
  await page.close()
})

test('infoBoard refused (rules not published yet): the display recovers by itself', async () => {
  const page = await app.open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }), infoBoardRefused: true }, undefined, sheets)
  await page.clock.install({ time: new Date(NOW) })
  await page.reload()
  await right(page).getByText('לא ניתן לטעון את הגדרות לוח המידע').waitFor()
  await page.evaluate(() => { window.__fake.infoBoardRefused = false })
  await page.clock.runFor(61_000)
  await right(page).getByText('אלפא + בטא').waitFor()
  await page.close()
})
