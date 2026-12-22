// The wall display: Hebrew dates with the right weekday, and large text that stays inside its quadrant.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { start, docs, inDays, MENTOR } from './harness.mjs'

let app
before(async () => { app = await start() })
after(() => app.stop())

const HE = 'תחרות אזורית ראשונה של השנה באולם הספורט העירוני בתל אביב'
const EN = 'Israel District Championship Qualification Weekend in Jerusalem'
const today = new Date().toLocaleDateString('en-CA').slice(5)
const events = (board, ...offsets) =>
  Object.fromEntries(offsets.map((d, i) => [`${board}${i}`, { board, title: i % 2 ? EN : HE, date: inDays(d) }]))
const scenarios = {
  // 3-digit days, long titles, more events than rows
  full: {
    events: { ...events('ftc', 364, 370, 380, 390, 400), ...events('frc', 200, 210, 220, 230) },
    birthdays: { b1: { name: 'Dana Levi', date: '03-15' }, b2: { name: 'עומר כהן', date: '07-01' }, b3: { name: 'Noa', date: '08-09' } },
  },
  // "Timer ended", "Happy Birthday", a single event, an invalid stream link
  ended: {
    events: { ...events('ftc', -1 / 48, 370, 380), frc: { board: 'frc', title: 'Kickoff', date: inDays(-1 / 48) } },
    birthdays: { b1: { name: 'Dana Levi', date: today }, b2: { name: 'Noa', date: '08-09' }, b3: { name: 'Omer', date: '09-09' } },
    stream: { link: { link: 'https://bad.example/x' } },
  },
  single: { events: { ...events('ftc', 100), ...events('frc', 5) } },
  empty: { events: {}, birthdays: {}, stream: {} },
}

/** Text boxes that leave their quadrant, overlap a neighbour or are cut off. */
function layoutProblems() {
  const bad = []
  const box = (e) => e.getBoundingClientRect()
  const inside = (a, b) => a.left >= b.left - 1 && a.right <= b.right + 1 && a.top >= b.top - 1 && a.bottom <= b.bottom + 1
  const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
  document.querySelectorAll('.screen-wrapper').forEach((quad, q) => {
    const q$ = (s) => [...quad.querySelectorAll(s)].filter((e) => e.getClientRects().length)
    const check = (els, parent) => els.forEach((e) => {
      const name = `quad ${q} .${e.classList[0] ?? e.tagName}`
      if (!inside(box(e), box(parent))) bad.push(`${name} leaves .${parent.classList[0]}`)
      // titles are deliberately clamped / ellipsised
      if (!e.matches('.cd-title, .cd-li-title') && e.clientWidth && (e.scrollWidth > e.clientWidth + 1 || (getComputedStyle(e).overflowY !== 'visible' && e.scrollHeight > e.clientHeight + 4))) bad.push(`${name} is clipped`)
    })
    const disjoint = (els) => els.forEach((a, i) => els.slice(i + 1).forEach((b) => {
      if (overlap(box(a), box(b))) bad.push(`quad ${q} .${a.classList[0] ?? a.tagName} overlaps .${b.classList[0] ?? b.tagName}`)
    }))
    const blocks = q$('.cd-label, .cd-title, .cd-date, .cd-clock, .cd-list li, .cd-empty, .stream-icon, .no-stream p')
    check(blocks, quad)
    disjoint(blocks)
    for (const head of q$('.cd-head')) check(q$('.cd-title, .cd-date'), head)
    for (const clock of q$('.cd-clock')) {
      const parts = q$('.cd-days-num, .cd-days-unit, .cd-hms')
      check(parts, clock)
      disjoint(parts)
    }
    for (const li of q$('.cd-list li')) {
      const parts = [...li.children]
      check(parts, li)
      disjoint(parts)
      if (box(parts[0]).width < box(li).width * 0.25) bad.push(`quad ${q} list title squeezed to ${box(parts[0]).width}px`)
    }
  })
  return bad
}

test('dates are Hebrew, right-to-left, with the weekday of the target', async () => {
  const at = (d) => new Date(2031, 0, d, 12).toISOString() // 7 Jan 2031 is a Tuesday
  const page = await app.open({
    user: MENTOR,
    docs: { ...docs(), events: { a: { board: 'frc', title: 'A', date: at(7) }, b: { board: 'frc', title: 'B', date: at(11) } } },
  })
  const frc = page.locator('.screen-wrapper.top-right')
  const head = frc.locator('.cd-date')
  await head.waitFor()
  assert.match(await head.textContent(), /^יום שלישי, 7 בינואר 2031$/)
  const row = frc.locator('.cd-li-date').first()
  assert.match(await row.textContent(), /^שבת, 11 בינו׳$/)
  for (const el of [head, row]) {
    assert.equal(await el.getAttribute('lang'), 'he')
    assert.equal(await el.getAttribute('dir'), 'rtl')
  }
  assert.deepEqual(page.errors, [])
  await page.close()
})

// wide, wide under a top bar, small laptop, phone (tall quadrants), near-square quadrants
for (const [width, height] of [[1920, 1080], [1920, 1032], [1366, 768], [1280, 720], [390, 844], [1000, 900]]) {
  test(`nothing overflows or overlaps at ${width}x${height}`, async () => {
    for (const [name, seed] of Object.entries(scenarios)) {
      const page = await app.open({ user: MENTOR, docs: { ...docs(), ...seed } }, { viewport: { width, height } })
      await page.locator('.cd').nth(2).waitFor()
      await page.locator('.no-stream-content, iframe').first().waitFor()
      await page.evaluate(() => document.fonts.ready)
      assert.deepEqual(await page.evaluate(layoutProblems), [], name)
      if (name === 'full') {
        const rows = await page.locator('.screen-wrapper.top-left .cd-list li:visible').count()
        assert.ok(rows >= 2, `only ${rows} upcoming rows`)
      }
      await page.close()
    }
  })
}

for (const [link, src] of [['https://www.twitch.tv/videos/123456', 'video=123456'], ['https://twitch.tv/somechannel', 'channel=somechannel']])
  test(`Twitch link ${src}`, async () => {
    const page = await app.open({ user: MENTOR, docs: { ...docs(), stream: { link: { link } } } })
    assert.ok((await page.locator('.stream-iframe').getAttribute('src')).includes(src))
    await page.close()
  })
