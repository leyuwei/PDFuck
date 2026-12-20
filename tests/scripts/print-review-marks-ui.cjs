const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { dirname, join, resolve } = require('node:path')
const { _electron } = require('playwright')
const { PDFDocument, rgb, PDFHexString } = require('pdf-lib')
const { createCanvas } = require('@napi-rs/canvas')

const root = resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const languages = ['zh', 'en', 'ja', 'ru', 'es', 'fr', 'de', 'pt', 'ko', 'ar']
const width = 595.28, height = 841.89
const printer = { name: 'In-memory print test', displayName: 'In-memory print test', description: '', isDefault: true, supportsDuplex: true }

async function fixture(path) {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([width, height])
  page.drawText('Original PDF content', { x: 50, y: 775, size: 16, color: rgb(0, 0, 0) })
  const add = annotation => page.node.addAnnot(pdf.context.register(pdf.context.obj({ Type: 'Annot', F: 4, ...annotation })))
  const quad = (left, bottom, right, top) => [left, top, right, top, left, bottom, right, bottom]
  const block = (r, g, b) => ({ N: pdf.context.register(pdf.context.flateStream(`${r} ${g} ${b} rg 0 0 20 20 re f`, {
    Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 20, 20], Resources: {}
  })) })
  add({ Subtype: 'Highlight', Rect: [55, 690, 250, 722], QuadPoints: quad(55, 690, 250, 722), C: [1, .9, 0], CA: .5 })
  add({ Subtype: 'StrikeOut', Rect: [55, 600, 250, 628], QuadPoints: quad(55, 600, 250, 628), C: [.9, 0, 0] })
  add({ Subtype: 'StrikeOut', Rect: [55, 520, 250, 548], QuadPoints: quad(55, 520, 250, 548), C: [0, .2, 1],
    Subj: PDFHexString.fromText('文本替换'), Contents: PDFHexString.fromText('proposed text') })
  add({ Subtype: 'Text', Rect: [100, 432, 160, 476], AP: block(1, .45, 0), Contents: PDFHexString.fromText('Free note') })
  add({ Subtype: 'Ink', Rect: [80, 310, 240, 350], InkList: [[95, 325, 130, 335, 180, 335, 218, 348]], C: [.1, .62, .53], BS: { W: 3 } })
  add({ Subtype: 'FreeText', Rect: [95, 217, 155, 262], AP: block(0, .55, 0), PDFuckText: 'true' })
  add({ Subtype: 'Stamp', Rect: [310, 560, 355, 604], AP: block(.8, 0, .7), F: 6 })
  await fs.writeFile(path, await pdf.save())
}

const samples = [
  { label: 'highlight', x: 130, y: 705, test: (r, g, b) => r > 190 && g > 170 && b < 210 },
  { label: 'delete', x: 130, y: 613, test: (r, g, b) => r > 165 && g < 100 && b < 100 },
  { label: 'replace', x: 130, y: 533, test: (r, g, b) => r < 100 && g < 115 && b > 170 },
  { label: 'free note', x: 130, y: 453, test: (r, g, b) => r > 210 && g > 60 && g < 160 && b < 70 },
  { label: 'ink', x: 150, y: 335, test: (r, g, b) => r < 105 && g > 105 && b > 90 && b < 190 },
  { label: 'added content', x: 120, y: 240, test: (r, g, b) => r < 75 && g > 100 && b < 75 },
  { label: 'invisible stamp', x: 330, y: 580, test: (r, g, b) => r > 140 && g < 70 && b > 100 }
]

async function checkOutput(base64, expected) {
  const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const loading = getDocument({ data: Uint8Array.from(Buffer.from(base64, 'base64')),
    standardFontDataUrl: join(root, 'node_modules/pdfjs-dist/standard_fonts/').replaceAll('\\', '/') })
  try {
    const pdf = await loading.promise
    assert.equal(pdf.numPages, 1)
    const page = await pdf.getPage(1)
    const viewport = page.getViewport({ scale: 1.3 })
    const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
    const context = canvas.getContext('2d')
    await page.render({ canvas, canvasContext: context, viewport }).promise
    assert.equal((await page.getAnnotations()).length, 0, 'review marks must already belong to the printable page content')
    const ratio = Math.min((width - 48) / width, (height - 48) / height)
    for (const { label, x, y, test } of samples) {
      const [vx, vy] = viewport.convertToViewportPoint(width / 2 + (x - width / 2) * ratio, height / 2 + (y - height / 2) * ratio)
      const pixels = context.getImageData(Math.round(vx) - 4, Math.round(vy) - 4, 9, 9).data
      let matches = 0
      for (let i = 0; i < pixels.length; i += 4) if (test(pixels[i], pixels[i + 1], pixels[i + 2])) matches++
      const visible = label === 'added content' || expected && label !== 'invisible stamp'
      assert.equal(matches > 3, visible, label + ' matched ' + matches + ' pixels with printAnnotations=' + expected)
    }
  } finally { await loading.destroy() }
}

