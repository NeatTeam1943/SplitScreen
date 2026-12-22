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

for (const [width, height] of [[1920, 1080], [1280, 720], [1080, 1920]])
  test(`uneven entries, today and later, take turns without anything cut at ${width}x${height}`, async () => {
    // Short and long ones mixed, so that some pages are much fuller than others.
    const name = (i) => (i % 3 === 1 ? `${LONG} ${i}` : `תורן ${i}`)
    const duty = 'תאריך,תורנים,בוצע,מחליפים\n' + Array.from({ length: 13 }, (_, i) => `20/12/2026,${name(i)}${i % 4 === 2 ? ` + ${LONG} + ${LONG}` : ''},,${i % 3 ? '' : LONG}\n`).join('') +
      [21, 22, 22, 23, 24, 25, 26, 26].map((d, i) => `${d}/12/2026,${name(20 + i)}${i % 2 ? ` + ${LONG} + ${LONG}` : ''},,${i % 2 ? LONG : ''}\n`).join('')
    const food = FOOD.split('\n').slice(0, 4).join('\n') + '\n' + Array.from({ length: 9 }, (_, i) => `20/12/2026,,,${name(i)},,${i % 2 ? LONG : ''},,,${i % 3 ? `מנה ${i}` : `${LONG}, ${LONG}`}\n`).join('') +
      [21, 22, 23, 24, 25, 26].map((d, i) => `${d}/12/2026,,,${name(20 + i)},,,,,${i % 2 ? `${LONG}, ${LONG}` : 'מנה'}\n`).join('')
    const page = await wall((q) => csv(q.request().url().includes(ID.duty) ? duty : food)(q), { width, height })
    const { seen } = await turnPages(page, { width, height })
    assert.deepEqual(seen.map((x) => [new Set(x.today.flat()).size, x.rows.size]), [[9, 6], [13, 8]])
    await page.close()
  })

test('one oversized entry among others: the others are still shown whole, and only its own page says that there is more', async () => {
  const page = await wall((q) => (q.request().url().includes(ID.duty) ? csv(`תאריך,תורנים,בוצע,מחליפים\n20/12/2026,ראשון,,\n20/12/2026,${'אלפא '.repeat(2500)},,\n20/12/2026,אחרון,,\n21/12/2026,מחר,,\n`)(q) : sheets(q)), { width: 1280, height: 720 })
  const turns = []
  for (let i = 0; i < 3; i++) {
    turns.push(await right(page).evaluate((q) => [[...q.querySelectorAll('.info-entry')].filter((x) => x.getClientRects().length).map((x) => x.textContent.slice(0, 6)), q.querySelector('.info-more').getClientRects().length > 0]))
    await page.clock.runFor(10_000)
  }
  assert.deepEqual(turns, [[['ראשון'], false], [['אלפא א'], true], [['אחרון'], false]])
  await page.close()
})

