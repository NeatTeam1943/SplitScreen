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
/** Turns every page of both panels, `cycles` times. Each must be whole and large enough; returns the entries seen and the page counts. */
async function turnPages(page, { width, height }, cycles = 1) {
  const seen = [0, 1].map(() => ({ rows: new Set(), today: [], parts: [], lines: new Set(), all: new Set() }))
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
      // Every line of every word: whole, or hidden, never cut through. Of an entry in parts, its hidden lines don't count as out.
      const lines = { whole: [], hidden: [], cut: [], crooked: [] }
      const items = [...e.querySelectorAll('.info-entry, .info-row')]
      for (const [n, item] of items.entries()) {
        if (!shown(item)) continue
        const clip = item.classList.contains('info-cut') ? item.querySelector('.info-part').getBoundingClientRect() : item.getBoundingClientRect()
        const edges = new Map()
        const walk = document.createTreeWalker(item, NodeFilter.SHOW_TEXT)
        for (let k = 0; walk.nextNode(); k++)
          for (const word of walk.currentNode.data.matchAll(/\S+/g)) {
            const range = document.createRange()
            range.setStart(walk.currentNode, word.index)
            range.setEnd(walk.currentNode, word.index + word[0].length)
            ;[...range.getClientRects()].forEach((q, l) => {
              const id = `${n}/${k}/${word.index}/${l}`
              // Only an entry in parts clips its text. Elsewhere the font's box may be taller than the line, so there the middle counts.
              const clips = item.classList.contains('info-cut') && walk.currentNode.parentElement.closest('.info-part')
              const part = clips ? clip : item.getBoundingClientRect()
              const middle = (q.top + q.bottom) / 2
              const [top, bottom] = clips ? [q.top, q.bottom] : [middle, middle]
              const inside = top >= part.top - 1 && bottom <= part.bottom + 1 && q.left >= part.left - 1 && q.right <= part.right + 1
              lines[inside ? 'whole' : clips && (q.bottom <= part.top + 1 || q.top >= part.bottom - 1) ? 'hidden' : 'cut'].push(id)
              if (inside && clips) {
                const y = Math.round((q.top + q.bottom) / 2 / 4)
                const [a, b] = edges.get(y) ?? [Infinity, -Infinity]
                edges.set(y, [Math.min(a, q.left), Math.max(b, q.right)])
              }
            })
          }
        // Today is centred; later days begin at the right.
        for (const [a, b] of edges.values())
          if (item.matches('.info-entry') ? Math.abs(a - clip.left - (clip.right - b)) > 12 : clip.right - b > 12) lines.crooked.push([a - clip.left, clip.right - b])
      }
      const text = inside.filter((c) => [...c.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))
      return {
        out: out.filter((c) => !c.parentElement.closest('.info-cut .info-part')).map((c) => c.className), covered, lines,
        parts: items.filter((c) => shown(c) && c.classList.contains('info-cut')).map((c) => c.dataset.part),
        head: [...e.querySelectorAll('.cd-label, .cd-title, .cd-date')].filter(shown).length,
        size: Math.min(...text.filter((c) => c.closest('.info-today, .info-rest')).map((c) => parseFloat(getComputedStyle(c).fontSize))),
        rows: [...e.querySelectorAll('.info-row')].filter(shown).map((c) => c.textContent),
        today: [...e.querySelectorAll('.info-entry')].filter(shown).map((c) => c.textContent),
        label: frame.querySelector('.info-page').textContent,
        cut: shown(frame.querySelector('.info-more')),
      }
    }))
    counts ??= panels.map((p) => Number(p.label.split('/')[1] ?? 1))
    for (const [i, p] of panels.entries()) {
      const at = `panel ${i}, turn ${turn}: ${JSON.stringify({ ...p, rows: undefined, today: undefined, lines: { ...p.lines, whole: undefined, hidden: undefined } })}`
      assert.deepEqual([p.out, p.covered, p.cut, p.head], [[], [], false, 3], at)
      assert.deepEqual([p.lines.cut, p.lines.crooked], [[], []], at)
      p.lines.whole.forEach((l) => seen[i].lines.add(l).size && seen[i].all.add(l))
      p.lines.hidden.forEach((l) => seen[i].all.add(l))
      seen[i].parts.push(p.parts)
      assert.ok(p.size >= Math.min(0.028 * height, 0.02 * width) - 0.1, at)
      assert.equal(p.label, counts[i] > 1 ? `${(turn % counts[i]) + 1}/${counts[i]}` : '', at)
      p.rows.forEach((r) => seen[i].rows.add(r))
      seen[i].today.push(p.today)
    }
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/page-${counts.join('-')}-${width}-${turn}.png` })
    if (turn + 1 >= cycles * Math.max(...counts)) {
      for (const x of seen) assert.deepEqual([...x.all].filter((l) => !x.lines.has(l)), [], 'every line was shown')
      return { seen, counts }
    }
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

// Numbered words of uneven length, so that a missing or repeated one shows.
const words = (n, w = 'מילה') => Array.from({ length: n }, (_, i) => `${w}${i % 7 ? '' : 'ארוכה'}${i}`).join(' ')
const DUTY_HEAD = 'תאריך,תורנים,בוצע,מחליפים\n'
const FOOD_HEAD = FOOD.split('\n').slice(0, 4).join('\n') + '\n'
const HUGE = {
  'today, among others': {
    duty: `20/12/2026,ראשון,,\n20/12/2026,${words(400)},,${words(60, 'חילוף')}\n20/12/2026,אחרון,,\n21/12/2026,מחר,,\n22/12/2026,${LONG} + ${LONG},,${LONG}\n`,
    food: `20/12/2026,,,אלפא,,,,,${words(300, 'מנה')}\n20/12/2026,,,בטא,,,,,סלט\n21/12/2026,,,גמא,,,,,עוגה\n`,
  },
  'a later day': {
    duty: `20/12/2026,היום,,\n21/12/2026,מחר,,\n22/12/2026,${words(300)},,${LONG}\n23/12/2026,${LONG},,\n24/12/2026,סוף,,\n`,
    food: `20/12/2026,,,היום,,,,,סלט\n21/12/2026,,,גמא,,,,,${words(300, 'מנה')}\n22/12/2026,,,דלתא,,,,,עוגה\n`,
  },
  'today and later, uneven': {
    duty: `20/12/2026,${words(150)},,\n20/12/2026,קצר,,\n20/12/2026,${words(260, 'ב')},,${LONG}\n21/12/2026,${words(200, 'ג')},,\n22/12/2026,מחר,,\n23/12/2026,${words(90, 'ד')},,${words(90, 'ה')}\n`,
    food: `20/12/2026,,,${words(120)},,,,,${words(150, 'מנה')}\n21/12/2026,,,גמא,,,,,${words(170, 'ג')}\n22/12/2026,,,דלתא,,,,,עוגה\n`,
  },
  'without spaces, and Latin': {
    duty: `20/12/2026,${'Wm'.repeat(700)},,\n20/12/2026,אחרון,,\n21/12/2026,Alpha ${words(200, 'word')},,\n`,
    food: `20/12/2026,,,אלפא,,,,,https://example.com/${'a1b2'.repeat(300)}\n21/12/2026,,,${'א'.repeat(900)},,,,,עוגה\n`,
  },
}
for (const [width, height] of [[1920, 1080], [1280, 720], [1080, 1920], [1000, 900], [760, 500]])
  for (const [where, sheet] of Object.entries(HUGE))
    test(`oversized entry (${where}): all of it is shown in readable parts, and so is everything else, at ${width}x${height}`, async () => {
      const page = await wall((q) => csv(q.request().url().includes(ID.duty) ? DUTY_HEAD + sheet.duty : FOOD_HEAD + sheet.food)(q), { width, height })
      const { seen, counts } = await turnPages(page, { width, height })
      for (const [i, text] of [sheet.food, sheet.duty].entries()) {
        const days = text.trim().split('\n').map((l) => l.slice(0, 10))
        assert.equal(new Set(seen[i].today.flat()).size, days.filter((d) => d === '20/12/2026').length)
        assert.equal(seen[i].rows.size, days.filter((d) => d !== '20/12/2026').length)
        // The parts have names.
        const cut = seen[i].parts.slice(0, counts[i])
        assert.ok(cut.flat().every((x) => /^חלק \d+\/\d+$/.test(x)), cut.join())
        if (where === 'a later day') assert.ok(seen[i].today.every((t) => t.length === 1 && t[0].startsWith('היום')), 'today stays')
      }
      assert.ok(seen.some((x) => x.parts.flat().length), 'something was shown in parts')
      await page.close()
    })

