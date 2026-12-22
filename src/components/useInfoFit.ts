import { useLayoutEffect, useRef } from 'react'
import { interleave, partsOf, tallest, type Page } from '../infoPages'

const SCALES = Array.from({ length: 15 }, (_, i) => (100 - 5 * i) / 100) // 1 … 0.3
const SMALLEST = SCALES[SCALES.length - 1]
const PAGE_MS = 10_000

/** Shows this page of the items and hides the others. */
const place = (items: HTMLElement[], { from, to, part }: Page) =>
  items.forEach((e, i) => {
    e.classList.toggle('info-off', i < from || i >= to)
    const cut = part && i === from
    e.classList.toggle('info-cut', !!cut)
    if (!cut) return
    e.style.setProperty('--skip', `${-part.top}px`)
    e.style.setProperty('--show', `${part.height}px`)
    e.dataset.part = part.name
  })

/**
 * Sizes today's card (--fit) and the rest of the week (--fit-rest) so that everything fits. Of the pairs that fit,
 * the one with the largest product wins, so neither is kept large at the other's expense; when equal, the larger today.
 * Text has a smallest readable size (--least in InfoScreen.css). What doesn't fit at that size is reached by
 * scrolling on a phone; on a wall display, where nobody can scroll, it is shown in turns, with today staying if it can.
 * An entry that is too long even alone is shown in parts, whole lines at a time.
 */
