import { upcomingEvents, useNow, useTimerEvents } from '../data'
import CountdownScreen from './CountdownScreen'

function Screen2() {
  const { rows, error, loading } = useTimerEvents()
  const items = upcomingEvents(rows, 'frc', useNow(60000))
  return (
    <CountdownScreen
      theme="frc"
      label="FRC · NeatTeam 1943"
      logo="neat-rivet.png"
      items={items}
      emptyText={error ?? (loading ? 'Loading…' : 'No upcoming FRC dates')}
    />
  )
}
export default Screen2
