const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { execFileSync, spawnSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { PDFDocument, PDFHexString } = require('pdf-lib')
const { _electron } = require('playwright')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.3.0-fixed-prompts', executable ? 'packaged' : 'source')

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-230-fixed-prompts-'))
  const sample = path.join(profile, 'Sample.pdf')
  const encrypted = path.join(profile, 'Protected.pdf')
  let app
  try {
    const pdf = await PDFDocument.create()
    const sheet = pdf.addPage([612, 792])
    sheet.drawText('Prompt test fixture', { x: 70, y: 670, size: 16 })
    sheet.node.addAnnot(pdf.context.register(pdf.context.obj({
      Type: 'Annot', Subtype: 'Text', Rect: [50, 620, 70, 640],
      NM: PDFHexString.fromText('sample-note'), Contents: PDFHexString.fromText('Original note'),
    })))
    await fs.writeFile(sample, await pdf.save())
    const qpdf = path.join(root, 'resources/qpdf', `${process.platform}-${process.arch}`, 'bin', process.platform === 'win32' ? 'qpdf.exe' : 'qpdf')
    execFileSync(qpdf, ['--encrypt', 'test-password', 'test-owner', '256', '--', sample, encrypted], { windowsHide: true })
    app = await _electron.launch({
      executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, sample],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile },
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(8500)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1240, 830))
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    const notice = page.locator('.temporary-document-warning button')
    if (await notice.isVisible()) await notice.click()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const fixedWindows = []
    const nav = page.locator('.nav-rail > button')
    const panel = page.locator('.tool-panel')
    const open = file => app.evaluate(({ BrowserWindow }, value) =>
      BrowserWindow.getAllWindows()[0].webContents.send('pdf:open-external', value), file)
    const drag = async (x, y, dx, dy) => {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 8 })
      await page.mouse.up()
    }
    const fixed = async (selector, name) => {
      const dialog = page.locator(selector)
      await dialog.waitFor()
      const geometry = await dialog.evaluate(node => ({
        width: node.style.width, height: node.style.height,
        handle: node.hasAttribute('data-floating-resizable'), resize: getComputedStyle(node).resize,
      }))
      assert.deepEqual(geometry, { width: '', height: '', handle: false, resize: 'none' }, name)
      const before = await dialog.boundingBox()
      await drag(before.x + before.width - 9, before.y + before.height - 9, -70, -55)
      await drag(before.x + before.width - 4, before.y + before.height / 2, -80, 0)
      const after = await dialog.boundingBox()
      assert.ok(after, name + ' must stay open')
      for (const key of ['x', 'y', 'width', 'height']) assert.ok(Math.abs(before[key] - after[key]) <= 1, name + ' changed ' + key)
      fixedWindows.push(name)
      return dialog
    }

    await panel.locator('.language-picker-trigger').click()
    await panel.locator('.language-picker-options button[lang="ar"]').click()
    await panel.locator('.segmented').nth(1).locator('button').nth(1).click()
    await page.waitForFunction(() => document.documentElement.dir === 'rtl' && document.documentElement.dataset.theme === 'dark')
    await page.evaluate(() => {
      const preset = 'pdfuck.interface-size.v1'
      localStorage.setItem(preset, '18')
      window.dispatchEvent(new StorageEvent('storage', { key: preset }))
      localStorage.setItem('pdfuck.modal-window.modal.unsaved-close-dialog.v1', JSON.stringify({ width: 900, height: 570 }))
    })
    await nav.nth(2).click()
    await page.locator('.annotation-content-value').first().dblclick()
    const note = 'Preserved unsaved annotation'
    await page.locator('.annotation-dialog .rich-editor-content').first().fill(note)
    await page.locator('.annotation-dialog-actions button.primary').click()
    await page.locator('.annotation-content-value').filter({ hasText: note }).waitFor()
    await page.locator('.window-tab.current .window-tab-close').click()
    const close = await fixed('.unsaved-close-dialog', 'unsaved-close')
    const title = await close.locator(':scope > :first-child').boundingBox()
    await drag(title.x + title.width / 2, title.y + title.height / 2, 48, 24)
    assert.ok((await close.boundingBox()).x >= title.x + 40, 'The fixed prompt title remains draggable')
    await close.locator('.unsaved-close-cancel').click()
    await page.locator('.annotation-content-value').filter({ hasText: note }).waitFor()

    await app.evaluate(({ ipcMain }, target) => {
      ipcMain.removeHandler('pdf:save')
      ipcMain.handle('pdf:save', () => ({ status: 'save-as-required', target }))
    }, sample)
    await page.locator('.titlebar .quick-save').click()
    await (await fixed('.save-as-required-dialog', 'save-as-required')).locator('.floating-close').click()
    await page.locator('.open-button').click()
    await page.locator('.open-pdf-recent-heading button').click()
    const confirm = await fixed('[aria-labelledby="confirm-dialog-title"]', 'confirm')
    await confirm.locator('.unsaved-close-cancel').click()
    await page.locator('.open-pdf-dialog .floating-close').click()

    await open(encrypted)
    const storage = await fixed('.secure-storage-dialog', 'secure-storage-notice')
    await storage.locator('.modal-actions button').first().click()
    const password = await fixed('.password-dialog', 'pdf-password')
    const field = password.locator('input[type="password"]')
    await field.fill('test-password')
    assert.equal(await field.inputValue(), 'test-password')
    await password.locator('.floating-close').click()

    await page.locator('.memory-trigger').click()
    const memory = page.locator('.memory-dialog')
    await memory.waitFor()
    assert.equal(await memory.getAttribute('data-floating-resizable'), '')
    const before = await memory.boundingBox()
    const side = { x: before.x + 4, y: before.y + before.height / 2 }
    await page.mouse.move(side.x, side.y)
    assert.equal(await memory.getAttribute('data-floating-edge'), 'w', JSON.stringify(await page.evaluate(({ x, y }) => ({
      target: document.elementFromPoint(x, y)?.outerHTML.slice(0, 220), direction: document.documentElement.dir,
    }), side)))
    await drag(side.x, side.y, -74, 0)
    const wider = await memory.boundingBox()
    await drag(wider.x + wider.width / 2, wider.y + wider.height - 4, 0, 56)
    const after = await memory.boundingBox()
    assert.ok(after.width > before.width + 55 && after.height > before.height + 40, JSON.stringify({ memoryBefore: before, memoryAfter: after }))
    await memory.locator('.floating-close').click()
    await panel.locator('.full-review-launch').click()
    const consent = page.locator('[aria-labelledby="full-review-disclaimer-title"]')
    await consent.waitFor()
    assert.equal(await consent.getAttribute('role'), 'alertdialog')
    assert.equal(await consent.getAttribute('data-floating-resizable'), '')
    const consentBefore = await consent.boundingBox()
    const left = consentBefore.x > 85
    await drag(left ? consentBefore.x + 9 : consentBefore.x + consentBefore.width - 9,
      consentBefore.y + 9, left ? -68 : 68, -57)
    const consentAfter = await consent.boundingBox()
    assert.ok(consentAfter.width > consentBefore.width + 45 && consentAfter.height > consentBefore.height + 35, JSON.stringify({ consentBefore, consentAfter }))
    await consent.locator('footer button').first().click()

    const longError = 'Read failed. ' + 'A detailed reason for presentation and scrolling.\n'.repeat(140)
    await app.evaluate(({ ipcMain }, message) => {
      ipcMain.removeHandler('pdf:read')
      ipcMain.handle('pdf:read', () => { throw new Error(message) })
    }, longError)
    await open(path.join(profile, 'Unreadable.pdf'))
    const error = await fixed('.error-dialog', 'error')
    assert.ok(await error.locator('.window-scroll-body').evaluate(body => body.scrollHeight > body.clientHeight))
    await error.locator('.modal-actions .primary').click()

    assert.deepEqual(errors, [])
    const result = { fixedWindows, preservesDraft: true, savedSizeIgnored: true, promptMoves: true,
      longErrorScrolls: true, resizableWindows: ['memory', 'full-review-consent'], darkRtlLarge: true }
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
