const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { spawnSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { PDFDocument, PDFHexString } = require('pdf-lib')
const { _electron } = require('playwright')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.3.0-annotation', executable ? 'packaged' : 'source')
const draft = 'Read this annotation draft / 批注草稿 / نص تجريبي'

async function createFixture(file) {
  const document = await PDFDocument.create()
  const page = document.addPage([612, 792])
  const quads = []
  for (let line = 0; line < 40; line++) {
    const y = 743 - line * 16
    page.drawText(`Sample line ${line + 1}. Review the records before approving the proposed changes.`, { x: 42, y, size: 13 })
    if (line >= 5 && line < 21) quads.push(42, y + 13, 498, y + 13, 42, y - 2, 498, y - 2)
  }
  page.node.addAnnot(document.context.register(document.context.obj({
    Type: 'Annot', Subtype: 'StrikeOut', NM: PDFHexString.fromText('review-sample'),
    Contents: PDFHexString.fromText('Review these sample rows'), Rect: [42, 421, 498, 676], QuadPoints: quads,
  })))
  await fs.writeFile(file, await document.save())
}

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-230-annotation-'))
  const file = path.join(profile, 'sample.pdf')
  const result = { layouts: 0, suggestionReopens: 0, draftReturns: 0 }
  let app
  try {
    await fs.mkdir(output, { recursive: true })
    await createFixture(file)
    app = await _electron.launch({
      executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, file],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile },
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(9000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1210, 780))
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    const guide = page.locator('.guide-card > header button')
    if (await guide.isVisible()) await guide.click()
    const nav = page.locator('.nav-rail > button')
    const panel = page.locator('.tool-panel')
    const dialog = page.locator('.annotation-dialog')
    const body = dialog.locator(':scope > .window-scroll-body')
    const heading = dialog.locator('.annotation-dialog-heading')
    const source = dialog.locator('.annotation-source')
    const button = dialog.locator('.annotation-ai-suggestion')
    const editor = dialog.locator('.annotation-editor-fields .rich-editor-content').first()
    const openSuggestion = async () => {
      await button.click()
      await dialog.locator('.annotation-suggestion-inline').waitFor()
      await dialog.locator('.suggestion-auto-context article').waitFor()
      await page.waitForFunction(() => document.querySelector('.annotation-dialog > .window-scroll-body')?.scrollTop === 0)
      assert.equal(await dialog.getAttribute('aria-modal'), 'false')
    }
    const position = el => el.evaluate(node => {
      const r = node.getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width }
    })
    const assertAligned = async (left, right) => {
      const [a, b] = await Promise.all([position(left), position(right)])
      assert.ok(Math.abs(a.left - b.left) <= 1 && Math.abs(a.right - b.right) <= 1, JSON.stringify({ a, b }))
    }

    await nav.nth(2).click()
    await panel.locator('.annotation-suggestion-toggle').click()
    for (const [language, theme, size] of [['zh', 'light', 14], ['de', 'light', 16], ['ar', 'dark', 18]]) {
      await nav.nth(0).click()
      await panel.locator('.language-picker-trigger').click()
      await panel.locator(`.language-picker-options button[lang="${language}"]`).click()
      await panel.locator('.segmented').nth(1).locator('button').nth(theme === 'dark' ? 1 : 0).click()
      await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, theme)
      await page.evaluate(size => {
        const key = 'pdfuck.interface-size.v1'
        localStorage.setItem(key, String(size))
        window.dispatchEvent(new StorageEvent('storage', { key }))
      }, size)
      await nav.nth(2).click()
      for (const width of [900, 445]) {
        await page.locator('.annotation-row .annotation-content-value').first().dblclick()
        await dialog.evaluate((node, width) => { node.style.width = `${width}px`; node.style.height = '470px' }, width)
        await dialog.locator('.annotation-source mark').first().waitFor()
        assert.ok((await dialog.locator('.annotation-source').innerText()).length > 650)
        await editor.fill(draft)
        assert.equal(await body.locator('.annotation-ai-suggestion').count(), 1, 'The AI action must scroll with the editing panel')
        assert.equal(await dialog.locator('.annotation-dialog-actions button').count(), 2)
        const firstAction = await position(dialog.locator('.annotation-dialog-actions button').first())
        assert.ok(firstAction.top - (await position(body)).bottom >= 12, 'Pinned actions need breathing room below the scrollport')
        await body.evaluate(el => { el.scrollTop = 0 })
        const originalButton = await position(button)
        assert.ok(originalButton.top >= (await position(body)).bottom, 'The small viewport should initially clip the scrollable action')
        const scrollBox = await position(body)
        await page.mouse.move(language === 'ar' ? scrollBox.right - 6 : scrollBox.left + 6, (scrollBox.top + scrollBox.bottom) / 2)
        await page.mouse.wheel(0, 700)
        await page.waitForFunction(() => document.querySelector('.annotation-dialog > .window-scroll-body')?.scrollTop > 0)
        assert.ok((await position(button)).top < originalButton.top)
        await assertAligned(source, button)
        assert.equal((await position(dialog.locator('.annotation-dialog-actions button').first())).top, firstAction.top)

        await openSuggestion()
        const embedded = dialog.locator('.annotation-suggestion-inline')
        const submit = embedded.locator('button.primary.wide')
        const sourcePosition = await position(source)
        const headingPosition = await position(heading)
        assert.ok(sourcePosition.top - headingPosition.bottom >= 15, 'Source starts below the title bar after entering suggestions')
        await assertAligned(source, embedded.locator('.suggestion-annotation'))
        await assertAligned(source, embedded.locator('.suggestion-auto-context'))
        await assertAligned(source, submit)
        assert.equal(await body.evaluate(el => el.scrollWidth - el.clientWidth), 0)
        for (const section of ['.annotation-source-passages', '.suggestion-auto-context article span', '.suggestion-contexts']) {
          assert.equal(await dialog.locator(section).evaluate(el => getComputedStyle(el).overflowY), 'visible')
        }
        if (language === 'ar' && width === 900) {
          await dialog.screenshot({ path: path.join(output, 'suggestion-rtl.png') })
        }
        await submit.scrollIntoViewIfNeeded()
        assert.ok(await submit.isEnabled())
        assert.ok(await body.evaluate(el => el.scrollTop > 0))
        await dialog.locator('.annotation-suggestion-back').click()
        assert.equal(await editor.innerText(), draft)
        assert.equal(await dialog.getAttribute('aria-modal'), 'true')
        result.draftReturns++
        await openSuggestion()
        result.suggestionReopens++
        await page.keyboard.press('Escape')
        assert.equal(await editor.innerText(), draft)
        await dialog.locator('.annotation-dialog-close').click()
        await dialog.waitFor({ state: 'hidden' })
        result.layouts++
      }
    }
    assert.deepEqual(errors, [])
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
