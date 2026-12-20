const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { PDFDocument, rgb } = require('pdf-lib')
const { _electron } = require('playwright')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const destination = path.join(root, 'tests/output/release-2.3.2', executable ? 'packaged' : 'source')

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-232-'))
  let app
  try {
    const original = path.join(profile, 'A long test filename for checking the animation and draggable title bar around a document name.pdf')
    const source = await PDFDocument.create()
    for (const [index, color] of [rgb(.9,.1,.1), rgb(.1,.7,.1), rgb(.1,.1,.9), rgb(.5,.1,.6)].entries()) {
      const documentPage = source.addPage([720 + index * 10, 460])
      documentPage.drawRectangle({ x: 0, y: 0, width: documentPage.getWidth() / 2, height: documentPage.getHeight(), color })
      documentPage.drawText('Sample page ' + (index + 1), { x: 40, y: 220 })
    }
    const originalBytes = await source.save()
    await fs.writeFile(original, originalBytes)
    await fs.mkdir(destination, { recursive: true })
    app = await _electron.launch({
      executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), '--user-data-dir=' + profile, original],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile },
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(10000)
    const errors = []
    let alignedIcons = 0
    const assertHeadingIcon = async (heading, selector) => {
      const icon = heading.locator(selector).first()
      await icon.waitFor()
      const [row, mark] = await Promise.all([heading.boundingBox(), icon.boundingBox()])
      assert.ok(Math.abs(row.y + row.height / 2 - mark.y - mark.height / 2) <= 1.5,
        selector + ' is not vertically centred in ' + JSON.stringify(row))
      assert.ok(mark.x >= row.x && mark.x + mark.width <= row.x + row.width)
      const glyph = icon.locator('svg').first()
      if (await glyph.count()) {
        const drawn = await glyph.boundingBox()
        assert.ok(Math.abs(drawn.x + drawn.width / 2 - mark.x - mark.width / 2) < 1)
        assert.ok(Math.abs(drawn.y + drawn.height / 2 - mark.y - mark.height / 2) < 1)
      }
      alignedIcons++
    }
    const inspectHeading = async (trigger, selector, mark) => {
      await page.locator(trigger).click()
      const dialog = page.locator(selector)
      const title = dialog.locator(':scope > header').first()
      await assertHeadingIcon(title, mark)
      await title.locator('button').last().click()
      await dialog.waitFor({ state: 'hidden' })
    }
    page.on('pageerror', error => errors.push(error.message))
    const resize = (width, height) => app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setContentSize(...size), [width, height])
    await resize(1160, 820)
    await page.locator('.guide-card header button').click()
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    assert.equal(await page.locator('.about-trigger small').innerText(), 'v2.3.2')

    const picker = page.locator('.tool-panel .language-picker-trigger')
    const setLanguage = async language => {
      await picker.click()
      await page.locator('.tool-panel .language-picker-options button[lang="' + language + '"]').click()
      await page.waitForFunction(language => document.documentElement.lang === language, language)
    }
    await setLanguage('en')
    await page.waitForFunction(() => document.querySelector('.document-title')?.classList.contains('scrolling'))
    assert.equal(await page.locator('.titlebar').evaluate(node => getComputedStyle(node).webkitAppRegion), 'drag')
    assert.equal(await page.locator('.document-title').evaluate(node => getComputedStyle(node).webkitAppRegion), 'none')
    const copy = page.locator('.document-title-copy')
    const filename = await page.locator('.document-title-viewport').boundingBox()
    const setCursor = (x, y) => app.evaluate(({ BrowserWindow, screen }, point) => {
      const origin = BrowserWindow.getAllWindows()[0].getContentBounds()
      screen.getCursorScreenPoint = () => ({ x: origin.x + point[0], y: origin.y + point[1] })
    }, [x, y])
    await setCursor(-10, -10)
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.document-title-copy')).opacity === '0')
    assert.equal(await copy.evaluate(node => getComputedStyle(node).webkitAppRegion), 'drag')
    await setCursor(filename.x + 10, filename.y + filename.height / 2)
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.document-title-copy')).opacity === '1')
    assert.equal(await copy.evaluate(node => getComputedStyle(node).webkitAppRegion), 'no-drag')
    await copy.click()
    assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), path.basename(original))
    await setCursor(-10, -10)
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.document-title-copy')).opacity === '0')
    for (const size of [12, 14, 16, 18]) {
      await page.evaluate(size => {
        const key = 'pdfuck.interface-size.v1'
        localStorage.setItem(key, String(size))
        window.dispatchEvent(new StorageEvent('storage', { key }))
      }, size)
      assert.equal((await picker.boundingBox()).height, (await page.locator('.interface-size-action').boundingBox()).height)
    }

    await page.evaluate(() => {
      const key = 'pdfuck.print-window.v1'
      localStorage.setItem(key, JSON.stringify({ width: 760, height: 425 }))
      localStorage.setItem(key + '.position', JSON.stringify({ left: .7, top: .82, relative: true }))
    })
    await page.keyboard.press('Control+p')
    const print = page.locator('.print-options-dialog')
    await print.waitFor()
    await page.waitForFunction(() => document.querySelector('.print-options-dialog')?.style.height === '425px')
    const initial = await print.boundingBox()
    await resize(1030, 600)
    await page.waitForFunction(top => document.querySelector('.print-options-dialog').getBoundingClientRect().top < top - 60, initial.y)
    const narrow = await print.boundingBox()
    const header = print.locator('.print-dialog-heading')
    const bounds = await header.boundingBox()
    const x = bounds.x + bounds.width * .6, y = bounds.y + bounds.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 55, y - 26, { steps: 8 })
    await page.mouse.up()
    const moved = await print.boundingBox()
    assert.ok(moved.x < narrow.x - 30)
    assert.ok(moved.y < narrow.y - 15)
    assert.ok(Math.abs(moved.height - narrow.height) < 1)
    assert.ok(Math.abs(moved.width - narrow.width) < 1)
    await header.locator('button').focus()
    await page.waitForTimeout(1600)
    assert.equal(await page.locator('.app-button-hint').count(), 0)
    await header.locator('button').hover()
    await page.locator('.app-button-hint').waitFor()
    await page.mouse.move(moved.x + moved.width / 2, moved.y + 15)
    await page.locator('.app-button-hint').waitFor({ state: 'hidden' })
    await header.locator('button').click()
    await resize(1160, 820)
    await page.keyboard.press('Control+p')
    await print.waitFor()
    await page.waitForFunction(top => document.querySelector('.print-options-dialog').getBoundingClientRect().top > top + 35, moved.y)

    const textStyle = await print.locator('.print-printer-settings .button-label').evaluate(node => {
      const style = getComputedStyle(node)
      return { family: style.fontFamily, size: style.fontSize,
        nearbyFamily: getComputedStyle(document.querySelector('.print-quality-select')).fontFamily,
        nearbySize: getComputedStyle(document.querySelector('.print-quality-select')).fontSize }
    })
    assert.equal(textStyle.size, textStyle.nearbySize)
    assert.equal(textStyle.family, textStyle.nearbyFamily)
    await print.getByLabel(/^Paper size$/i).selectOption('custom')
    await print.getByLabel('Width (mm)', { exact: true }).fill('110')
    await print.getByLabel('Height (mm)', { exact: true }).fill('205')
    await print.locator('.print-orientation-field').getByRole('button', { name: 'Portrait' }).click()
    assert.equal(await print.locator('.print-page-shortcuts').evaluate(node => getComputedStyle(node).height),
      await print.locator('.print-orientation-field .print-orientation').evaluate(node => getComputedStyle(node).height))
    await print.locator('.print-page-shortcuts').getByRole('button', { name: 'Current page' }).click()
    await print.getByRole('button', { name: 'Fit height', exact: true }).click()
    await assertHeadingIcon(header, '.print-heading-icon')
    const anchorTrigger = print.locator('.print-anchor-trigger')
    const grid = print.locator('.print-anchor-grid')
    const [anchorLabelBox, anchorButtonBox] = await Promise.all([
      print.locator('#print-anchor-label').boundingBox(), anchorTrigger.boundingBox()
    ])
    assert.ok(Math.abs(anchorButtonBox.x - anchorLabelBox.x - anchorLabelBox.width - 8) <= 1)
    await grid.waitFor({ state: 'hidden' })
    await anchorTrigger.click()
    const [triggerBox, gridBox] = await Promise.all([anchorTrigger.boundingBox(), grid.boundingBox()])
    assert.ok(gridBox && Math.abs(gridBox.x - triggerBox.x) < 120 && Math.abs(gridBox.y - triggerBox.y) < 140)
    await grid.getByRole('button', { name: 'Bottom right', exact: true }).click()
    await grid.waitFor({ state: 'hidden' })
    assert.match(await anchorTrigger.innerText(), /Bottom right/)
    await anchorTrigger.press('Enter')
    assert.equal(await grid.getByRole('button', { name: 'Bottom right', exact: true }).getAttribute('aria-pressed'), 'true')
    await page.keyboard.press('Escape')
    await grid.waitFor({ state: 'hidden' })
    const tile = print.getByRole('checkbox', { name: 'Tile across sheets' })
    const margins = print.getByLabel('Margins', { exact: true })
    await tile.waitFor()
    assert.equal(await print.locator('.print-overflow').innerText(), 'Tile across sheets')
    const [marginBox, tileBox] = await Promise.all([margins.boundingBox(), print.locator('.print-overflow').boundingBox()])
    assert.ok(tileBox.y - marginBox.y - marginBox.height >= 11)
    const fill = print.getByRole('button', { name: 'Fill area', exact: true })
    await fill.click()
    await tile.waitFor({ state: 'hidden' })
    assert.equal(await fill.getAttribute('aria-pressed'), 'true')
    assert.equal((await print.locator('.print-preview nav span').innerText()).trim(), '1 / 1')
    await margins.selectOption({ label: 'No margins' })
    assert.equal(await margins.inputValue(), 'none')
    await print.getByRole('button', { name: 'Fit height', exact: true }).click()
    await tile.check()
    await margins.selectOption('custom')
    await print.getByLabel('Left (mm)', { exact: true }).fill('12')
    await page.waitForFunction(() => /1 \/ [2-9]/.test(document.querySelector('.print-preview nav span')?.textContent))
    const image = print.locator('.print-job-preview')
    await image.waitFor()
    const firstTile = await image.getAttribute('src')
    await print.locator('.print-preview nav button').last().click()
    await page.waitForFunction(previous => {
      const image = document.querySelector('.print-job-preview')
      return image && image.getAttribute('src') !== previous
    }, firstTile)
    await print.screenshot({ path: path.join(destination, 'print.png') })
    await print.locator('.print-dialog-heading button').click()

    await page.getByRole('button', { name: 'Dark', exact: true }).click()
    await setLanguage('ar')
    await page.keyboard.press('Control+p')
    await assertHeadingIcon(header, '.print-heading-icon')
    await print.locator('.print-anchor-trigger').click()
    await print.getByRole('button', { name: 'أسفل اليمين', exact: true }).waitFor()
    assert.equal(await print.evaluate(node => getComputedStyle(node).direction), 'rtl')
    assert.equal(await print.locator('.print-anchor-grid').evaluate(node => getComputedStyle(node).direction), 'ltr')
    assert.equal(await print.evaluate(node => Boolean(node.closest('.theme-dark'))), true)
    assert.notEqual(await print.locator('.print-controls').evaluate(node => getComputedStyle(node).backgroundColor), 'rgb(255, 255, 255)')
    await page.screenshot({ path: path.join(destination, 'print-dark-ar.png') })
    await page.keyboard.press('Escape')
    await print.locator('.print-dialog-heading button').click()
    await setLanguage('en')
    await page.getByRole('button', { name: 'Bright', exact: true }).click()

    await inspectHeading('.cache-settings-launch', '.cache-settings', 'svg.cache')
    await inspectHeading('.recognize-bookmark-action', '.bookmark-recognition-dialog', '.bookmark-recognition-icon')
    await page.locator('.nav-rail > button').nth(1).click()
    await inspectHeading('.tool-panel-action:has(svg.page_numbers)', '.page-number-dialog', 'span[aria-hidden="true"]')
    await inspectHeading('.tool-panel-action:has(svg.watermark)', '.watermark-dialog', 'span[aria-hidden="true"]')
    await page.locator('.tool-panel-action:has(svg.manage)').click()
    const manager = page.locator('.page-manager-dialog')
    await manager.locator('.page-manager-thumbnail img').first().waitFor()
    await assertHeadingIcon(manager.locator('.page-manager-heading'), '.page-manager-title-mark')
    const markBefore = async pageIndex => {
      const card = manager.locator('[data-page-manager-page="' + pageIndex + '"]')
      await card.scrollIntoViewIfNeeded()
      await card.click({ position: { x: 2, y: 70 }, button: 'right' })
      await page.locator('.context-menu').getByRole('button', { name: 'Prepare split here' }).click()
    }
    await markBefore(1)
    await markBefore(3)
    assert.equal(await manager.locator('.page-manager-split-marker').count(), 2)
    await manager.screenshot({ path: path.join(destination, 'storyboard.png') })

    const partBase = path.join(profile, 'parts.pdf')
    await app.evaluate(({ dialog }, partBase) => {
      let saveCalls = 0
      dialog.showSaveDialog = async () => ++saveCalls === 1 ? { canceled: true } : { canceled: false, filePath: partBase }
    }, partBase)
    const apply = manager.locator('.page-manager-footer-actions .primary')
    await apply.click()
    await page.waitForFunction(() => !document.querySelector('.page-manager-footer-actions .primary')?.disabled)
    assert.equal(await manager.locator('.page-manager-split-marker').count(), 2)
    await apply.click()
    await manager.waitFor({ state: 'hidden' })
    const outputs = await Promise.all(['001','002','003'].map(suffix => fs.readFile(path.join(profile, 'parts_' + suffix + '.pdf')).then(bytes => PDFDocument.load(bytes))))
    assert.deepEqual(outputs.map(file => file.getPages().map(page => page.getWidth())), [[720], [730, 740], [750]])
    assert.deepEqual(await fs.readFile(original), Buffer.from(originalBytes))
    await page.locator('.tool-panel-action:has(svg.manage)').click()
    const secondCard = manager.locator('[data-page-manager-page="1"]')
    await secondCard.locator('img').waitFor()
    await secondCard.click({ position: { x: 2, y: 70 }, button: 'right' })
    await page.locator('.context-menu').getByRole('button', { name: 'Insert blank page', exact: true }).click()
    await manager.locator('[data-page-manager-page="4"] .page-manager-blank-paper').waitFor()
    await manager.locator('.page-manager-close').click()
    assert.deepEqual(errors, [])

    const result = { version: '2.3.2', fontHeights: 4, filenameCopy: true, relativePosition: true, dragKeepsSize: true,
      deliberateHintOnly: true, customPrintPreview: true, tileNavigation: true, splitCancelAndRetry: true, gapInsert: true, rtlDark: true, anchorPopover: true, alignedIcons, exportedParts: 3, copyOnHover: true, printFollowupControls: true }
    await fs.writeFile(path.join(destination, 'ui.json'), JSON.stringify(result, null, 2))
    console.log(result)
  } finally {
    await app?.close().catch(() => undefined)
    await fs.rm(profile, { force: true, recursive: true, maxRetries: 3 }).catch(() => undefined)
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
