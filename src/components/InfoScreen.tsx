import { Fragment, useLayoutEffect, useRef } from 'react'
import { useNow } from '../data'
import { dayLong, dayName, thisWeek, todayInIsrael, type InfoError, type InfoKind } from '../infoBoard'
import { useInfoSheet } from '../infoSheet'
import NeatStrips from './NeatStrips'
import './CountdownScreen.css'
import './InfoScreen.css'

const ERRORS: Record<InfoError, string> = {
  db: 'לא ניתן לטעון את הגדרות לוח המידע',
  'no-doc': 'לא הוגדר גיליון לתוכן הזה',
  'many-docs': 'הוגדר יותר מגיליון אחד לתוכן הזה',
  'no-link': 'חסר קישור לגיליון',
  'bad-link': 'הקישור לגיליון אינו תקין',
  offline: 'אין חיבור ל-Google Sheets',
  denied: 'אין הרשאה לקרוא את הגיליון (כנראה שהשיתוף שלו מוגבל)',
  missing: 'הגיליון לא נמצא',
  unavailable: 'Google Sheets אינו זמין כרגע',
  malformed: 'התקבלה תשובה לא תקינה מהגיליון',
  layout: 'מבנה הגיליון השתנה',
}

const SCALES = Array.from({ length: 15 }, (_, i) => (100 - 5 * i) / 100) // 1 … 0.3
const SMALLEST = SCALES[SCALES.length - 1]
const PAGE_MS = 10_000

type Page = [from: number, to: number]
const only = (items: Element[], [from, to]: Page) => items.forEach((e, i) => e.classList.toggle('info-off', i < from || i >= to))

/**
 * Sizes today's card (--fit) and the rest of the week (--fit-rest) so that everything fits. Of the pairs that fit,
 * the one with the largest product wins, so neither is kept large at the other's expense; when equal, the larger today.
 * Text has a smallest readable size (--least in InfoScreen.css). What doesn't fit at that size is reached by
 * scrolling on a phone; on a wall display, where nobody can scroll, it is shown in turns, with today staying if it can.
 */
function useFit(content: string) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    const label = el?.parentElement?.querySelector('.info-page')
    if (!el || !label) return
    const entries = [...el.querySelectorAll('.info-entry')]
    const rows = [...el.querySelectorAll('.info-week > .info-row')]
    const all = (items: Element[]) => only(items, [0, items.length])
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

    /**
     * Divides the items, in order, into pages that fit. Null if one item alone doesn't, unless `anyway`: then it gets
     * a page of its own, so that at least the others are whole.
     */
    const pack = (items: Element[], fits = whole, anyway = false): Page[] | null => {
      if (!items.length) return anyway || fits() ? [[0, 0]] : null
      const pages: Page[] = []
      for (let from = 0; from < items.length; ) {
        let to = from + 1
        only(items, [from, to])
        if (fits()) {
          for (; to < items.length; to++) {
            only(items, [from, to + 1])
            if (!fits()) break
          }
        } else if (!anyway) return null
        pages.push([from, to])
        from = to
      }
      return pages
    }
    const singles = (items: Element[]): Page[] => (items.length ? items.map((_, i) => [i, i + 1]) : [[0, 0]])
    /** Fits beside each of these pages of the other side: any two may come up together. */
    const beside = (items: Element[], list: Page[]) => () => list.every((page) => (only(items, page), whole()))
    let pages: { today: Page[]; rest: Page[] } | null = null
    const paginate = () => {
      const today: Page[] = [[0, entries.length]]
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
    /** Today alone is too much: it takes turns too, at the current size. */
    const paginateBoth = (anyway = false) => {
      const today = pack(entries, beside(rows, singles(rows)), anyway)
      const rest = today && pack(rows, beside(entries, today), anyway)
      return rest && { today, rest }
    }

    let turn = 0
    const show = () => {
      const count = pages ? Math.max(pages.today.length, pages.rest.length) : 1
      turn %= count
      if (pages) {
        only(entries, pages.today[turn % pages.today.length])
        only(rows, pages.rest[turn % pages.rest.length])
      }
      label.textContent = count > 1 ? `${turn + 1}/${count}` : ''
      more()
    }

    let size = ''
    const fit = () => {
      size = `${el.clientWidth}x${el.clientHeight}`
      const at = el.scrollTop // trying small sizes would lose it
      el.classList.remove('info-tight', 'info-dense', 'info-turns')
      pages = null
      all(entries)
      all(rows)
      const scrolls = getComputedStyle(el).overflowY === 'auto'
      if (!search(whole)) {
        if (scrolls) {
          if (!search(wide)) {
            el.classList.add('info-tight') // break words anywhere
            search(wide)
          }
        } else {
          el.classList.add('info-turns')
          pages = paginate()
          if (!pages) {
            apply(SMALLEST, SMALLEST)
            pages = paginateBoth()
          }
          if (!pages) {
            // One entry alone is too large: below the smallest size, but no further than that entry needs.
            el.classList.add('info-dense')
            const alone = beside(rows, singles(rows))
            const size = SCALES.find((x) => (apply(x, x), singles(entries).every((page) => (only(entries, page), alone()))))
            pages = size ? paginateBoth() : null
          }
          if (!pages) {
            el.classList.add('info-tight') // break words anywhere
            pages = paginateBoth(true)
          }
        }
      }
      show()
      el.scrollTop = at
      more()
    }
    // Says that there is more below, until the end is reached; on a wall, that not everything could be shown.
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
      turn++
      show()
    }, PAGE_MS)
    const watch = new ResizeObserver(() => size !== `${el.clientWidth}x${el.clientHeight}` && fit())
    watch.observe(el)
    return () => {
      watch.disconnect()
      clearInterval(next)
      el.removeEventListener('scroll', more)
    }
  }, [content])
  return ref
}

