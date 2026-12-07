import Screen1 from './components/Screen1'
import Screen2 from './components/Screen2'
import Screen3 from './components/Screen3'
import Screen4 from './components/Screen4'
import { SignOutButton } from './components/AuthGate'
import './App.css'

function App() {
  return (
    <div className="app">
      <SignOutButton />
      <div className="split-screen">
        <div className="screen-wrapper top-left">
          <Screen1 />
        </div>
        <div className="screen-wrapper top-right">
          <Screen2 />
        </div>
        <div className="screen-wrapper bottom-left">
          <Screen3 />
        </div>
        <div className="screen-wrapper bottom-right">
          <Screen4 />
        </div>
      </div>
    </div>
  )
}

export default App