test('parts of an entry: in order, 10 seconds each, others in between, and the cycle starts over', async () => {
  const page = await wall((q) => csv(q.request().url().includes(ID.duty) ? DUTY_HEAD + HUGE['today, among others'].duty : FOOD_HEAD + HUGE['a later day'].food)(q), { width: 1280, height: 720 })
  const state = () => right(page).evaluate((q) => [q.querySelector('.info-page').textContent, [...q.querySelectorAll('.info-entry')].filter((x) => x.getClientRects().length).map((x) => x.dataset.part && x.classList.contains('info-cut') ? x.dataset.part : x.textContent).join()])
  // Stop the clock right after a turn, then go to the start of the cycle.
  await page.clock.pauseAt(new Date('2026-12-20T08:01:00Z'))
  const settled = await state()
  for (let i = 0; (await state())[0] === settled[0]; i++) { assert.ok(i < 101); await page.clock.runFor(100) }
  for (let i = 0; !(await state())[0].startsWith('1/'); i++) { assert.ok(i < 200); await page.clock.runFor(10_000) }
  const first = await state()
  const count = Number(first[0].split('/')[1])
  const turns = [first]
  for (let i = 1; i < count; i++) {
    await page.clock.runFor(9_900)
    assert.deepEqual(await state(), turns.at(-1), 'not yet')
    await page.clock.runFor(100)
    turns.push(await state())
    assert.equal(turns.at(-1)[0], `${i + 1}/${count}`)
  }
  const parts = turns.map((t) => t[1].match(/^חלק (\d+)\/(\d+)$/)).filter(Boolean)
  assert.ok(parts.length > 3)
  assert.deepEqual(parts.map((m) => m[1]), Array.from({ length: Number(parts[0][2]) }, (_, i) => String(i + 1)))
  let run = 0
  for (const [, t] of [...turns, ...turns]) { run = t.startsWith('חלק') ? run + 1 : 0; assert.ok(run <= 3, 'others in between') }
  assert.ok(turns.some((t) => t[1] === 'ראשון') && turns.some((t) => t[1] === 'אחרון'))
  await page.clock.runFor(10_000)
  assert.deepEqual(await state(), first, 'starts over')
  await page.clock.runFor(30_000)
  const before = await state()
  assert.equal(before[0], `4/${count}`)
  await right(page).locator('.info').evaluate((e) => e.style.removeProperty('--fit'))
  await page.setViewportSize({ width: 1280, height: 719 }) // sized again: goes on from there
  const refitted = () => right(page).locator('.info').evaluate((e) => e.style.getPropertyValue('--fit') !== '')
  for (let i = 0; !(await refitted()); i++) { assert.ok(i < 60, 'sized again'); await page.waitForTimeout(50) } // (waitForFunction needs the page's clock, which stands still)
  assert.match((await state())[0], /^4\//)
  await page.close()
})

test('two oversized entries take turns with each other: at most three parts at a time, each complete and in order', async () => {
  const page = await wall((q) => (q.request().url().includes(ID.duty) ? csv(`${DUTY_HEAD}20/12/2026,${words(200)},,\n20/12/2026,${words(200, 'ב')},,\n21/12/2026,מחר,,\n`)(q) : sheets(q)), { width: 1280, height: 720 })
  const { seen, counts } = await turnPages(page, { width: 1280, height: 720 })
  const turns = seen[1].today.map((t, i) => [t[0].startsWith('ב') ? 'b' : 'a', ...seen[1].parts[i][0].match(/\d+/g).map(Number)])
  assert.equal(turns.length, counts[1])
  const start = turns.findIndex((t) => t[0] === 'a' && t[1] === 1)
  const cycle = [...turns.slice(start), ...turns.slice(0, start)]
  // As many runs as the longer one needs at three parts each. Both have that many, so the shorter one's are shorter
  // (16 and 9 parts: 6 runs each, 3+3+2+3+3+2 and 2+1+2+1+2+1; without repeating a part, at least three of b's are of one).
  const order = cycle.map((t) => t[0]).join('')
  const sizes = ['a', 'b'].map((x) => order.match(/a+|b+/g).filter((run) => run[0] === x).map((run) => run.length))
  const total = ['a', 'b'].map((x) => cycle.find((t) => t[0] === x)[2])
  assert.ok(total[0] > total[1], 'uneven')
  assert.ok(order.startsWith('a') && order.endsWith('b'), 'no run goes on over the end of the cycle')
  for (const [i, runs] of sizes.entries()) {
    assert.equal(runs.length, Math.ceil(total[0] / 3), order)
    assert.ok(Math.max(...runs) <= 3 && Math.max(...runs) - Math.min(...runs) <= 1, `spread evenly: ${order}`)
    assert.equal(runs.reduce((a, b) => a + b), total[i], 'nothing left out or repeated')
  }
  for (const x of ['a', 'b']) {
    const mine = cycle.filter((t) => t[0] === x)
    assert.deepEqual(mine.map((t) => t[1]), Array.from({ length: mine[0][2] }, (_, i) => i + 1))
  }
  await page.close()
})

/** What each side of the duty panel shows: which item, and which part of it. */
const sides = (page) => right(page).evaluate((q) => ['.info-entry', '.info-row'].map((s) => [...q.querySelectorAll(s)].map((x, i) => (x.getClientRects().length ? `${i}${x.classList.contains('info-cut') ? ` ${x.dataset.part}` : ''}` : '')).filter(Boolean).join()))
const pageLabel = (page) => right(page).locator('.info-page').textContent()
/** Turns until this page number shows; the clock must stand still. */
const goTo = async (page, n) => { for (let i = 0; !(await pageLabel(page)).startsWith(`${n}/`); i++) { assert.ok(i < 300); await page.clock.runFor(10_000) } }
/** The number of pages after which these start over. */
const period = (list) => Array.from({ length: list.length - 1 }, (_, i) => i + 1).find((n) => list.every((x, i) => i < n || x === list[i - n]))
const checkSide = (list, length) => {
  assert.ok(list.length >= 3 * length, 'starts over, the same, at least three times')
  // Over the end of a cycle too: no page twice in a row, no more than three parts of one entry, and the parts in order.
  const last = new Map()
  let run = 0
  list.forEach((x, i) => {
    const [item, , part] = x.split(' ')
    if (i) assert.notEqual(x, list[i - 1], `turn ${i}`)
    if (!part) return void (run = 0)
    run = i && list[i - 1].startsWith(`${item} `) ? run + 1 : 1
    assert.ok(run <= 3, `turn ${i}: ${list.slice(Math.max(0, i - 4), i + 1)}`)
    const [n, of] = part.split('/').map(Number)
    if (last.has(item)) assert.equal(n, (last.get(item) % of) + 1, `turn ${i}`)
    last.set(item, n)
    if (i >= length) return
    const mine = list.slice(0, length).filter((y) => y.startsWith(`${item} `))
    assert.equal(new Set(mine).size, of, 'every part in one cycle')
    assert.equal(mine.filter((y) => y === x).length, mine.length / of, 'each part equally often')
  })
}
// Without an ordinary page on either side; and with one on each.
const UNEVEN = {
  'only long ones': `20/12/2026,${words(330)},,\n20/12/2026,${words(90, 'ב')},,\n21/12/2026,${words(170, 'ג')},,\n22/12/2026,${words(75, 'ד')},,\n`,
  'and ordinary ones': `20/12/2026,${words(150)},,\n20/12/2026,קצר,,\n20/12/2026,${words(260, 'ב')},,\n21/12/2026,${words(200, 'ג')},,\n22/12/2026,מחר,,\n`,
}
for (const [which, duty] of Object.entries(UNEVEN))
  test(`today and later with different numbers of pages (${which}): each goes round by itself, nothing dominates, repeats or is cut, over three cycles, a resize and failed refreshes`, async () => {
    let fail = false
    const size = { width: 1280, height: 720 }
    const page = await wall((q) => (fail ? q.abort() : (q.request().url().includes(ID.duty) ? csv(DUTY_HEAD + duty) : sheets)(q)), size)
    const { counts } = await turnPages(page, size, 2) // every line, and any two pages together
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000))
    await goTo(page, 1)
    const turns = [await sides(page)]
    const go = async (n) => { for (let i = 0; i < n; i++) { await page.clock.runFor(10_000); turns.push(await sides(page)) } }
    await go(3 * counts[1])
    const both = [0, 1].map((k) => turns.map((t) => t[k]))
    const lengths = both.map(period)
    assert.equal(Math.max(...lengths), counts[1])
    assert.ok(Math.min(...lengths) > 3 && Math.max(...lengths) % Math.min(...lengths), `the fixture has uneven sides: ${lengths}`)
    both.forEach((list, k) => checkSide(list, lengths[k]))

    // Sized again just before the longer side starts over, for a moment also to a phone's size: both go on from there.
    await go(counts[1] - 1)
    const planned = (turn) => [0, 1].map((k) => both[k][turn % lengths[k]])
    const turn = turns.length - 1
    const before = await sides(page)
    assert.deepEqual(before, planned(turn))
    const info = right(page).locator('.info')
    const settle = async (what, ok) => { for (let i = 0; !(await ok()); i++) { assert.ok(i < 60, what); await page.waitForTimeout(50) } }
    await page.setViewportSize({ width: 390, height: 844 })
    await settle('scrolls', async () => !(await right(page).locator('.info-off, .info-cut').count()))
    await page.setViewportSize(size)
    await settle('in turns again', async () => (await info.getAttribute('class')).includes('info-turns'))
    assert.deepEqual(await sides(page), before)
    await page.clock.runFor(10_000)
    assert.deepEqual(await sides(page), planned(turn + 1))
    await page.clock.runFor(10_000)
    assert.deepEqual(await sides(page), planned(turn + 2))

    // A failed refresh adds a note. That may change the pages, but not start them over.
    await goTo(page, 6)
    fail = true
    let last
    for (let i = 0; !(await right(page).getByText('העדכון האחרון נכשל').count()); i++) {
      assert.ok(i < 60, 'the refresh fails')
      last = await pageLabel(page)
      await page.clock.runFor(10_000)
      await page.waitForTimeout(30)
    }
    const [from, to] = [last, await pageLabel(page)].map((x) => x.split('/').map(Number))
    assert.ok([from[0], (from[0] % from[1]) + 1].includes(to[0]), `${from} -> ${to}`)
    turns.length = 0
    turns.push(await sides(page))
    await go(3 * to[1])
    for (const k of [0, 1]) checkSide(turns.map((t) => t[k]), period(turns.map((t) => t[k])))
    assert.deepEqual(page.errors, [])
    await page.close()
  })

