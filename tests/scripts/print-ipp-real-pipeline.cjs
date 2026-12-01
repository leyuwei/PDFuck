const { app, utilityProcess } = require('electron')
const assert = require('node:assert/strict')
const { createServer } = require('node:http')
const { mkdtemp, rm, writeFile } = require('node:fs/promises')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { PDFDocument } = require('pdf-lib')
const { isIP } = require('node:net')
const { execFileSync } = require('node:child_process')

const uuid = '16a65700-007c-1000-bb49-74da783f00b0'
const physical = process.argv.includes('--one-physical-test')
const requested = { duplex: 'longEdge', pageSize: 'A4', orientation: 'auto', copies: 1, quality: 300,
  multiPage: false, rows: 1, columns: 1, scale: 100, frame: false }
const selected = process.env.PDFUCK_IPP_PROBE_PRINTER
const appPath = process.env.PDFUCK_PRINT_TEST_ASAR ? resolve(process.env.PDFUCK_PRINT_TEST_ASAR) : resolve(__dirname, '../..')
const unpacked = appPath.replace(/app\.asar$/, 'app.asar.unpacked')
const target = join(unpacked, 'out/main/windows-print-worker.js')

function attr(tag, name, value) {
  const k = Buffer.from(name)
  const v = typeof value === 'number' ? Buffer.of(0, 0, 0, value) : Buffer.from(value)
  return Buffer.concat([Buffer.of(tag, 0, k.length), k, Buffer.of(0, v.length), v])
}

function jobIdAttribute(id) {
  const encoded = attr(0x21, 'job-id', 0)
  encoded.writeUInt32BE(id, encoded.length - 4)
  return encoded
}

async function deviceJob(url, jobId) {
  const wanted = ['job-state', 'job-state-reasons', 'job-impressions-completed', 'job-media-sheets-completed']
  const request = Buffer.concat([Buffer.of(2, 0, 0, 9, 0, 0, 0, 1, 1),
    attr(0x47, 'attributes-charset', 'utf-8'), attr(0x48, 'attributes-natural-language', 'en'),
    attr(0x45, 'printer-uri', url.replace(/^http:/, 'ipp:')), jobIdAttribute(jobId),
    ...wanted.map((key, index) => attr(0x44, index ? '' : 'requested-attributes', key)), Buffer.of(3)])
  const reply = await fetch(url, { method: 'POST', body: request, signal: AbortSignal.timeout(2500), redirect: 'error',
    headers: { 'Content-Type': 'application/ipp', Connection: 'close' } })
  const bytes = Buffer.from(await reply.arrayBuffer())
  if (!reply.ok || bytes.readUInt16BE(2) >= 0x100) return null
  const values = {}
  let name = ''
  for (let i = 8; i < bytes.length;) {
    const tag = bytes[i++]
    if (tag === 3) break
    if (tag < 0x10) continue
    const n = bytes.readUInt16BE(i)
    i += 2
    if (n) name = bytes.toString('utf8', i, i + n)
    i += n
    const length = bytes.readUInt16BE(i)
    i += 2
    if (wanted.includes(name) && tag >= 0x20) {
      values[name] = tag === 0x21 || tag === 0x23 ? bytes.readUInt32BE(i) : bytes.toString('utf8', i, i + length)
    }
    i += length
  }
  return values
}

