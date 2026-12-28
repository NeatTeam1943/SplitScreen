// Runs the actual text of firestore.rules through a tiny evaluator for the subset it uses.
// This catches policy mistakes in the file, but it is NOT Firebase's own engine: it can't
// prove that Firebase compiles the file or treats every edge case the same way.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8').replace(/\/\/.*$/gm, '')

const toJs = (e: string) =>
  e
    .replace(/\/databases\/\$\(database\)\/documents\/\w+\/\$\(([\w.]+)\)/g, (p, id) => `\`${p.split('/documents/')[1].split('/')[0]}/\${${id}}\``)
    .replace(/([\w.()]+) in (\[[^\]]*\])/g, '$2.includes($1)')
    .replace(/([^=!<>])==([^=])/g, '$1===$2')
const functions = [...src.matchAll(/function (\w+)\(\)\s*\{\s*return ([^;]+);\s*\}/g)].map(([, n, e]) => `const ${n} = () => (${toJs(e)});`).join('\n')
const blocks = [...src.matchAll(/match \/(\w+)\/\{(\w+)\} \{([^{}]*)\}/g)].map(([, col, param, body]) => ({
  col,
  param,
  allows: [...body.matchAll(/allow ([\w, ]+):\s*if ([^;]+);/g)].map(([, ops, e]) => ({ ops: ops.split(',').map((o) => o.trim()), js: toJs(e) })),
}))

type Data = Record<string, unknown>
const db: Record<string, Data> = {
  'users/mentor': { role: 'mentor' },
  'users/member': { role: 'teammember' },
  'users/nobody': { role: 'none', email: 'n@example.com' },
  'events/x': { board: 'frc', title: 'T', date: 'D' },
  'birthdays/x': { name: 'N', date: '01-01' },
  'settings/x': { holdHours: 2 },
  'stream/x': { link: '' },
  'timers/x': {},
  'infoBoard/x': { infoName: 'food', sheetLink: '' },
}
const withDiff = (d: Data) => {
  const diff = (o: Data) => ({
    affectedKeys: () => {
      const keys = [...new Set([...Object.keys(d), ...Object.keys(o)])].filter((k) => d[k] !== o[k])
      return { hasOnly: (a: string[]) => keys.every((k) => a.includes(k)) }
    },
  })
  return Object.defineProperty({ ...d }, 'diff', { value: diff })
}
type Who = string | null | { uid: string; email?: string; verified?: boolean }
type Op = 'get' | 'list' | 'create' | 'update' | 'delete'
const covers: Record<string, Op[]> = { read: ['get', 'list'], write: ['create', 'update', 'delete'] }

function can(who: Who, op: Op, path: string, data: Data = {}) {
  const [col, id] = path.split('/')
  const u = typeof who === 'string' ? { uid: who } : who
  const request = {
    auth: u && { uid: u.uid, token: { email: u.email ?? `${u.uid}@example.com`, email_verified: u.verified ?? true } },
    resource: { data: withDiff(data) },
  }
  const resource = { data: db[path] ?? {} }
  return blocks
    .filter((b) => b.col === col)
    .some((b) =>
      b.allows.some(({ ops, js }) => {
        if (!ops.some((o) => o === op || covers[o]?.includes(op))) return false
        try {
          const get = (p: string) => ({ data: db[p] })
          return new Function('request', 'resource', 'exists', 'get', b.param, `${functions}\nreturn (${js})`)(request, resource, (p: string) => p in db, get, id) === true
        } catch {
          return false // an error in a rule denies
        }
      }),
    )
}

test('the evaluator understood every rule in the file', () => {
  assert.deepEqual(blocks.map((b) => b.col).sort(), ['birthdays', 'events', 'infoBoard', 'settings', 'stream', 'timers', 'users'])
  assert.equal(blocks.flatMap((b) => b.allows).length, src.match(/\ballow\b/g)!.length)
  assert.equal(src.match(/\bmatch\b/g)!.length, blocks.length + 1) // + the /databases wrapper: no hidden catch-all
  assert.doesNotMatch(src, /=\*\*/)
})

const READERS: Record<string, Who[]> = {
  events: [null, 'nobody', 'member', 'mentor'],
  stream: ['member', 'mentor'],
  timers: ['nobody', 'member', 'mentor'],
  birthdays: ['member', 'mentor'],
  settings: ['member', 'mentor'],
  infoBoard: ['member', 'mentor'],
}
const WRITES: Record<string, Op[]> = { timers: [], infoBoard: ['create', 'update'] } // the others: everything
for (const [col, readers] of Object.entries(READERS))
  test(`${col}: readable by exactly ${readers.map((r) => r ?? 'the public').join(', ')}; mentors may ${(WRITES[col] ?? ['write']).join(' and ') || 'not write'}`, () => {
    for (const who of [null, 'nobody', 'member', 'mentor']) {
      for (const op of ['get', 'list'] as const) assert.equal(can(who, op, `${col}/x`), readers.includes(who), `${who} ${op}`)
      for (const op of ['create', 'update', 'delete'] as const)
        assert.equal(can(who, op, `${col}/x`, { a: 1 }), who === 'mentor' && (WRITES[col]?.includes(op) ?? true), `${who} ${op}`)
    }
  })

test('an unverified email counts as signed out', () => {
  const who = { uid: 'mentor', verified: false }
  assert.equal(can(who, 'get', 'birthdays/x'), false)
  assert.equal(can(who, 'get', 'stream/x'), false)
  assert.equal(can(who, 'update', 'events/x', { title: 'z' }), false)
})

test('users: own document only, and nobody can promote themselves', () => {
  assert.equal(can(null, 'get', 'users/nobody'), false)
  assert.equal(can(null, 'list', 'users/nobody'), false)
  assert.equal(can('nobody', 'get', 'users/nobody'), true)
  assert.equal(can('nobody', 'get', 'users/mentor'), false)
  assert.equal(can('mentor', 'get', 'users/nobody'), true)
  assert.equal(can('new', 'create', 'users/new', { role: 'none' }), true)
  assert.equal(can('new', 'create', 'users/new', { role: 'mentor' }), false)
  assert.equal(can('new', 'create', 'users/other', { role: 'none' }), false)
  const promoted = { ...db['users/nobody'], role: 'mentor' }
  assert.equal(can('nobody', 'update', 'users/nobody', promoted), false)
  assert.equal(can('member', 'update', 'users/nobody', promoted), false)
  assert.equal(can('mentor', 'update', 'users/nobody', promoted), true)
  assert.equal(can('mentor', 'update', 'users/nobody', { ...promoted, email: 'x' }), false)
})
