import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { deflateRawSync } from 'node:zlib'
import { MENTOR, docs, start } from './harness.mjs'

let app
before(async () => (app = await start()))
after(() => app.stop())

const fixture = (name) => fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url))
const shot = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/admin-${name}.png` })

const openTab = async (tab = 'FRC', options = {}, seed = {}) => {
  const page = await app.open({ user: MENTOR, ...seed }, { viewport: { width: 1280, height: 720 }, ...options })
  await page.getByRole('button', { name: 'Admin panel' }).click()
  await goTo(page, tab)
  return page
}
const goTo = async (page, tab) => {
  await page.locator('.admin-side nav button', { hasText: tab }).click()
  await page.locator('.dm-item').first().waitFor()
}
/** Uploads and returns the summary text. */
const upload = async (page, files) => {
  if (await page.locator('.dm-report').count()) await page.getByRole('button', { name: 'Dismiss upload summary' }).click()
  await page.locator('.dm-upload input:enabled').setInputFiles(files)
  return page.locator('.dm-report').innerText()
}
const drafts = (page) =>
  page.locator('.dm-item.draft').evaluateAll((els) => els.map((e) => [...e.querySelectorAll('input')].map((i) => i.value).join(' | ')))
const writes = (page) => page.evaluate(() => window.__fake.writes)

/** A zip from { name: text }. `lie`: declared size of the big parts, as a zip bomb would. */
function zip(parts, { lie, flags = 0 } = {}) {
  const local = []
  const central = []
  let at = 0
  for (const [name, text] of Object.entries(parts)) {
    const data = deflateRawSync(Buffer.from(text))
    const size = lie && text.length > 1e6 ? lie : Buffer.byteLength(text)
    const h = Buffer.alloc(30)
    h.writeUInt32LE(0x04034b50, 0)
    h.writeUInt16LE(8, 8)
    h.writeUInt16LE(name.length, 26)
    local.push(h, Buffer.from(name), data)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50, 0)
    c.writeUInt16LE(flags, 8)
    c.writeUInt16LE(8, 10)
    c.writeUInt32LE(data.length, 20)
    c.writeUInt32LE(size, 24)
    c.writeUInt16LE(name.length, 28)
    c.writeUInt32LE(at, 42)
    central.push(c, Buffer.from(name))
    at += 30 + name.length + data.length
  }
  const dir = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(parts).length, 10)
  end.writeUInt32LE(dir.length, 12)
  end.writeUInt32LE(at, 16)
  return Buffer.concat([...local, dir, end])
}
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const parts = (sheet, extra = {}) => ({
  'xl/workbook.xml': `<x:workbook xmlns:x="m" xmlns:q="${REL}"><x:workbookPr date1904="1"/><x:sheets><x:sheet name="S" q:id="r9"/></x:sheets></x:workbook>`,
  'xl/_rels/workbook.xml.rels': `<Relationships><Relationship Id="r9" Type="${REL}/worksheet" Target="odd/../sheets/data.xml"/><Relationship Id="r1" Type="${REL}/sharedStrings" Target="/xl/s.xml"/><Relationship Id="r2" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
  'xl/s.xml': '<sst><si><t>name</t></si><si><r><t>Rich </t></r><r><t>text</t></r><rPh><t>NO</t></rPh></si></sst>',
  'xl/styles.xml': '<styleSheet><numFmts><numFmt numFmtId="170" formatCode="[$-40D]d&quot;x&quot;mmm yyyy"/><numFmt numFmtId="171" formatCode="0 &quot;days&quot;"/></numFmts><cellXfs><xf numFmtId="0"/><xf numFmtId="170"/><xf numFmtId="171"/></cellXfs></styleSheet>',
  'xl/sheets/data.xml': `<x:worksheet xmlns:x="m"><x:sheetData>${sheet}</x:sheetData></x:worksheet>`,
  ...extra,
})
const file = (buffer, name = 'made.xlsx') => ({ name, mimeType: 'application/octet-stream', buffer })

