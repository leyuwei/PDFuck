const { app, utilityProcess } = require('electron')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { dirname, join, resolve } = require('node:path')
const { PDFDocument, rgb } = require('pdf-lib')
const { createCanvas } = require('@napi-rs/canvas')

async function check() {
  assert.equal(process.platform, 'win32')
  const printer = 'Microsoft Print to PDF'
  const device = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
    "Get-Printer -Name 'Microsoft Print to PDF' -ErrorAction Stop | Select-Object Name,DriverName,PortName | ConvertTo-Json -Compress"
  ], { encoding: 'utf8', windowsHide: true }))
  assert.equal(device.Name, printer)
  assert.equal(device.DriverName.toLowerCase(), printer.toLowerCase())
  assert.equal(device.PortName, 'PORTPROMPT:')

  const appPath = process.env.PDFUCK_PRINT_TEST_ASAR ? resolve(process.env.PDFUCK_PRINT_TEST_ASAR) : resolve(__dirname, '../..')
  const unpacked = appPath.replace(/app\.asar$/, 'app.asar.unpacked')
  const folder = await mkdtemp(join(tmpdir(), 'PDFuck-gray-virtual-'))
  let worker
  try {
    const pdf = await PDFDocument.create()
    for (const color of [rgb(1, 0, 0), rgb(0, 1, 0)]) {
      pdf.addPage([595.28, 841.89]).drawRectangle({ x: 140, y: 210, width: 310, height: 420, color })
    }
    const input = join(folder, 'color.pdf')
    const outputFile = join(folder, 'gray.pdf')
    await writeFile(input, await pdf.save())
    worker = utilityProcess.fork(join(unpacked, 'out/main/windows-print-worker.js'), [], { stdio: 'ignore' })
    const result = await new Promise((resolvePrint, reject) => {
      const timeout = setTimeout(() => reject(new Error('Timed out waiting for virtual printing')), 30_000)
      worker.once('message', response => { clearTimeout(timeout); resolvePrint(response) })
      worker.once('exit', code => { clearTimeout(timeout); reject(new Error(`Print worker exited with ${code}`)) })
      worker.postMessage({ appPath, dll: join(unpacked, 'node_modules/windows-pdf-printer-native/bin/pdfium.dll'),
        files: [input], name: 'PDFuck grayscale virtual test', printer, outputFile,
        options: { orientation: 1, paperSize: 9, duplex: 1, copies: 1, collate: false, quality: 150, grayscale: true } })
    })
    assert.equal(result.success, true, result.error)
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    let content
    for (let attempt = 0; attempt < 40 && !content; attempt++) {
      content = await readFile(outputFile).catch(() => null)
      if (!content?.includes(Buffer.from('%%EOF'))) { content = null; await new Promise(wait => setTimeout(wait, 250)) }
    }
    assert.ok(content, 'The virtual printer did not produce a complete PDF')
    const loading = getDocument({ data: Uint8Array.from(content) })
    try {
      const document = await loading.promise
      assert.equal(document.numPages, 2)
      const samples = []
      for (let pageNumber = 1; pageNumber <= 2; pageNumber++) {
        const page = await document.getPage(pageNumber)
        const viewport = page.getViewport({ scale: .5 })
        const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
        const context = canvas.getContext('2d')
        await page.render({ canvas, canvasContext: context, viewport }).promise
        const pixel = [...context.getImageData(Math.floor(viewport.width / 2), Math.floor(viewport.height / 2), 1, 1).data]
        assert.ok(Math.max(...pixel.slice(0, 3)) - Math.min(...pixel.slice(0, 3)) <= 1, `Page ${pageNumber} output is colored: ${pixel}`)
        assert.ok(pixel[0] > 10 && pixel[0] < 245, `Page ${pageNumber} lost its gray fill: ${pixel}`)
        samples.push(pixel[0])
      }
      assert.ok(samples[0] < samples[1], 'Distinct colors must keep their relative gray tones')
      console.log(JSON.stringify({ printer, pages: 2, grayscaleSamples: samples, jobId: result.jobId, packaged: appPath.endsWith('.asar') }))
    } finally { await loading.destroy() }
  } finally {
    worker?.kill()
    if (dirname(resolve(folder)) === resolve(tmpdir())) await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  }
}

app.whenReady().then(check).then(() => app.exit(0), error => { console.error(error); app.exit(1) })
