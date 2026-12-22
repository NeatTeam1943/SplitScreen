import test from 'node:test'
import assert from 'node:assert/strict'
import { interleave, partsOf, tallest, type Page } from '../../src/infoPages.ts'

/** 'x' is an ordinary page, a number an item in that many parts. */
const make = (spec: ('x' | number)[]) =>
  spec.flatMap((s, from): Page[] => (s === 'x' ? [{ from, to: from + 1 }] : Array.from({ length: s }, (_, i) => ({ from, to: from + 1, part: { top: i, height: 1, name: `${i + 1}/${s}` } }))))
const show = (pages: Page[]) => pages.map((p) => (p.part ? `${'abcdef'[p.from]}${p.part.name.split('/')[0]}` : `x${p.from}`)).join(' ')

test('a long item gives way after three parts, also where the cycle starts over', () => {
  assert.equal(show(interleave(make([6, 'x']))), 'a1 a2 a3 x1 a4 a5 a6 x1')
  assert.equal(show(interleave(make(['x', 7, 'x']))), 'x0 b1 b2 b3 x2 b4 b5 b6 x0 b7')
  assert.equal(show(interleave(make([4, 4]))), 'a1 a2 a3 b1 b2 b3 a4 b4')
  assert.equal(show(interleave(make([5]))), 'a1 a2 a3 a4 a5')
  assert.equal(show(interleave(make(['x', 'x']))), 'x0 x1')
})

test('whatever the mix: every page and part, each part once and in order, never more than three in a row', () => {
  const kinds = ['x', 2, 3, 4, 7, 12] as const
  for (let n = 0; n < 4 * 6 ** 4; n++) {
    const spec = Array.from({ length: 1 + (n % 4) }, (_, i) => kinds[Math.floor(n / 4 / 6 ** i) % 6])
    const pages = make(spec)
    const out = interleave(pages)
    const at = `${spec.join()}: ${show(out)}`
    assert.deepEqual(new Set(out), new Set(pages), at)
    spec.forEach((s, from) => {
      if (s !== 'x') assert.deepEqual(out.filter((p) => p.from === from), pages.filter((p) => p.from === from), at)
    })
    if (!spec.includes('x')) continue
    let run = 0
    let before: Page | undefined
    for (const p of [...out, ...out]) {
      run = !p.part ? 0 : before?.part && before.from === p.from ? run + 1 : 1
      assert.ok(run <= 3, at)
      before = p
    }
  }
})

test('lines are grouped into parts without a gap: at most four, within the height, and at least one', () => {
  const lines = Array.from({ length: 11 }, (_, i): [number, number] => [i * 10 + (i > 3 ? 2 : 0), i * 10 + 10 + (i > 3 ? 2 : 0)])
  for (const cap of [0, 10, 25, 31, 1000]) {
    const parts = partsOf(lines, cap)
    const inside = parts.map((p) => lines.filter(([a, b]) => a >= p.top && b <= p.top + p.height))
    assert.deepEqual(inside.flat(), lines, `cap ${cap}`)
    assert.ok(inside.every((x) => x.length >= 1 && x.length <= 4))
    assert.ok(parts.every((p, i) => p.height <= Math.max(cap, 10) && p.name === `חלק ${i + 1}/${parts.length}`))
  }
  assert.equal(partsOf(lines.slice(0, 2), 1000)[0].name, '')
})

test('the tallest part stands for an item in parts', () => {
  const pages = make(['x', 3])
  pages[2].part!.height = 5
  assert.deepEqual(tallest(pages), [pages[0], pages[2]])
})
