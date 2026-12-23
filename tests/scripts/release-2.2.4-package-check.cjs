const assert = require('node:assert/strict')
const { execFileSync, spawn } = require('node:child_process')
const { createHash } = require('node:crypto')
const { once } = require('node:events')
const fs = require('node:fs')
const net = require('node:net')
const os = require('node:os')
const path = require('node:path')
const asar = require('@electron/asar')
const { chromium } = require('playwright')

const root = path.resolve(__dirname, '../..')
const release = path.join(root, 'release')
const resize = process.argv.includes('--resize')
const release241 = process.argv.includes('--2.4.1')
const themeRevision = release241 && process.argv.includes('--theme')
const columnsRevision = release241 && process.argv.includes('--columns')
const release240 = process.argv.includes('--2.4.0')
const hyphenRevision = release240 && process.argv.includes('--hyphens')
const release233 = process.argv.includes('--2.3.3')
const release232 = process.argv.includes('--2.3.2')
const release231 = process.argv.includes('--2.3.1')
const release230 = process.argv.includes('--2.3.0')
const floatingRevision = release230 && process.argv.includes('--floating')
const annotationRevision = release230 && process.argv.includes('--annotation')
const caretRevision = release230 && process.argv.includes('--caret')
const annotationKeysRevision = release230 && process.argv.includes('--annotation-keys')
const memoryUiRevision = release230 && process.argv.includes('--memory-ui')
const windowResizeRevision = release230 && process.argv.includes('--window-resize')
const fixedPromptsRevision = release230 && process.argv.includes('--fixed-prompts')
const dialogLayoutRevision = release230 && process.argv.includes('--dialog-layout')
const output = path.join(root, 'tests/output', themeRevision ? 'release-2.4.1-theme' : columnsRevision ? 'release-2.4.1-columns' : release241 ? 'release-2.4.1' : hyphenRevision ? 'release-2.4.0-hyphens' : release240 ? 'release-2.4.0' : release233 ? 'release-2.3.3' : release232 ? 'release-2.3.2' : release231 ? 'release-2.3.1'
  : dialogLayoutRevision ? 'release-2.3.0-dialog-layout'
  : fixedPromptsRevision ? 'release-2.3.0-fixed-prompts'
  : windowResizeRevision ? 'release-2.3.0-window-resize'
  : memoryUiRevision ? 'release-2.3.0-memory-ui'
  : release230 ? 'release-2.3.0' : resize ? 'release-2.2.4-resize' : 'release-2.2.4')
const version = release241 ? '2.4.1' : release240 ? '2.4.0' : release233 ? '2.3.3' : release232 ? '2.3.2' : release231 ? '2.3.1' : release230 ? '2.3.0' : '2.2.4'
const prefix = `PDFuck-${version}-Windows`
const [installer, portable, unpacked, blockmap, update] = [
  `${prefix}-Setup.exe`, `${prefix}.exe`, 'win-unpacked/PDFuck.exe', `${prefix}-Setup.exe.blockmap`, 'latest.yml'
].map(filename => path.join(release, filename))
const hash = (data, algorithm = 'sha256', encoding = 'hex') => createHash(algorithm).update(data).digest(encoding)