async function main() {
  const profile = await fs.mkdtemp(join(tmpdir(), 'PDFuck-print-review-'))
  const path = join(profile, 'review.pdf')
  let app
  try {
    await fixture(path)
    app = await _electron.launch({ executablePath: executable || require('electron'),
      args: [...(executable ? [] : [join(root, 'out/main/index.js')]), `--user-data-dir=${profile}`, path],
      env: { ...process.env, PDFUCK_TEST_USER_DATA: profile, PDFUCK_TEST_UPDATE_VERSION: '2.2.7' } })
    await app.evaluate(({ ipcMain, BrowserWindow }, device) => {
      const window = BrowserWindow.getAllWindows()[0]
      window.setMinimumSize(800, 600)
      window.setSize(880, 730)
      globalThis.capturedReviewPrint = []
      for (const channel of ['pdf:list-printers', 'pdf:print', 'pdf:print-begin', 'pdf:print-append', 'pdf:print-submit', 'pdf:print-cancel']) ipcMain.removeHandler(channel)
      ipcMain.handle('pdf:list-printers', () => [device])
      ipcMain.handle('pdf:print', (_event, request) => {
        globalThis.capturedReviewPrint.push({ options: request.options, data: Buffer.from(request.data).toString('base64') })
        return { status: 'printed' }
      })
      ipcMain.handle('pdf:print-begin', () => { throw new Error('Unexpected staged print call') })
    }, printer)
    const page = await app.firstWindow()
    page.setDefaultTimeout(10000)
    await page.locator('.pdf-page').first().waitFor()
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    const view = page.locator('.nav-rail button').first()
    const dialog = page.locator('.print-options-dialog')
    const toggle = dialog.locator('.print-paper-options .print-annotations')
    const preview = dialog.locator('img.print-job-preview')
    const openPrint = async () => {
      await page.locator('.nav-rail button').nth(4).click()
      await toggle.waitFor()
    }
    const chooseLanguage = async lang => {
      if (await view.getAttribute('aria-expanded') !== 'true') await view.click()
      await page.locator('.tool-panel .language-picker-trigger').click()
      await page.locator(`.tool-panel .language-picker-options button[lang="${lang}"]`).click()
    }
    const labels = new Set()
    for (const language of languages) {
      await chooseLanguage(language)
      await openPrint()
      labels.add(await toggle.locator('xpath=..').innerText())
      assert.equal(await toggle.isChecked(), false)
      assert.ok(await toggle.locator('xpath=..').evaluate(label => {
        const clip = label.closest('.print-controls').getBoundingClientRect()
        const box = label.getBoundingClientRect()
        return box.left >= clip.left - 1 && box.right <= clip.right + 1 && label.scrollWidth <= label.clientWidth + 1
      }), language + ' checkbox does not fit')
      await dialog.locator('.print-dialog-heading > button').click()
    }
    assert.equal(labels.size, 10)

    await chooseLanguage('en')
    await openPrint()
    await preview.waitFor()
    const cleanPreview = await preview.getAttribute('src')
    await toggle.check()
    await page.waitForFunction(previous => {
      const image = document.querySelector('img.print-job-preview')
      return image?.complete && image.getAttribute('src') !== previous
    }, cleanPreview)
    await dialog.locator('.print-dialog-actions button.primary').click()
    const jobs = async count => {
      for (let attempt = 0; attempt < 100; attempt++) {
        const list = await app.evaluate(() => globalThis.capturedReviewPrint)
        if (list.length >= count) return list
        await new Promise(wait => setTimeout(wait, 100))
      }
      throw new Error('No captured print job')
    }
    const [marked] = await jobs(1)
    assert.equal(marked.options.printAnnotations, true)
    await checkOutput(marked.data, true)

    await openPrint()
    assert.equal(await toggle.isChecked(), false)
    await dialog.locator('.print-dialog-actions button.primary').click()
    const [, clean] = await jobs(2)
    assert.equal(clean.options.printAnnotations, false)
    await checkOutput(clean.data, false)
    console.log(JSON.stringify({ languages: labels.size, previewChanges: true, pixelsChecked: samples.length * 2, packaged: Boolean(executable) }))
  } finally {
    await app?.close()
    if (dirname(resolve(profile)) === resolve(tmpdir())) await fs.rm(profile, { recursive: true, force: true, maxRetries: 5 })
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