export function useInfoFit(content: string) {
  const ref = useRef<HTMLDivElement>(null)
  // The page of each side. Kept when the content or the size changes: a failing refresh must not start a long cycle over.
  const at = useRef({ today: 0, rest: 0 })
  useLayoutEffect(() => {
    const el = ref.current
    const label = el?.parentElement?.querySelector('.info-page')
    if (!el || !label) return
    const entries = [...el.querySelectorAll<HTMLElement>('.info-entry')]
    const rows = [...el.querySelectorAll<HTMLElement>('.info-week > .info-row')]
    const all = (items: HTMLElement[]) => place(items, { from: 0, to: items.length })
    const apply = (today: number, rest: number) => {
      el.style.setProperty('--fit', String(today))
      el.style.setProperty('--fit-rest', String(rest))
    }
    const wide = () => [el, ...entries, ...rows].every((e) => e.scrollWidth <= e.clientWidth)
    const whole = () => el.scrollHeight <= el.clientHeight && wide()
    const search = (fits: () => boolean) => {
      apply(SMALLEST, SMALLEST)
      if (!fits()) return false
      let best = [0, 0]
      for (const today of SCALES)
        for (const rest of SCALES) {
          if (today * rest <= best[0] * best[1]) break
          apply(today, rest)
          if (fits()) best = [today, rest]
        }
      apply(best[0], best[1])
      return true
    }

    /** Divides the items, in order, into pages that fit. Null if one item alone doesn't. */
    const pack = (items: HTMLElement[]): Page[] | null => {
      if (!items.length) return whole() ? [{ from: 0, to: 0 }] : null
      const pages: Page[] = []
      for (let from = 0; from < items.length; from = pages[pages.length - 1].to) {
        place(items, { from, to: from + 1 })
        if (!whole()) return null
        pages.push(extend(items, from, whole))
      }
      return pages
    }
    /** The longest page from here that fits; at least one item. */
    const extend = (items: HTMLElement[], from: number, fits: () => boolean, end = items.length): Page => {
      let to = from + 1
      for (; to < end; to++) {
        place(items, { from, to: to + 1 })
        if (!fits()) break
      }
      return { from, to }
    }
    let pages: { today: Page[]; rest: Page[] } | null = null
    const paginate = () => {
      const today: Page[] = [{ from: 0, to: entries.length }]
      // Fewest pages, then the largest today, then the largest rows.
      let best: { scale: number; rest: Page[] } | null = null
      for (const scale of SCALES) {
        apply(scale, SMALLEST)
        const rest = pack(rows)
        if (rest && (!best || rest.length < best.rest.length)) best = { scale, rest }
      }
      if (best) {
        for (const size of SCALES) {
          apply(best.scale, size)
          const rest = pack(rows)
          if (rest && rest.length <= best.rest.length) return { today, rest }
        }
      }
      return null
    }
    /** The height of each item alone, and the lines it has when shown in parts. */
    const measure = (items: HTMLElement[], others: HTMLElement[]) => {
      place(others, { from: 0, to: 0 })
      return items.map((e, i) => {
        place(items, { from: i, to: i + 1 })
        const height = e.scrollWidth <= e.clientWidth ? e.getBoundingClientRect().height : Infinity
        place(items, { from: i, to: i + 1, part: { top: 0, height: 1e6, name: '' } })
        const inner = e.querySelector('.info-part')!
        const start = inner.getBoundingClientRect().top
        const lines = [...inner.children].flatMap((block) => {
          const box = block.getBoundingClientRect()
          const count = Math.max(1, Math.round(box.height / parseFloat(getComputedStyle(block).lineHeight)))
          const line = box.height / count
          return Array.from({ length: count }, (_, k): [number, number] => [box.top - start + k * line, box.top - start + (k + 1) * line])
        })
        return { height, lines }
      })
    }
    /** Both sides take turns, and an item taller than a limit is shown in parts: the largest limit with which any two pages fit. */
    const paginateBoth = () => {
      apply(SMALLEST, SMALLEST)
      const none: Page[] = [{ from: 0, to: 0 }]
      const [e, r] = [measure(entries, rows), measure(rows, entries)]
      const split = (items: ReturnType<typeof measure>, cap: number) =>
        items.map(({ height, lines }, i): Page[] => (height <= cap ? [{ from: i, to: i + 1 }] : partsOf(lines, cap).map((part) => ({ from: i, to: i + 1, part }))))
      const beside = (items: HTMLElement[], list: Page[]) => () => list.every((page) => (place(items, page), whole()))
      // The tallest first: if something doesn't fit, that shows soonest.
      const alone = (items: typeof e, list: Page[][]) => {
        const height = (p: Page) => p.part?.height ?? items[p.from].height
        return list.length ? tallest(list.flat()).sort((a, b) => height(b) - height(a)) : none
      }
      const join = (items: HTMLElement[], list: Page[][], fits: () => boolean) => {
        if (!items.length) return none
        const pages: Page[] = []
        for (let from = 0; from < items.length; from = pages[pages.length - 1].to) {
          if (list[from][0].part) pages.push(...list[from])
          else {
            const end = list.findIndex((x, i) => i > from && x[0].part)
            pages.push(extend(items, from, fits, end < 0 ? undefined : end))
          }
        }
        return interleave(pages)
      }
      const caps = SCALES.map((x) => x * 0.8 * el.clientHeight).concat([0.2, 0.15, 0.1, 0.05, 0].map((x) => x * el.clientHeight))
      // If possible today stays, and only what comes later is shown in parts.
      const today: Page[] = [{ from: 0, to: entries.length }]
      for (const cap of caps.filter((x) => x >= 0.14 * el.clientHeight)) {
        const rest = split(r, cap)
        all(entries)
        if (beside(rows, alone(r, rest))()) return { today, rest: join(rows, rest, beside(entries, today)) }
      }
      for (const cap of caps) {
        const [now, rest] = [split(e, cap), split(r, cap)]
        // The last one is one line at a time. If even that doesn't fit there is no room for this at all; see more().
        if (cap && !alone(e, now).every((page) => (place(entries, page), beside(rows, alone(r, rest))()))) continue
        const pages = join(entries, now, beside(rows, alone(r, rest)))
        return { today: pages, rest: join(rows, rest, beside(entries, tallest(pages))) }
      }
      return null
    }

    // Each side goes round by itself (any two pages fit together), so the shorter one isn't cut off when the longer one
    // starts over. The page number is that of the longer one.
    const show = () => {
      label.textContent = ''
      if (pages) {
        const [today, rest] = [at.current.today % pages.today.length, at.current.rest % pages.rest.length]
        place(entries, pages.today[today])
        place(rows, pages.rest[rest])
        const [page, count] = pages.today.length > pages.rest.length ? [today, pages.today.length] : [rest, pages.rest.length]
        if (count > 1) label.textContent = `${page + 1}/${count}`
      }
      more()
    }

    // To the fraction of a pixel: even that can move a word to the next line.
    const measured = () => { const r = el.getBoundingClientRect(); return `${r.width}x${r.height}` }
    let size = ''
    const fit = () => {
      size = measured()
      const scrolled = el.scrollTop // trying small sizes would lose it
      el.classList.remove('info-tight', 'info-turns')
      pages = null
      all(entries)
      all(rows)
      const scrolls = getComputedStyle(el).overflowY === 'auto'
      let fits = search(whole)
      if (!fits && !search(wide)) {
        el.classList.add('info-tight') // break words anywhere
        fits = search(whole)
        if (!fits) search(wide)
      }
      if (!fits && !scrolls) {
        el.classList.add('info-turns')
        pages = paginate() ?? paginateBoth()
      }
      show()
      el.scrollTop = scrolled
      more()
    }
    // Says that there is more below, until the end is reached; on a wall, that there is
    // no room for even one line of everything (a window far smaller than a display).
    const more = () => {
      const left = el.scrollHeight - el.clientHeight
      el.parentElement?.classList.toggle('info-has-more', left - el.scrollTop > 4)
      if (left > 0 && getComputedStyle(el).overflowY === 'auto') el.tabIndex = 0
      else el.removeAttribute('tabindex')
    }
    el.addEventListener('scroll', more, { passive: true })
    fit()
    const next = window.setInterval(() => {
      if (!pages) return
      // Not shortened before the next turn, so that a size that lasts only a moment doesn't lose the place.
      at.current = { today: (at.current.today % pages.today.length) + 1, rest: (at.current.rest % pages.rest.length) + 1 }
      show()
    }, PAGE_MS)
    const watch = new ResizeObserver(() => size !== measured() && fit())
    watch.observe(el)
    return () => {
      watch.disconnect()
      clearInterval(next)
      el.removeEventListener('scroll', more)
    }
  }, [content])
  return ref
}
