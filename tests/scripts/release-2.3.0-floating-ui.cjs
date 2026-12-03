const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { spawnSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { _electron } = require('playwright')
const { fixture } = require('./release-2.3.0-table.cjs')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.3.0-floating', executable ? 'packaged' : 'source')

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-230-floating-'))
  const result = { dialogs: [], pickerLayouts: 0, fixedActionGaps: [], scrollingActionGaps: [] }
  let app
  try {
    await fs.mkdir(output, { recursive: true })
    app = await _electron.launch({ executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, fixture],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile } })
    const page = await app.firstWindow()
    page.setDefaultTimeout(9000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1000, 720))
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    const guide = page.locator('.guide-card > header button')
    if (await guide.isVisible()) await guide.click()
    const nav = page.locator('.nav-rail > button')
    const panel = page.locator('.tool-panel')
    const tool = name => panel.locator('.tool-panel-action').filter({ has: page.locator(`svg.edit-tool-icon.${name}`) })

    async function verify(dialog, heading, content) {
      const part = dialog.locator(heading).first()
      await part.waitFor()
      const result = await part.evaluate((header, selector) => {
        const frame = header.parentElement
        const shell = frame.getBoundingClientRect(), bar = header.getBoundingClientRect()
        const style = getComputedStyle(frame)
        const close = Array.from(header.querySelectorAll('button')).at(-1)
        const button = close?.getBoundingClientRect()
        const content = selector && frame.querySelector(selector)
        return {
          top: Math.abs(bar.top - shell.top - parseFloat(style.borderTopWidth)),
          left: Math.abs(bar.left - shell.left - parseFloat(style.borderLeftWidth)),
          right: Math.abs(bar.right - shell.right + parseFloat(style.borderRightWidth)),
          height: bar.height,
          label: close?.getAttribute('aria-label'),
          contained: button && button.top >= bar.top && button.bottom <= bar.bottom &&
            button.left >= bar.left && button.right <= bar.right,
          padding: content ? getComputedStyle(content).paddingInlineStart : undefined,
        }
      }, content)
      assert.ok(result.top <= 1 && result.left <= 1 && result.right <= 1, JSON.stringify(result))
      assert.ok(result.height >= 32 && result.height <= 36 && result.label && result.contained, JSON.stringify(result))
      if (content) assert.equal(result.padding, '16px', `${content}: ${JSON.stringify(result)}`)
      return part.locator('button').last()
    }
    async function windowCheck(trigger, selector, content = ':scope > .window-scroll-body', heading = ':scope > :first-child') {
      await trigger.click()
      const dialog = page.locator(selector)
      const close = await verify(dialog, heading, content)
      const gap = await dialog.evaluate(frame => {
        const actions = frame.querySelector(':scope > .window-scroll-body + :is(footer, .modal-actions), :scope > .window-scroll-body > footer, :scope > .print-dialog-actions')
        if (!actions) {
          const inline = frame.querySelector(':scope > .window-scroll-body > :is(.modal-actions, .update-actions)')
          return inline ? { margin: getComputedStyle(inline).marginBlockStart } : null
        }
        const boundary = actions.getBoundingClientRect().top
        const first = Math.min(...Array.from(actions.querySelectorAll('button'), el => el.getBoundingClientRect().top))
        return { distance: first - boundary, padding: getComputedStyle(actions).paddingBlockStart,
          separator: getComputedStyle(actions).borderBlockStartWidth }
      })
      if (gap && 'distance' in gap) {
        assert.equal(gap.padding, '12px', `${selector}: ${JSON.stringify(gap)}`)
        assert.equal(gap.separator, '1px', selector)
        assert.ok(gap.distance >= 12, `${selector}: ${JSON.stringify(gap)}`)
        result.fixedActionGaps.push(selector)
      } else if (gap) {
        assert.ok(parseFloat(gap.margin) >= 12, `${selector}: ${JSON.stringify(gap)}`)
        result.scrollingActionGaps.push(selector)
      }
      await close.click()
      await dialog.waitFor({ state: 'hidden' })
      result.dialogs.push(selector)
    }

    await windowCheck(page.locator('.open-button'), '.open-pdf-dialog')
    await windowCheck(page.locator('.new-document-button'), '.new-document-dialog', '.new-document-choices')
    await windowCheck(page.locator('.about-trigger'), '.about-dialog')
    await windowCheck(panel.locator('.interface-size-action'), '.interface-size-dialog')
    await windowCheck(panel.locator('.cache-settings-launch'), '.cache-settings')
    await windowCheck(panel.locator('.search-pdf-action'), '.pdf-search-panel', '.pdf-search-input-row')
    await windowCheck(page.locator('.document-archives > button').first(), '.document-archives-popover', '.document-archives-body')
    await windowCheck(nav.nth(4), '.print-options-dialog', '.print-preview')
    await nav.nth(1).click()
    await windowCheck(tool('manage'), '.page-manager-dialog', '.page-manager-commandbar')
    await windowCheck(tool('page_numbers'), '.page-number-dialog')
    await windowCheck(tool('watermark'), '.watermark-dialog')
    await windowCheck(tool('ocr'), '.ocr-dialog')
    await nav.nth(2).click()
    await windowCheck(panel.locator('.translation-toggle'), '.translation-settings-dialog')
    await windowCheck(panel.locator('.drawing-board-launch'), '.drawing-board-window', '.drawing-board-toolbar')
    await nav.nth(0).click()

    const languagePicker = panel.locator('.language-picker-trigger')
    const color = panel.locator('.theme-color-trigger')
    assert.equal(await color.count(), 2)
    const pickers = [...await color.all(), languagePicker]
    for (const trigger of pickers) {
      const svg = trigger.locator('svg.picker-chevron')
      assert.equal(await svg.locator('path').getAttribute('stroke'), null)
      assert.equal(await svg.getAttribute('stroke'), 'currentColor')
      assert.equal(await svg.getAttribute('aria-hidden'), 'true')
      assert.ok(!(await trigger.innerText()).includes('⌄'))
    }
    for (const [index, theme] of ['light', 'dark'].entries()) {
      await panel.locator('.segmented').nth(1).locator('button').nth(index).click()
      await page.waitForFunction(value => document.documentElement.dataset.theme === value, theme)
      for (const language of ['zh','en','ja','ru','es','fr','de','pt','ko','ar']) {
        await languagePicker.click()
        assert.equal(await languagePicker.getAttribute('aria-expanded'), 'true')
        await panel.locator(`.language-picker-options button[lang="${language}"]`).click()
        for (const trigger of await color.all()) {
          await trigger.click()
          const dialog = page.locator('.theme-color-popover')
          for (const fontSize of [12, 14, 16, 18]) {
            await page.evaluate(size => {
              const key = 'pdfuck.interface-size.v1'
              localStorage.setItem(key, String(size))
              window.dispatchEvent(new StorageEvent('storage', { key }))
            }, fontSize)
            await verify(dialog, ':scope > header', ':scope > .window-scroll-body')
            assert.ok(await dialog.locator('.theme-color-field').isVisible())
            result.pickerLayouts++
          }
          if (theme === 'dark' && language === 'ar') {
            const name = await trigger.getAttribute('aria-label')
            await dialog.screenshot({ path: path.join(output, `color-${name === await color.first().getAttribute('aria-label') ? 'accent' : 'paper'}-rtl.png`) })
          }
          await dialog.locator('header button').click()
          await dialog.waitFor({ state: 'hidden' })
          assert.ok(await trigger.evaluate(el => document.activeElement === el))
        }
      }
    }
    await color.first().click()
    await page.locator('.theme-color-hex input').press('Escape')
    await page.locator('.theme-color-popover').waitFor({ state: 'hidden' })
    assert.ok(result.fixedActionGaps.length >= 5)
    assert.ok(result.scrollingActionGaps.length >= 5)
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
