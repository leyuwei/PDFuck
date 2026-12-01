const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join, resolve, dirname } = require('node:path')
const { _electron } = require('playwright')
const { PDFDocument, rgb } = require('pdf-lib')

const root = resolve(__dirname, '../..')
const executablePath = process.env.PDFUCK_SMOKE_EXECUTABLE
const duplex = { name: 'Print test device', displayName: 'Print test device', description: '', isDefault: true, supportsDuplex: true }
const simplex = { ...duplex, name: 'Print test simplex', supportsDuplex: false }
const languages = ['zh', 'en', 'ja', 'ru', 'es', 'fr', 'de', 'pt', 'ko', 'ar']

async function printedOrder(files) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const order = []
  for (const encoded of files) {
    const loading = getDocument({ data: Uint8Array.from(Buffer.from(encoded, 'base64')),
      standardFontDataUrl: join(root, 'node_modules/pdfjs-dist/standard_fonts/').replaceAll('\\', '/') })
    try {
      const document = await loading.promise
      for (let index = 1; index <= document.numPages; index++) {
        const page = await document.getPage(index)
        const content = await page.getTextContent()
        order.push(Number(content.items.map(item => item.str).join(' ').match(/PrintPage(\d+)/)?.[1] || 0))
      }
    } finally { await loading.destroy() }
  }
  return order
}