test('a food entry in parts says whose it is', async () => {
  const page = await wall((q) => (q.request().url().includes(ID.food) ? csv(FOOD_HEAD + HUGE['today, among others'].food)(q) : sheets(q)), { width: 1280, height: 720 })
  assert.match(await left(page).locator('.info-entry.info-cut').evaluate((e) => getComputedStyle(e, '::after').content), /data-who|אלפא/)
  assert.equal(await left(page).locator('.info-entry.info-cut').getAttribute('data-who'), 'אלפא')
  await page.close()
})

test('one unbroken name does not put an ordinary week in turns', async () => {
  const name = 'WMWMWMWMWMWMWMWMWMWMWMWM'
  const page = await wall((q) => (q.request().url().includes(ID.duty) ? csv(`${DUTY_HEAD}20/12/2026,אלפא,,\n21/12/2026,${name},,\n22/12/2026,בטא,,\n23/12/2026,גמא,,\n24/12/2026,דלתא,,\n`)(q) : csv(FOOD_HEAD + '20/12/2026,,,אלפא,,,,,סלט\n')(q)), { width: 1920, height: 1080 })
  const { seen, counts } = await turnPages(page, { width: 1920, height: 1080 })
  assert.deepEqual([counts[1], seen[1].rows.size], [1, 4])
  await page.close()
})

