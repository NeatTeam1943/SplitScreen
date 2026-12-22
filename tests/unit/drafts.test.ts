import test from 'node:test'
import assert from 'node:assert/strict'
import { changedSince, edit, eventValues, newDraft, parseHold, shown, toWrite, type Draft } from '../../src/drafts.ts'
import { fromIsraeli, nextBirthday } from '../../src/dates.ts'

const iso = fromIsraeli('05/03/2031 18:30')
const live = eventValues({ id: 'a', board: 'frc', title: 'Alpha', date: iso })
const touch = (field: 'title' | 'date' | 'hold', text: string, from: Draft[] = [], row = live) => edit(from, 'a', 'frc', row, field, text)

test('drafts keep first-touched order while typing', () => {
  let ds = [newDraft('n', 'frc')]
  ds = touch('title', 'A1', ds)
  ds = edit(ds, 'b', 'frc', live, 'title', 'B1')
  ds = touch('title', 'A2', ds)
  ds = edit(ds, 'n', 'frc', undefined, 'date', '1')
  assert.deepEqual(ds.map((d) => d.id), ['n', 'a', 'b'])
})
test('an edited row writes only what really changed', () => {
  assert.deepEqual(toWrite(touch('title', ' New ')[0]), { data: { title: 'New' } })
  assert.deepEqual(toWrite(touch('date', '06/03/2031 18:30')[0]), { data: { date: fromIsraeli('06/03/2031 18:30') } })
  assert.deepEqual(toWrite(touch('date', '5.3.2031 18:30')[0]), { data: {} })
  assert.deepEqual(toWrite(touch('title', 'Alpha', touch('title', 'x'))[0]), { data: {} })
  assert.deepEqual(toWrite(touch('hold', '1,5')[0]), { data: { holdHours: 1.5 } })
  // stored seconds are lost by the text field, but that is not an edit
  const s = eventValues({ id: 'a', board: 'frc', title: 'Alpha', date: '2031-03-05T16:30:42.000Z' })
  assert.deepEqual(toWrite(touch('title', 'T', [], s)[0]), { data: { title: 'T' } })
})
test('untouched fields follow the live row, touched ones keep the typed text', () => {
  const d = touch('title', 'Mine')[0]
  assert.deepEqual(shown(d, { title: 'Theirs', date: 'D', hold: '9' }), { title: 'Mine', date: 'D', hold: '9' })
})
test('new rows have the exact document shape', () => {
  assert.deepEqual(toWrite(newDraft('n', 'ftc', { title: 'T', date: '05/03/2031 18:30' })), { data: { board: 'ftc', title: 'T', date: iso } })
  assert.deepEqual(toWrite(newDraft('n', 'ftc', { title: 'T', date: '05/03/2031 18:30', hold: '0' })), { data: { board: 'ftc', title: 'T', date: iso, holdHours: 0 } })
  assert.deepEqual(toWrite(newDraft('n', 'birthdays', { title: 'N', date: '5/3' })), { data: { name: 'N', date: '03-05' } })
})
test('invalid input is refused with a message', () => {
  for (const d of [newDraft('n', 'frc'), touch('title', '  ')[0], touch('date', '31/02/2031')[0], touch('date', '')[0], touch('hold', '-1')[0], newDraft('n', 'birthdays', { title: 'N', date: '31/04' })])
    assert.ok('error' in toWrite(d), JSON.stringify(d.edits))
  assert.equal(parseHold('abc'), null)
})
test('next birthday: today counts, past rolls over, 29 Feb', () => {
  const now = new Date(2026, 11, 22, 15)
  assert.deepEqual(nextBirthday('12-22', now), new Date(2026, 11, 22))
  assert.deepEqual(nextBirthday('2009-12-21', now), new Date(2027, 11, 21))
  assert.deepEqual(nextBirthday('02-29', now), new Date(2027, 2, 1))
  assert.equal(nextBirthday('', now), null)
})
test('typing the old text back over somebody else\'s change does replace it', () => {
  const d = touch('title', 'Alpha', touch('title', 'x'))[0]
  assert.deepEqual(toWrite(d, { ...live, title: 'Theirs' }), { data: { title: 'Alpha' } })
  assert.deepEqual(toWrite(touch('title', 'Same')[0], { ...live, title: 'Same' }), { data: {} })
})
test('clearing the hours means the default, also over somebody else\'s value', () => {
  assert.deepEqual(toWrite(touch('hold', '', [], { ...live, hold: '3' })[0]), { data: { holdHours: 2 } })
  const d = touch('hold', '', touch('hold', '3'))[0]
  assert.deepEqual(toWrite(d), { data: {} })
  assert.deepEqual(toWrite(d, { ...live, hold: '5' }), { data: { holdHours: 2 } })
})
test('a save is stale only if a field being edited changed since it was on screen', () => {
  const d = touch('title', 'Mine')[0]
  assert.equal(changedSince(d, live, live), false)
  assert.equal(changedSince(d, live, { ...live, date: 'other', hold: '9' }), false)
  assert.equal(changedSince(d, live, { ...live, title: 'Theirs' }), true)
})
