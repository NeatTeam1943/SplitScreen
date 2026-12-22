import test from 'node:test'
import assert from 'node:assert/strict'
import { planImport, serialToWall, type Cell, type ImportRow } from '../../src/importDates.ts'

const now = new Date(2026, 11, 22)
const at = (serial: number, date1904 = false): Cell => ({ serial, date1904 })
const plan = (rows: Cell[][], tab: ImportRow['tab'] = 'frc', existing: ImportRow[] = []) =>
  planImport(rows.map((cells, i) => ({ row: i + 1, cells })), tab, existing, now)
const one = (date: Cell, tab: ImportRow['tab'] = 'frc', time?: Cell) => {
  const p = plan([['name', 'date', 'time'], ['X', date, time]], tab)
  return p.rows[0]?.date ?? p.errors[0].message
}

test('serials: 1900 leap-year quirk, 1904 calendar, rounding', () => {
  assert.deepEqual(serialToWall(1, false), { y: 1900, mo: 1, d: 1 })
  assert.deepEqual(serialToWall(59, false), { y: 1900, mo: 2, d: 28 })
  assert.equal(serialToWall(60, false), null)
  assert.deepEqual(serialToWall(61, false), { y: 1900, mo: 3, d: 1 })
  assert.deepEqual(serialToWall(47972, false), { y: 2031, mo: 5, d: 4 })
  assert.deepEqual(serialToWall(47972 - 1462, true), { y: 2031, mo: 5, d: 4 })
  assert.deepEqual(serialToWall(47972.9993055556, false)?.time, [23, 59])
  assert.deepEqual(serialToWall(47972.99999, false), { y: 2031, mo: 5, d: 4, time: [23, 59] })
})
test('times are wall-clock in every time zone, summer and winter', () => {
  const old = process.env.TZ
  for (const tz of ['Asia/Jerusalem', 'America/New_York', 'UTC', 'Pacific/Auckland']) {
    process.env.TZ = tz
    for (const day of [47972, 47972 - 120]) assert.match(one(at(day + 0.75)), /^\d\d\/\d\d\/2031 18:00$/, tz)
    assert.equal(one(at(47972)), '04/05/2031 00:00', tz)
    assert.equal(one('2031-05-04T18:30:00'), '04/05/2031 18:30', tz)
    assert.equal(one(at(39995), 'birthdays'), '01/07', tz)
  }
  process.env.TZ = 'Asia/Jerusalem'
  assert.match(one('26/03/2027 02:30'), /clock change/)
  if (old === undefined) delete process.env.TZ
  else process.env.TZ = old
})
test('text dates and the time column', () => {
  assert.equal(one('4/5/2031'), '04/05/2031 00:00')
  assert.equal(one('4-5-2031 9:05'), '04/05/2031 09:05')
  assert.equal(one('4.5.2031', 'frc', '17:45'), '04/05/2031 17:45')
  assert.equal(one(at(47972), 'frc', at(0.739583333333333)), '04/05/2031 17:45')
  assert.equal(one('4.5.2031 10:00', 'frc', '17:45').includes('different times'), true)
  for (const [bad, why] of [['4/5/31', '4 digits'], ['4/5', 'year'], ['31/2/2031', 'not real'], ['5/14/2031', 'not real'], ['soon', "can't read"], ['4/5.2031', "can't read"], [47972, 'plain number'], [{ error: 'an Excel error (#REF!)' }, '#REF!']] as [Cell, string][])
    assert.match(one(bad), new RegExp(why), String(bad))
})
test('birthdays accept a day, any year or a serial', () => {
  assert.equal(one('29/2', 'birthdays'), '29/02')
  assert.equal(one('1/7/2009', 'birthdays'), '01/07')
  assert.equal(one('2009-07-01', 'birthdays'), '01/07')
  assert.match(one('29/2/2009', 'birthdays'), /not a real day/)
})
test('headers: any order, case, niqqud, notes; types never guessed', () => {
  const p = plan([
    ['My title'],
    [' TYPE ', 'Date (DD/MM/YYYY)', 'שֵׁם:'],
    ['frc', '1/2/2031', 'a'],
    ['תחרות FTC', '1/2/2031', 'b'],
    ['Competition', '1/2/2031', 'c'],
    ['יום-הולדת', '1/2', 'd'],
    ['', '1/2/2031', 'e'],
    ['party', '1/2/2031', 'f'],
  ])
  assert.deepEqual(p.rows.map((r) => r.title + r.tab), ['afrc', 'bftc', 'cfrc', 'dbirthdays', 'efrc'])
  assert.deepEqual(p.errors.map((e) => e.row), [8])
  assert.match(plan([['name', 'date', 'type'], ['x', '1/2/2031', 'תחרות']], 'birthdays').errors[0].message, /FRC or FTC/)
  assert.match(plan([['שם', 'יום הולדת'], ['x', '1/2/2009']]).errors[0].message, /Birthdays tab/)
  assert.equal(plan([['שם', 'יום הולדת'], ['x', '1/2/2009']], 'birthdays').rows[0].date, '01/02')
  assert.throws(() => plan([['a', 'b'], ['x', 'y']]), /No header row/)
  assert.throws(() => plan([]), /No header row/)
  assert.throws(() => plan([['name', 'title', 'date']]), /Two columns/)
})
test('duplicates, missing time, past events and the row limit', () => {
  const have: ImportRow[] = [{ tab: 'frc', title: 'Cup', date: '01/02/2031 00:00', hold: '2' }]
  const p = plan([['name', 'date', 'hold'], ['Cup', '1/2/2031'], ['Cup', '1/2/2031', 5], ['New', '1/2/2031 10:00'], ['new', '1/2/2031 10:00'], ['New ', '1/2/2031 10:00'], ['Old', '1/2/2020']], 'frc', have)
  assert.deepEqual(p.rows.map((r) => r.title), ['New', 'new', 'Old'])
  assert.deepEqual([p.duplicates, p.noTime, p.past], [2, 1, 1])
  assert.match(p.errors[0].message, /different hold/)
  const rows = Array.from({ length: 1001 }, (_, i) => [`n${i}`, '1/2/2031'])
  assert.throws(() => plan([['name', 'date'], ...rows]), /limit is 1000/)
  assert.equal(plan([['name', 'date'], ...rows.slice(1)]).rows.length, 1000)
})
test('columns that are not used are reported; common longer headers are understood', () => {
  const p = plan([['שם', 'סוג אירוע', 'תאריך', 'שעת התחלה', 'מיקום'], ['Cup', 'FTC', '05/03/2031', '18:30', 'Haifa']])
  assert.deepEqual([p.rows[0].tab, p.rows[0].date], ['ftc', '05/03/2031 18:30'])
  assert.deepEqual(p.ignored, ['מיקום'])
})
test('events uploaded on the Birthdays tab are not turned into birthdays', () => {
  const p = plan([['name', 'date', 'time', 'hold', 'type'], ['a', '1/2/2009', '18:30'], ['b', '1/2/2031'], ['c', '1/2', undefined, 3], ['ok', '1/2/2009'], ['said so', '1/2/2031', undefined, undefined, 'birthday']], 'birthdays')
  assert.deepEqual(p.rows.map((r) => r.title), ['ok', 'said so'])
  assert.deepEqual(p.errors.map((e) => /looks like an event/.test(e.message)), [true, true, true])
})
test('a blank hold and the default hold are the same row', () => {
  const p = plan([['name', 'date', 'hold'], ['Cup', '1/2/2031'], ['Cup', '1/2/2031', 2]])
  assert.deepEqual([p.rows.length, p.duplicates, p.errors.length], [1, 1, 0])
})
