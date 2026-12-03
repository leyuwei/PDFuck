const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { _electron } = require('playwright')
const { algorithmFixture, archive, tableArchive, figureOriginal, tableOriginal } = require('./release-2.2.4-pdf.cjs')

const root = path.resolve(__dirname, '../..')
const version = require('../../package.json').version
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.2.4', executable ? 'packaged' : 'source')
const languages = ['zh', 'en', 'ja', 'ru', 'es', 'fr', 'de', 'pt', 'ko', 'ar']

async function main() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'pdfuck-224-ui-'))
  const result = { version, figureDrags: 0, tableDrags: 0, layoutCombinations: 0, algorithmJumps: 0 }
  let app
  try {
    await fs.mkdir(output, { recursive: true })
    const listing = await algorithmFixture(profile)
    app = await _electron.launch({ executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, archive],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile } })
    const page = await app.firstWindow()
    page.setDefaultTimeout(10000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1320, 870))
    assert.equal(await page.locator('.about-trigger small').innerText(), `v${version}`)
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    const view = page.locator('.tool-panel')
    const nav = page.locator('.nav-rail > button')
    const canvas = index => page.locator(`.pdf-page[data-page="${index}"] canvas[data-rendered="true"]`)
    async function open(file) {
      await app.evaluate(({ BrowserWindow }, name) => BrowserWindow.getAllWindows()[0].webContents.send('pdf:open-external', name), file)
      await page.waitForFunction(name => document.querySelector('.window-tab.current .window-tab-name')?.textContent === name, path.basename(file))
      await canvas(0).waitFor()
      const temporary = page.locator('.temporary-document-warning button')
      if (await temporary.isVisible()) await temporary.click()
    }
    const zoom = page.locator('input.zoom-value')
    const setZoom = async value => { await zoom.fill(String(value)); await zoom.press('Enter') }
    const firstPage = page.locator('.pdf-page[data-page="0"]')
    const toggle = view.locator('.reading-tools button').filter({ has:page.locator('svg.visual') })
    await canvas(0).waitFor()
    for (const [file, label] of [[archive, 'Fig. 7'], ...(figureOriginal ? [[figureOriginal, 'Fig. 3']] : [])]) {
      if (file !== archive) await open(file)
      await canvas(0).scrollIntoViewIfNeeded()
      await setZoom(90)
      await toggle.click()
      await firstPage.locator(`.page-visual-region[data-visual-label="${label}"]`).waitFor()
      const map = await firstPage.boundingBox()
      const start = {x:map.x + 220 * .9, y:map.y + 377 * .9}
      const end = {x:map.x + 98 * .9, y:map.y + 122 * .9}
      for (const [from, to] of [[start, end], [end, start]]) {
        await page.mouse.move(from.x, from.y)
        await page.mouse.down()
        await page.mouse.move(to.x, to.y, {steps: 18})
        await page.mouse.up()
        await firstPage.locator('.text-selection').first().waitFor()
        const boxes = await firstPage.locator('.text-selection').evaluateAll(nodes => nodes.map(node =>
          [node.offsetLeft, node.offsetTop, node.offsetWidth]))
        assert.ok(boxes.some(([x,y]) => x < 160 * .9 && y < 135 * .9), 'highlight reaches the upper-left diagram')
        assert.ok(boxes.some(([x,y,w]) => x + w > 520 * .9 && y > 350 * .9), 'highlight includes the full first caption line')
        result.figureDrags++
      }
    }
    console.log('Figure drags:', result.figureDrags)

    for (const file of [tableArchive, ...(tableOriginal ? [tableOriginal] : [])]) {
      await open(file)
      await setZoom(90)
      await firstPage.locator('.text-map span').first().waitFor({state:'attached'})
      const map = await firstPage.boundingBox()
      for (const [ax, ay, bx, by, left, right] of [
        [285,365,160,456,247.8,503.3], [460,521,155,314,247.8,503.3], [160,390,430,495,134.4,247.8]
      ]) {
        await page.mouse.move(map.x + ax * .9, map.y + ay * .9)
        await page.mouse.down()
        await page.mouse.move(map.x + bx * .9, map.y + by * .9, {steps:16})
        await page.mouse.up()
        await firstPage.locator('.text-selection').first().waitFor()
        const boxes = await firstPage.locator('.text-selection').evaluateAll(nodes => nodes.map(node =>
          [node.offsetLeft, node.offsetTop, node.offsetWidth, node.offsetHeight]))
        assert.ok(boxes.length >= 2)
        assert.ok(boxes.every(([x,y,w,h]) => x >= left * .9 - 1 && x + w <= right * .9 + 1 &&
          y >= 337.4 * .9 - 1 && y + h <= 555.7 * .9 + 1), 'selection stays inside its starting cell')
        result.tableDrags++
      }
    }
    console.log('Table drags:', result.tableDrags)

    await open(listing)
    await setZoom(90)
    await toggle.click()
    const link = label => page.locator('.visual-reference-mark[tabindex="0"]').and(page.locator(`[aria-label$="${label}"]`))
    const preview = page.locator('.visual-reference-preview')
    for (const [label, targetPage] of [['Algorithm 1', '2'], ['Algorithm II', '2'], ['Algoritmo 3', '3']]) {
      await link(label).click()
      await preview.locator('img').waitFor()
      assert.equal(await preview.locator('header strong').innerText(), label)
      await preview.locator('footer button').click()
      await page.locator(`.page-visual-region.algorithm[data-visual-label="${label}"]`).waitFor()
      await page.locator('.insight-focus-ring').first().waitFor()
      assert.equal(await page.locator('.page-controls input').inputValue(), targetPage)
      result.algorithmJumps++
      const pageInput = page.locator('.page-controls input')
      await pageInput.fill('1')
      await pageInput.press('Enter')
      await canvas(0).waitFor()
    }
    console.log('Algorithm jumps:', result.algorithmJumps)

    await nav.nth(1).click()
    await view.locator('.document-memo-launch').click()
    await nav.first().click()
    const memo = page.locator('.document-memo > header')
    const cache = page.locator('.cache-settings > header')
    await memo.waitFor()
    async function verifyHeadings(selectors) {
      const metrics = await page.evaluate(selectors => {
        const read = selector => {
          const element = document.querySelector(selector)
          const style = getComputedStyle(element)
          const rect = element.getBoundingClientRect()
          const controls = Array.from(element.querySelectorAll('button')).map(button => button.getBoundingClientRect())
          return {height:rect.height, background:style.backgroundColor, border:style.borderBottomColor, font:style.fontSize,
            within: controls.every(box => box.height > 0 && box.left >= rect.left - 1 && box.right <= rect.right + 1
              && box.top >= rect.top - 1 && box.bottom <= rect.bottom + 1)}
        }
        return Object.fromEntries(selectors.map(selector => [selector, read(selector)]))
      }, selectors)
      const reference = metrics['.document-memo > header']
      assert.ok(reference.height >= 32 && reference.height <= 34, JSON.stringify(reference))
      for (const selector of selectors) assert.deepEqual(metrics[selector], {...reference, within:true}, selector)
      return reference.background
    }

    await verifyHeadings(['.document-memo > header', '.insight-panel > header'])
    await page.locator('.insight-panel > header button').evaluate(element => element.click())
    const backgrounds = new Set()
    for (const [index, theme] of ['light', 'dark'].entries()) {
      await view.locator('.segmented').nth(1).locator('button').nth(index).click()
      await page.waitForFunction(theme => document.documentElement.dataset.theme === theme, theme)
      for (const language of languages) {
        await view.locator('.language-picker-trigger').click()
        await view.locator(`.language-picker-options button[lang="${language}"]`).click()
        assert.equal(await page.locator('html').getAttribute('dir'), language === 'ar' ? 'rtl' : 'ltr')
        await view.locator('.search-pdf-action').evaluate(element => element.click())
        const search = page.locator('.pdf-search-heading')
        await search.waitFor()
        await view.locator('.cache-settings-launch').evaluate(element => element.click())
        await cache.waitFor()
        for (const size of [12, 14, 16, 18]) {
          await page.evaluate(value => {
            const key = 'pdfuck.interface-size.v1'
            localStorage.setItem(key, value)
            window.dispatchEvent(new StorageEvent('storage', { key }))
          }, String(size))
          backgrounds.add(await verifyHeadings(['.document-memo > header', '.pdf-search-heading', '.cache-settings > header']))
          result.layoutCombinations++
        }
        if (theme === 'dark' && language === 'ar') await page.screenshot({ path: path.join(output, 'compact-headings-rtl.png') })
        await search.locator('button').evaluate(element => element.click())
        await cache.locator('button').evaluate(element => element.click())
      }
      console.log('Heading layouts:', theme, result.layoutCombinations)
    }
    assert.equal(backgrounds.size, 2)
    for (const [trigger, heading] of [
      ['.interface-size-action', '.interface-size-dialog > header'],
      ['.about-trigger', '.about-dialog > header'],
      ['.new-document-button', '.new-document-dialog > header'],
      ['.theme-color-trigger', '.theme-color-popover-heading']
    ]) {
      await page.locator(trigger).first().evaluate(element => element.click())
      await page.locator(heading).waitFor()
      await verifyHeadings(['.document-memo > header', heading])
      await page.locator(heading).locator('button').last().click()
    }
    assert.deepEqual(errors, [])
    await fs.writeFile(path.join(output, tableOriginal ? 'results-table-original.json' : figureOriginal ? 'results-figure-original.json' : 'results.json'),
      JSON.stringify(result, null, 2) + '\n')
    console.log(result)
  } catch (error) {
    console.error(error)
    throw error
  } finally {
    if (app) {
      const child = app.process()
      if (process.platform === 'win32' && child.exitCode === null) {
        spawnSync('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide:true, stdio:'ignore' })
      } else if (child.exitCode === null) child.kill()
      await app.close().catch(() => {})
    }
    await fs.rm(profile, { recursive: true, force: true, maxRetries: 6, retryDelay: 200 })
  }
}

main().catch(() => { process.exitCode = 1 })
