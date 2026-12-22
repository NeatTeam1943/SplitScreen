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
