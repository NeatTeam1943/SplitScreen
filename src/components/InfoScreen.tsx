import { Fragment } from 'react'
import { useNow } from '../data'
import { dayLong, dayName, thisWeek, todayInIsrael, type InfoError, type InfoKind } from '../infoBoard'
import { useInfoSheet } from '../infoSheet'
import NeatStrips from './NeatStrips'
import { useInfoFit } from './useInfoFit'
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
  const ref = useInfoFit(JSON.stringify([day, today, rest, error, sheet?.skipped.length]))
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
            <div className="info-entry" key={i} data-who={e.people[0]?.length <= 16 ? e.people[0] : undefined /* says whose part it is */}>
              <div className="info-part">
                {e.people.length > 0 && <People names={e.people} />}
                {e.extra && <span className={`info-extra${unbroken(e.extra)}`}>{text.extra}: <bdi>{e.extra}</bdi></span>}
              </div>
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
                    <div className="info-part">
                      {e.people.length > 0 && <People names={e.people} />}
                      {/* Only a substitute needs saying again; a dish is clear by itself. */}
                      {e.extra && <span className={`info-extra${unbroken(e.extra)}`}>{kind === 'duty' && `${text.extra}: `}<bdi>{e.extra}</bdi></span>}
                    </div>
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
