// All names, links and dishes here are invented.
import test from 'node:test'
import assert from 'node:assert/strict'
import { csvUrl, dayLong, findLink, parseCsv, place, readPlacement, readSheet, sheetDay, thisWeek, todayInIsrael } from '../../src/infoBoard.ts'

const ID = 'SYNTHETIC-sheet-id-000000000'
const LINK = `https://docs.google.com/spreadsheets/d/${ID}/edit?gid=42#gid=42`

test('finds the one document by name and never guesses', () => {
  const duty = { id: 'a', infoName: ' תורנים ', sheetLink: LINK }
  const food = { id: 'b', infoName: 'Food', sheetLink: LINK }
  assert.deepEqual(findLink([duty, food], 'duty'), { link: LINK })
  assert.deepEqual(findLink([duty, food], 'food'), { link: LINK })
  assert.deepEqual(findLink([duty], 'food'), { error: 'no-doc' })
  assert.deepEqual(findLink([food, { ...food, id: 'c' }], 'food'), { error: 'many-docs' })
  assert.deepEqual(findLink([{ id: 'b', infoName: 'food', sheetLink: '  ' }], 'food'), { error: 'no-link' })
  assert.deepEqual(findLink([{ id: 'b', infoName: 7 }], 'food'), { error: 'no-doc' })
})

test('asks Google only for the columns in use, on the linked tab', () => {
  assert.equal(csvUrl(LINK, 'duty'), `https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&gid=42&range=A1:D`)
  assert.equal(csvUrl(`https://docs.google.com/spreadsheets/u/1/d/${ID}/edit`, 'food'), `https://docs.google.com/spreadsheets/d/${ID}/export?format=csv&range=A1:I`)
  for (const bad of ['', 'x', `http://docs.google.com/spreadsheets/d/${ID}/edit`, `https://docs.google.com.evil.example/spreadsheets/d/${ID}`, `https://docs.google.com/document/d/${ID}`, `https://docs.google.com/spreadsheets/d/e/2PACX-${ID}/pubhtml`])
    assert.equal(csvUrl(bad, 'food'), null, bad)
})

test('CSV: quotes, commas, line breaks in cells, CRLF; a cut-off file is refused', () => {
  assert.deepEqual(parseCsv('\ufeffa,"b, ""c""",\r\n"d\ne",f,g'), [['a', 'b, "c"', ''], ['d\ne', 'f', 'g']])
  assert.deepEqual(parseCsv('a\n\nb\n'), [['a'], [''], ['b']])
  assert.equal(parseCsv('a,"b'), null)
})

test('dates are DD/MM/YYYY and real', () => {
  assert.equal(sheetDay('05/03/2027'), '2027-03-05')
  assert.equal(sheetDay(' \u200f5/3/2027'), '2027-03-05')
  for (const bad of ['31/02/2027', '12/22/2026', '22/12/26', '22/12', '#REF!', '']) assert.equal(sheetDay(bad), '', bad)
})

const entries = (s: ReturnType<typeof readSheet>) => {
  assert.ok('entries' in s)
  return s.entries
}
const DUTY = ['תאריך', 'תורנים', 'בוצע', 'מחליפים']
test('duty: + joins names, substitutes kept apart, unreadable rows reported', () => {
  const s = readSheet([DUTY, ['20/12/2026', 'אלפא + בטא+גמא', 'TRUE', ''], ['21/12/2026', 'דלתא', '', 'אפסילון'], ['', '', '', ''], ['22/12/2026', '', 'FALSE', ''], ['soon', 'זטא', '', '']], 'duty')
  assert.deepEqual(s, {
    entries: [{ day: '2026-12-20', people: ['אלפא', 'בטא', 'גמא'], extra: '' }, { day: '2026-12-21', people: ['דלתא'], extra: 'אפסילון' }],
    skipped: [6],
    used: 'date A, תורנים B, מחליפים D',
  })
})

// Row 4 headers, two hidden columns (C and H), and a second table to the right of I.
const FOOD_HEAD = ['תאריך', 'יום', 'מזהה', 'שם פרטי', 'שם משפחה', 'שם פרטי', 'שם משפחה', 'הערה פנימית', 'מה מביאים']
const food = (...rows: string[][]) => [['כותרת'], [''], [''], [...FOOD_HEAD, '', 'שם', 'כמות'], ...rows]
test('food: starts at row 4, skips hidden columns and everything right of I', () => {
  const s = readSheet(food(['22/12/2026', 'שלישי', '17', 'אלפא', 'ראשון', 'בטא', 'שני', 'סוד', 'פיצה', '', 'זר', '9'], ['23/12/2026', 'רביעי', '18', 'גמא', '', '', '', '', ''], ['24/12/2026', 'חמישי', '', '', '', '', '', '', '', '', 'זר', '3']), 'food')
  assert.deepEqual(s, {
    entries: [{ day: '2026-12-22', people: ['אלפא ראשון', 'בטא שני'], extra: 'פיצה' }, { day: '2026-12-23', people: ['גמא'], extra: '' }],
    skipped: [],
    used: 'date A, names D+E and F+G, brings I',
  })
})