async function portableSmoke() {
  const server = net.createServer().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const port = server.address().port
  await new Promise(resolve => server.close(resolve))
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfuck-224-portable-'))
  let child, browser
  try {
    const files = resize ? [path.join(root, 'tests/fixtures/0cfe6596149f4d66bfaea668955c783b.pdf')] : []
    child = spawn(portable, [`--user-data-dir=${profile}`, `--remote-debugging-port=${port}`,
      '--remote-debugging-address=127.0.0.1', ...files], { windowsHide: true, stdio: 'ignore' })
    const exited = once(child, 'exit')
    const endpoint = `http://127.0.0.1:${port}`
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await fetch(endpoint + '/json/version', { signal: AbortSignal.timeout(500) }).then(response => response.ok, () => false)) break
      assert.equal(child.exitCode, null, 'Portable process exited before launching')
      await new Promise(resolve => setTimeout(resolve, 250))
    }
    browser = await chromium.connectOverCDP(endpoint, { timeout:8000 })
    const context = browser.contexts()[0]
    const page = context.pages()[0] ?? await context.waitForEvent('page', { timeout:8000 })
    assert.equal(await page.locator('.about-trigger small').innerText(), `v${version}`)
    if (resize) await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor({ timeout:10000 })
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    if (!release241 && !release240) {
      await page.locator('.about-trigger').click()
      const header = page.locator('.about-dialog > header')
      assert.ok(Math.abs((await header.boundingBox()).height - 33) < 1)
      await header.locator('button').click()
    }
    if (resize) {
      await page.locator('.nav-rail > button').nth(1).click()
      await page.locator('.document-memo-launch').click()
      const memo = page.locator('.document-memo')
      const box = await memo.boundingBox()
      const field = memo.locator('textarea')
      const before = await field.boundingBox()
      const x = box.x + box.width * .6
      await page.mouse.move(x, box.y + 3)
      await page.mouse.down()
      await page.mouse.move(x, box.y - 87, { steps:8 })
      await page.mouse.up()
      assert.ok((await field.boundingBox()).height - before.height >= 85)
      await memo.locator('header button').click()
    }
    await page.evaluate(() => window.desktop.windowClose())
    const [code] = await Promise.race([exited, new Promise((_, reject) => {
      setTimeout(() => reject(new Error('Portable app did not exit')), 8000).unref()
    })])
    assert.equal(code, 0)
    return { launched: true, ...(release241 || release240 ? { version } : { compactHeading: true }), ...(resize ? { memoResized:true } : {}) }
  } finally {
    await browser?.close().catch(() => {})
    if (child?.exitCode === null) child.kill()
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
}