test('a failed refresh in the middle of an oversized entry: goes on from there, with the notes, and still shows everything', async () => {
  let fail = false
  const sheet = HUGE['today, among others'].duty + 'בלי תאריך,אלפא,,\n'
  const number = async () => Number((await label()).split('/')[0])
  const page = await wall((q) => (fail ? q.abort() : csv(q.request().url().includes(ID.duty) ? DUTY_HEAD + sheet : FOOD)(q)), { width: 1280, height: 720 })
  await page.clock.pauseAt(new Date('2026-12-20T08:01:00Z'))
  const label = () => right(page).locator('.info-page').textContent()
  fail = true
  let last = 0
  for (let i = 0; !(await right(page).getByText('העדכון האחרון נכשל').count()); i++) {
    assert.ok(i < 60, 'the refresh fails')
    last = await number()
    await page.clock.runFor(10_000)
    await page.waitForTimeout(30)
  }
  assert.ok(last > 1 && [last, last + 1].includes(await number()), `${last} -> ${await label()}`)
  // From the first page on, all of it, now with two notes taking room.
  for (let i = 0; !(await label()).startsWith('1/'); i++) { assert.ok(i < 200); await page.clock.runFor(10_000) }
  await page.clock.runFor(0)
  const words = new Set()
  for (let i = 0; i < Number((await label()).split('/')[1]); i++) {
    const now = await right(page).evaluate((q) => {
      const box = q.querySelector('.info').getBoundingClientRect()
      const cut = q.querySelector('.info-entry.info-cut .info-part')
      const notes = [...q.querySelectorAll('.info-note')].every((x) => x.getBoundingClientRect().bottom <= box.bottom + 1)
      if (!cut) return { notes, words: [] }
      const clip = cut.getBoundingClientRect()
      const words = []
      const walk = document.createTreeWalker(cut, NodeFilter.SHOW_TEXT)
      while (walk.nextNode()) for (const w of walk.currentNode.data.matchAll(/\S+/g)) {
        const r = document.createRange(); r.setStart(walk.currentNode, w.index); r.setEnd(walk.currentNode, w.index + w[0].length)
        if ([...r.getClientRects()].every((c) => c.top >= clip.top - 1 && c.bottom <= clip.bottom + 1)) words.push(w[0])
      }
      return { notes, words }
    })
    assert.ok(now.notes)
    now.words.forEach((w) => words.add(w))
    await page.clock.runFor(10_000)
  }
  assert.equal([...words].filter((w) => /\d$/.test(w)).length, 460)
  await page.close()
})