async function check() {
  assert.equal(process.platform, 'win32')
  assert.ok(!physical || selected, 'Specify the onboard Windows IPP printer name explicitly')
  const folder = await mkdtemp(join(tmpdir(), 'PDFuck-duplex-probe-'))
  const requests = []
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    const op = body.readUInt16BE(2)
    requests.push({ op, body, length: Number(req.headers['content-length']) })
    const header = Buffer.concat([body.subarray(0, 2), Buffer.of(0, 0), body.subarray(4, 8), Buffer.of(op === 11 ? 4 : 2)])
    const attrs = op === 11 ? [attr(0x45, 'printer-uuid', 'urn:uuid:' + uuid),
      attr(0x49, 'document-format-supported', 'image/urf'), attr(0x49, '', 'application/PCLm'),
      attr(0x44, 'urf-supported', 'W8'), attr(0x44, '', 'RS300'), attr(0x44, '', 'DM1'), attr(0x44, '', 'PQ4'),
      attr(0x44, 'sides-supported', 'two-sided-long-edge'), attr(0x44, 'media-supported', 'iso_a4_210x297mm')]
      : op === 2 ? [attr(0x21, 'job-id', 27), attr(0x23, 'job-state', 5)]
        : op === 9 ? [attr(0x23, 'job-state', 9)] : []
    res.setHeader('Content-Type', 'application/ipp')
    res.setHeader('Connection', 'close')
    res.end(Buffer.concat([header, ...attrs, Buffer.of(3)]))
  })
  let worker, deviceUrl
  try {
    if (physical) {
      const q = JSON.parse(execFileSync('powershell.exe', ['-NoProfile', '-Command',
        `
          $q = Get-Printer | Where-Object Name -ceq $env:PDFUCK_IPP_PROBE_PRINTER | Select-Object -First 1
          $loc = (Get-PnpDeviceProperty -InstanceId ('SWD\\PRINTENUM\\' + $q.PortName) -KeyName 'DEVPKEY_Device_LocationInfo').Data
          [pscustomobject]@{ Name = $q.Name; DriverName = $q.DriverName; PortName = $q.PortName; Location = $loc } | ConvertTo-Json -Compress
        `
      ], { encoding: 'utf8', windowsHide: true }))
      assert.equal(q.Name, selected)
      assert.equal(q.DriverName, 'Microsoft IPP Class Driver')
      assert.match(q.PortName, /^WSD-/)
      const host = new URL(q.Location).hostname
      assert.equal(isIP(host), 4)
      assert.match(host, /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/)
      deviceUrl = `http://${host}:631/ipp/print`
    } else {
      await new Promise(resolveListen => server.listen(0, '127.0.0.1', resolveListen))
    }
    const pdf = await PDFDocument.create()
    for (const face of ['FRONT / 1', 'BACK / 2']) {
      pdf.addPage([595.28, 841.89]).drawText('PDFuck duplex verification - ' + face, { x: 72, y: 740, size: 18 })
    }
    const file = join(folder, 'synthetic-duplex.pdf')
    await writeFile(file, await pdf.save())
    const entry = join(folder, 'probe.cjs')
    await writeFile(entry, `
      const fs = require('node:fs'), Module = require('node:module')
      const [filename, endpoint] = process.argv.slice(2)
      let code = fs.readFileSync(filename, 'utf8')
      if (endpoint) {
        const line = /await windowsIppRasterPrinter\\(printer, requested\\d*\\)/
        if (!line.test(code)) throw new Error('The production listener to probe was not found')
        code = code.replace(line, (source) => source.replace(/await .+/, 'await getIppRasterPrinter(' +
          JSON.stringify(endpoint) + ', ' + JSON.stringify(${JSON.stringify(uuid)}) + ', ' + source.match(/requested\\d*/)[0] + ')'))
      }
      const guard = /const spooler = koffi.load\\(['"]winspool\\.drv['"]\\);/
      if (!guard.test(code)) throw new Error('Missing GDI fallback guard')
      code = code.replace(guard, 'throw new Error("The IPP compatibility route was not selected");\\n$&')
      const probe = new Module(filename, module)
      probe.filename = filename
      probe.paths = Module._nodeModulePaths(require('node:path').dirname(filename))
      probe._compile(code, filename)
    `)
    const endpoint = physical ? '' : `http://127.0.0.1:${server.address().port}/ipp/print`
    worker = utilityProcess.fork(entry, [target, endpoint], { stdio: 'inherit' })
    const result = await new Promise((resolvePrint, reject) => {
      const timeout = setTimeout(() => reject(new Error('The print worker did not report a result')), 45_000)
      worker.once('message', data => { clearTimeout(timeout); resolvePrint(data) })
      worker.once('exit', code => { clearTimeout(timeout); reject(new Error(`Print worker exited with ${code}`)) })
      worker.postMessage({ appPath, printer: physical ? selected : 'Microsoft Print to PDF',
        name: 'PDFuck 双面验证.pdf', files: [file],
        dll: join(unpacked, 'node_modules/windows-pdf-printer-native/bin/pdfium.dll'), requested,
        options: { copies: 1, collate: false, paperSize: 9, duplex: 2, orientation: 1, quality: 300 } })
    })
    console.log(JSON.stringify({ physical, result, requests: requests.map(item => item.op) }))
    assert.equal(result.success, true, result.error)
    assert.ok(result.jobId > 0)
    if (!physical) {
      assert.deepEqual(requests.map(item => item.op), [11, 4, 2, 9])
      const [{ body, length }] = requests.filter(item => item.op === 2)
      assert.equal(body.length, length)
      assert.ok(body.includes(Buffer.from('image/urf')))
      assert.ok(body.includes(Buffer.from('two-sided-long-edge')))
      const raster = body.subarray(body.indexOf('UNIRAST\0'))
      assert.equal(raster.readUInt32BE(8), 2)
      assert.deepEqual([raster.readUInt32BE(24), raster.readUInt32BE(28)], [2480, 3508])
    } else {
      let last
      for (let attempt = 0; attempt < 15; attempt++) {
        const state = await deviceJob(deviceUrl, result.jobId).catch(() => null)
        if (state) last = state
        if ([7, 8, 9].includes(state?.['job-state'])) break
        await new Promise(wait => setTimeout(wait, 600))
      }
      console.log(JSON.stringify({ physical: true, jobId: result.jobId, states: last ?? null }))
      if (last?.['job-state'] === 7 || last?.['job-state'] === 8) throw new Error('The physical printer did not complete job ' + result.jobId)
    }
  } finally {
    worker?.kill()
    server.closeAllConnections()
    if (server.listening) await new Promise(resolveClose => server.close(resolveClose))
    await rm(folder, { recursive: true, force: true, maxRetries: 5 })
  }
}

app.whenReady().then(check).then(() => app.exit(0), error => { console.error(error); app.exit(1) })