async function main() {
  const archive = path.join(path.dirname(unpacked), 'resources/app.asar')
  const lock = require('../../package-lock.json')
  for (const value of [require('../../package.json').version, lock.version, lock.packages[''].version,
    JSON.parse(asar.extractFile(archive, 'package.json')).version]) assert.equal(value, version)
  const bundles = fs.readdirSync(path.join(root, 'out'), { recursive: true, withFileTypes: true }).filter(file => file.isFile())
  for (const file of bundles) {
    const built = path.join(file.parentPath, file.name)
    assert.deepEqual(asar.extractFile(archive, path.relative(root, built)), fs.readFileSync(built), file.name)
  }
  assert.ok(asar.listPackage(archive).every(name => !/^[/\\]tests[/\\]/.test(name)))
  for (const file of ['qpdf/win32-x64/bin/qpdf.exe', 'app.asar.unpacked/out/main/pdfium-render-worker.js',
    'app.asar.unpacked/node_modules/windows-pdf-printer-native/bin/pdfium.dll']) {
    assert.ok(fs.statSync(path.join(path.dirname(archive), file)).size > 0, file)
  }
  const binaries = JSON.parse(execFileSync('pwsh.exe', ['-NoProfile', '-NonInteractive', '-Command', `
    $ErrorActionPreference = 'Stop'
    @($env:PDFUCK_224_BINARIES | ConvertFrom-Json) | ForEach-Object {
      $file = Get-Item -LiteralPath $_
      [pscustomobject]@{ signatureStatus = (Get-AuthenticodeSignature -LiteralPath $file.FullName).Status.ToString(); productVersion = $file.VersionInfo.ProductVersion }
    } | ConvertTo-Json -Compress
  `], { encoding:'utf8', env:{ ...process.env, PDFUCK_224_BINARIES:JSON.stringify([installer, portable, unpacked]) } }))
  for (const metadata of binaries) assert.ok([version, version + '.0'].includes(metadata.productVersion))
  const app = fs.readFileSync(unpacked)
  assert.equal(app.readUInt16LE(app.readUInt32LE(0x3c) + 4), 0x8664)
  const sevenZip = path.join(root, 'node_modules/electron-winstaller/vendor/7z-x64.exe')
  const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'pdfuck-224-installer-'))
  try {
    const payload = path.join('$PLUGINSDIR', 'app-64.7z')
    const extract = (file, ...entries) => execFileSync(sevenZip, ['x', '-y', '-o' + staging, file, ...entries], { stdio:'pipe' })
    extract(installer, payload)
    extract(path.join(staging, payload), 'PDFuck.exe', 'resources\\app.asar')
    assert.deepEqual(fs.readFileSync(path.join(staging, 'resources/app.asar')), fs.readFileSync(archive))
    assert.deepEqual(fs.readFileSync(path.join(staging, 'PDFuck.exe')), app)
  } finally {
    fs.rmSync(staging, { recursive:true, force:true, maxRetries:5, retryDelay:200 })
  }
  const yaml = fs.readFileSync(update, 'utf8')
  assert.ok(yaml.split(/\r?\n/).includes('version: ' + version))
  assert.ok(yaml.includes(path.basename(installer)) && yaml.includes(hash(fs.readFileSync(installer), 'sha512', 'base64')))
  const source = JSON.parse(fs.readFileSync(path.join(output, release241 || release240 || release233 || release232 || release231 || release230 ? 'source/ui.json' : resize ? 'source/results.json' : 'source/results-table-original.json'), 'utf8'))
  const packaged = JSON.parse(fs.readFileSync(path.join(output, release241 || release240 || release233 || release232 || release231 || release230 ? 'packaged/ui.json' : 'packaged/results.json'), 'utf8'))
  if (themeRevision) {
    assert.deepEqual(source,{version,languages:10,bookmark:true,hint:true,missing:true})
    assert.deepEqual(packaged,source)
  } else if (columnsRevision) {
    assert.equal(source.version,version)
    assert.equal(source.lines,8)
    assert.ok(source.first.runs > 0 && source.first.runs === source.second.runs)
    assert.deepEqual(packaged, source)
  } else if (release241) {
    assert.deepEqual(source, {version,layouts:10,retry:true,deletion:true,reopened:true})
    assert.deepEqual(packaged, source)
  } else if (hyphenRevision) {
    assert.deepEqual(source, {version,layouts:10,archiveHint:true,compound:true,filtered:true})
    assert.deepEqual(packaged, source)
  } else if (release240) {
    assert.deepEqual(source, {version,layouts:10,stableCanvas:true,reopened:true,externalQuote:true})
    assert.deepEqual(packaged, source)
  } else if (release233) {
    assert.deepEqual(source, {version, layouts:10, resized:true, metadata:true, dates:true, restart:true, customDates:true, fonts:true, pdfa:true, protection:true})
    assert.deepEqual(packaged, source)
  } else if (release232) {
    assert.deepEqual(source, { version, fontHeights: 4, filenameCopy: true, relativePosition: true, dragKeepsSize: true,
      deliberateHintOnly: true, customPrintPreview: true, tileNavigation: true, splitCancelAndRetry: true, gapInsert: true, rtlDark: true, anchorPopover: true, alignedIcons: 7, exportedParts: 3, copyOnHover: true, printFollowupControls: true })
    assert.deepEqual(packaged, source)
  } else if (release231) {
    assert.deepEqual(source, {
      version, welcomeAndReturnLayouts: 80, practiceLayouts: 2, compactGuide: true,
      previewJump: true, stackedReadingStatus: true, returnsToOrigin: true,
    })
    assert.deepEqual(packaged, source)
  } else if (dialogLayoutRevision) {
    assert.deepEqual(source, {
      fixedWindows: ['interface-size', 'new-document', 'theme-color', 'paper-background', 'memory'],
      fills: ['recent-files', 'empty-recent-files', 'about-overview', 'about-release-notes', 'export-page-grid'],
      exportScroll: true, subtitleWeight: 400, bookmarkAlignment: ['en', 'ar'],
    })
    assert.deepEqual(packaged, source)
  } else if (fixedPromptsRevision) {
    assert.deepEqual(source, {
      fixedWindows: ['unsaved-close', 'save-as-required', 'confirm', 'secure-storage-notice', 'pdf-password', 'error'],
      preservesDraft: true, savedSizeIgnored: true, promptMoves: true, longErrorScrolls: true,
      resizableWindows: ['memory', 'full-review-consent'], darkRtlLarge: true,
    })
    assert.deepEqual(packaged, source)
  } else if (windowResizeRevision) {
    assert.equal(new Set(source.windows).size, 18)
    assert.deepEqual(source.anchoredWindows, ['.guide-card', '.inline-annotation', '.visual-reference-preview'])
    assert.equal(source.combinations, 4)
    assert.deepEqual(source.edges, ['top', 'left', 'corner'])
    assert.equal(source.restored, true)
    assert.equal(source.fitsViewport, true)
    assert.equal(source.preservesDraft, true)
    assert.deepEqual(packaged, source)
  } else if (memoryUiRevision) {
    assert.deepEqual(source, { sampledMemory: true, autoRelease: true, closedSavedTab: true, manualRelease: true,
      dialogInsets: true, combinations: 4, floatingHeaderLabel: true, annotationEdges: 2, longAnnotationScroll: true })
    assert.deepEqual(packaged, source)
  } else if (release230) {
    assert.deepEqual(source, { version, tableDrags:2, layoutCombinations:80, windowButtons:4, insertedBlankPages:2 })
    assert.deepEqual(packaged, source)
  } else if (resize) {
    assert.equal(source.version, version)
    assert.equal(source.checks.length, 9)
    assert.deepEqual(packaged, source)
  } else {
    assert.deepEqual(source, { version, figureDrags:2, tableDrags:6, layoutCombinations:80, algorithmJumps:3 })
    assert.deepEqual(packaged, { ...source, tableDrags:3 })
  }
  let floating
  if (floatingRevision) {
    const results = path.join(root, 'tests/output/release-2.3.0-floating')
    const read = mode => JSON.parse(fs.readFileSync(path.join(results, mode, 'ui.json'), 'utf8'))
    floating = read('source')
    assert.equal(floating.dialogs.length, 14)
    assert.equal(floating.pickerLayouts, 160)
    assert.deepEqual(read('packaged'), floating)
  }
  let annotation
  if (annotationRevision) {
    const results = path.join(root, 'tests/output/release-2.3.0-annotation')
    const read = mode => JSON.parse(fs.readFileSync(path.join(results, mode, 'ui.json'), 'utf8'))
    annotation = read('source')
    assert.deepEqual(annotation, { layouts: 6, suggestionReopens: 6, draftReturns: 6 })
    assert.deepEqual(read('packaged'), annotation)
  }
  let caret
  if (caretRevision) {
    const results = path.join(root, 'tests/output/release-2.3.0-caret')
    const read = mode => JSON.parse(fs.readFileSync(path.join(results, mode, 'ui.json'), 'utf8'))
    caret = read('source')
    assert.deepEqual(caret, {
      version, directionalCaret: true, shiftSelection: true, copy: true, mouseSelection: true,
      crossPageSelection: true, viewportScrollingWithoutCaret: true,
    })
    assert.deepEqual(read('packaged'), caret)
  }
  let annotationKeys
  if (annotationKeysRevision) {
    const results = path.join(root, 'tests/output/release-2.3.0-annotation-keys')
    const read = mode => JSON.parse(fs.readFileSync(path.join(results, mode, 'ui.json'), 'utf8'))
    annotationKeys = read('source')
    assert.deepEqual(annotationKeys, { notes: 12, fromPointer: true, fromList: true, endpoints: true, revealsPage: true, opensEditor: true })
    assert.deepEqual(read('packaged'), annotationKeys)
  }
  const artifacts = [installer, portable, unpacked, blockmap, update].map((file, index) => {
    const data = fs.readFileSync(file)
    return { file, bytes:data.length, sha256:hash(data), ...binaries[index] }
  })
  const report = { product:'PDFuck', version, ...(themeRevision ? { revision:'theme-and-missing-files' } : {}), ...(columnsRevision ? { revision:'two-column-native-move' } : {}), ...(hyphenRevision ? { revision:'lab-hyphens-and-archive-icon' } : {}), ...(resize ? { revision:'floating-window-resize' } : {}),
    ...(floating ? { revision: 'floating-window-layout', floating } : {}),
    ...(annotation ? { revision: 'annotation-suggestion-layout', annotation } : {}),
    ...(caret ? { revision: 'pdf-text-caret', caret } : {}),
    ...(annotationKeys ? { revision: 'annotation-list-keyboard', annotationKeys } : {}),
    ...(memoryUiRevision ? { revision: 'memory-management-and-ui' } : {}),
    ...(windowResizeRevision ? { revision: 'floating-window-resize-and-title' } : {}),
    ...(fixedPromptsRevision ? { revision: 'fixed-size-prompts' } : {}),
    ...(dialogLayoutRevision ? { revision: 'dialog-layout' } : {}),
    platform:'Windows x64', buildFilesVerified:bundles.length, installerPayloadVerified:true,
    source, packaged, portable:await portableSmoke(), artifacts }
  fs.writeFileSync(path.join(release, prefix + '-release.json'), JSON.stringify(report, null, 2) + '\n')
  fs.writeFileSync(path.join(release, prefix + '-SHA256SUMS.txt'), artifacts.map(({ file, sha256 }) =>
    `${sha256}  ${path.relative(release, file).replaceAll(path.sep, '/')}`).join('\n') + '\n')
  console.log(report)
}

main().catch(error => { console.error(error); process.exitCode = 1 })
