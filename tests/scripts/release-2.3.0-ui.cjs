const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const { _electron } = require('playwright')
const { PDFDocument, degrees } = require('pdf-lib')
const { fixture } = require('./release-2.3.0-table.cjs')

const root = path.resolve(__dirname, '../..')
const version = require('../../package.json').version
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.3.0', executable ? 'packaged' : 'source')
const transparent = 'rgba(0, 0, 0, 0)'

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-230-ui-'))
  const input = path.join(profile, 'managed.pdf')
  const result = { version, tableDrags: 0, layoutCombinations: 0, windowButtons: 0, insertedBlankPages: 0 }
  let app
  try {
    await fs.mkdir(output, { recursive: true })
    const pdf = await PDFDocument.load(await fs.readFile(fixture))
    const rotated = pdf.addPage([360, 210])
    rotated.setRotation(degrees(90))
    rotated.drawText('Mixed-size page', { x: 35, y: 160 })
    await fs.writeFile(input, await pdf.save())
    app = await _electron.launch({ executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, input],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile } })
    const page = await app.firstWindow()
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const resize = (width, height) => app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), [width, height])
    await resize(1220, 860)
    assert.equal(await page.locator('.about-trigger small').innerText(), `v${version}`)
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    const firstPage = page.locator('.pdf-page[data-page="0"]')
    await firstPage.locator('canvas[data-rendered="true"]').waitFor()
    const zoom = page.locator('input.zoom-value')
    await zoom.fill('90')
    await zoom.press('Enter')
    await firstPage.locator('.text-map span').first().waitFor({ state: 'attached' })
    const paper = await firstPage.boundingBox()
    for (const [ax, ay, bx, by] of [[451,105,110,175], [486,220,550,58]]) {
      await page.mouse.move(paper.x + ax * .9, paper.y + ay * .9)
      await page.mouse.down()
      await page.mouse.move(paper.x + bx * .9, paper.y + by * .9, { steps: 14 })
      await page.mouse.up()
      await firstPage.locator('.text-selection').first().waitFor()
      const boxes = await firstPage.locator('.text-selection').evaluateAll(nodes =>
        nodes.map(node => [node.offsetLeft, node.offsetTop, node.offsetWidth, node.offsetHeight]))
      assert.ok(boxes.length >= 2 && boxes.every(([x,y,w,h]) =>
        x >= 441.6 * .9 - 1 && x + w <= 502.9 * .9 + 1 && y >= 28.5 * .9 - 1 && y + h <= 281.3 * .9 + 1))
      result.tableDrags++
    }

    const panel = page.locator('.tool-panel')
    const nav = page.locator('.nav-rail > button')
    const manager = page.locator('.page-manager-dialog')
    const managerTrigger = panel.locator('.tool-panel-action').filter({ has: page.locator('svg.manage') })
    const openManager = async () => {
      await managerTrigger.click()
      await manager.waitFor()
    }
    const closeManager = manager.locator('.page-manager-close')
    const card = id => manager.locator(`[data-page-manager-page="${id}"]`)
    const buttons = manager.locator('.page-manager-insert button')
    const zoomSelect = manager.locator('.page-manager-zoom select')
    const paint = async button => button.evaluate(element => {
      const style = getComputedStyle(element)
      return [style.backgroundColor, style.borderTopColor]
    })
    const checkButton = async button => {
      await page.mouse.move(8, 8)
      await page.waitForFunction(element => getComputedStyle(element).borderTopColor === 'rgba(0, 0, 0, 0)', await button.elementHandle())
      assert.deepEqual(await paint(button), [transparent, transparent])
      await button.hover()
      await page.waitForFunction(element => getComputedStyle(element).borderTopColor !== 'rgba(0, 0, 0, 0)', await button.elementHandle())
      const [background, border] = await paint(button)
      assert.equal(background, transparent)
      assert.notEqual(border, transparent)
      result.windowButtons++
    }

    await nav.nth(1).click()
    await openManager()
    await checkButton(closeManager)
    await card(1).locator('img').waitFor()
    await card(1).locator('.page-manager-thumbnail').click()
    const cardHeights = () => manager.locator('.page-manager-card').evaluateAll(cards => cards.map(card => card.clientHeight))
    const normal = await cardHeights()
    const normalImageHeight = await card(0).locator('img').evaluate(img => img.clientHeight)
    await zoomSelect.selectOption('50')
    assert.ok((await cardHeights()).every((height, index) => height < normal[index]))
    assert.ok(await card(0).locator('img').evaluate(img => img.clientHeight) < normalImageHeight)
    await zoomSelect.selectOption('200')
    assert.ok((await cardHeights()).every((height, index) => height > normal[index]))
    await zoomSelect.selectOption('100')
    await buttons.first().click()
    await buttons.last().click()
    assert.deepEqual(await manager.locator('.page-manager-card').evaluateAll(cards => cards.map(card => card.dataset.pageManagerPage)), ['0','2','3','1'])
    assert.equal(await manager.locator('.page-manager-blank-paper').count(), 3)
    await closeManager.click()
    await openManager()
    assert.equal(await manager.locator('.page-manager-card').count(), 2)
    await card(1).locator('img').waitFor()
    await card(1).locator('.page-manager-thumbnail').click()
    await buttons.last().click()
    await card(1).locator('.page-manager-thumbnail').click()
    await buttons.first().click()
    await manager.locator('.page-manager-footer-actions .primary').click()
    await manager.waitFor({ state: 'detached' })
    await page.locator('.quick-save').click()
    let saved
    for (let i = 0; i < 40; i++) {
      saved = await PDFDocument.load(await fs.readFile(input))
      if (saved.getPageCount() === 4) break
      await new Promise(resolve => setTimeout(resolve, 100))
    }
    assert.deepEqual(saved.getPages().map(p => [p.getWidth(), p.getHeight(), p.getRotation().angle]),
      [[pdf.getPage(0).getWidth(), pdf.getPage(0).getHeight(), 0], [210,360,0], [360,210,90], [210,360,0]])
    assert.ok(!saved.getPage(1).node.Contents() && !saved.getPage(3).node.Contents())
    result.insertedBlankPages = 2

    await nav.nth(0).click()
    const cacheTrigger = panel.locator('.cache-settings-launch')
    assert.equal(await cacheTrigger.locator('strong').evaluate(node => getComputedStyle(node).fontWeight), '400')
    await cacheTrigger.click()
    const cache = page.locator('.cache-settings')
    await checkButton(cache.locator('header button'))
    assert.ok((await cache.locator('button').evaluateAll(nodes => nodes.map(el => getComputedStyle(el).fontWeight))).every(weight => weight === '400'))
    await cache.locator('header button').click()
    await nav.nth(2).click()
    await panel.locator('.drawing-board-launch').click()
    const drawing = page.locator('.drawing-board-window header button')
    await checkButton(drawing.first())
    await checkButton(drawing.last())
    await drawing.last().click()
    await nav.nth(0).click()
    await resize(930, 710)
    for (const [index, theme] of ['light', 'dark'].entries()) {
      await panel.locator('.segmented').nth(1).locator('button').nth(index).click()
      await page.waitForFunction(value => document.documentElement.dataset.theme === value, theme)
      for (const language of ['zh', 'en', 'ja', 'ru', 'es', 'fr', 'de', 'pt', 'ko', 'ar']) {
        await panel.locator('.language-picker-trigger').click()
        await panel.locator(`.language-picker-options button[lang="${language}"]`).click()
        await nav.nth(1).click()
        await openManager()
        assert.equal(await page.locator('html').getAttribute('dir'), language === 'ar' ? 'rtl' : 'ltr')
        for (const size of [12, 14, 16, 18]) {
          await page.evaluate(value => {
            const key = 'pdfuck.interface-size.v1'
            localStorage.setItem(key, value)
            window.dispatchEvent(new StorageEvent('storage', { key }))
          }, String(size))
          for (const control of [zoomSelect, buttons.first(), buttons.last()]) {
            const [element, container] = await Promise.all([control.boundingBox(), manager.boundingBox()])
            assert.ok(element.width > 25 && element.height > 15 && element.x >= container.x &&
              element.x + element.width <= container.x + container.width + 1 && element.y >= container.y &&
              element.y + element.height < container.y + container.height - 50, `${language} ${theme} ${size}`)
          }
          const overlap = await manager.locator('.page-manager-commandbar').evaluate(bar => {
            const rects = Array.from(bar.children, el => el.getBoundingClientRect()).sort((a, b) => a.left - b.left)
            return rects.some((rect, index) => index > 0 && rects[index - 1].right > rect.left + 1 &&
              rects[index - 1].bottom > rect.top + 1 && rect.bottom > rects[index - 1].top + 1)
          })
          assert.equal(overlap, false, `${language} ${theme} ${size} command bar`)
          result.layoutCombinations++
        }
        if (language === 'ar' && theme === 'dark') await manager.screenshot({ path: path.join(output, 'page-manager-rtl.png') })
        await closeManager.click()
        await nav.nth(0).click()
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
