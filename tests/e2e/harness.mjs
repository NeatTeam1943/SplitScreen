// Starts the app on a random port and opens pages with seeded fake Firebase data.
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'

// Playwright is expected on the machine (NODE_PATH or a local install); it is not a project dependency.
const { chromium } = createRequire(import.meta.url)('playwright')

export const MENTOR = { uid: 'm1', email: 'mentor@example.com', displayName: 'Mentor One' }
export const MEMBER = { uid: 't1', email: 'member@example.com', displayName: 'Team Member' }
export const NOBODY = { uid: 'n1', email: 'nobody@example.com', displayName: 'New Person' }
export const inDays = (n) => new Date(Date.now() + n * 864e5).toISOString()

export const docs = () => ({
  users: {
    m1: { email: MENTOR.email, name: MENTOR.displayName, role: 'mentor' },
    t1: { email: MEMBER.email, name: MEMBER.displayName, role: 'teammember' },
    n1: { email: NOBODY.email, name: NOBODY.displayName, role: 'none' },
  },
  events: {
    e1: { board: 'frc', title: 'FRC Alpha', date: inDays(10) },
    e2: { board: 'frc', title: 'FRC Beta', date: inDays(20) },
    e3: { board: 'frc', title: 'FRC Gamma', date: inDays(30) },
    e4: { board: 'ftc', title: 'FTC Alpha', date: inDays(12) },
  },
  birthdays: { b1: { name: 'Secret Dana', date: '03-15' }, b2: { name: 'Secret Omer', date: '07-01' } },
  settings: { birthdays: { holdHours: 24 } },
  stream: { link: { link: 'https://www.youtube.com/watch?v=abcdefghijk' } },
})

export async function start() {
  const server = await createServer({ configFile: fileURLToPath(new URL('./vite.config.ts', import.meta.url)), server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' })
  await server.listen()
  const url = `http://127.0.0.1:${server.httpServer.address().port}/`
  const browser = await chromium.launch()
  return {
    url,
    browser,
    /** seed: see Seed in fakes/state.ts. Requests off this machine are aborted. */
    async open(seed = {}, contextOptions = { viewport: { width: 1280, height: 720 } }, sheet) {
      const ctx = await browser.newContext(contextOptions)
      await ctx.route((u) => u.hostname !== '127.0.0.1', (r) => r.abort())
      // sheet: route handler standing in for Google Sheets
      if (sheet) await ctx.route('https://docs.google.com/**', sheet)
      await ctx.addInitScript((s) => { window.__seed = s }, { docs: docs(), ...seed })
      const page = await ctx.newPage()
      page.errors = []
      page.on('pageerror', (e) => page.errors.push(e.message))
      await page.goto(url)
      return page
    },
    async stop() {
      await browser.close()
      await server.close()
    },
  }
}
