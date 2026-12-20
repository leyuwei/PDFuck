const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { spawnSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { PDFDocument, PDFHexString, rgb } = require('pdf-lib')
const { _electron } = require('playwright')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.3.0-window-resize', executable ? 'packaged' : 'source')

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-230-window-resize-'))
  const file = path.join(profile, 'sample.pdf')
  let app
  try {
    const pdf = await PDFDocument.create()
    const sheet = pdf.addPage([600, 790])
    sheet.drawText('See Fig. 2 for the diagram; compare Table 2 for the values.', { x: 50, y: 675, size: 14 })
    sheet.drawText('A German reference also points to Abb. 2. Fig. 99 is absent.', { x: 50, y: 635, size: 14 })
    sheet.node.addAnnot(pdf.context.register(pdf.context.obj({
      Type: 'Annot', Subtype: 'Text', Rect: [60, 660, 80, 680],
      NM: PDFHexString.fromText('review'), Contents: PDFHexString.fromText('Preserve this draft'),
    })))
    const figure = pdf.addPage([600, 790])
    figure.drawRectangle({ x: 57, y: 360, width: 440, height: 150, color: rgb(.1, .69, .34) })
    figure.drawText('Fig. 2. A green diagram.', { x: 57, y: 342, size: 12 })
    await fs.writeFile(file, await pdf.save())
    app = await _electron.launch({
      executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, file],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile },
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(8000)
    const resizeApp = (width, height) => app.evaluate(({ BrowserWindow }, [w, h]) =>
      BrowserWindow.getAllWindows()[0].setSize(w, h), [width, height])
    await resizeApp(1360, 950)
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    const guide = page.locator('.guide-card header button')
    const notice = page.locator('.temporary-document-warning button')
    if (await notice.isVisible()) await notice.click()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const windows = []
    const anchoredWindows = []
    const nav = page.locator('.nav-rail > button')
    const panel = page.locator('.tool-panel')
    const module = async index => {
      if (await nav.nth(index).getAttribute('aria-expanded') !== 'true') await nav.nth(index).click()
    }
    const tool = name => panel.locator('.tool-panel-action').filter({ has: page.locator(`svg.edit-tool-icon.${name}`) })
    const drag = async (x, y, dx, dy) => {
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + dx, y + dy, { steps: 8 })
      await page.mouse.up()
    }
    const heading = dialog => dialog.locator(':scope > :first-child')
    const bounds = async dialog => {
      const box = await dialog.boundingBox()
      assert.ok(box, 'Floating window must stay open during a drag')
      return box
    }
    async function titleLine(dialog, subtitle = false) {
      const metrics = await heading(dialog).evaluate(node => {
        const primary = node.querySelector('h1, h2, h3, b, strong') || node
        const secondary = primary.parentElement?.querySelector(':scope > :is(p, small)')
        const rect = node.getBoundingClientRect()
        const main = primary.getBoundingClientRect(), sub = secondary?.getBoundingClientRect()
        const lineCount = el => {
          const range = document.createRange()
          range.selectNodeContents(el)
          return new Set([...range.getClientRects()].filter(rect => rect.width > 0).map(rect => Math.round(rect.top))).size
        }
        const inside = box => box.top >= rect.top - 1 && box.bottom <= rect.bottom + 1
        return { primary: lineCount(primary), inside: inside(main), subtitle: sub ? lineCount(secondary) : null,
          aligned: sub && inside(sub) && Math.abs((main.top + main.bottom) - (sub.top + sub.bottom)) < 12,
          follows: sub && (getComputedStyle(node).direction === 'rtl' ? sub.right <= main.left + 1 : sub.left >= main.right - 1),
          buttons: [...node.querySelectorAll('button')].every(button => inside(button.getBoundingClientRect())),
        }
      })
      assert.equal(metrics.primary, 1, JSON.stringify(metrics))
      assert.ok(metrics.inside && metrics.buttons, JSON.stringify(metrics))
      if (subtitle) assert.ok(metrics.subtitle >= 1 && metrics.aligned && metrics.follows, JSON.stringify(metrics))
    }
    async function corner(dialog, { shrink = false, rtl = false } = {}) {
      await dialog.waitFor()
      const before = await bounds(dialog)
      const direction = shrink ? -1 : 1
      const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
      const useLeft = shrink ? rtl : rtl ? before.x >= 60 : viewport.width - before.x - before.width < 60
      const useTop = !shrink && viewport.height - before.y - before.height < 60
      const x = useLeft ? before.x + 9 : before.x + before.width - 9
      const y = useTop ? before.y + 9 : before.y + before.height - 9
      await drag(x, y, (useLeft ? -1 : 1) * direction * 85, (useTop ? -1 : 1) * direction * 70)
      const after = await bounds(dialog)
      const detail = JSON.stringify({ dialog: await dialog.getAttribute('class'), before, after })
      assert.ok((after.width - before.width) * direction >= 45, detail)
      assert.ok((after.height - before.height) * direction >= 40, detail)
      return after
    }
    async function check(trigger, name, options = {}) {
      if (trigger) await trigger.click()
      const dialog = page.locator(name)
      await dialog.waitFor()
      await titleLine(dialog, options.subtitle)
      await corner(dialog, options)
      await heading(dialog).locator('button').last().click()
      await dialog.waitFor({ state: 'hidden' })
      windows.push(name)
    }
    async function nativeCorner(dialog, shrink = true) {
      const before = await bounds(dialog)
      const direction = shrink ? -1 : 1
      await drag(before.x + before.width - 5, before.y + before.height - 5, 60 * direction, 50 * direction)
      const after = await bounds(dialog)
      const detail = JSON.stringify({ dialog: await dialog.getAttribute('class'), before, after })
      assert.ok((after.width - before.width) * direction >= 25 && (after.height - before.height) * direction >= 25, detail)
    }

    if (!await guide.isVisible()) {
      await page.locator('.about-trigger').click()
      await page.locator('.about-guide-entry').click()
    }
    await nativeCorner(page.locator('.guide-card'), false)
    await guide.click()
    anchoredWindows.push('.guide-card')

    const memory = page.locator('.memory-dialog')
    await page.locator('.memory-trigger').click()
    const expanded = await corner(memory)
    await drag(expanded.x + expanded.width / 2, expanded.y + 3, 0, -55)
    const taller = await bounds(memory)
    assert.ok(taller.height - expanded.height >= 45)
    assert.ok(Math.abs(expanded.y + expanded.height - taller.y - taller.height) <= 2)
    await drag(taller.x + 3, taller.y + taller.height / 2, -65, 0)
    const wider = await bounds(memory)
    assert.ok(wider.width - taller.width >= 55)
    assert.ok(Math.abs(taller.x + taller.width - wider.x - wider.width) <= 2)
    await heading(memory).locator('button').click()
    await page.locator('.memory-trigger').click()
    const restored = await bounds(memory)
    assert.ok(Math.abs(restored.width - wider.width) <= 2 && Math.abs(restored.height - wider.height) <= 2)
    await resizeApp(1080, 680)
    await page.waitForFunction(() => {
      const frame = document.querySelector('.memory-dialog')?.getBoundingClientRect()
      return innerHeight <= 685 && frame?.bottom <= innerHeight - 7 && frame?.right <= innerWidth - 7
    })
    await heading(memory).locator('button').click()
    await resizeApp(1360, 950)
    await page.waitForFunction(() => innerHeight >= 940)
    windows.push('.memory-dialog')

    await check(page.locator('.open-button'), '.open-pdf-dialog')
    await check(page.locator('.new-document-button'), '.new-document-dialog')
    await check(page.locator('.about-trigger'), '.about-dialog')
    await check(panel.locator('.interface-size-action'), '.interface-size-dialog')
    await check(panel.locator('.cache-settings-launch'), '.cache-settings')
    await check(panel.locator('.search-pdf-action'), '.pdf-search-panel')
    await check(panel.locator('.recognize-bookmark-action'), '.bookmark-recognition-dialog', { subtitle: true })
    await check(page.locator('.document-archives > button').first(), '.document-archives-popover')
    await check(panel.locator('.theme-color-trigger').first(), '.theme-color-popover')
    await check(nav.nth(4), '.print-options-dialog', { shrink: true, subtitle: true })
    await module(1)
    await check(tool('manage'), '.page-manager-dialog', { shrink: true, subtitle: true })
    await check(tool('page_numbers'), '.page-number-dialog', { subtitle: true })
    await check(tool('watermark'), '.watermark-dialog')
    await check(panel.locator('.document-memo-launch'), '.document-memo', { shrink: true })
    await module(2)
    await check(panel.locator('.translation-toggle'), '.translation-settings-dialog')
    await check(panel.locator('.drawing-board-launch'), '.drawing-board-window', { shrink: true })

    await page.locator('.annotation-content-value').first().dblclick()
    const annotation = page.locator('.annotation-dialog')
    const draft = annotation.locator('.rich-editor-content').first()
    await draft.fill('Draft after resizing')
    await corner(annotation)
    assert.equal(await draft.innerText(), 'Draft after resizing')
    await heading(annotation).locator('button').last().click()
    windows.push('.annotation-dialog')
    await panel.locator('.annotation-view-settings button[role="radio"]').nth(1).click()
    await page.locator('.pdf-page .annotation-hit').first().click()
    const inline = page.locator('.inline-annotation')
    await inline.waitFor()
    await nativeCorner(inline)
    await heading(inline).locator('button').click()
    anchoredWindows.push('.inline-annotation')
    await module(0)
    await panel.locator('.language-picker-trigger').click()
    await panel.locator('.language-picker-options button[lang="en"]').click()
    await panel.locator('.segmented').first().locator('button').nth(1).click()
    const zoom = page.locator('input.zoom-value')
    await zoom.fill('100')
    await zoom.press('Enter')
    await panel.locator('.reading-tools button').filter({ has: page.locator('svg.visual') }).click()
    await page.locator('.visual-reference-mark[tabindex="0"]').first().click()
    const visual = page.locator('.visual-reference-preview')
    await visual.locator('img').waitFor()
    await titleLine(visual, true)
    await nativeCorner(visual)
    await heading(visual).locator('button').click()
    anchoredWindows.push('.visual-reference-preview')

    let combinations = 0
    for (const [language, theme, size] of [['zh', 'light', 12], ['de', 'dark', 14], ['ru', 'light', 16], ['ar', 'dark', 18]]) {
      await module(0)
      await panel.locator('.language-picker-trigger').click()
      await panel.locator(`.language-picker-options button[lang="${language}"]`).click()
      await panel.locator('.segmented').nth(1).locator('button').nth(theme === 'dark' ? 1 : 0).click()
      await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, theme)
      await page.evaluate(size => {
        const key = 'pdfuck.interface-size.v1'
        localStorage.setItem(key, String(size))
        window.dispatchEvent(new StorageEvent('storage', { key }))
        localStorage.removeItem('pdfuck.modal-window.bookmark-recognition-dialog.modal.v1')
        localStorage.removeItem('pdfuck.modal-window.bookmark-recognition-dialog.modal.v1.position')
      }, size)
      const bookmark = page.locator('.bookmark-recognition-dialog')
      await panel.locator('.recognize-bookmark-action').click()
      await titleLine(bookmark, true)
      await corner(bookmark, { rtl: language === 'ar' })
      await titleLine(bookmark, true)
      if (language === 'ar') {
        await fs.mkdir(output, { recursive: true })
        await bookmark.screenshot({ path: path.join(output, 'title-rtl.png') })
      }
      await heading(bookmark).locator('button').last().click()
      combinations += 1
    }
    assert.deepEqual(errors, [])
    const result = { windows, anchoredWindows, combinations, edges: ['top', 'left', 'corner'],
      restored: true, fitsViewport: true, preservesDraft: true }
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
