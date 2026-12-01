const { app, utilityProcess } = require('electron')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { mkdtemp, readFile, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { PDFDocument, rgb } = require('pdf-lib')

async function check() {
  assert.equal(process.platform, 'win32')
  const printer = 'Microsoft Print to PDF'
  const device = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command',
    "Get-Printer -Name 'Microsoft Print to PDF' -ErrorAction Stop | Select-Object Name,DriverName,PortName | ConvertTo-Json -Compress"
  ], { encoding: 'utf8', windowsHide: true }))
  assert.equal(device.Name, printer)
  assert.equal(device.DriverName.toLowerCase(), printer.toLowerCase())
  assert.equal(device.PortName, 'PORTPROMPT:')

  const root = resolve(__dirname, '../..')
  const appPath = process.env.PDFUCK_PRINT_TEST_ASAR ? resolve(process.env.PDFUCK_PRINT_TEST_ASAR) : root
  const unpacked = appPath.replace(/app\.asar$/, 'app.asar.unpacked')
  const folder = await mkdtemp(join(tmpdir(), 'PDFuck-virtual-print-'))
  const dll = join(unpacked, 'node_modules/windows-pdf-printer-native/bin/pdfium.dll')
  const send = async command => {
    const worker = utilityProcess.fork(join(unpacked, 'out/main/windows-print-worker.js'), [], { stdio: 'inherit' })
    try {
      return await new Promise((resolvePrint, reject) => {
        const timer = setTimeout(() => reject(new Error('The print worker did not finish within 90 seconds')), 90_000)
        worker.once('exit', code => { clearTimeout(timer); reject(new Error(`Print worker exited with ${code}`)) })
        worker.once('error', error => { clearTimeout(timer); reject(new Error(String(error))) })
        worker.once('message', message => { clearTimeout(timer); resolvePrint(message) })
        worker.postMessage({ appPath, dll, ...command })
      })
    } finally { worker.kill() }
  }
  try {
    const files = []
    for (const [chunk, count] of [4, 1].entries()) {
      const pdf = await PDFDocument.create()
      for (let side = 0; side < count; side++) {
        pdf.addPage([595, 842]).drawRectangle({ x: 100, y: 100, width: 120, height: 60,
          color: rgb(chunk / 2, side / 4, 0.5) })
      }
      const path = join(folder, `chunk-${chunk}.pdf`)
      await writeFile(path, await pdf.save())
      files.push(path)
    }
    const outputFile = join(folder, 'printed.pdf')
    const options = { orientation: 1, paperSize: 9, duplex: 1, copies: 2, collate: true, quality: 150 }
    const result = await send({ files, name: 'PDFuck single-job virtual printer test', printer, outputFile, options })
    const { PrinterManager } = await import('windows-pdf-printer-native')
    let duplexReadback = null
    const duplexFailures = []
    for (const { name } of await PrinterManager.getAvailablePrinters()) {
      const caps = await PrinterManager.getPrinterCapabilities(name).catch(() => null)
      if (!caps?.supportsDuplex) continue
      const modes = []
      for (const duplex of [2, 3]) {
        modes.push(await send({ files: [], name: 'PDFuck duplex settings test', printer: name,
          options: { ...options, duplex }, inspectDuplex: true }))
      }
      if (modes.every(mode => mode.success)) {
        duplexReadback = modes.map(mode => mode.duplex)
        assert.deepEqual(duplexReadback, [2, 3])
        break
      }
      duplexFailures.push(...modes.filter(mode => !mode.success).map(mode => mode.error))
    }
    if (duplexFailures.length && !duplexReadback) assert.fail(JSON.stringify(duplexFailures))
    assert.equal(result.success, true, result.error)
    assert.ok(result.jobId > 0)
    for (let attempt = 0; attempt < 60; attempt++) {
      try {
        const printed = await PDFDocument.load(await readFile(outputFile))
        assert.equal(printed.getPageCount(), 10)
        console.log(JSON.stringify({ printer, jobId: result.jobId, chunks: files.length, copies: 2, printedPages: 10, duplexReadback, packaged: appPath !== root }))
        return
      } catch (error) {
        if (attempt === 59) throw error
        await new Promise(resolveWait => setTimeout(resolveWait, 500))
      }
    }
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  }
}

app.whenReady().then(check).then(() => app.exit(0), error => { console.error(error); app.exit(1) })
