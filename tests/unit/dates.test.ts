import test from 'node:test'
import assert from 'node:assert/strict'
import { bdayFromIsraeli, bdayToIsraeli, fromIsraeli, hebrewDate, hebrewDateShort, hebrewWeekday, toIsraeli } from '../../src/dates.ts'

test('Hebrew date has the right weekday for a full week', () => {
  const names = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת']
  // 20 Dec 2026 is a Sunday
  names.forEach((n, i) => assert.equal(hebrewWeekday(new Date(2026, 11, 20 + i)), `יום ${n}`))
})
test('Hebrew long and short formats', () => {
  assert.equal(hebrewDate(new Date(2026, 11, 22, 23, 59)), 'יום שלישי, 22 בדצמבר 2026')
  assert.match(hebrewDateShort(new Date(2026, 11, 22)), /ג.*22.*דצמ/)
  assert.equal(hebrewDate(new Date('nope')), '')
})
test('Israeli date round trip and rejection', () => {
  const iso = fromIsraeli('05/03/2027 18:30')
  assert.equal(toIsraeli(iso), '05/03/2027 18:30')
  assert.equal(toIsraeli(fromIsraeli('5.3.2027')), '05/03/2027 00:00')
  for (const bad of ['31/02/2027', '1/13/2027', '01/01/2027 25:00', '01/01/27', 'x', '']) assert.equal(fromIsraeli(bad), '')
})
test('birthdays', () => {
  assert.equal(bdayFromIsraeli('29/2'), '02-29')
  assert.equal(bdayFromIsraeli('31/04'), '')
  assert.equal(bdayToIsraeli('2009-03-15'), '15/03')
})
test('a time skipped by the clock change is refused, not silently moved', () => {
  const old = process.env.TZ
  process.env.TZ = 'Asia/Jerusalem'
  assert.equal(fromIsraeli('26/03/2027 02:30'), '')
  assert.equal(fromIsraeli('26/03/2027 03:30'), '2027-03-26T00:30:00.000Z')
  if (old === undefined) delete process.env.TZ
  else process.env.TZ = old
})
