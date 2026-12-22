import { pad, splitDiff, useNow, type Upcoming } from '../data'
import { hebrewDate, hebrewDateShort } from '../dates'
import NeatStrips from './NeatStrips'
import './CountdownScreen.css'

interface Props {
  theme: 'frc' | 'ftc' | 'birthday'
  label: string // e.g. "FRC · NeatTeam 1943"
  icon?: string
  items: Upcoming[]
  emptyText: string
  logo?: string // background pattern image in /public
}

// Longer titles get a smaller size in wide quadrants so more of them fits.
const LONG_TITLE = 20
// A Hebrew title starts at the right, so its date should too.
const HEBREW_FIRST = /^[^A-Za-z\u0590-\u05ff]*[\u0590-\u05ff]/

function CountdownScreen({ theme, label, icon, items, emptyText, logo }: Props) {
  const now = useNow()
  // Drop entries that passed since the list was last computed.
  // Finished timers stay for ENDED_HOLD_MS, shown as "ended".
  const live = items.filter((i) => i.target.getTime() > now.getTime() - i.holdMs)
  const [next, ...rest] = live
  const ended = !!next && next.target.getTime() <= now.getTime()
  const t = next ? splitDiff(next.target.getTime() - now.getTime()) : null

  return (
    <div className={`cd cd-${theme}`}>
      {logo && <NeatStrips logo={logo} />}
      <div className="cd-label">
        {icon && <span className="cd-icon">{icon}</span>}
        {label}
      </div>
      {next && t ? (
        <>
          <div className="cd-head" dir={HEBREW_FIRST.test(next.title) ? 'rtl' : 'ltr'}>
            <div className={`cd-title${next.title.length > LONG_TITLE ? ' cd-title-long' : ''}`} dir="auto">{next.title}</div>
            <div className="cd-date" lang="he" dir="rtl">{hebrewDate(next.target)}</div>
          </div>
          {ended ? (
            <div className="cd-clock">
              <div className="cd-days">
                <span className="cd-days-num cd-ended">{theme === 'birthday' ? 'Happy Birthday! 🎂' : 'Timer ended'}</span>
              </div>
            </div>
          ) : (
            <div className="cd-clock">
              <div className="cd-days">
                <span className="cd-days-num">{t.days}</span>
                <span className="cd-days-unit">{t.days === 1 ? 'day' : 'days'}</span>
              </div>
              <div className="cd-hms">{pad(t.hours)}:{pad(t.minutes)}:{pad(t.seconds)}</div>
            </div>
          )}
          {rest.length > 0 && (
            <ul className="cd-list">
              {rest.slice(0, 3).map((r) => (
                <li key={r.id}>
                  <span className="cd-li-title" dir="auto">{r.title}</span>
                  <span className="cd-li-when">
                    <span className="cd-li-date" lang="he" dir="rtl">{hebrewDateShort(r.target)}</span>
                    <span className="cd-li-days">{splitDiff(r.target.getTime() - now.getTime()).days}d</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <div className="cd-empty">{emptyText}</div>
      )}
    </div>
  )
}

export default CountdownScreen
