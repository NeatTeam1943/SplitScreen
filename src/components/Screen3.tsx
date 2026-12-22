import { birthdayHoldHours, upcomingBirthdays, useCollection, useNow, type Birthday, type Settings } from '../data'
import CountdownScreen from './CountdownScreen'

function Screen3() {
  const { rows, error, loading } = useCollection<Birthday>('birthdays')
  const settings = useCollection<Settings>('settings')
  const items = upcomingBirthdays(rows, useNow(60000), birthdayHoldHours(settings.rows))
  return (
    <CountdownScreen
      theme="birthday"
      icon="🎂"
      label="Birthdays"
      items={items}
      emptyText={error ?? (loading ? 'Loading…' : 'No birthdays yet')}
    />
  )
}
export default Screen3