test('the layouts are not interchangeable, and unknown or empty tables are refused', () => {
  assert.deepEqual(readSheet([DUTY], 'food'), { headers: ['A תאריך', 'B תורנים', 'C בוצע', 'D מחליפים'] })
  assert.ok('headers' in readSheet(food(), 'duty'))
  assert.deepEqual(readSheet([], 'duty'), { headers: [] })
  assert.deepEqual(entries(readSheet([DUTY], 'duty')), [])
})

test('food: a hidden column can neither reach the wall nor push a person off it', () => {
  const head = (at: number, text: string) => FOOD_HEAD.map((h, i) => (i === at ? text : h))
  const read = (h: string[]) => readSheet([h, ['22/12/2026', 'שלישי', 'C-secret', 'אלפא', 'ראשון', 'בטא', 'שני', 'H-secret', 'פיצה']], 'food')
  const right = [{ day: '2026-12-22', people: ['אלפא ראשון', 'בטא שני'], extra: 'פיצה' }]
  for (const [at, text] of [[7, 'רגישויות אוכל'], [7, 'מספר הזמנה'], [7, 'מנהל'], [2, 'מי מביא'], [2, 'שם מלא'], [2, 'שם החג'], [7, '']] as [number, string][]) assert.deepEqual(entries(read(head(at, text))), right, text)
  // Two candidates, or one missing: refuse.
  for (const [at, text] of [[7, 'אוכל'], [2, 'שם'], [2, 'תאריך'], [5, ''], [6, ''], [8, ''], [4, 'שם מלא']] as [number, string][]) assert.ok('headers' in read(head(at, text)), `${at} ${text}`)
  assert.deepEqual(entries(read(['תאריך', 'יום', '', 'שם פרטי 1', 'שם משפחה 1', 'שם פרטי 2', 'שם משפחה 2', '', 'מה מביאים?'])), right)
})

test('duty: a renamed or doubled column is refused, not left out; repeated headers are not a problem row', () => {
  for (const h of [['תאריך', 'תורנים', 'בוצע', 'מחליף'], ['תאריך', 'תורנים', 'בוצע', ''], ['תאריך', 'תורנים', 'תורנים', 'מחליפים']]) assert.ok('headers' in readSheet([h], 'duty'), h.join())
  const s = readSheet([DUTY, DUTY, ['22/12/2026\u200b', 'אלפא\uff0bבטא', '', '']], 'duty')
  assert.ok('skipped' in s && !s.skipped.length)
  assert.deepEqual(entries(s)[0].people, ['אלפא', 'בטא'])
})

test('reads long sheets to the end', () => {
  const rows = Array.from({ length: 3000 }, () => ['01/01/2026', 'אלפא', '', ''])
  assert.equal(entries(readSheet([DUTY, ...rows, ['22/12/2026', 'בטא', '', '']], 'duty')).at(-1)!.day, '2026-12-22')
})

test('today is the Israeli day, in winter and summer time, whatever the device zone', () => {
  const old = process.env.TZ
  for (const tz of ['America/Los_Angeles', 'Asia/Tokyo', 'UTC']) {
    process.env.TZ = tz
    assert.equal(todayInIsrael(new Date('2026-12-22T21:59:59Z')), '2026-12-22')
    assert.equal(todayInIsrael(new Date('2026-12-22T22:00:00Z')), '2026-12-23')
    assert.equal(todayInIsrael(new Date('2026-07-01T21:00:00Z')), '2026-07-02')
    assert.equal(dayLong('2026-12-22'), 'יום שלישי, 22 בדצמבר')
  }
  if (old === undefined) delete process.env.TZ
  else process.env.TZ = old
})

test('the week runs to Saturday, across a year end, in date order', () => {
  const at = (day: string) => ({ day, people: [day], extra: '' })
  const days = ['2027-01-03', '2027-01-02', '2026-12-31', '2026-12-30', '2026-12-29', '2026-12-31'].map(at)
  const w = thisWeek(days, '2026-12-30') // Wednesday
  assert.deepEqual(w.today.map((e) => e.day), ['2026-12-30'])
  assert.deepEqual(w.rest.map((e) => e.day), ['2026-12-31', '2026-12-31', '2027-01-02'])
  assert.deepEqual(thisWeek(days, '2027-01-02').rest, []) // Saturday
})

test('placement: one place per content, one content per place, junk ignored', () => {
  const none = readPlacement(undefined)
  assert.deepEqual(readPlacement({ birthdays: 'x', stream: 'duty' }), { birthdays: null, stream: 'duty' })
  const a = place(none, 'food', 'birthdays')
  assert.deepEqual(a, { birthdays: 'food', stream: null })
  assert.deepEqual(place(a, 'food', 'stream'), { birthdays: null, stream: 'food' })
  assert.deepEqual(place(a, 'duty', 'stream'), { birthdays: 'food', stream: 'duty' })
  assert.deepEqual(place(a, 'duty', 'birthdays'), { birthdays: 'duty', stream: null })
  assert.deepEqual(place(a, 'food', null), none)
})
