import { pad, splitDiff, useNow, type Upcoming } from '../data'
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

const fmtDate = (d: Date, showTime = false) => {
  const datePart = d.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  if (!showTime) return datePart
  const timePart = d.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  })
  return `${datePart} · ${timePart}`
}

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
          <div className="cd-head">
            <div className="cd-title" dir="auto">{next.title}</div>
            <div className="cd-date">{fmtDate(next.target, theme !== 'birthday')}</div>
          </div>
          {ended ? (
            <div className="cd-clock">
              <div className="cd-days">
                <span className="cd-days-num cd-ended">
                  {theme === 'birthday' ? 'Happy Birthday! 🎂' : 'Timer ended'}
                </span>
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
              {rest.slice(0, 3).map((r) => {
                const daysLeft = splitDiff(r.target.getTime() - now.getTime()).days
                return (
                  <li key={r.id}>
                    <span className="cd-li-title" dir="auto">{r.title}</span>
                    <span className="cd-li-when">
                      <span>{fmtDate(r.target)}</span>
                      <span className="cd-li-days">{daysLeft === 0 ? 'Today' : `${daysLeft}d`}</span>
                    </span>
                  </li>
                )
              })}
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