const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { spawnSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { PDFDocument } = require('pdf-lib')
const { _electron } = require('playwright')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.3.0-dialog-layout', executable ? 'packaged' : 'source')

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-230-dialog-layout-'))
  let app
  try {
    const file = path.join(profile, 'Dialog layout.pdf')
    const pdf = await PDFDocument.create()
    for (let i = 0; i < 50; i++) pdf.addPage([612, 792])
    await fs.writeFile(file, await pdf.save())
    app = await _electron.launch({
      executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, file],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile },
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(8000)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1390, 960))
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const panel = page.locator('.tool-panel')
    const nav = page.locator('.nav-rail > button')
    const language = async code => {
      await panel.locator('.language-picker-trigger').click()
      await panel.locator(`.language-picker-options button[lang="${code}"]`).click()
    }
    const drag = async (x, y, dx, dy) => {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 8 })
      await page.mouse.up()
    }
    const close = async dialog => {
      await dialog.locator(':scope > :first-child button').last().click()
      await dialog.waitFor({ state: 'hidden' })
    }
    const fixedWindows = []
    const fixed = async (trigger, selector, key, name) => {
      await page.evaluate(key => localStorage.setItem(key, JSON.stringify({ width: 920, height: 630 })), key)
      await trigger.click()
      const dialog = page.locator(selector)
      await dialog.waitFor()
      assert.deepEqual(await dialog.evaluate(node => [
        node.style.width, node.style.height, node.hasAttribute('data-floating-resizable'), getComputedStyle(node).resize,
      ]), ['', '', false, 'none'], name)
      const before = await dialog.boundingBox()
      await drag(before.x + before.width - 10, before.y + before.height - 10, -70, -60)
      assert.deepEqual(await dialog.boundingBox(), before, name)
      await close(dialog)
      fixedWindows.push(name)
    }

    await language('en')
    await fixed(panel.locator('.interface-size-action'), '.interface-size-dialog', 'pdfuck.interface-size-window.v1', 'interface-size')
    await fixed(page.locator('.new-document-button'), '.new-document-dialog', 'pdfuck.new-document-window.v1', 'new-document')
    const colors = panel.locator('.theme-color-trigger')
    const colorKey = 'pdfuck.modal-window.modal.theme-color-popover.v1'
    await fixed(colors.nth(0), '.theme-color-popover', colorKey, 'theme-color')
    await fixed(colors.nth(1), '.theme-color-popover', colorKey, 'paper-background')
    await fixed(page.locator('.memory-trigger'), '.memory-dialog', 'pdfuck.modal-window.memory-dialog.modal.v1', 'memory')

    await page.evaluate(() => {
      for (const key of ['pdfuck.modal-window.modal.open-pdf-dialog.v1', 'pdfuck.about-window.v1', 'pdfuck.modal-window.modal.page-selection-dialog.v1']) {
        localStorage.setItem(key, JSON.stringify({ width: 670, height: 450 }))
        localStorage.setItem(key + '.position', JSON.stringify({ left: 215, top: 120 }))
      }
    })
    const fills = []
    const stretches = async (dialog, content, state) => {
      await content.waitFor()
      const frame = await dialog.boundingBox()
      const before = await content.boundingBox()
      await drag(frame.x + frame.width - 10, frame.y + frame.height - 10, 180, 145)
      const after = await content.boundingBox()
      assert.ok(after.width - before.width >= 140 && after.height - before.height >= 115, JSON.stringify({ state, before, after }))
      const body = await dialog.locator(':scope > .window-scroll-body').boundingBox()
      const footer = await dialog.locator(':scope > .modal-actions').boundingBox()
      assert.ok(Math.abs(body.y + body.height - footer.y) < 2, state)
      assert.ok(footer.y - (after.y + after.height) >= 15 && footer.y - (after.y + after.height) < 80, state)
      fills.push(state)
    }
    const open = page.locator('.open-pdf-dialog')
    await page.locator('.open-button').click()
    await open.locator('.open-pdf-recent-item').first().waitFor()
    await stretches(open, open.locator('.open-pdf-recent'), 'recent-files')
    await open.locator('.open-pdf-recent-heading button').click()
    await page.locator('[aria-labelledby="confirm-dialog-title"] .modal-actions button').last().click()
    await stretches(open, open.locator('.open-pdf-empty'), 'empty-recent-files')
    await close(open)

    const setUpdate = updated => app.evaluate(({ ipcMain }, available) => {
      ipcMain.removeHandler('app:check-update')
      ipcMain.handle('app:check-update', () => available ? {
        status: 'available', currentVersion: '2.3.0', latestVersion: '2.3.1',
        releaseNotes: Array.from({ length: 40 }, (_, index) => `Paragraph ${index + 1} about the update.`).join('\n\n'),
      } : { status: 'unavailable', currentVersion: '2.3.0' })
    }, updated)
    const about = page.locator('.about-dialog')
    await setUpdate(false)
    await page.locator('.about-trigger').click()
    await about.locator('.modal-actions button').first().waitFor({ state: 'visible' })
    await stretches(about, about.locator('.about-overview'), 'about-overview')
    await setUpdate(true)
    await about.locator('.modal-actions button').first().click()
    const notes = about.locator('.release-notes-content')
    await notes.waitFor()
    // Start at the same baseline height with a long result as with the overview.
    let frame = await about.boundingBox()
    await drag(frame.x + frame.width - 10, frame.y + frame.height - 10, -180, -145)
    await stretches(about, notes, 'about-release-notes')
    assert.ok(await notes.evaluate(node => node.scrollHeight > node.clientHeight))
    await close(about)

    const exportDialog = page.locator('.page-selection-dialog')
    await nav.nth(3).click()
    await panel.locator('.tool-panel-action').filter({ hasText: 'Select Pages & Export…' }).click()
    const grid = exportDialog.locator('.page-selection-grid')
    await stretches(exportDialog, grid, 'export-page-grid')
    frame = await exportDialog.boundingBox()
    await drag(frame.x + frame.width - 10, frame.y + frame.height - 10, -460, -285)
    assert.ok((await exportDialog.boundingBox()).width < 440)
    assert.ok(await grid.evaluate(node => node.scrollHeight > node.clientHeight))
    const last = grid.getByRole('button').last()
    const selected = await last.getAttribute('aria-pressed')
    await last.click()
    assert.notEqual(await last.getAttribute('aria-pressed'), selected)
    const subtitleWeight = dialog => dialog.locator(':scope > :first-child p').evaluate(node => getComputedStyle(node).fontWeight)
    assert.equal(await subtitleWeight(exportDialog), '400')
    await close(exportDialog)

    await nav.nth(0).click()
    const bookmark = page.locator('.bookmark-recognition-dialog')
    const bookmarkAlignment = []
    for (const [locale, theme, size] of [['en', 'light', 12], ['ar', 'dark', 18]]) {
      await language(locale)
      await panel.locator('.segmented').nth(1).locator('button').nth(theme === 'dark' ? 1 : 0).click()
      await page.evaluate(size => {
        const key = 'pdfuck.interface-size.v1'
        localStorage.setItem(key, String(size))
        window.dispatchEvent(new StorageEvent('storage', { key }))
      }, size)
      await panel.locator('.recognize-bookmark-action').click()
      const metrics = await bookmark.locator('header.bookmark-recognition-heading').evaluate(node => {
        const { top, bottom } = node.getBoundingClientRect()
        const icon = node.querySelector('.bookmark-recognition-icon svg').getBoundingClientRect()
        const label = node.querySelector('h2').getBoundingClientRect()
        const rtl = getComputedStyle(node).direction === 'rtl'
        return {
          centered: Math.abs(icon.top + icon.bottom - top - bottom) <= 2,
          beforeTitle: rtl ? icon.left >= label.right : icon.right <= label.left,
          theme: document.documentElement.dataset.theme,
        }
      })
      assert.deepEqual(metrics, { centered: true, beforeTitle: true, theme })
      assert.equal(await subtitleWeight(bookmark), '400')
      await close(bookmark)
      bookmarkAlignment.push(locale)
    }
    assert.deepEqual(errors, [])
    const report = { fixedWindows, fills, exportScroll: true, subtitleWeight: 400, bookmarkAlignment }
    await fs.mkdir(output, { recursive: true })
    await fs.writeFile(path.join(output, 'ui.json'), JSON.stringify(report, null, 2) + '\n')
    console.log(report)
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
