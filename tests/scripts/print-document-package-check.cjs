const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const asar = require('@electron/asar')

const root = path.resolve(__dirname, '../..')
const release = path.join(root, 'release')
const version = require('../../package.json').version
const stem = `PDFuck-${version}-Windows`
const installer = `${stem}-Setup.exe`
const portable = `${stem}.exe`
const archive = path.join(release, 'win-unpacked/resources/app.asar')
const hash = (data, algorithm = 'sha256', encoding = 'hex') => createHash(algorithm).update(data).digest(encoding)
const readRelease = file => fs.readFileSync(path.join(release, file))

function checkPayload(file, paths) {
  const extract = path.join(root, 'node_modules/electron-winstaller/vendor/7z-x64.exe')
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'PDFuck-payload-'))
  try {
    const payload = path.join('$PLUGINSDIR', 'app-64.7z')
    const unpack = (source, ...entries) => execFileSync(extract, ['x', '-y', '-o' + staging, source, ...entries])
    unpack(path.join(release, file), payload)
    unpack(path.join(staging, payload), ...paths.map(entry => entry.replaceAll('/', '\\')))
    for (const entry of paths) assert.deepEqual(fs.readFileSync(path.join(staging, entry)),
      readRelease('win-unpacked/' + entry), `${file} / ${entry}`)
  } finally {
    if (path.dirname(path.resolve(staging)) === path.resolve(os.tmpdir())) {
      fs.rmSync(staging, { recursive: true, force: true, maxRetries: 5 })
    }
  }
}

const lock = require('../../package-lock.json')
for (const manifestVersion of [require('../../package.json').version, lock.version, lock.packages[''].version,
  JSON.parse(asar.extractFile(archive, 'package.json')).version]) assert.equal(manifestVersion, version)
const bundles = fs.readdirSync(path.join(root, 'out'), { recursive: true, withFileTypes: true }).filter(file => file.isFile())
for (const file of bundles) {
  const built = path.join(file.parentPath, file.name)
  assert.deepEqual(asar.extractFile(archive, path.relative(root, built)), fs.readFileSync(built), file.name)
}
assert.ok(asar.listPackage(archive).every(name => !/^[/\\]tests[/\\]/.test(name)))
const paths = ['PDFuck.exe', 'resources/app.asar',
  'resources/app.asar.unpacked/out/main/windows-print-worker.js',
  'resources/app.asar.unpacked/node_modules/windows-pdf-printer-native/bin/pdfium.dll',
  'resources/qpdf/win32-x64/bin/qpdf.exe',
  ...fs.readdirSync(path.join(root, 'out/main/chunks')).map(file => 'resources/app.asar.unpacked/out/main/chunks/' + file)]
for (const file of [installer, portable]) checkPayload(file, paths)
const app = readRelease('win-unpacked/PDFuck.exe')
assert.equal(app.readUInt16LE(app.readUInt32LE(0x3c) + 4), 0x8664)

const files = [installer, portable, 'win-unpacked/PDFuck.exe', installer + '.blockmap', 'latest.yml']
const binaries = JSON.parse(execFileSync('pwsh.exe', ['-NoProfile', '-NonInteractive', '-Command', `
  $ErrorActionPreference = 'Stop'
  $env:PDFUCK_PRINT_BINARIES | ConvertFrom-Json | ForEach-Object {
    $file = Get-Item -LiteralPath $_
    [pscustomobject]@{ signature = (Get-AuthenticodeSignature -LiteralPath $file.FullName).Status.ToString()
       productVersion = $file.VersionInfo.ProductVersion }
  } | ConvertTo-Json -Compress
`], { encoding: 'utf8', env: { ...process.env, PDFUCK_PRINT_BINARIES: JSON.stringify(files.slice(0, 3).map(file => path.join(release, file))) } }))
for (const info of binaries) assert.ok([version, version + '.0'].includes(info.productVersion))
const update = readRelease('latest.yml').toString('utf8')
assert.ok(update.split(/\r?\n/).includes('version: ' + version))
assert.ok(update.includes(installer) && update.includes(hash(readRelease(installer), 'sha512', 'base64')))
const artifacts = files.map((file, index) => {
  const data = readRelease(file)
  return { file, bytes: data.length, sha256: hash(data), ...binaries[index] }
})

const printChecks = (() => {
  if (process.argv.includes('--assets-only')) return {}
  const smoke = execFileSync(require('electron'), [path.join(__dirname, 'print-document-windows-virtual.cjs')], {
    encoding: 'utf8', timeout: 150_000, env: { ...process.env, PDFUCK_PRINT_TEST_ASAR: archive }
  })
  const print = JSON.parse(smoke.trim().split(/\r?\n/).at(-1))
  assert.equal(print.packaged, true)
  assert.equal(print.printedPages, 10)
  assert.ok(print.jobId > 0)
  const ippProbe = process.env.PDFUCK_IPP_PROBE_PRINTER ? JSON.parse(execFileSync(require('electron'),
    [path.join(__dirname, 'print-ipp-device-probe.cjs')], {
      encoding: 'utf8', timeout: 60_000, env: { ...process.env, PDFUCK_PRINT_TEST_ASAR: archive }
    }).trim().split(/\r?\n/).at(-1)) : undefined
  const electronIpp = JSON.parse(execFileSync(require('electron'), [path.join(__dirname, 'print-ipp-real-pipeline.cjs')], {
    encoding: 'utf8', timeout: 60_000, env: { ...process.env, PDFUCK_PRINT_TEST_ASAR: archive }
  }).trim().split(/\r?\n/).at(-1))
  assert.equal(electronIpp.physical, false)
  assert.equal(electronIpp.result.success, true)
  const systemQueues = process.env.PDFUCK_SYSTEM_PRINT_QUEUES ? JSON.parse(execFileSync(require('electron'),
    [path.join(__dirname, 'print-ipp-device-probe.cjs'), '--system-queues'], {
      encoding: 'utf8', timeout: 90_000, env: { ...process.env, PDFUCK_PRINT_TEST_ASAR: archive }
    }).trim().split(/\r?\n/).at(-1)) : undefined
  return { print, ippProbe, electronIpp, systemQueues }
})()
const report = { product: 'PDFuck', version, platform: 'Windows x64', buildFilesVerified: bundles.length,
  installerAndPortablePayloadsVerified: true, ...printChecks, artifacts }
fs.writeFileSync(path.join(release, stem + '-release.json'), JSON.stringify(report, null, 2) + '\n')
fs.writeFileSync(path.join(release, stem + '-SHA256SUMS.txt'), artifacts.map(({ file, sha256 }) => `${sha256}  ${file}`).join('\n') + '\n')
console.log(JSON.stringify(report, null, 2))
