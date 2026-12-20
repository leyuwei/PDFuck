const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { spawnSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { PDFDocument, PDFHexString } = require('pdf-lib')
const { _electron } = require('playwright')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.3.0-memory-ui', executable ? 'packaged' : 'source')
const longNote = 'Lower-right review note.\n' + 'A long comment with a URL-like value: ' + 'x'.repeat(450) +
  '\n' + 'Additional review details.\n'.repeat(25) + 'End of this note.'

async function createFixtures(directory) {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([612, 792])
  page.drawText('Memory management and annotation layout fixture.', { x: 60, y: 730, size: 15 })
  for (const [name, text, rect] of [
    ['upper-left', 'Upper-left review note.', [9, 745, 26, 762]],
    ['lower-right', longNote, [575, 14, 594, 32]],
  ]) page.node.addAnnot(pdf.context.register(pdf.context.obj({
    Type: 'Annot', Subtype: 'Text', Rect: rect,
    NM: PDFHexString.fromText(name), Contents: PDFHexString.fromText(text),
  })))
  const bytes = await pdf.save()
  const files = ['Dirty draft.pdf', 'Saved background.pdf', 'Active file.pdf'].map(name => path.join(directory, name))
  await Promise.all(files.map(file => fs.writeFile(file, bytes)))
  return files
}

async function main() {
  await fs.mkdir(output, { recursive: true })
  const files = await fs.mkdtemp(path.join(output, 'fixtures-'))
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-230-memory-'))
  let app
  try {
    const [draft, background, active] = await createFixtures(files)
    app = await _electron.launch({
      executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, draft],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile },
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(9000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1100, 720))
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    const nav = page.locator('.nav-rail > button')
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    const trigger = page.locator('.memory-trigger')
    assert.equal(await trigger.evaluate(node => node.nextElementSibling?.className), 'about-trigger')
    await page.waitForFunction(() => /[0-9].* MB/u.test(document.querySelector('.memory-trigger')?.innerText))
    const measured = await page.evaluate(() => window.desktop.memorySnapshot())
    assert.ok(measured.usedBytes > 0 && measured.totalBytes > 0 && measured.availableBytes >= 0)
    await nav.nth(2).click()
    await page.locator('.annotation-content-value').first().dblclick()
    await page.locator('.annotation-dialog .rich-editor-content').first().fill('Unsaved revision')
    await page.locator('.annotation-dialog-actions button.primary').click()
    await page.waitForFunction(() => document.querySelector('.window-tab.current')?.innerText.includes('Dirty draft') &&
      !document.querySelector('.annotation-dialog'))
    const openPdf = async file => {
      await app.evaluate(({ BrowserWindow }, value) => BrowserWindow.getAllWindows()[0].webContents.send('pdf:open-external', value), file)
      await page.locator('.window-tab.current .window-tab-name').filter({ hasText: path.basename(file, '.pdf') }).waitFor()
    }
    await openPdf(background)
    await openPdf(active)

    const memory = page.locator('.memory-dialog')
    const checkInsets = async () => {
      const spacing = await memory.evaluate(node => {
        const bounds = node.getBoundingClientRect()
        const body = node.querySelector(':scope > .window-scroll-body').getBoundingClientRect()
        const usage = node.querySelector('.memory-usage').getBoundingClientRect()
        const footer = node.querySelector(':scope > footer')
        const style = getComputedStyle(footer)
        const action = footer.querySelector('.memory-release').getBoundingClientRect()
        return { bodyStart: usage.left - bounds.left, bodyEnd: bounds.right - usage.right,
          footerLeft: parseFloat(style.paddingLeft), footerRight: parseFloat(style.paddingRight),
          footerBottom: bounds.bottom - action.bottom, gap: action.top - body.bottom }
      })
      assert.ok(spacing.bodyStart >= 16 && spacing.bodyEnd >= 16, JSON.stringify(spacing))
      assert.equal(spacing.footerLeft, 16)
      assert.equal(spacing.footerRight, 16)
      assert.ok(spacing.footerBottom >= 16 && spacing.gap >= 12, JSON.stringify(spacing))
    }
    await trigger.click()
    assert.equal(await memory.locator(':scope > header .floating-close').count(), 1)
    await checkInsets()
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('app:memory')
      ipcMain.handle('app:memory', () => ({ usedBytes: 3_000_000_000, totalBytes: 8_000_000_000, availableBytes: 400_000_000 }))
    })
    await memory.locator('.memory-warning').waitFor({ timeout: 12000 })
    assert.equal(await trigger.getAttribute('data-pressure'), 'high')
    assert.equal(await trigger.locator('.memory-ring-value').getAttribute('stroke-dasharray'), '37.5 100')
    await memory.getByRole('status').filter({ hasText: /已清理可释放的缓存/ }).waitFor({ timeout: 14000 })
    const closeTabs = memory.locator('.memory-close-tabs')
    assert.match(await closeTabs.innerText(), /1/)
    await closeTabs.click()
    await memory.getByRole('status').filter({ hasText: /已关闭标签页.*1/ }).waitFor()
    const tabs = page.locator('.window-tab .window-tab-name')
    assert.equal(await tabs.count(), 2)
    assert.match((await tabs.allInnerTexts()).join(' '), /Dirty draft.*Active file/)
    await memory.locator('.memory-release').click()
    await memory.getByRole('status').filter({ hasText: /已清理可释放的缓存/ }).waitFor()
    await page.keyboard.press('Escape')
    await memory.waitFor({ state: 'hidden' })
    assert.ok(await trigger.evaluate(node => document.activeElement === node))

    const panel = page.locator('.tool-panel')
    await nav.nth(0).click()
    const hint = page.locator('.app-button-hint')
    const checkButton = async (button, label = button) => {
      await page.mouse.move(400, 110)
      await button.evaluate(node => { node.style.maxInlineSize = '32px'; node.style.minInlineSize = '0' })
      const metrics = await label.evaluate(node => ({
        text: node.closest('button').innerText.replace(/\s+/g, ' ').trim(), whiteSpace: getComputedStyle(node).whiteSpace,
        overflow: getComputedStyle(node).textOverflow, width: node.clientWidth, content: node.scrollWidth,
      }))
      assert.equal(metrics.whiteSpace, 'nowrap')
      assert.equal(metrics.overflow, 'ellipsis')
      assert.ok(metrics.content > metrics.width, JSON.stringify(metrics))
      await label.hover()
      try { await page.waitForFunction(text => document.querySelector('.app-button-hint')?.textContent === text, metrics.text) }
      catch {
        assert.fail(JSON.stringify(await button.evaluate(node => {
          const box = node.getBoundingClientRect()
          return { text: node.innerText, hint: document.querySelector('.app-button-hint')?.textContent,
            active: node.dataset.appHintActive, title: node.getAttribute('title'), hover: node.matches(':hover'),
            target: document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.className }
        })))
      }
      assert.equal(await hint.innerText(), metrics.text)
      await page.mouse.move(400, 110)
      await button.evaluate(node => { node.style.removeProperty('max-inline-size'); node.style.removeProperty('min-inline-size') })
    }
    let combinations = 0
    for (const [language, theme, size] of [['en', 'light', 12], ['de', 'dark', 14], ['ru', 'light', 16], ['ar', 'dark', 18]]) {
      await panel.locator('.language-picker-trigger').click()
      await panel.locator(`.language-picker-options button[lang="${language}"]`).click()
      await panel.locator('.segmented').nth(1).locator('button').nth(theme === 'dark' ? 1 : 0).click()
      await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, theme)
      await page.evaluate(size => {
        const key = 'pdfuck.interface-size.v1'
        localStorage.setItem(key, String(size))
        window.dispatchEvent(new StorageEvent('storage', { key }))
      }, size)
      const save = page.locator('.titlebar .quick-save')
      await checkButton(save)
      const rail = nav.nth(4)
      await checkButton(rail, rail.locator('.nav-module-label'))
      await trigger.click()
      await checkInsets()
      if (language === 'ar') await memory.screenshot({ path: path.join(output, 'memory-dialog.png') })
      const release = memory.locator('.memory-release')
      await checkButton(release)
      assert.ok((await memory.locator('#memory-title').innerText()).trim())
      await memory.locator('header .floating-close').click()
      await memory.waitFor({ state: 'hidden' })
      combinations += 1
    }

    await nav.nth(2).click()
    await panel.locator('.annotation-suggestion-toggle').click()
    await page.locator('.annotation-content-value').first().dblclick()
    const editor = page.locator('.annotation-dialog')
    await editor.locator('.annotation-ai-suggestion').click()
    const back = editor.locator('.annotation-dialog-heading .annotation-suggestion-back')
    await back.waitFor()
    await checkButton(back)
    await back.click()
    await editor.locator('.annotation-dialog-close').click()
    await editor.waitFor({ state: 'hidden' })
    await nav.nth(0).click()

    const marks = page.locator('.annotation-hit')
    const assertBounds = async bubble => bubble.evaluate(node => {
      const anchor = document.querySelector(`[aria-describedby="${node.id}"]`)
      const viewer = anchor.closest('.viewer'), area = viewer.getBoundingClientRect()
      const page = anchor.closest('.pdf-page').getBoundingClientRect()
      const box = node.getBoundingClientRect()
      return box.left >= Math.max(area.left, page.left) - 1 && box.top >= Math.max(area.top, page.top) - 1 &&
        box.right <= Math.min(area.left + viewer.clientWidth, page.right) + 1 &&
        box.bottom <= Math.min(area.top + viewer.clientHeight, page.bottom) + 1
    })
    for (const name of ['Upper-left review note.', 'Lower-right review note.']) {
      const mark = marks.and(page.locator(`[aria-label^="${name}"]`))
      await mark.scrollIntoViewIfNeeded()
      await mark.hover()
      const id = await mark.getAttribute('aria-describedby')
      assert.ok(id)
      const bubble = page.locator(`[id="${id}"]`)
      await bubble.waitFor()
      assert.equal(await assertBounds(bubble), true)
      if (name.startsWith('Lower')) {
        assert.match(await bubble.textContent(), /End of this note\./)
        assert.ok(await bubble.evaluate(node => node.scrollHeight > node.clientHeight && node.scrollWidth <= node.clientWidth))
        await bubble.hover()
        await page.mouse.wheel(0, 450)
        await page.waitForFunction(id => document.getElementById(id)?.scrollTop > 0, id)
        assert.equal(await assertBounds(bubble), true)
        await bubble.screenshot({ path: path.join(output, 'annotation-hint.png') })
      }
      await page.mouse.move(7, 7)
      await bubble.waitFor({ state: 'hidden' })
    }

    assert.deepEqual(errors, [])
    const result = { sampledMemory: true, autoRelease: true, closedSavedTab: true, manualRelease: true,
      dialogInsets: true, combinations, floatingHeaderLabel: true, annotationEdges: 2, longAnnotationScroll: true }
    await fs.writeFile(path.join(output, 'ui.json'), JSON.stringify(result, null, 2) + '\n')
    console.log(result)
  } finally {
    const child = app?.process()
    if (child?.exitCode === null && process.platform === 'win32') {
      spawnSync('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' })
    }
    await app?.close().catch(() => {})
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 })
    await fs.rm(files, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 })
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