for (const timezoneId of ['Asia/Jerusalem', 'America/New_York'])
  test(`mixed Hebrew file from upload to Save all (${timezoneId})`, async () => {
    const page = await openTab('FRC', { timezoneId })
    const summary = await upload(page, fixture('mixed.xlsx'))
    assert.match(summary, /4 in FRC, 1 in FTC, 2 in Birthdays/)
    assert.match(summary, /1 duplicate skipped/)
    assert.match(summary, /2 events had no time/)
    assert.match(summary, /1 event is already in the past/)
    assert.match(summary, /Only the sheet “לוח” was read, not “Notes”/)
    assert.match(summary, /Row 11: .*not real[^]*Row 12: .*4 digits[^]*Row 13: unknown type "חופשה"/)
    assert.deepEqual(await drafts(page), [
      'אליפות דמיונית | 05/03/2031 18:30 | 5',
      'ללא סוג | 07/03/2031 00:00 | ',
      'תחרות כללית | 08/03/2031 20:00 | ',
      'Old event | 02/01/2020 00:00 | ',
    ])
    assert.match(await page.locator('.dm-item.draft').last().innerText(), /Already past/)
    assert.deepEqual(await writes(page), [])
    if (timezoneId === 'Asia/Jerusalem') await shot(page, 'import')

    await page.getByRole('button', { name: 'Save all (4)' }).click()
    await page.locator('.draft').first().waitFor({ state: 'detached' })
    const offset = timezoneId === 'Asia/Jerusalem' ? '16:30' : '23:30' // 18:30 there, in UTC
    assert.deepEqual((await writes(page))[0].data, { board: 'frc', title: 'אליפות דמיונית', date: `2031-03-05T${offset}:00.000Z`, holdHours: 5 })
    assert.equal((await writes(page)).length, 4)
    await goTo(page, 'FTC')
    assert.deepEqual(await drafts(page), ['מפגש מבחן | 06/03/2031 09:15 | '])
    await goTo(page, 'Birthdays')
    assert.deepEqual(await drafts(page), ['נועה הבדיונית | 15/03', 'Test Person | 01/07'])
    await page.getByRole('button', { name: 'Save all (2)' }).click()
    await page.locator('.draft').first().waitFor({ state: 'detached' })
    assert.deepEqual((await writes(page)).slice(-2).map((w) => w.data), [{ name: 'נועה הבדיונית', date: '03-15' }, { name: 'Test Person', date: '07-01' }])

    // The same file again: saved rows and the still unconfirmed FTC row are all duplicates.
    await goTo(page, 'FRC')
    const again = await upload(page, fixture('mixed.xlsx'))
    assert.match(again, /No new rows/)
    assert.match(again, /8 duplicates/)
    assert.deepEqual(page.errors, [])
    await page.close()
  })

test('LibreOffice file: shared strings, time column, cached formula', async () => {
  const page = await openTab('FTC')
  assert.match(await upload(page, fixture('libreoffice.xlsx')), /3 in FTC/)
  assert.deepEqual(await drafts(page), ['Libre Cup | 04/05/2031 17:45 | ', 'Libre Night | 04/05/2031 23:59 | ', 'Libre Formula | 01/06/2031 00:00 | '])
  await page.close()
})

