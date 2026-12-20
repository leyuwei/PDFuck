const { app, utilityProcess } = require('electron')
const { join, resolve } = require('node:path')
const assert = require('node:assert/strict')

async function check() {
  const printer = process.env.PDFUCK_IPP_PROBE_PRINTER
  const systemQueues = process.argv.includes('--system-queues') ? JSON.parse(process.env.PDFUCK_SYSTEM_PRINT_QUEUES || '[]') : null
  assert.ok(systemQueues?.length || printer, 'Provide the exact Windows queue name to inspect')
  const appPath = process.env.PDFUCK_PRINT_TEST_ASAR
    ? resolve(process.env.PDFUCK_PRINT_TEST_ASAR) : resolve(__dirname, '../..')
  const unpacked = appPath.replace(/app\.asar$/, 'app.asar.unpacked')
  const results = []
  const checks = systemQueues?.map(queue => ({ printer: queue.name, type: queue.type, duplex: 'simplex' })) ||
    ['longEdge', 'shortEdge'].map(duplex => ({ printer, duplex }))
  for (const { printer: name, type, duplex } of checks) {
    const worker = utilityProcess.fork(join(unpacked, 'out/main/windows-print-worker.js'), [], { stdio: 'ignore' })
    try {
      const result = await new Promise((resolveProbe, reject) => {
        const timeout = setTimeout(() => reject(new Error('Printer capability probe timed out')), 20_000)
        worker.once('message', data => { clearTimeout(timeout); resolveProbe(data) })
        worker.once('exit', code => { clearTimeout(timeout); reject(new Error(`Print worker exited with ${code}`)) })
        worker.postMessage({ appPath, printer: name, name: 'PDFuck read-only queue validation', files: [], inspectIpp: true,
          dll: join(unpacked, 'node_modules/windows-pdf-printer-native/bin/pdfium.dll'),
          requested: { duplex, pageSize: 'A4', orientation: 'auto', copies: 2, quality: 300, multiPage: false,
            rows: 1, columns: 1, scale: 100, frame: false } })
      })
      assert.equal(result.success, true, result.error)
      if (systemQueues) {
        assert.equal(result.compatible, false, 'Unexpected compatibility override for ' + type)
        results.push({ type, route: 'system' })
      } else {
        assert.equal(result.compatible, true, 'No compatible URF route was found on this queue')
        results.push({ duplex, rasterDpi: result.rasterDpi })
      }
    } finally { worker.kill() }
  }
  console.log(JSON.stringify({ readOnly: true, verified: results }))
}

app.whenReady().then(check).then(() => app.exit(0), error => { console.error(error); app.exit(1) })