async function check() {
  const temporary = await fs.mkdtemp(join(tmpdir(), 'PDFuck-paper-options-'))
  const file = join(temporary, 'color-pages.pdf')
  let app
  try {
    const pdf = await PDFDocument.create()
    for (let index = 1; index <= 5; index++) {
      const page = pdf.addPage([595.28, 841.89])
      page.drawRectangle({ x: 110, y: 400, width: 200, height: 150, color: rgb(1, 0, 0) })
      page.drawText('PrintPage' + index, { x: 65, y: 700, size: 64 })
    }
    await fs.writeFile(file, await pdf.save())
    app = await _electron.launch({ executablePath: executablePath || require('electron'),
      args: [...(executablePath ? [] : [join(root, 'out/main/index.js')]), `--user-data-dir=${temporary}`, file],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: temporary, PDFUCK_TEST_UPDATE_VERSION: '2.2.7' } })
    await app.evaluate(({ BrowserWindow, ipcMain }, printers) => {
      const window = BrowserWindow.getAllWindows()[0]
      window.setMinimumSize(800, 600)
      window.setSize(880, 730)
      globalThis.paperOptionsTest = { printers, jobs: [], staged: new Map() }
      const state = globalThis.paperOptionsTest
      for (const channel of ['pdf:list-printers', 'pdf:print', 'pdf:print-begin', 'pdf:print-append', 'pdf:print-submit', 'pdf:print-cancel']) {
        ipcMain.removeHandler(channel)
      }
      const encode = bytes => Buffer.from(bytes).toString('base64')
      ipcMain.handle('pdf:list-printers', () => state.printers)
      ipcMain.handle('pdf:print', (_event, { data, options }) => {
        state.jobs.push({ options, files: [encode(data)] })
        return { status: 'printed' }
      })
      ipcMain.handle('pdf:print-begin', (_event, { options }) => {
        const id = 'test-job'
        state.staged.set(id, { options, files: [] })
        return id
      })
      ipcMain.handle('pdf:print-append', (_event, id, bytes) => state.staged.get(id).files.push(encode(bytes)))
      ipcMain.handle('pdf:print-submit', (_event, id) => { state.jobs.push(state.staged.get(id)); return { status: 'printed' } })
      ipcMain.handle('pdf:print-cancel', (_event, id) => state.staged.delete(id))
    }, [duplex, simplex])
    const page = await app.firstWindow()
    page.setDefaultTimeout(9000)
    await page.locator('.pdf-page').first().waitFor()
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    const view = page.locator('.nav-rail button').first()
    const openView = async () => { if (await view.getAttribute('aria-expanded') !== 'true') await view.click() }
    const dialog = page.locator('.print-options-dialog')
    const openPrint = async () => {
      await page.locator('.nav-rail button').nth(4).click()
      await dialog.locator('.print-paper-options').waitFor()
    }
    const closePrint = () => dialog.locator('.print-dialog-heading > button').click()
    const chooseLanguage = async language => {
      await page.locator('.tool-panel .language-picker-trigger').click()
      await page.locator('.tool-panel .language-picker-options button[lang="' + language + '"]').click()
    }
    const chooseSize = async index => {
      await page.locator('.interface-size-action').click()
      await page.locator('.interface-size-options button').nth(index).click()
      await page.locator('.interface-size-dialog .primary').click()
    }
    const layout = async () => dialog.locator('.print-paper-options').evaluate(options => {
      const bounds = options.closest('.print-controls').getBoundingClientRect()
      return [...options.querySelectorAll('label:has(.print-grayscale), label:has(.print-reverse-order)')].map(label => {
        const box = label.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(label.querySelector('span'))
        return {
          label: label.innerText.trim(), dark: Boolean(label.closest('.theme-dark')),
          font: getComputedStyle(label).fontSize,
          fits: box.left >= bounds.left - 1 && box.right <= bounds.right + 1 &&
            [...range.getClientRects()].every(rect => rect.left >= box.left - 1 && rect.right <= box.right + 1 &&
              rect.top >= box.top - 1 && rect.bottom <= box.bottom + 1)
        }
      })
    })
    const localized = new Set()
    let combinations = 0
    for (const [theme, dark] of [[0, false], [1, true]]) {
      await openView()
      await page.locator('.tool-panel .segmented').nth(1).locator('button').nth(theme).click()
      for (const locale of languages) {
        await openView()
        await chooseLanguage(locale)
        const sizes = locale === 'zh' || locale === 'en' ? [0, 1, 2, 3] : [3]
        const fontSizes = new Set()
        for (const size of sizes) {
          await openView()
          await chooseSize(size)
          await openPrint()
          const rows = await layout()
          assert.equal(rows.length, 2)
          assert.ok(rows.every(row => row.fits && row.dark === dark && row.label), JSON.stringify({ locale, size, rows }))
          localized.add(rows[0].label)
          fontSizes.add(rows[0].font)
          combinations++
          await closePrint()
        }
        assert.equal(fontSizes.size, sizes.length)
      }
    }
    assert.equal(localized.size, languages.length)

    await openView()
    await chooseLanguage('en')
    await openPrint()
    const options = dialog.locator('.print-paper-options')
    const gray = options.locator('.print-grayscale')
    const reverse = options.locator('.print-reverse-order')
    assert.equal(await gray.isChecked(), false)
    assert.equal(await reverse.isChecked(), false)
    await dialog.locator('.print-printer-select').selectOption(duplex.name)
    await dialog.locator('.print-duplex-select').selectOption('longEdge')
    await gray.check()
    await reverse.check()
    await dialog.locator('img.print-job-preview.grayscale').waitFor()
    assert.equal(await dialog.locator('img.print-job-preview').evaluate(image => getComputedStyle(image).filter), 'grayscale(1)')
    assert.match(await dialog.locator('.print-dialog-heading p').innerText(), /3 sheets/ )
    await dialog.getByRole('button', { name: 'Next print side' }).click()
    assert.equal(await dialog.locator('.print-preview nav span').innerText(), '2 / 6')
    await dialog.getByText('Blank back side', { exact: true }).waitFor()
    await dialog.locator('.print-dialog-actions button.primary').click()
    const jobs = async count => {
      for (let attempt = 0; attempt < 80; attempt++) {
        const captured = await app.evaluate(() => globalThis.paperOptionsTest.jobs)
        if (captured.length >= count) return captured
        await new Promise(wait => setTimeout(wait, 125))
      }
      throw new Error('Timed out waiting for prepared job')
    }
    const [auto] = await jobs(1)
    assert.equal(auto.options.grayscale, true)
    assert.equal(auto.options.reverseOrder, true)
    assert.equal(auto.options.duplex, 'longEdge')
    assert.equal(auto.files.length, 2)
    assert.deepEqual(await printedOrder(auto.files), [5, 0, 3, 4, 1, 2])

    await openPrint()
    await dialog.locator('.print-printer-select').selectOption(simplex.name)
    await dialog.locator('.print-manual-duplex-actions button').first().click()
    await options.locator('.print-reverse-order').check()
    await dialog.locator('.print-dialog-actions button.primary').click()
    const [, manual] = await jobs(2)
    assert.equal(manual.options.duplex, 'simplex')
    assert.deepEqual(await printedOrder(manual.files), [5, 3, 1])
    console.log(JSON.stringify({ layoutCombinations: combinations, languages: localized.size, duplex: [5, 0, 3, 4, 1, 2],
      manual: [5, 3, 1], packaged: Boolean(executablePath) }))
  } finally {
    await app?.close()
    if (dirname(resolve(temporary)) === resolve(tmpdir())) await fs.rm(temporary, { recursive: true, force: true, maxRetries: 5 })
  }
}

check().catch(error => { console.error(error); process.exitCode = 1 })