test('prefixed XML, 1904 dates, rich text, sparse and typed cells', async () => {
  const page = await openTab()
  const sheet = `
    <x:row r="3"><x:c r="B3" t="s"><x:v>0</x:v></x:c><x:c r="D3" t="inlineStr"><x:is><x:t>date</x:t></x:is></x:c></x:row>
    <x:row r="7"><x:c r="B7" t="s"><x:v>1</x:v></x:c><x:c r="D7" s="1"><x:v>46510.5</x:v></x:c></x:row>
    <x:row><x:c r="B8" t="str"><x:f>A1</x:f><x:v>From formula</x:v></x:c><x:c r="D8" t="d"><x:v>2031-05-04T10:00:00</x:v></x:c></x:row>
    <x:row r="9"><x:c r="B9"><x:v>1943</x:v></x:c><x:c r="D9" s="1"><x:v>46510</x:v></x:c></x:row>
    <x:row r="10"><x:c r="B10" t="b"><x:v>1</x:v></x:c><x:c r="D10" s="2"><x:v>46510</x:v></x:c></x:row>
    <x:row r="11"><x:c r="B11" t="e"><x:v>#REF!</x:v></x:c><x:c r="D11" s="1"><x:v>46510</x:v></x:c></x:row>
    <x:row r="12"><x:c r="D12"><x:f>TODAY()</x:f></x:c><x:c r="B12" t="s"><x:v>1</x:v></x:c></x:row>`
  const summary = await upload(page, file(zip(parts(sheet))))
  assert.deepEqual(await drafts(page), ['Rich text | 04/05/2031 12:00 | ', 'From formula | 04/05/2031 10:00 | ', '1943 | 04/05/2031 00:00 | '])
  assert.match(summary, /Row 10: .*plain number[^]*Row 11: .*#REF![^]*Row 12: .*without a saved result/)
  await page.close()
})

test('files that must be refused, with a reason', async () => {
  const page = await openTab()
  const good = zip(parts('<x:row/>'))
  const refused = async (f, why) => assert.match(await upload(page, f), why)
  await refused(fixture('old.xls'), /old \.xls file/)
  await refused(file(Buffer.concat([Buffer.from('d0cf11e0a1b11ae1', 'hex'), Buffer.from('EncryptedPackage', 'utf16le')])), /password/)
  await refused(file(zip(parts(''), { flags: 1 })), /password/)
  await refused(file(Buffer.from('hello')), /damaged/)
  await refused(file(Buffer.alloc(0)), /damaged/)
  await refused(file(good.subarray(0, good.length - 40)), /damaged/)
  await refused(file(Buffer.concat([good.subarray(0, 60), Buffer.alloc(80, 255), good.subarray(140)])), /damaged/)
  await refused(file(zip(parts('', { 'xl/sheets/data.xml': '<a><b></a>' }))), /damaged/)
  await refused(file(zip(parts('', { 'xl/sheets/data.xml': '<!DOCTYPE a [<!ENTITY x "y">]><a>&x;</a>' }))), /damaged/)
  await refused(file(Buffer.from('a,b'), 'list.csv'), /Only \.xlsx/)
  await refused(file(Buffer.alloc(5 * 1024 * 1024 + 1)), /5 MB/)
  await refused(file(good), /No header row/)
  // 60 MB of spaces packs to about 60 kB and claims to hold 10 bytes.
  await refused(file(zip(parts(' '.repeat(60 * 1024 * 1024)), { lie: 10 })), /too large once unpacked/)
  assert.deepEqual(await drafts(page), [])
  assert.deepEqual(page.errors, [])
  await page.close()
})

test('phone: upload summary fits', async () => {
  const page = await openTab('FRC', { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true })
  await upload(page, fixture('mixed.xlsx'))
  assert.ok(await page.locator('.admin-body').evaluate((e) => e.scrollWidth <= e.clientWidth))
  await shot(page, 'import-360')
  await page.locator('.dm-item').last().scrollIntoViewIfNeeded()
  await shot(page, 'import-360b')
  await page.close()
})

test('1000 rows: import and typing stay usable', async () => {
  const seed = { docs: docs() }
  const page = await openTab('FRC', {}, seed)
  const cell = (ref, text) => `<x:c r="${ref}" t="inlineStr"><x:is><x:t>${text}</x:t></x:is></x:c>`
  const rows = Array.from({ length: 1000 }, (_, i) => `<x:row r="${i + 2}">${cell(`A${i + 2}`, `n${i}`)}${cell(`B${i + 2}`, '1/2/2031')}</x:row>`)
  assert.match(await upload(page, file(zip(parts(`<x:row r="1">${cell('A1', 'name')}${cell('B1', 'date')}</x:row>${rows.join('')}`)))), /1000 in FRC/)
  const t = Date.now()
  await page.locator('.dm-item.draft .dm-title').first().pressSequentially('abcdefghij')
  const perKey = (Date.now() - t) / 10
  console.log(`# ms per key with 1000 drafts: ${perKey}`)
  assert.ok(perKey < 500, `${perKey} ms per key`)
  await page.close()
})
