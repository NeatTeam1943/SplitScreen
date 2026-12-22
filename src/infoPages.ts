// Which entries of the food and duty panels a wall display shows together, and in which order.

const PART_LINES = 4 // as much as can be read while a page is showing

/** Whole lines of one item that is too tall to be shown at once. */
export interface Part {
  top: number
  height: number
  name: string // e.g. "חלק 2/5"
}
/** The items from…to-1, or a part of the single item `from`. */
export interface Page {
  from: number
  to: number
  part?: Part
}

/** Groups lines into parts of at most `cap` px and PART_LINES, or of one line. */
export function partsOf(lines: [top: number, bottom: number][], cap: number): Part[] {
  const groups: { top: number; height: number; lines: number }[] = []
  for (const [top, bottom] of lines) {
    const last = groups.at(-1)
    if (last && last.lines < PART_LINES && bottom - last.top <= cap) {
      last.height = bottom - last.top
      last.lines++
    } else groups.push({ top, height: bottom - top, lines: 1 })
  }
  return groups.map(({ top, height }, i) => ({ top, height, name: groups.length > 1 ? `חלק ${i + 1}/${groups.length}` : '' }))
}

/** One page for each item alone; of an item in parts, its tallest. What fits beside these fits beside all pages. */
export const tallest = (pages: Page[]) => {
  const parts = new Map<number, Page>()
  for (const p of pages) if (p.part && p.part.height > (parts.get(p.from)?.part?.height ?? 0)) parts.set(p.from, p)
  return [...pages.filter((p) => !p.part), ...parts.values()]
}

/**
 * Three parts of a long item at a time, then those of the next one, with another page between them, so that nobody
 * waits for the end of a long item to see the rest. (Without other pages the longest item ends with its parts in a row.)
 */
export function interleave(pages: Page[]): Page[] {
  const others = pages.filter((p) => !p.part)
  const waiting = new Map<number, Page[]>() // by item
  for (const p of pages) if (p.part) waiting.set(p.from, [...(waiting.get(p.from) ?? []), p])
  const started = new Set<number>()
  const out = pages.flatMap((p) => {
    if (!p.part) return [p]
    if (started.has(p.from)) return []
    started.add(p.from)
    return waiting.get(p.from)!.splice(0, 3)
  })
  for (let turn = 0; [...waiting.values()].some((x) => x.length); )
    for (const parts of waiting.values()) {
      if (!parts.length) continue
      if (others.length && out.at(-1)?.part) out.push(others[turn++ % others.length])
      out.push(...parts.splice(0, 3))
    }
  // The first page follows the last one.
  if (others.length && out[0].part && out.at(-1)?.part) out.push(others[0])
  return out
}