const TEXT: Record<InfoKind, { icon: string; label: string; extra: string; noToday: string; noRest: string }> = {
  food: { icon: '🍽️', label: 'אוכל', extra: 'מביאים', noToday: 'לא נמצא רישום אוכל להיום', noRest: 'אין רישום אוכל נוסף השבוע' },
  duty: { icon: '🧹', label: 'תורנים', extra: 'מחליפים', noToday: 'לא נמצאו תורנים להיום', noRest: 'אין תורנים נוספים השבוע' },
}

/** Holds something long without spaces, e.g. an address: that may break anywhere, instead of making all text small. */
const unbroken = (s: string) => (s.split(/\s/).some((w) => w.length > 24) ? ' info-unbroken' : '')

/** A line may break between people, but a name stays together while there is room for it. */
const People = ({ names }: { names: string[] }) => (
  <span className="info-people">
    {names.map((name, i) => (
      <Fragment key={i}>
        {i > 0 && ' '}
        <span className={`info-person${unbroken(name)}`}>
          <bdi>{name}</bdi>
          {i < names.length - 1 && ' +'}
        </span>
      </Fragment>
    ))}
  </span>
)

/**
 * Replaces the birthdays or the stream quadrant. Mounted for approved people only, like those two.
 * Built from the countdown screens' parts (.cd-…), so that all quadrants look alike.
 */
function InfoScreen({ kind }: { kind: InfoKind }) {
  const { sheet, error } = useInfoSheet(kind)
  const day = todayInIsrael(useNow(15_000))
  const { today, rest } = thisWeek(sheet?.entries ?? [], day)
  const ref = useFit(JSON.stringify([day, today, rest, error, sheet?.skipped.length]))
  const text = TEXT[kind]
  return (
    <div className={`info-frame info-${kind}`} lang="he">
      <NeatStrips logo={`${kind}-pattern.svg`} />
      <div className="cd info" dir="rtl" role="region" aria-label={text.label} ref={ref}>
        <div className="cd-label">
          <span className="cd-icon">{text.icon}</span>
          {text.label}
        </div>
        <div className="cd-head" dir="rtl">
          <div className="cd-title">היום</div>
          <div className="cd-date">{dayLong(day)}</div>
        </div>
        <div className="info-today">
          {!sheet && <div className="info-empty">{error ? ERRORS[error] : 'טוען…'}</div>}
          {sheet && !today.length && <div className="info-empty">{text.noToday}</div>}
          {today.map((e, i) => (
            <div className="info-entry" key={i}>
              {e.people.length > 0 && <People names={e.people} />}
              {e.extra && <span className={`info-extra${unbroken(e.extra)}`}>{text.extra}: <bdi>{e.extra}</bdi></span>}
            </div>
          ))}
        </div>
        {sheet && (
          <div className="info-rest">
            {rest.length > 0 ? (
              <ul className="info-week" aria-label="המשך השבוע">
                {rest.map((e, i) => (
                  <li className="info-row" key={i}>
                    <span className="info-day">{dayName(e.day)}</span>
                    {e.people.length > 0 && <People names={e.people} />}
                    {/* Only a substitute needs saying again; a dish is clear by itself. */}
                    {e.extra && <span className={`info-extra${unbroken(e.extra)}`}>{kind === 'duty' && `${text.extra}: `}<bdi>{e.extra}</bdi></span>}
                  </li>
                ))}
              </ul>
            ) : (
              <div className="info-row info-none">{text.noRest}</div>
            )}
            {sheet.skipped.length > 0 && <div className="info-note">שורות בגיליון ללא תאריך תקין: {sheet.skipped.length}</div>}
            {error && <div className="info-note">העדכון האחרון נכשל, ייתכן שהמידע אינו עדכני</div>}
          </div>
        )}
      </div>
      <div className="info-page" aria-hidden="true" />
      <div className="info-more" dir="rtl" aria-hidden="true">עוד ▾</div>
    </div>
  )
}

export default InfoScreen
