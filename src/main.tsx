import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import AuthGate from './components/AuthGate.tsx'

// Installing is offered in the browser's address bar only: no button here, and no banner over the display.
window.addEventListener('beforeinstallprompt', (e) => e.preventDefault())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthGate>
      <App />
    </AuthGate>
  </StrictMode>,
)