for (const [width, height] of [[721, 481], [2560, 481], [721, 1600]])
  test(`the smallest wall window, ${width}x${height}: an oversized entry and a note still fit`, async () => {
    const note = (row) => row + 'בלי תאריך,,,אלפא,,,,,\n'
    const page = await wall((q) => csv(q.request().url().includes(ID.duty) ? DUTY_HEAD + HUGE['today and later, uneven'].duty + 'בלי תאריך,אלפא,,\n' : note(FOOD_HEAD + HUGE['today and later, uneven'].food))(q), { width, height })
    assert.equal(await page.locator('.info-note').count(), 2)
    await turnPages(page, { width, height })
    await page.close()
  })

test('from a wall to a phone size and back: nothing stays hidden or cut', async () => {
  const page = await wall((q) => csv(q.request().url().includes(ID.duty) ? DUTY_HEAD + HUGE['today, among others'].duty : FOOD_HEAD + HUGE['a later day'].food)(q), { width: 1280, height: 720 })
  assert.ok(await page.locator('.info-cut').count())
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(() => !document.querySelector('.info-cut, .info-off'))
  assert.deepEqual(await page.locator('.info-page').allTextContents(), ['', ''])
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.locator('.info-cut').first().waitFor()
  await turnPages(page, { width: 1280, height: 720 })
  await page.close()
})

