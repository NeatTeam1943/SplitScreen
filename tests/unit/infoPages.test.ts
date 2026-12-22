import test from 'node:test'
import assert from 'node:assert/strict'
import { interleave, partsOf, tallest, type Page } from '../../src/infoPages.ts'

/** 'x' is an ordinary page, a number an item in that many parts. */
const make = (spec: ('x' | number)[]) =>
  spec.flatMap((s, from): Page[] => (s === 'x' ? [{ from, to: from + 1 }] : Array.from({ length: s }, (_, i) => ({ from, to: from + 1, part: { top: i, height: 1, name: `${i + 1}/${s}` } }))))
const show = (pages: Page[]) => pages.map((p) => (p.part ? `${'abcdef'[p.from]}${p.part.name.split('/')[0]}` : `x${p.from}`)).join(' ')

test('a long item gives way after three parts, also where the cycle starts over', () => {
  assert.equal(show(interleave(make([6, 'x']))), 'a1 a2 a3 x1 a4 a5 a6 x1')
  assert.equal(show(interleave(make(['x', 7, 'x']))), 'x0 b1 b2 b3 x2 b4 b5 x0 b6 b7')
  assert.equal(show(interleave(make([4, 4]))), 'a1 a2 b1 b2 a3 a4 b3 b4')
  assert.equal(show(interleave(make([5]))), 'a1 a2 a3 a4 a5')
  assert.equal(show(interleave(make(['x', 'x']))), 'x0 x1')
})

test('a much longer item does not take over: the shorter one comes up between its parts, whole times over', () => {
  assert.equal(show(interleave(make([12, 4]))), 'a1 a2 a3 b1 a4 a5 a6 b2 a7 a8 a9 b3 a10 a11 a12 b4')
  assert.equal(show(interleave(make([2, 12]))), 'a1 b1 b2 b3 a2 b4 b5 b6 a1 b7 b8 b9 a2 b10 b11 b12')
  assert.equal(show(interleave(make([10, 3]))), 'a1 a2 a3 b1 b2 a4 a5 b3 a6 a7 a8 b1 b2 a9 a10 b3')
  assert.equal(show(interleave(make([7, 2, 'x']))), 'a1 a2 a3 b1 b2 x2 a4 a5 b1 x2 a6 a7 b2 x2')
})

test('whatever the mix: every page and part, in order, each item in every round, never more than three in a row', () => {
  const kinds = ['x', 2, 3, 4, 7, 12, 38] as const
  for (let n = 0; n < 4 * 7 ** 4; n++) {
    const spec = Array.from({ length: 1 + (n % 4) }, (_, i) => kinds[Math.floor(n / 4 / 7 ** i) % 7])
    const pages = make(spec)
    const out = interleave(pages)
    const at = `${spec.join()}: ${show(out)}`
    assert.deepEqual(new Set(out), new Set(pages), at)
    const long = spec.filter((s) => s !== 'x').length
    const rounds = Math.max(...spec.map((s) => (s === 'x' ? 1 : Math.ceil(s / 3))))
    spec.forEach((s, from) => {
      const mine = out.filter((p) => p.from === from)
      if (s === 'x') return
      // Whole times over, so it also goes on in order where the cycle starts over; the longest ones only once.
      const parts = pages.filter((p) => p.from === from)
      const times = Math.ceil(rounds / s)
      assert.deepEqual(mine, Array.from({ length: times }, () => parts).flat(), at)
      // Back after one part of the round's others: at most three of each, an ordinary page, and the first round's ordinary ones.
      const twice = [...out, ...out]
      let away = 0
      let most = 0
      for (const p of twice) { away = p.from === from ? 0 : away + 1; most = Math.max(most, away) }
      assert.ok(most <= 3 * (long - 1) + 1 + spec.length - long, `${most} away, ${at}`)
    })
    if (spec.length === 1) continue
    let run = 0
    let before: Page | undefined
    for (const p of [...out, ...out]) {
      run = before === p ? 99 : !p.part ? 0 : before?.part && before.from === p.from ? run + 1 : 1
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
