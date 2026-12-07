import Screen1 from './components/Screen1'
import Screen2 from './components/Screen2'
import Screen3 from './components/Screen3'
import Screen4 from './components/Screen4'
import { SignOutButton } from './components/AuthGate'
import AdminPanel from './components/AdminPanel'
import { useRole, canSeeBirthdays, canManageUsers } from './roles'
import './App.css'

function App() {
  const role = useRole()
  return (
    <div className="app">
      {!canManageUsers(role) && <SignOutButton />}
      {canManageUsers(role) && <AdminPanel />}
      <div className="split-screen">
        <div className="screen-wrapper top-left">
          <Screen1 />
        </div>
        <div className="screen-wrapper top-right">
          <Screen2 />
        </div>
        <div className="screen-wrapper bottom-left">
          {canSeeBirthdays(role) ? (
            <Screen3 />
          ) : (
            <div className="screen locked-screen">
              🔒 Birthdays are hidden until a mentor gives you access
            </div>
          )}
        </div>
        <div className="screen-wrapper bottom-right">
          <Screen4 />
        </div>
      </div>
    </div>
  )
}

export default App
