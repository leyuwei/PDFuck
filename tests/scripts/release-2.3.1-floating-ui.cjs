const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { PDFDocument, rgb } = require('pdf-lib')
const { _electron } = require('playwright')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.3.1', executable ? 'packaged' : 'source')
const languages = ['zh', 'en', 'ja', 'ru', 'es', 'fr', 'de', 'pt', 'ko', 'ar']

async function createFixture(file) {
  const pdf = await PDFDocument.create()
  const source = pdf.addPage([700, 1000])
  const target = pdf.addPage([700, 1000])
  source.drawText('See Fig. 2 for the result on the next page.', { x: 260, y: 695, size: 14 })
  target.drawRectangle({ x: 110, y: 190, width: 410, height: 155, color: rgb(.11, .32, .71) })
  target.drawText('Fig. 2: Sample panel.', { x: 110, y: 166, size: 13 })
  await fs.writeFile(file, await pdf.save())
}

// Measure laid-out glyphs, including wrapped and bidirectional text.
async function assertText(locator, context) {
  const metrics = await locator.evaluate(node => {
    const box = node.getBoundingClientRect()
    const range = document.createRange()
    range.selectNodeContents(node)
    const lines = Array.from(range.getClientRects()).filter(line => line.width && line.height)
    return {
      text: node.textContent,
      fits: lines.length > 0 && lines.every(line => line.top >= box.top - 1 && line.bottom <= box.bottom + 1 &&
        line.left >= box.left - 1 && line.right <= box.right + 1),
      height: box.height,
      font: Number.parseFloat(getComputedStyle(node).fontSize),
    }
  })
  assert.ok(metrics.fits, `${context}: ${JSON.stringify(metrics)}`)
  return metrics
}

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-231-layout-'))
  let app, page
  await fs.mkdir(output, { recursive: true })
  try {
    const file = path.join(profile, 'Floating windows.pdf')
    await createFixture(file)
    app = await _electron.launch({
      executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, file],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile },
    })
    page = await app.firstWindow()
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1180, 780))
    assert.equal(await page.locator('.about-trigger small').innerText(), 'v2.3.1')

    const guide = page.locator('.guide-card')
    const heading = guide.locator(':scope > header')
    const title = heading.locator('#guide-title')
    const guideBody = guide.locator('.guide-body')
    const skip = heading.locator('button')
    const panel = page.locator('.tool-panel')
    const viewer = page.locator('.viewer')
    const currentPage = page.locator('.page-controls input')
    const returnButton = page.locator('.viewer-notices > .pdf-link-return')
    const setLanguage = async (picker, language) => {
      await picker.locator('.language-picker-trigger').click()
      await picker.locator(`.language-picker-options button[lang="${language}"]`).click()
      await page.waitForFunction(value => document.documentElement.lang === value, language)
    }
    const setSize = size => page.evaluate(size => {
      const key = 'pdfuck.interface-size.v1'
      localStorage.setItem(key, String(size))
      window.dispatchEvent(new StorageEvent('storage', { key }))
    }, size)

    await skip.click()
    await page.locator('.pdf-page[data-page="0"] canvas[data-rendered="true"]').waitFor()
    await setLanguage(panel, 'de')
    await setSize(18)
    await panel.locator('.segmented').first().locator('button').nth(1).click()
    const zoom = page.locator('input.zoom-value')
    await zoom.fill('125')
    await zoom.press('Enter')
    await panel.locator('.reading-tools button:has(svg.visual)').click()
    await page.locator('.insight-panel header button').click()
    await viewer.evaluate(node => { node.scrollTop = 112 })
    await page.locator('.visual-reference-mark[tabindex="0"]').click()
    const preview = page.locator('.visual-reference-preview')
    await preview.locator('img').waitFor()
    await preview.evaluate(node => { node.style.width = '200px' })
    const jump = preview.locator('footer button')
    await assertText(preview.locator('header strong'), 'figure preview title')
    const jumpText = await assertText(jump, 'narrow figure preview')
    assert.ok(jumpText.height > 2 * jumpText.font, 'the German jump action wraps at 200px')
    await assertText(preview.locator('footer span'), 'figure page number')
    await preview.screenshot({ path: path.join(output, 'visual-preview.png'), animations: 'disabled' })
    const initialScroll = await viewer.evaluate(node => [node.scrollLeft, node.scrollTop])
    assert.ok(initialScroll[1] > 40, 'start inside the source page')
    await jump.click()
    await returnButton.waitFor()
    await page.waitForFunction(() => document.querySelector('.page-controls input').value === '2')
    await assertText(returnButton, 'normal-width return')
    await returnButton.click()
    await page.waitForFunction(() => document.querySelector('.page-controls input').value === '1')
    const returningScroll = await viewer.evaluate(node => [node.scrollLeft, node.scrollTop])
    assert.ok(returningScroll.every((offset, axis) => Math.abs(offset - initialScroll[axis]) < 2),
      `reading position: ${initialScroll} -> ${returningScroll}`)

    await page.locator('.visual-reference-mark[tabindex="0"]').click()
    await jump.click()
    await returnButton.waitFor()

    // Constrain the live overlay without moving its anchor, and keep a progress
    // status in the stack while inspecting each locale and preset.
    await returnButton.evaluate(node => {
      const stack = node.parentElement
      stack.style.setProperty('max-width', '195px')
      const progress = document.createElement('div')
      progress.className = 'reading-progress'
      const spinner = document.createElement('i')
      progress.append(spinner, 'Analyse des références et des abréviations en cours…')
      stack.insertBefore(progress, node)
    })
    await page.locator('.about-trigger').click()
    await page.locator('.about-guide-entry').click()
    await guide.evaluate(node => { Object.assign(node.style, { width: '280px', height: '235px' }) })

    const result = { version: '2.3.1', welcomeAndReturnLayouts: 0, practiceLayouts: 0, compactGuide: false,
      previewJump: true, stackedReadingStatus: false, returnsToOrigin: false }
    for (const [index, theme] of ['light', 'dark'].entries()) {
      await panel.locator('.segmented').nth(1).locator('button').nth(index).evaluate(node => node.click())
      await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, theme)
      for (const language of languages) {
        await setLanguage(guide, language)
        for (const size of [12, 14, 16, 18]) {
          const context = `${language}/${theme}/${size}`
          await setSize(size)
          const bodyFont = size === 14 ? 13 : size
          assert.equal((await assertText(title, context)).font, bodyFont + 4)
          assert.equal((await assertText(skip, context)).font, bodyFont)
          assert.equal((await assertText(heading.locator(':scope > span'), context)).font, bodyFont - 2)
          const label = await assertText(returnButton, context)
          assert.equal(label.font, bodyFont)
          assert.ok(label.height >= bodyFont * 1.35 + 21, `return button padding: ${context}`)
          const stackFits = await returnButton.evaluate(node => {
            const status = node.previousElementSibling
            const statusBox = status.getBoundingClientRect()
            return status.clientHeight > 30 && status.scrollWidth <= status.clientWidth &&
              node.getBoundingClientRect().top - statusBox.bottom >= 7
          })
          assert.ok(stackFits, `reading progress and return layout: ${context}`)
          const direction = await heading.evaluate(node => {
            const [label, skip] = Array.from(node.children, child => child.getBoundingClientRect())
            return label.left < skip.left ? 'ltr' : 'rtl'
          })
          assert.equal(direction, language === 'ar' ? 'rtl' : 'ltr')
          result.welcomeAndReturnLayouts++
        }
      }
    }
    result.stackedReadingStatus = true
    assert.equal(await guideBody.evaluate(node => node.scrollHeight > node.clientHeight), true)
    const titleBeforeScroll = await title.boundingBox()
    await guideBody.evaluate(node => { node.scrollTop = node.scrollHeight })
    assert.ok(await guideBody.evaluate(node => node.scrollTop > 0))
    assert.deepEqual(await title.boundingBox(), titleBeforeScroll)
    await guide.screenshot({ path: path.join(output, 'guide-welcome-rtl-dark.png') })

    await skip.click()
    await page.screenshot({ path: path.join(output, 'return-rtl-dark.png') })
    await returnButton.click()
    await page.waitForFunction(() => document.querySelector('.page-controls input').value === '1')
    result.returnsToOrigin = true
    await returnButton.waitFor({ state: 'detached' })

    await page.locator('.about-trigger').click()
    await page.locator('.about-guide-entry').click()
    await guide.locator('.guide-start').click()
    await page.locator('.feature-guide[data-step="workspace"]').waitFor()
    const practiceToggle = guide.locator('.guide-practice-actions button[aria-expanded]')
    for (const language of ['de', 'ar']) {
      await setLanguage(guide, language)
      await guide.evaluate(node => { Object.assign(node.style, { width: '280px', height: '250px' }) })
      assert.equal((await assertText(title, `practice ${language}`)).font, 22)
      assert.equal(await heading.locator('bdi').innerText(), '1/12')
      await assertText(practiceToggle, `practice action ${language}`)
      result.practiceLayouts++
    }
    await practiceToggle.click()
    assert.equal(await guide.evaluate(node => getComputedStyle(node).resize), 'none')
    assert.equal(await guide.locator('.language-picker').count(), 0)
    await assertText(title, 'compact guide')
    await practiceToggle.click()
    assert.equal(await guide.evaluate(node => getComputedStyle(node).resize), 'both')
    await guide.locator('.guide-actions .primary').click()
    assert.equal(await heading.locator('bdi').innerText(), '2/12')
    result.compactGuide = true
    await skip.press('Escape')
    await guide.waitFor({ state: 'detached' })
    assert.deepEqual(errors, [])
    await fs.writeFile(path.join(output, 'ui.json'), JSON.stringify(result, null, 2) + '\n')
    console.log(result)
  } catch (error) {
    await page?.screenshot({ path: path.join(output, 'failure.png') }).catch(() => {})
    throw error
  } finally {
    // The guide opens an unsaved practice PDF in this isolated test profile.
    await app?.evaluate(({ app }) => app.exit(0)).catch(() => {})
    await app?.close().catch(() => {})
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
