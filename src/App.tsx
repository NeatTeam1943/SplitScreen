import Screen1 from './components/Screen1'
import Screen2 from './components/Screen2'
import Screen3 from './components/Screen3'
import Screen4 from './components/Screen4'
import LockedScreen from './components/LockedScreen'
import TopBar from './components/TopBar'
import { canSeeBirthdays, useSession } from './roles'
import './App.css'

// The timers are public. The other two screens are only mounted (and so only read
// their data) once we know the visitor is allowed to see them.
function App() {
  const { status, role, roleError } = useSession()
  const birthdaysReason =
    status === 'signed-out'
      ? 'Sign in with the button at the top. A mentor must also approve your account.'
      : roleError
        ? 'Your access could not be checked.'
        : role === 'none'
          ? "Waiting for a mentor's approval."
          : undefined
  return (
    <div className="app">
      <TopBar />
      <div className="split-screen">
        <div className="screen-wrapper top-left">
          <Screen1 />
        </div>
        <div className="screen-wrapper top-right">
          <Screen2 />
        </div>
        <div className="screen-wrapper bottom-left">
          {canSeeBirthdays(role) ? <Screen3 /> : <LockedScreen icon="🎂" title="Birthdays" reason={birthdaysReason} />}
        </div>
        <div className="screen-wrapper bottom-right">
          {status === 'signed-in' ? (
            <Screen4 />
          ) : (
            <LockedScreen
              icon="📺"
              title="Live stream"
              reason={status === 'signed-out' ? 'Sign in with the button at the top to watch.' : undefined}
            />
          )}
        </div>
      </div>
    </div>
  )
}

export default App
