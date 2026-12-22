import { useLayoutEffect, useRef } from 'react'
import { useNow } from '../data'
import { dayLong, dayName, thisWeek, todayInIsrael, type Entry, type InfoError, type InfoKind } from '../infoBoard'
import { useInfoSheet } from '../infoSheet'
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

const Row = ({ e, kind }: { e: Entry; kind: InfoKind }) => (
  <>
    {e.people.length > 0 && <span className="info-people">{e.people.join(' + ')}</span>}
    {e.extra && (
      <span className="info-extra">
        {kind === 'food' ? 'מביאים' : 'מחליפים'}: {e.extra}
      </span>
    )}
  </>
)

/** Shrinks the text until everything fits: a cut-off name on a duty list is worse than a small one. */
function useFit(content: string) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const fit = () => {
      for (let scale = 100; scale >= 25; scale -= 5) {
        el.style.setProperty('--fit', String(scale / 100))
        if (el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth) break
      }
    }
    fit()
    const watch = new ResizeObserver(fit)
    watch.observe(el)
    return () => watch.disconnect()
  }, [content])
  return ref
}

/** Replaces the birthdays or the stream quadrant. Mounted for approved people only, like those two. */
function InfoScreen({ kind }: { kind: InfoKind }) {
  const { sheet, error } = useInfoSheet(kind)
  const day = todayInIsrael(useNow(15_000))
  const { today, rest } = thisWeek(sheet?.entries ?? [], day)
  const ref = useFit(JSON.stringify([day, today, rest, error, sheet?.skipped.length]))
  return (
    <div className={`info info-${kind}`} dir="rtl" lang="he" ref={ref}>
      <div className="info-label">{kind === 'food' ? '🍽️ אוכל' : '🧹 תורנים'}</div>
      <div className="info-date">{dayLong(day)}</div>
      {!sheet ? (
        <div className="info-empty">{error ? ERRORS[error] : 'טוען…'}</div>
      ) : (
        <>
          <div className="info-today">
            {today.length === 0 && <div className="info-empty">{kind === 'food' ? 'לא נמצא רישום אוכל להיום' : 'לא נמצאו תורנים להיום'}</div>}
            {today.map((e, i) => (
              <div className="info-entry" key={i}>
                <Row e={e} kind={kind} />
              </div>
            ))}
          </div>
          {kind === 'duty' && (
            <div className="info-rest">
              <div className="info-heading">{rest.length ? 'המשך השבוע' : 'אין תורנים נוספים השבוע'}</div>
              {rest.map((e, i) => (
                <div className="info-row" key={i}>
                  <span className="info-day">{dayName(e.day)}</span>
                  <Row e={e} kind={kind} />
                </div>
              ))}
            </div>
          )}
          {sheet.skipped.length > 0 && <div className="info-note">שורות בגיליון ללא תאריך תקין: {sheet.skipped.length}</div>}
          {error && <div className="info-note">העדכון האחרון נכשל, ייתכן שהמידע אינו עדכני</div>}
        </>
      )}
    </div>
  )
}

export default InfoScreen
