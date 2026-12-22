// The real app with only the Firebase SDK swapped for in-memory fakes.
import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const at = (p: string) => fileURLToPath(new URL(p, import.meta.url))
export default defineConfig({
  root: at('../..'),
  plugins: [react()],
  resolve: {
    alias: Object.fromEntries(['app', 'auth', 'firestore', 'analytics'].map((m) => [`firebase/${m}`, at(`./fakes/${m}.ts`)])),
  },
})
