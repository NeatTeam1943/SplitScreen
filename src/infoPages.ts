// Which entries of the food and duty panels a wall display shows together, and in which order.

const PART_LINES = 4 // as much as can be read while a page is showing
const RUN = 3 // parts of one item in a row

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
 * In rounds: up to three parts of each long item per round, spread evenly, and an ordinary page between rounds. An item
 * with few parts starts over as often as needed to come up in every round. So nobody waits for the end of the longest
 * item to see the rest, and no item has more than three parts in a row, unless it is the only one there is.
 */
export function interleave(pages: Page[]): Page[] {
  const others = pages.filter((p) => !p.part)
  const long = new Map<number, Page[]>() // by item
  for (const p of pages) if (p.part) long.set(p.from, [...(long.get(p.from) ?? []), p])
  const rounds = Math.max(0, ...[...long.values()].map((parts) => Math.ceil(parts.length / RUN)))
  const run = (parts: Page[], round: number) => {
    const total = parts.length * Math.ceil(rounds / parts.length) // whole times over
    const start = (r: number) => Math.ceil((r * total) / rounds)
    return Array.from({ length: start(round + 1) - start(round) }, (_, i) => parts[(start(round) + i) % parts.length])
  }
  // The first round is in the order of the week.
  const out = pages.flatMap((p) => (!p.part ? [p] : long.get(p.from)![0] === p ? run(long.get(p.from)!, 0) : []))
  let turn = 0
  for (let round = 1; round < rounds; round++) {
    if (others.length && out.at(-1)?.part) out.push(others[turn++ % others.length])
    for (const parts of long.values()) out.push(...run(parts, round))
  }
  // The first page follows the last one.
  if (others.length && out[0].part && out.at(-1)?.part) out.push(others[turn % others.length])
  return out
}
