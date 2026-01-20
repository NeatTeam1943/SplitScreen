import { useState, useEffect } from 'react'
import { collection, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase/config'
import { getUTCTime, formatUTCDate } from '../utils/timezone'
import './Screen3.css'

interface Birthday {
  id: string
  name: string
  date: string // Format: "MM-DD" or "YYYY-MM-DD"
}

function Screen3() {
  const [birthdays, setBirthdays] = useState<Birthday[]>([])
  const [nextBirthday, setNextBirthday] = useState<{ names: string[], date: Date } | null>(null)
  const [timeRemaining, setTimeRemaining] = useState<string>('Loading...')

  useEffect(() => {
    // Listen to Firebase for birthdays
    const birthdaysRef = collection(db, 'birthdays')
    const unsubscribe = onSnapshot(birthdaysRef, (snapshot) => {
      const loadedBirthdays = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      })) as Birthday[]
      // Sort birthdays by month and day
      loadedBirthdays.sort((a, b) => {
        const aParts = a.date.split('-')
        const bParts = b.date.split('-')
        const aMonth = aParts.length === 2 ? parseInt(aParts[0]) : parseInt(aParts[1])
        const aDay = aParts.length === 2 ? parseInt(aParts[1]) : parseInt(aParts[2])
        const bMonth = bParts.length === 2 ? parseInt(bParts[0]) : parseInt(bParts[1])
        const bDay = bParts.length === 2 ? parseInt(bParts[1]) : parseInt(bParts[2])
        
        if (aMonth !== bMonth) return aMonth - bMonth
        return aDay - bDay
      })
      setBirthdays(loadedBirthdays)
    })

    return () => unsubscribe()
  }, [])

  useEffect(() => {
    if (birthdays.length === 0) {
      setNextBirthday(null)
      setTimeRemaining('No birthdays found')
      return
    }

    // Get current time in UTC
    const now = getUTCTime()
    const currentYear = now.getFullYear()
    
    // Find next birthday
    let nextBday: { names: string[], date: Date } | null = null
    let minDiff = Infinity

    birthdays.forEach(birthday => {
      // Parse date (could be MM-DD or YYYY-MM-DD)
      const dateParts = birthday.date.split('-')
      let month: number, day: number
      
      if (dateParts.length === 2) {
        // MM-DD format
        month = parseInt(dateParts[0]) - 1
        day = parseInt(dateParts[1])
      } else {
        // YYYY-MM-DD format, ignore year
        month = parseInt(dateParts[1]) - 1
        day = parseInt(dateParts[2])
      }

      // Create birthday date at midnight Israel time
      let bdayDate = new Date(currentYear, month, day , 0, 0, 0)
      
      // If birthday already passed this year, try next year
      if (bdayDate < now) {
        bdayDate = new Date(currentYear + 1, month, day, 0, 0, 0)
      }

      const diff = bdayDate.getTime() - now.getTime()
      if (diff >= 0 && diff < minDiff) {
        minDiff = diff
        // Check if there are other birthdays on the same day
        const sameDayBirthdays = birthdays.filter(b => {
          const bParts = b.date.split('-')
          let bMonth: number, bDay: number
          if (bParts.length === 2) {
            bMonth = parseInt(bParts[0]) - 1
            bDay = parseInt(bParts[1])
          } else {
            bMonth = parseInt(bParts[1]) - 1
            bDay = parseInt(bParts[2])
          }
          return bMonth === month && bDay === day
        })
        nextBday = {
          names: sameDayBirthdays.map(b => b.name),
          date: bdayDate
        }
      }
    })

    setNextBirthday(nextBday)
  }, [birthdays])

  useEffect(() => {
    if (!nextBirthday) return

    const updateTimer = () => {
      // Get current time in UTC
      const now = getUTCTime()
      const diff = nextBirthday.date.getTime() - now.getTime()

      if (diff <= 0) {
        // Birthday has arrived, recalculate
        setTimeRemaining('Happy Birthday!')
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
  }, [nextBirthday])

  return (
    <div className="screen screen3">
      <div className="screen-content">
        <div className="birthday-header">
          <div className="birthday-icon">🎂</div>
          <h1 className="birthday-title">Birthdays</h1>
        </div>
        
        {nextBirthday ? (
          <>
            <div className="next-birthday">
              <div className="birthday-names">
                {nextBirthday.names.map((name, idx) => (
                  <span key={idx} className="name">{name}</span>
                ))}
              </div>
              <div className="birthday-date">
                {nextBirthday.date.toLocaleDateString('en-US', { 
                  month: 'long', 
                  day: 'numeric'
                })}
              </div>
            </div>
            <div className="timer-container">
              <div className="timer-label">Time Until Birthday</div>
              <div className="timer-display">{timeRemaining}</div>
            </div>
          </>
        ) : (
          <div className="no-birthdays">
            <p>{timeRemaining}</p>
          </div>
        )}
      </div>
    </div>
  )
}

export default Screen3
