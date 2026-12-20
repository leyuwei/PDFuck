const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { spawnSync } = require('node:child_process')
const { tmpdir } = require('node:os')
const path = require('node:path')
const { PDFDocument, StandardFonts } = require('pdf-lib')
const { _electron } = require('playwright')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.join(root, 'tests/output/release-2.3.0-caret', executable ? 'packaged' : 'source')

async function createFixture(file) {
  const document = await PDFDocument.create()
  const font = await document.embedFont(StandardFonts.Courier)
  const first = document.addPage([1250, 1200])
  const second = document.addPage([1250, 1200])
  document.addPage([1250, 1200])
  for (const [page, text, y] of [
    [first, 'ABCDEFGH', 1030], [first, 'XY', 970], [first, 'IJKLMNOP', 910],
    [first, 'BottomLine', 100], [second, 'SecondPage', 1060],
  ]) page.drawText(text, { x: 450, y, font, size: 22 })
  await fs.writeFile(file, await document.save())
}

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(), 'pdfuck-230-caret-'))
  const file = path.join(profile, 'sample.pdf')
  let app
  try {
    await createFixture(file)
    app = await _electron.launch({
      executablePath: executable || require('electron'),
      args: [...(executable ? [] : [path.join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, file],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile },
    })
    const page = await app.firstWindow()
    page.setDefaultTimeout(7000)
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    const version = executable ? await app.evaluate(({ app }) => app.getVersion()) : require('../../package.json').version
    assert.equal(version, '2.3.0')
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1080, 760))
    const guide = page.locator('.guide-card header button')
    const sheet = index => page.locator(`.pdf-page[data-page="${index}"]`)
    await sheet(0).locator('canvas[data-rendered="true"]').waitFor()
    if (await guide.isVisible()) await guide.click()
    const zoom = page.locator('input.zoom-value')
    await zoom.fill('100')
    await zoom.press('Enter')
    await page.waitForFunction(() => document.querySelector('.pdf-page')?.style.width === '1250px')
    const viewer = page.locator('.viewer')
    const setScroll = top => viewer.evaluate((node, y) => node.scrollTo({ left: 140, top: y, behavior: 'instant' }), top)
    const view = () => viewer.evaluate(node => ({ x: node.scrollLeft, y: node.scrollTop }))
    const word = text => page.locator('.text-map span', { hasText: text })
    const wordPoint = async (text, fraction) => {
      const { x, y, width, height } = await word(text).boundingBox()
      return { x: x + width * fraction, y: y + height / 2 }
    }
    const caret = index => sheet(index).locator('.text-caret').evaluate(node => ({
      x: parseFloat(node.style.left), y: parseFloat(node.style.top),
    }))
    const move = async (key, index = 0) => {
      const before = await view()
      await page.keyboard.press(key)
      const position = await caret(index)
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
      assert.deepEqual(await view(), before, key + ' must leave the viewport in place')
      return position
    }
    const near = (actual, expected) => assert.ok(Math.abs(actual - expected) <= 1.5, `${actual} ≈ ${expected}`)
    const drag = async (from, to) => {
      await page.mouse.move(from.x, from.y)
      await page.mouse.down()
      await page.mouse.move(to.x, to.y, { steps: 12 })
      await page.mouse.up()
      await page.locator('.pdf-selected-text').waitFor()
    }

    await word('ABCDEFGH').waitFor()
    await setScroll(75)
    const initial = await view()
    assert.ok(initial.x > 0 && initial.y > 0, 'Both axes should have room to scroll')
    const middle = await wordPoint('ABCDEFGH', .625)
    await page.mouse.click(middle.x, middle.y)
    const original = await caret(0)
    const right = await move('ArrowRight')
    assert.ok(right.x > original.x)
    near(right.y, original.y)
    assert.deepEqual(await move('ArrowLeft'), original)
    const down = await move('ArrowDown')
    assert.ok(down.y > original.y && down.x < original.x, 'Down clamps to the end of the short line')
    const thirdLine = await move('ArrowDown')
    assert.ok(thirdLine.y > down.y)
    near(thirdLine.x, original.x)
    assert.deepEqual(await move('ArrowUp'), down)
    assert.deepEqual(await move('ArrowUp'), original)
    assert.deepEqual(await move('ArrowUp'), original, 'The first line has no preceding line')
    await page.keyboard.press('Shift+ArrowRight')
    assert.match(await page.locator('.pdf-selected-text').innerText(), /F$/)
    await page.keyboard.press('Shift+ArrowDown')
    assert.match(await page.locator('.pdf-selected-text').innerText(), /FGH\s+XY$/)
    await app.evaluate(({ clipboard }) => {
      clipboard.writeText = text => { globalThis.testCaretClipboard = text }
    })
    const primary = process.platform === 'darwin' ? 'Meta' : 'Control'
    await page.keyboard.press(`${primary}+c`)
    let copied
    for (let attempt = 0; attempt < 30 && !copied; attempt += 1) {
      copied = await app.evaluate(() => globalThis.testCaretClipboard)
      if (!copied) await new Promise(resolve => setTimeout(resolve, 30))
    }
    assert.match(copied || '', /FGH\s+XY$/)
    assert.deepEqual(await move('ArrowUp'), right)
    const start = await wordPoint('ABCDEFGH', .25)
    const end = await wordPoint('ABCDEFGH', .875)
    for (const [from, to, key, expected] of [
      [start, end, 'ArrowLeft', start], [end, start, 'ArrowRight', end],
    ]) {
      await drag(from, to)
      near((await move(key)).x, expected.x - (await sheet(0).boundingBox()).x)
      assert.equal(await page.locator('.pdf-selected-text').count(), 0)
    }
    await page.mouse.dblclick(middle.x, middle.y)
    assert.match(await page.locator('.pdf-selected-text').innerText(), /ABCDEFGH$/)
    assert.ok((await move('ArrowRight')).x > right.x)
    await page.mouse.click(middle.x, middle.y)
    await page.keyboard.press('Escape')
    await move('ArrowDown')
    await page.waitForTimeout(250)
    assert.deepEqual(await view(), initial, 'Caret arrows must preserve both scroll offsets')

    await setScroll(1010)
    await word('SecondPage').waitFor()
    const crossPageView = await view()
    const second = await wordPoint('SecondPage', .3)
    await drag(await wordPoint('BottomLine', .4), second)
    assert.match(await page.locator('.pdf-selected-text').innerText(), /omLine\s+Sec/)
    near((await move('ArrowRight', 1)).x, second.x - (await sheet(1).boundingBox()).x)
    assert.equal(await sheet(1).evaluate(node => node === document.activeElement), true)
    await page.waitForTimeout(250)
    assert.deepEqual(await view(), crossPageView)

    await setScroll(2520)
    const blankView = await view()
    const viewport = await viewer.boundingBox()
    await page.mouse.click(viewport.x + viewport.width / 2, viewport.y + 140)
    assert.equal(await sheet(2).evaluate(node => node === document.activeElement), true)
    assert.equal(await page.locator('.text-caret').count(), 0)
    await page.keyboard.press('ArrowDown')
    await page.waitForFunction(y => document.querySelector('.viewer').scrollTop > y, blankView.y)
    assert.deepEqual(errors, [])
    const result = { version, directionalCaret: true, shiftSelection: true, copy: true, mouseSelection: true, crossPageSelection: true, viewportScrollingWithoutCaret: true }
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
