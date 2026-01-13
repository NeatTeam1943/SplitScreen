import { useState, useEffect } from 'react'
import { doc, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import { getUTCTime, parseDateAsUTC } from '../utils/timezone'
import './Screen1.css'

interface TimerData {
  endDate: string // ISO date string
}

function Screen1() {
  const [timeRemaining, setTimeRemaining] = useState<string>('Loading...')
  const [endDate, setEndDate] = useState<Date | null>(null)

  useEffect(() => {
    // Listen to Firebase for timer end date
    const timerRef = doc(db, 'timers', 'screen1')
    const unsubscribe = onSnapshot(
      timerRef,
      (docSnapshot) => {
        if (docSnapshot.exists()) {
          const data = docSnapshot.data() as TimerData
          if (data.endDate) {
            // Parse the end date as UTC
            const end = parseDateAsUTC(data.endDate)
            if (!isNaN(end.getTime())) {
              setEndDate(end)
            } else {
              console.error('Invalid date format:', data.endDate)
              setTimeRemaining('Invalid date')
            }
          } else {
            console.warn('No endDate field in document')
            setTimeRemaining('No end date set')
          }
        } else {
          console.warn('Document timers/screen1 does not exist')
          setTimeRemaining('No timer data')
        }
      },
      (error) => {
        console.error('Firestore error loading timer:', error)
        console.error('Error code:', error.code)
        console.error('Error message:', error.message)
        if (error.code === 'permission-denied') {
          setTimeRemaining('Permission denied - check Firestore rules')
        } else {
          setTimeRemaining('Error loading timer')
        }
      }
    )

    return () => unsubscribe()
  }, [])

  useEffect(() => {
    if (!endDate) return

    const updateTimer = () => {
      // Get current time in UTC
      const now = getUTCTime()
      const diff = endDate.getTime() - now.getTime()

      if (diff <= 0) {
        setTimeRemaining('Time\'s Up!')
        return
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24))
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60))
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60))
      const seconds = Math.floor((diff % (1000 * 60)) / 1000)

      setTimeRemaining(
        `${days}d ${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
      )
    }

    updateTimer()
    const interval = setInterval(updateTimer, 1000)

    return () => clearInterval(interval)
  }, [endDate])

  return (
    <div className="screen screen1">
      <div className="screen-content">
        <div className="team-header">
          <h1 className="team-name">Mechanic Makers</h1>
          <h2 className="team-number">17056</h2>
          <p className="team-type">FTC Team</p>
        </div>
        <div className="timer-container">
          <div className="timer-label">Time Remaining</div>
          <div className="timer-display">{timeRemaining}</div>
        </div>
      </div>
    </div>
  )
}

export default Screen1
