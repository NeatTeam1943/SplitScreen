import { upcomingEvents, useCollection, useNow, type TimerEvent } from '../data'
import CountdownScreen from './CountdownScreen'

function Screen1() {
  const { rows, error, loading } = useCollection<TimerEvent>('events')
  const items = upcomingEvents(rows, 'ftc', useNow(60000))
  return (
    <CountdownScreen
      theme="ftc"
      label="FTC · Mechanic Makers 17056"
      logo="mechanic-logo.png"
      items={items}
      emptyText={error ?? (loading ? 'Loading…' : 'No upcoming FTC dates')}
    />
  )
}
export default Screen1
