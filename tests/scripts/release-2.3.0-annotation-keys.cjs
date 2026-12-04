const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { spawnSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { PDFDocument, PDFHexString } = require('pdf-lib')
const { _electron } = require('playwright')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.3.0-annotation-keys', executable ? 'packaged' : 'source')
const perPage = 6
const note = index => `Review note ${String(index + 1).padStart(2, '0')}`

async function createFixture(file) {
  const pdf = await PDFDocument.create()
  for (let sheet = 0; sheet < 2; sheet += 1) {
    const page = pdf.addPage([612, 792])
    for (let row = 0; row < perPage; row += 1) {
      const index = sheet * perPage + row
      const y = 730 - row * 95
      page.drawText(note(index), { x: 110, y, size: 14 })
      page.node.addAnnot(pdf.context.register(pdf.context.obj({
        Type: 'Annot', Subtype: 'Text', Rect: [65, y, 85, y + 20],
        NM: PDFHexString.fromText(`note-${index}`), Contents: PDFHexString.fromText(note(index)),
      })))
    }
  }
  await fs.writeFile(file, await pdf.save())
}

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-230-annotation-keys-'))
  const file = path.join(profile, 'sample.pdf')
  let app
  try {
    await createFixture(file)
    app = await _electron.launch({
      executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, file],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile },
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(7000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1080, 680))
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    await page.locator('.nav-rail > button').nth(2).click()
    const list = page.locator('.annotation-list')
    const rows = list.locator('.annotation-row')
    const content = index => rows.nth(index).locator('.annotation-content')
    const selected = list.locator('.annotation-row.selected .annotation-content-value')
    const expectSelection = async index => assert.equal(await selected.innerText(), note(index))
    const move = async (key, index) => {
      await page.keyboard.press(key)
      await expectSelection(index)
      assert.ok(await content(index).evaluate(node => node === document.activeElement), 'Focus follows the selected note')
    }

    await rows.nth(0).click({ position: { x: 160, y: 3 } })
    await expectSelection(0)
    await move('ArrowDown', 1)
    await move('ArrowUp', 0)
    await move('ArrowUp', 0)
    await rows.nth(2).locator('.annotation-meta-trigger').click()
    await move('ArrowDown', 3)
    await page.locator('.annotation-summary-grid button.unreplied').focus()
    await page.keyboard.press('Tab')
    assert.ok(await list.evaluate(node => node === document.activeElement))
    await move('ArrowUp', 2)

    const last = perPage * 2 - 1
    for (let index = 3; index <= last; index += 1) await move('ArrowDown', index)
    const mark = page.locator(`.pdf-page[data-page="1"] .annotation-hit.focused[aria-label="${note(last)}"]`)
    await mark.waitFor()
    await page.waitForFunction(text => {
      const viewer = document.querySelector('.viewer').getBoundingClientRect()
      const mark = document.querySelector(`.annotation-hit.focused[aria-label="${text}"]`)?.getBoundingClientRect()
      return mark && mark.top >= viewer.top && mark.bottom <= viewer.bottom
    }, note(last))
    assert.ok(await list.evaluate(node => node.scrollTop > 0), 'The list reveals the focused note')
    await move('ArrowDown', last)
    await page.keyboard.press('Alt+ArrowUp')
    await expectSelection(last)
    await page.keyboard.press('Enter')
    const editor = page.locator('.annotation-dialog .rich-editor-content').first()
    await editor.waitFor()
    assert.equal(await editor.innerText(), note(last))
    await editor.press('ArrowUp')
    assert.ok(await editor.evaluate(node => node === document.activeElement))
    await expectSelection(last)
    await page.keyboard.press('Escape')
    await editor.waitFor({ state: 'hidden' })

    assert.deepEqual(errors, [])
    const result = { notes: await rows.count(), fromPointer: true, fromList: true, endpoints: true, revealsPage: true, opensEditor: true }
    await fs.mkdir(output, { recursive: true })
    await fs.writeFile(path.join(output, 'ui.json'), JSON.stringify(result, null, 2) + '\n')
    console.log(result)
  } finally {
    const child = app?.process()
    if (child?.exitCode === null && process.platform === 'win32') {
      spawnSync('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    }
    await app?.close().catch(() => {})
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 })
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