test('phone: an oversized entry is not divided, it scrolls', async () => {
  const page = await open({ user: MEMBER, docs: infoDocs({ stream: 'duty' }) }, csv(DUTY_HEAD + HUGE['today, among others'].duty), { width: 390, height: 844 })
  await page.clock.setFixedTime(new Date('2026-12-20T08:00:00Z'))
  await page.reload()
  await right(page).locator('.info-entry').nth(2).waitFor({ state: 'attached' })
  assert.equal(await right(page).locator('.info-cut, .info-off').count(), 0)
  assert.ok(await right(page).locator('.info').evaluate((e) => { e.scrollTo(0, e.scrollHeight); return e.querySelector('.info-row:last-child').getBoundingClientRect().bottom <= e.getBoundingClientRect().bottom + 1 }))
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
        // One press each. Chrome sometimes drops a key pressed while the last scroll is still ending (on any page), so wait for that.
        await info.evaluate((e) => { e.ended = 0; e.addEventListener('scrollend', () => e.ended++) })
        for (const [key, there] of [['Home', (x) => x.top <= 1], ['End', (x) => x.end && x.last]]) {
          const ended = await info.evaluate((e) => e.ended)
          await page.keyboard.press(key)
          await assert.doesNotReject(async () => { for (let i = 0; ; i++) { if (there(await state()) && (await info.evaluate((e) => e.ended)) > ended) return; if (i > 40) throw new Error(key); await page.waitForTimeout(50) } })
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

test('admin: what cannot be read is not put on the display, but can be taken off it; possible once it can be read', async () => {
  const page = await app.open({ user: MENTOR, docs: infoDocs({ stream: 'duty' }), infoBoardRefused: true }, undefined, sheets)
  await page.clock.install({ time: new Date(NOW) })
  await page.reload()
  await page.getByRole('button', { name: /admin/i }).click()
  await page.getByRole('button', { name: /InfoBoard/ }).click()
  const button = (name) => page.getByRole('button', { name })
  await page.getByText(/firestore\.rules may not be published yet/).waitFor()
  await page.getByText(/once its sheet can be read/).waitFor()
  assert.equal(await button(/^Instead of Birthdays/).isEnabled(), false)
  await button('🧹 תורנים').click()
  assert.equal(await button(/^Instead of Birthdays/).isEnabled(), false)
  await button('Not shown').click()
  await page.waitForFunction(() => window.__fake.docs.settings.infoBoard.stream === null)
  await page.evaluate(() => { window.__fake.infoBoardRefused = false })
  await page.clock.runFor(61_000)
  await page.getByText(/The sheet can be read/).waitFor()
  await button(/^Instead of Birthdays/).click()
  await page.waitForFunction(() => window.__fake.docs.settings.infoBoard.birthdays === 'duty')
  assert.equal(await page.evaluate(() => window.__fake.writes.length), 2)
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

const adminTab = async (page, kind) => {
  await page.getByRole('button', { name: 'Admin panel' }).click()
  await page.getByRole('button', { name: 'InfoBoard' }).click()
  if (kind === 'duty') await page.getByRole('button', { name: '🧹 תורנים' }).click()
  await page.getByText('The sheet can be read').waitFor()
}

test('another computer asks for an update: an open screen reads both sheets again at once, and once each', async () => {
  let duty = DUTY
  const page = await open({ user: MEMBER, docs: infoDocs({ birthdays: 'food', stream: 'duty' }) }, (r) => csv(r.request().url().includes(ID.duty) ? duty : FOOD)(r))
  await right(page).locator('.info-today').getByText('אלפא + בטא').waitFor()
  await left(page).getByText('אלפא ראשון').waitFor()
  await page.waitForTimeout(300)
  page.requested.length = 0
  duty = DUTY.replace('אלפא', 'חדש')
  await page.evaluate(() => window.__fake.remote('settings', 'infoRefresh', { at: 1 }))
  await right(page).locator('.info-today').getByText('חדש + בטא').waitFor()
  await page.waitForTimeout(300)
  assert.deepEqual([ID.duty, ID.food].map((id) => page.requested.filter((u) => u.includes(id)).length), [1, 1])
  assert.deepEqual(page.errors, [])
  await page.close()
})

test('admin: "Update all screens now" sends the request, and says so when there is no connection', async () => {
  const page = await open({ user: MENTOR, docs: infoDocs({ stream: 'duty' }) })
  await adminTab(page)
  const press = () => page.getByRole('button', { name: /Update all screens now/ }).click()
  const at = () => page.evaluate(() => window.__fake.docs.settings.infoRefresh?.at)
  await press()
  await page.getByText(/^Sent\./).waitFor()
  assert.equal(typeof (await at()), 'number')
  await page.evaluate(() => { window.__fake.offline = true; delete window.__fake.docs.settings.infoRefresh })
  await press()
  await page.getByText('Not sent: there is no connection.').waitFor()
  assert.equal(await at(), undefined)
  await page.close()
})

for (const viewport of [{ width: 1280, height: 720 }, { width: 360, height: 640 }])
  test(`admin at ${viewport.width}px: a new sheet link is saved only when it can be read, and reaches the display`, async () => {
    const next = 'SYNTHETIC-next-0000000000'
    const page = await open({ user: MENTOR, docs: infoDocs({ stream: 'duty' }) }, (r) => {
      const url = r.request().url()
      return url.includes(next) ? csv(DUTY.replace('אלפא', 'חדש'))(r) : sheets(r)
    }, viewport)
    await adminTab(page, 'duty')
    const saved = () => page.evaluate(() => window.__fake.docs.infoBoard)
    const before = await saved()
    const input = page.getByLabel('New sheet link for תורנים')
    const save = page.getByRole('button', { name: 'Save link' })
    for (const [text, says] of [['https://evil.example/x', /Not saved.*not a normal Google Sheets link/], [link('food'), /Not saved; the previous link stays.*headers/]]) {
      await input.fill(text)
      await save.click()
      await page.getByText(says).waitFor()
      assert.deepEqual(await saved(), before)
    }
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/link-${viewport.width}.png` })
    await input.fill(`  https://docs.google.com/spreadsheets/d/${next}/edit#gid=5 `)
    await save.click()
    await page.getByText(/^Saved\./).waitFor()
    assert.deepEqual(await saved(), { ...before, a: { infoName: 'תורנים', sheetLink: `https://docs.google.com/spreadsheets/d/${next}/edit#gid=5` } })
    await right(page).locator('.info-today').getByText('חדש + בטא').waitFor()
    assert.equal(await input.inputValue(), '')
    assert.equal((await page.content()).includes('SYNTHETIC'), false)
    assert.equal(await page.locator('.admin-main, .users-modal').evaluateAll((els) => els.some((e) => e.scrollWidth > e.clientWidth + 1)), false)
    assert.deepEqual(page.errors, [])
    await page.close()
  })

test('admin: the first link creates the document; with two documents nothing is overwritten', async () => {
  for (const [infoBoard, says, count] of [[{}, /^Saved\./, 1], [{ a: { infoName: 'food', sheetLink: '' }, b: { infoName: 'food', sheetLink: '' } }, /Not saved.*More than one/, 2]]) {
    const page = await open({ user: MENTOR, docs: infoDocs(undefined, { infoBoard }) })
    await page.getByRole('button', { name: 'Admin panel' }).click()
    await page.getByRole('button', { name: 'InfoBoard' }).click()
    await page.getByLabel('New sheet link for Food').fill(link('food'))
    await page.getByRole('button', { name: 'Save link' }).click()
    await page.getByText(says).waitFor()
    const after = await page.evaluate(() => window.__fake.docs.infoBoard)
    assert.equal(Object.keys(after).length, count)
    if (count === 1) assert.deepEqual(after, { food: { infoName: 'food', sheetLink: link('food') } })
    else assert.deepEqual(after, infoBoard)
    await page.close()
  }
})

test('Hebrew is Arial everywhere, and never heavier than Arial Bold', async () => {
  const page = await open({ user: MENTOR, docs: infoDocs({ birthdays: 'food' }, { events: { e: { board: 'frc', title: 'תחרות אזורית', date: '2027-01-10T08:00:00Z' }, f: { board: 'frc', title: 'עוד אחת', date: '2027-01-20T08:00:00Z' } } }) })
  await left(page).getByText('אלפא ראשון').waitFor()
  await page.getByRole('button', { name: 'Admin panel' }).click()
  await page.getByRole('button', { name: 'InfoBoard' }).click()
  const found = await page.evaluate(() => [...document.querySelectorAll('body *')]
    .filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && /[\u0590-\u05ff]/.test(n.data)) || e.matches('input'))
    .map((e) => { const s = getComputedStyle(e); return [e.className, s.fontFamily, Number(s.fontWeight)] }))
  assert.ok(found.length > 8)
  assert.deepEqual(found.filter(([, family, weight]) => !/^Arial\b/.test(family) || weight > 700), [])
  await page.close()
})
