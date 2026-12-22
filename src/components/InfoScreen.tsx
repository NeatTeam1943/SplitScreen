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

/**
 * Sizes today's card (--fit) and the rest of the week (--fit-rest) so that everything fits:
 * a cut-off name on a duty list is worse than a small one. Of the pairs that fit, the one with the largest
 * product wins, so neither is kept large at the other's expense; when equal, the larger today.
 * On a phone (see InfoScreen.css) text has a smallest size, and what doesn't fit is reached by scrolling.
 */
function useFit(content: string) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const apply = (today: number, rest: number) => {
      el.style.setProperty('--fit', String(today))
      el.style.setProperty('--fit-rest', String(rest))
    }
    const wide = () => [el, ...el.querySelectorAll('.info-entry, .info-row')].every((e) => e.scrollWidth <= e.clientWidth)
    const whole = () => el.scrollHeight <= el.clientHeight && wide()
    const search = (fits: () => boolean) => {
      let best = [0, 0]
      for (const today of SCALES)
        for (const rest of SCALES) {
          if (today * rest <= best[0] * best[1]) break
          apply(today, rest)
          if (fits()) best = [today, rest]
        }
      if (best[0]) apply(best[0], best[1])
      return best[0] > 0
    }
    const fit = () => {
      const at = el.scrollTop // trying small sizes would lose it
      el.classList.remove('info-tight')
      const scrolls = getComputedStyle(el).overflowY === 'auto'
      if (!search(whole) && !(scrolls && search(wide))) {
        // Even the smallest is too wide or too high: break words anywhere.
        el.classList.add('info-tight')
        if (!search(whole) && scrolls) search(wide)
      }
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
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => {
      watch.disconnect()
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
      <div className="info-more" dir="rtl" aria-hidden="true">עוד ▾</div>
    </div>
  )
}

export default InfoScreen