test('one entry that cannot fit a wall display at any size: it says that there is more', async () => {
  const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) }, csv(`תאריך,תורנים,בוצע,מחליפים\n22/12/2026,${'אלפא '.repeat(2500)},,\n`))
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
/** Turns every page of both panels. Each must be whole and large enough; returns the entries seen and the page counts. */
async function turnPages(page, { width, height }) {
  const seen = [{ rows: new Set(), today: [] }, { rows: new Set(), today: [] }]
  let counts
  for (let turn = 0; ; turn++) {
    const panels = await page.locator('.info-frame').evaluateAll((els) => els.map((frame) => {
      const e = frame.querySelector('.info')
      const box = e.getBoundingClientRect()
      const shown = (c) => c.getClientRects().length > 0
      const parts = [...e.children, frame.querySelector('.info-page')].filter(shown)
      const covered = parts.flatMap((x, i) => parts.slice(i + 1).filter((y) => { const [m, n] = [x, y].map((z) => z.getBoundingClientRect()); return Math.min(m.right, n.right) - Math.max(m.left, n.left) > 1 && Math.min(m.bottom, n.bottom) - Math.max(m.top, n.top) > 1 }).map((y) => `${x.className} / ${y.className}`))
      const inside = parts.flatMap((c) => [c, ...c.querySelectorAll('*')]).filter(shown)
      const out = inside.filter((c) => { const r = c.getBoundingClientRect(); return r.top < box.top - 1 || r.bottom > box.bottom + 1 || r.left < box.left - 1 || r.right > box.right + 1 })
      const text = inside.filter((c) => [...c.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))
      return {
        out: out.map((c) => c.className), covered,
        size: Math.min(...text.filter((c) => c.closest('.info-today, .info-rest')).map((c) => parseFloat(getComputedStyle(c).fontSize))),
        rows: [...e.querySelectorAll('.info-row')].filter(shown).map((c) => c.textContent),
        today: [...e.querySelectorAll('.info-entry')].filter(shown).map((c) => c.textContent),
        label: frame.querySelector('.info-page').textContent,
        cut: shown(frame.querySelector('.info-more')),
      }
    }))
    counts ??= panels.map((p) => Number(p.label.split('/')[1] ?? 1))
    for (const [i, p] of panels.entries()) {
      const at = `panel ${i}, turn ${turn}: ${JSON.stringify(p)}`
      assert.deepEqual([p.out, p.covered, p.cut], [[], [], false], at)
      assert.ok(p.size >= Math.min(0.028 * height, 0.02 * width) - 0.1, at)
      assert.equal(p.label, counts[i] > 1 ? `${(turn % counts[i]) + 1}/${counts[i]}` : '', at)
      p.rows.forEach((r) => seen[i].rows.add(r))
      seen[i].today.push(p.today)
    }
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/page-${counts.join('-')}-${width}-${turn}.png` })
    if (turn + 1 >= Math.max(...counts)) return { seen, counts }
    await page.clock.runFor(10_000)
  }
}
const wall = async (sheet, viewport, time = '2026-12-20T08:00:00Z') => {
  const page = await app.open({ user: MEMBER, docs: infoDocs({ birthdays: 'food', stream: 'duty' }) }, { viewport }, sheet)
  await page.clock.install({ time: new Date(time) })
  await page.reload()
  await page.locator('.info-entry').nth(1).waitFor({ state: 'attached' })
  await page.locator('.info-duty .info-entry, .info-food .info-entry').first().waitFor()
  await page.waitForFunction(() => document.querySelectorAll('.info-rest').length === 2)
  return page
}
for (const [width, height] of [[1920, 1080], [1920, 1032], [1280, 720], [1366, 768], [1000, 900], [1080, 1920]])
  for (const [names, of] of [['long', (s) => s], ['short', SHORT]])
    test(`a full week of ${names} names is all shown at a readable size, nothing cut or covered, at ${width}x${height}`, async () => {
      const page = await wall((r) => csv(r.request().url().includes(ID.duty) ? of(FULL) : of(FULL_FOOD))(r), { width, height })
      const { seen, counts } = await turnPages(page, { width, height })
      for (const s of seen) {
        assert.deepEqual([...s.rows].map((r) => r.match(/^(שני|שלישי|רביעי|חמישי|שישי|שבת)/)?.[0]), ['שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'])
        assert.ok(s.today.every((t) => t.length === 1 && t[0] === s.today[0][0]), 'today stays')
      }
      if (names === 'short') assert.deepEqual(counts, [1, 1], 'an ordinary week needs no turns')
      await page.close()
    })

test('more entries for one day than fit: they take turns too, and none is left out', async () => {
  const many = Array.from({ length: 40 }, (_, i) => `22/12/2026,תורן ${i} + בטא,,\n`).join('') + '23/12/2026,דלתא,,\n24/12/2026,זטא,,\n'
  const page = await wall((r) => (r.request().url().includes(ID.duty) ? csv('תאריך,תורנים,בוצע,מחליפים\n' + many)(r) : sheets(r)), { width: 1920, height: 1080 }, NOW)
  const { seen } = await turnPages(page, { width: 1920, height: 1080 })
  assert.equal(new Set(seen[1].today.flat()).size, 40)
  assert.equal(seen[1].rows.size, 2)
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

/** Letters (not element boxes) that stick out of their card, or lie outside the panel sideways; and names broken inside a word. */
const lettersOut = (info) => info.evaluate((e) => {
  const panel = e.getBoundingClientRect()
  const bad = []
  const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
  while (walk.nextNode()) {
    const n = walk.currentNode
    if (!n.data.trim()) continue
    const card = (n.parentElement.closest('.info-today, .info-row') ?? e).getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(n)
    for (const r of range.getClientRects())
      if (r.left < Math.max(card.left, panel.left) + 1 || r.right > Math.min(card.right, panel.right) - 1) bad.push([n.data, r.left - card.left, card.right - r.right])
  }
  return bad
})
for (const [width, height] of [[390, 844], [320, 568], [844, 390]])
  for (const length of [17, 24, 45])
    test(`phone ${width}x${height}: unbroken names of ${length} letters stay inside; touch and keyboard reach every row of both panels`, async () => {
      const long = 'Wm'.repeat(30).slice(0, length) // wide letters
      const week = [20, 21, 22, 23, 24, 25, 26]
      const duty = 'תאריך,תורנים,בוצע,מחליפים\n' + week.map((d) => `${d}/12/2026,${long} + אלפא,,${long}`).join('\n')
      const food = FOOD.split('\n').slice(0, 4).join('\n') + '\n' + week.map((d) => `${d}/12/2026,,,Maximiliana,${long},אלפא,בן-${long},,${long}`).join('\n')
      const page = await app.open({ user: MEMBER, docs: infoDocs({ birthdays: 'food', stream: 'duty' }) }, { viewport: { width, height }, hasTouch: true, isMobile: true }, (r) => csv(r.request().url().includes(ID.duty) ? duty : food)(r))
      await page.clock.setFixedTime(new Date('2026-12-20T08:00:00Z'))
      await page.reload()
      await page.locator('.info-row').nth(11).waitFor()
      const cdp = await page.context().newCDPSession(page)
      for (const side of [left(page), right(page)]) {
        const info = side.locator('.info')
        assert.deepEqual(await lettersOut(info), [])
        const state = () => info.evaluate((e) => {
          const b = e.getBoundingClientRect()
          return { top: e.scrollTop, end: e.scrollHeight - e.clientHeight - e.scrollTop <= 1, seen: [...e.querySelectorAll('.info-row')].flatMap((r, i) => { const q = r.getBoundingClientRect(); return q.bottom > b.top + 5 && q.top < b.bottom - 5 ? [i] : [] }), last: e.querySelector('.info-row:last-child').getBoundingClientRect().bottom <= b.bottom + 1 }
        })
        const box = await info.boundingBox()
        const seen = new Set()
        let now = await state()
        assert.equal(now.top, 0)
        // a finger, dragging up by half a panel at a time
        for (let i = 0; i < 80 && !now.end; i++) {
          const x = box.x + box.width / 2
          const touch = (type, part) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: part === undefined ? [] : [{ x, y: box.y + box.height * part }] })
          await touch('touchStart', 0.8)
          for (const part of [0.7, 0.6, 0.5, 0.4, 0.3]) await touch('touchMove', part)
          await page.waitForTimeout(80) // held still, so that it doesn't glide on
          await touch('touchMove', 0.3)
          await touch('touchEnd')
          let next = await state()
          for (let wait = 0; next.top <= now.top && wait < 20; wait++) { await page.waitForTimeout(50); next = await state() }
          assert.ok(next.top > now.top, 'touch scrolls')
          now = next
          now.seen.forEach((x) => seen.add(x))
        }
        assert.ok(now.end && now.last, 'touch reaches the end')
        assert.deepEqual([...seen].sort(), [0, 1, 2, 3, 4, 5])
        // the keyboard: Tab gets there, Home and End work
        await page.evaluate(() => document.activeElement?.blur())
        for (let i = 0; i < 15 && !(await info.evaluate((e) => e === document.activeElement)); i++) await page.keyboard.press('Tab')
        assert.ok(await info.evaluate((e) => e === document.activeElement), 'reached with Tab')
        for (const [key, there] of [['Home', (x) => x.top <= 1], ['End', (x) => x.end && x.last]]) {
          await page.keyboard.press(key)
          await assert.doesNotReject(async () => { for (let i = 0; ; i++) { if (there(await state())) return; if (i > 40) throw new Error(key); await page.waitForTimeout(50) } })
        }
      }
      assert.equal(await page.evaluate(() => document.scrollingElement.scrollTop), 0, 'the page itself stays')
      if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/names-${length}-${width}.png` })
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
