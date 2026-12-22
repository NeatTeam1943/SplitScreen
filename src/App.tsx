import Screen1 from './components/Screen1'
import Screen2 from './components/Screen2'
import Screen3 from './components/Screen3'
import Screen4 from './components/Screen4'
import LockedScreen from './components/LockedScreen'
import Quadrant from './components/Quadrant'
import TopBar from './components/TopBar'
import { isApproved, useSession } from './roles'
import './App.css'

// The timers are public. The other two screens are only mounted (and so only read
// their data) once we know the visitor is allowed to see them.
function App() {
  const { status, role, roleError } = useSession()
  const lockedReason =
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
          {isApproved(role) ? <Quadrant at="birthdays"><Screen3 /></Quadrant> : <LockedScreen icon="🎂" title="Birthdays" reason={lockedReason} />}
        </div>
        <div className="screen-wrapper bottom-right">
          {isApproved(role) ? <Quadrant at="stream"><Screen4 /></Quadrant> : <LockedScreen icon="📺" title="Live stream" reason={lockedReason} />}
        </div>
      </div>
    </div>
  )
}

export default App
