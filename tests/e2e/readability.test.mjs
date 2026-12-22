// Text meant to be read across the room: size relative to the screen height, and contrast.
// Contrast is measured against the plain background colour, not the faint logo pattern.
import test from 'node:test'
import assert from 'node:assert/strict'
import { MENTOR, docs, start } from './harness.mjs'

const measure = (page, selectors) => page.evaluate((list) => {
  const rgba = (c) => { const [r, g, b, a = 1] = c.match(/[\d.]+/g).map(Number); return [r, g, b, a] }
  const over = (top, under) => top.slice(0, 3).map((v, i) => v * top[3] + under[i] * (1 - top[3]))
  const lum = (c) => c.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
  return list.map((s) => {
    const e = document.querySelector(s)
    if (!e) return { s, missing: true }
    const chain = []
    let opacity = 1
    for (let n = e; n; n = n.parentElement) { chain.unshift(getComputedStyle(n)); opacity *= getComputedStyle(n).opacity }
    const bg = chain.reduce((b, c) => over(rgba(c.backgroundColor), b), [0, 0, 0])
    const [r, g, b, a] = rgba(getComputedStyle(e).color)
    const [x, y] = [lum(over([r, g, b, a * opacity], bg)), lum(bg)]
    return { s, percent: (100 * parseFloat(getComputedStyle(e).fontSize)) / innerHeight, contrast: (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
  })
}, selectors)

test('display text is large and high-contrast, signed in and signed out', async (t) => {
  const app = await start()
  t.after(() => app.stop())
  const seed = docs()
  seed.stream = {}
  const both = ['.cd-ftc .cd-title', '.cd-ftc .cd-date', '.cd-frc .cd-date', '.cd-ftc .cd-hms', '.cd-ftc .cd-days-num', '.cd-frc .cd-li-title', '.cd-frc .cd-li-date', '.cd-frc .cd-li-days']
  for (const [user, more] of [[MENTOR, ['.cd-birthday .cd-date', '.no-stream-content p', '.stream-hint']], [null, ['.locked-title', '.locked-reason']]])
    for (const [width, height] of [[1920, 1080], [1366, 768]]) {
      const page = await app.open({ user, docs: seed }, { viewport: { width, height } })
      await page.locator(more.at(-1)).first().waitFor()
      await page.locator('.cd-frc .cd-li-days').first().waitFor()
      for (const m of await measure(page, [...both, ...more])) {
        const at = `${m.s} at ${width}x${height}: ${JSON.stringify(m)}`
        assert.ok(!m.missing && m.percent >= 3, at)
        assert.ok(m.contrast >= 4.5, at)
        if (m.s === '.stream-hint') assert.ok(m.contrast >= 7, at)
      }
      await page.close()
    }
})

test('food and duty: a full week, on its longest day, is as large and high-contrast as the other screens', async (t) => {
  const app = await start()
  t.after(() => app.stop())
  const names = ['אלפא', 'בטא', 'גמא', 'דלתא', 'אפסילון', 'זטא', 'תטא']
  const week = names.map((n, i) => [`${20 + i}/12/2026`, n, names[(i + 2) % 7]])
  const sheet = {
    duty: ['תאריך,תורנים,בוצע,מחליפים', ...week.map(([d, a, b], i) => `${d},${a} + ${b},,${i % 3 ? '' : 'גמא'}`)].join('\n'),
    food: ['תאריך,יום,מזהה,שם פרטי,שם משפחה,שם פרטי,שם משפחה,הערה,מה מביאים', ...week.map(([d, a, b]) => `${d},,,${a},ראשון,${b},שני,,סלט ירקות גדול`)].join('\n'),
  }
  const link = (k) => `https://docs.google.com/spreadsheets/d/SYNTHETIC-${k}-0000000000/edit`
  const seed = docs()
  seed.settings.infoBoard = { birthdays: 'food', stream: 'duty' }
  seed.infoBoard = { a: { infoName: 'תורנים', sheetLink: link('duty') }, b: { infoName: 'food', sheetLink: link('food') } }
  const parts = ['.cd-title', '.cd-date', '.info-today .info-people', '.info-today .info-extra', '.info-row .info-day', '.info-row .info-people', '.info-row .info-extra']
  for (const [width, height] of [[1920, 1080], [1366, 768]]) {
    const page = await app.open({ user: MENTOR, docs: seed }, { viewport: { width, height } }, (r) =>
      r.fulfill({ status: 200, contentType: 'text/csv; charset=utf-8', headers: { 'access-control-allow-origin': '*' }, body: sheet[r.request().url().includes('duty') ? 'duty' : 'food'] }))
    await page.clock.setFixedTime(new Date('2026-12-20T08:00:00Z')) // Sunday
    await page.reload()
    await page.locator('.info-row').nth(11).waitFor()
    assert.ok(await page.locator('.info-frame .strips').evaluateAll(async (els) => {
      const images = els.flatMap((e) => [...e.querySelectorAll('img')])
      await Promise.all(images.map((e) => e.decode()))
      return els.length === 2 && images.length > 0 && els.every((e) => getComputedStyle(e).direction === 'ltr') // right-to-left, half of the rows would start off screen
    }), 'pattern images load and cover the panel')
    for (const m of await measure(page, ['food', 'duty'].flatMap((k) => parts.map((s) => `.info-${k} ${s}`)))) {
      const at = `${m.s} at ${width}x${height}: ${JSON.stringify(m)}`
      // Six more days have to fit under today, so those rows may be a little smaller.
      assert.ok(!m.missing && m.percent >= (m.s.includes('.info-row') ? 2.8 : 3), at)
      assert.ok(m.contrast >= 4.5, at)
    }
    await page.close()
  }
})
