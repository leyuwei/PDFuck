import { AppUpdateDownload, selectUpdateAsset, type UpdateAsset } from './app-update'
import { prepareUpdateLaunch } from './update-installer'
import { resourceStorageRoot, migrateResourceStorage } from './resource-storage'
import { FeatureResourceCatalog, validResourceRequest } from './feature-resources'
import { ResourceManager } from './resource-manager'
import { ResourceProxyStore } from './resource-proxy'
import { resourceTransport } from './resource-network'
import { resourceError } from './resource-download'
import { clearQueuedRuntimeCaches, diskCacheEntries, queueRuntimeCacheRemoval, removeCachePaths } from './cache-storage'
import type { CacheEntry, CacheRemoval } from '../shared/cache'
import type { ResourceAction } from '../shared/resources'
import { LocalGrammarEngine } from './grammar'
import { PrintCopyPreparationError, printMacosDocument } from './macos-printing'
import { PrintJobFiles } from './print-job-files'
import { PrintQueueError } from './print-queue-status'
import { createLabReport } from './lab-report'
import { readTextDocument, renderMarkdownPdf } from './markdown'
import { renderPageText } from './page-text'
import { encodeText } from './text-encoding'
import { documentType, isDocumentPath, isTextPath, isTextEncoding, isTextLineEnding, MAX_MARKDOWN_LENGTH, type TextEncoding } from '../shared/markdown'
import type { SaveMarkdownRequest } from '../shared/markdown'
import type { LabReportRequest } from '../shared/contracts'
import { cancelOcr, hasOcrJobs, recognizeOcrPage } from './ocr'
import type { OcrPageRequest } from '../shared/ocr'
import { convertPdfToEps, findPdfToCairo } from './eps-export'
import { app, BrowserWindow, clipboard, dialog, ipcMain, nativeImage, net, safeStorage, screen, shell, utilityProcess, type WebContents } from 'electron'
import { PDFDocument } from 'pdf-lib'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { constants } from 'node:fs'
import { copyFile, link, mkdir, mkdtemp, open, readFile, readdir, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { basename, delimiter, dirname, extname, join, parse, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { pathToFileURL } from 'node:url'
import type { AiRequest, AiResponse, DetachedPdfDocument, DetachedWindowPosition, ExportRequest, ImageImportFile, PdfImportFile, PdfPasswordUpdate, PrinterDescriptor, PrintJobSettings, PrintPdfRequest, PrintPdfResult, ReadingPosition, RecentPdf, SavePdfRequest, UpdateCheckResult, WindowDocumentState } from '../shared/contracts'
import { nativeWindowTitle } from '../shared/window-session'
import { isInterfaceLanguage, translateMessage, type InterfaceLanguage, type TranslationKey } from '../shared/i18n-catalogue'
import { compareVersions } from '../shared/version'
import { PdfPasswordStore } from './pdf-password-store'
import { atomicWrite } from './atomic-write'
import { convertOfficeDocument, OfficeImportError, officeImportSourceFormat } from './office-import'
import { buildDirectPrintOptions, describePrinters, setPrinterDuplexSupport, validPrintOptions, waitForStablePrintPreview, windowsPrinterPreferencesArguments } from './print-settings'
import { requiresSaveAs } from './save-pdf'
import { buildNativePrintJobOptions, listWindowsPrinters, validateWindowsPrintBackend } from './windows-printing'
import { returnFocusToWindow, showAndFocusWindow } from './window-focus'
import { validExternalLink } from './external-links'
import { PdfRangeFiles, removePdfScratch } from './pdf-range-files'
import { LARGE_PDF_THRESHOLD } from '../shared/contracts'
import type { DesktopApi, ExportPage, LargePdfOutput, RasterExportFormat } from '../shared/contracts'
import { bundledQpdf, changePdfProtection, combinePrintChunks, largePageNumbers, largePdfPageCount, readLargePages, writeLargeEps, writeLargeOutput } from './large-pdf-operations'

let grammarEngine:LocalGrammarEngine|undefined
let cacheClearing = false
let resourceReads = 0
let updatePreparing = 0
let resourceService:{manager:ResourceManager;proxy:ResourceProxyStore;transport:ReturnType<typeof resourceTransport>;ready:Promise<void>}|undefined
function resources(){
  if(!resourceService){
    const previous=join(app.getPath('userData'),'feature-resources'),root=resourceStorageRoot(app.getPath('appData'),app.getPath('userData'),Boolean(testUserData)||app.commandLine.hasSwitch('user-data-dir')),notices=app.isPackaged?join(process.resourcesPath,'resource-notices'):join(__dirname,'../../resources/feature-notices')
    const catalog=new FeatureResourceCatalog(root,notices),proxy=new ResourceProxyStore(join(previous,'proxy.json'),safeStorage)
    const transport=resourceTransport(proxy)
    const manager=new ResourceManager(catalog,transport,(owner,state)=>{const window=BrowserWindow.getAllWindows().find(w=>w.webContents.id===owner);if(window&&!window.isDestroyed())window.webContents.send('resources:state',state)})
    resourceService={manager,proxy,transport,ready:migrateResourceStorage(previous,root).then(()=>catalog.cleanup())}
  }
  return resourceService
}
process.once('exit',()=>{resourceService?.manager.stop();grammarEngine?.stop()})

interface MainWindowSession extends WindowDocumentState {
  window: BrowserWindow
  initialPaths: string[]
  detachedDocument?: DetachedPdfDocument
  initialDelivered: boolean
  closeApproved: boolean
  interfaceLanguage: InterfaceLanguage
}

interface PendingDocumentTransfer {
  document: DetachedPdfDocument
  source: MainWindowSession
  sourceWebContentsId: number
  claimedBy?: number
  expiry: ReturnType<typeof setTimeout>
}

function nativeText(language: InterfaceLanguage, key: TranslationKey): string { return translateMessage(language, key) }

let mainSession: MainWindowSession | null = null
const windowSessions = new Map<number, MainWindowSession>()
const documentTransfers = new Map<string, PendingDocumentTransfer>()
const pendingPaths: string[] = []
let printWindow: BrowserWindow | null = null
let nativePrintBusy = false
const RECENT_PDF_LIMIT = 50
let recentWriteQueue: Promise<void> = Promise.resolve()
let readingPositionWriteQueue: Promise<void> = Promise.resolve()
let readingPositionsResetAt = -1
let passwordStore: PdfPasswordStore | undefined
const execFileAsync = promisify(execFile)

const testUserData = !app.isPackaged ? process.env.PDFUCK_TEST_USER_DATA : undefined
if (testUserData) app.setPath('userData', resolve(testUserData))

app.setAboutPanelOptions({
  applicationName: 'PDFuck',
  applicationVersion: app.getVersion(),
  copyright: 'Copyright © 2026 github@leyuwei'
})

const releasesApi = 'https://api.github.com/repos/leyuwei/PDFuck/releases/latest'
const releasesPage = 'https://github.com/leyuwei/PDFuck/releases'

let updateDownload:AppUpdateDownload|undefined
let updateReady:Promise<void>|undefined
let latestInstaller:{version:string;asset:UpdateAsset}|undefined
let launchUpdate:(()=>Promise<void>)|undefined
let launchingUpdate=false
let checkingInstaller=false
function updater(){
 if(!updateDownload){updateDownload=new AppUpdateDownload(join(resources().manager.catalog.root,'app-updates'),resources().transport,state=>{for(const window of BrowserWindow.getAllWindows())if(!window.isDestroyed())window.webContents.send('app:update-state',state)});updateReady=resources().ready.then(()=>updateDownload!.restore()).then(()=>{if(updateDownload?.state&&compareVersions(updateDownload.state.version,app.getVersion())<=0)updateDownload.action('cancel')})}
 return updateDownload
}

async function cachedFiles() {
  const service = resources()
  updater()
  await Promise.all([service.ready, updateReady])
  return diskCacheEntries(service.manager.catalog, join(app.getPath('userData'), 'feature-resources'), app.getPath('userData'), app.getPath('sessionData'))
}

function cacheInUse(group: CacheEntry['group']) {
  if (group === 'libraries') return resourceReads > 0 || hasOcrJobs() || resources().manager.hasRequests()
  return group === 'updates' && Boolean(updatePreparing || updater().isBusy() || checkingInstaller || launchUpdate || launchingUpdate)
}

async function withFeatureFiles<T>(operation: () => Promise<T>): Promise<T> {
  if (cacheClearing) throw resourceError('busy')
  resourceReads++
  try { return await operation() } finally { resourceReads-- }
}
app.on('will-quit',event=>{
 if(launchingUpdate){event.preventDefault();return}
 const launch=launchUpdate
 if(!launch){
  resourceService?.manager.stop()
  grammarEngine?.stop()
  updateDownload?.stop()
  return
 }
 event.preventDefault()
 launchUpdate=undefined
 launchingUpdate=true
 void launch().then(()=>{
  launchingUpdate=false
  app.quit()
 },error=>{
  console.error('Could not launch the update installer.',error)
  launchingUpdate=false
  updateDownload?.setInstalling(false,'updates.installUnavailable')
  createMainWindow()
 })
})
interface UpdatePreferences { skippedVersion?: string }

function updatePreferencesPath(): string { return join(app.getPath('userData'), 'update-preferences.json') }

async function readUpdatePreferences(): Promise<UpdatePreferences> {
  try {
    const value = JSON.parse(await readFile(updatePreferencesPath(), 'utf8')) as UpdatePreferences
    return typeof value.skippedVersion === 'string' ? { skippedVersion: value.skippedVersion } : {}
  } catch { return {} }
}

async function writeUpdatePreferences(value: UpdatePreferences): Promise<void> {
  await atomicWrite(updatePreferencesPath(), new TextEncoder().encode(JSON.stringify(value, null, 2)))
}

function validReleasePage(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && url.hostname === 'github.com' && url.pathname.toLowerCase().startsWith('/leyuwei/pdfuck/releases')
  } catch { return false }
}

async function checkForUpdates(): Promise<UpdateCheckResult> {
  const currentVersion = app.getVersion()
  try {
    const testVersion = !app.isPackaged ? process.env.PDFUCK_TEST_UPDATE_VERSION : undefined
    let latestVersion = testVersion
    let releaseUrl = releasesPage
    let releaseNotes: string | undefined
    if (!latestVersion) {
      await resources().ready
      const response=await resources().transport(releasesApi,{Accept:'application/vnd.github+json','User-Agent':`PDFuck/${currentVersion}`,'X-GitHub-Api-Version':'2022-11-28'},AbortSignal.timeout(15000))
      let release:{tag_name?:unknown;html_url?:unknown;body?:unknown;assets?:unknown}
      try{if(response.status!==200)return {status:'unavailable',currentVersion};const chunks:Buffer[]=[];let bytes=0;for await(const chunk of response.body){const data=Buffer.from(chunk);bytes+=data.length;if(bytes>4*1024*1024)throw Error('updates.unavailable');chunks.push(data)}release=JSON.parse(Buffer.concat(chunks).toString('utf8'))}finally{response.close()}
      const asset=selectUpdateAsset(release.assets,process.platform,process.arch)
      const version=typeof release.tag_name==='string'?release.tag_name.replace(/^v/i,''):''
      latestInstaller=asset&&/^\d+(\.\d+){1,3}$/.test(version)?{version,asset}:undefined
      releaseNotes = typeof release.body === 'string' ? release.body.trim().slice(0, 100_000) : undefined
      latestVersion = typeof release.tag_name === 'string' ? release.tag_name.replace(/^v/i, '') : undefined
      if (typeof release.html_url === 'string' && validReleasePage(release.html_url)) releaseUrl = release.html_url
    }
    if (!latestVersion || !/^\d+(?:\.\d+){1,3}$/.test(latestVersion)) return { status: 'unavailable', currentVersion }
    if (compareVersions(latestVersion, currentVersion) <= 0) return { status: 'current', currentVersion, latestVersion, releaseUrl, releaseNotes }
    const preferences = await readUpdatePreferences()
    if (preferences.skippedVersion === latestVersion) return { status: 'skipped', currentVersion, latestVersion, releaseUrl, releaseNotes,canDownload:latestInstaller?.version===latestVersion }
    return { status: 'available', currentVersion, latestVersion, releaseUrl, releaseNotes, canDownload:latestInstaller?.version===latestVersion }
  } catch { return { status: 'unavailable', currentVersion } }
}

interface ActiveAiRequest {
  controller: AbortController
  abortReason?: 'timeout' | 'user'
}

const activeAiRequests = new Map<string, ActiveAiRequest>()
const aiRequestKey = (senderId: number, requestId: string): string => `${senderId}\0${requestId}`

const MAX_AI_RESPONSE_BYTES = 64 * 1024 * 1024

async function requestAiCompletion(request: AiRequest, sender: WebContents): Promise<AiResponse> {
  if (!request || typeof request !== 'object' || typeof request.url !== 'string' || typeof request.body !== 'string') throw new Error('AI 请求无效。')
  if (request.requestId !== undefined && (typeof request.requestId !== 'string' || request.requestId.length < 1 || request.requestId.length > 200)) throw new Error('AI 请求无效。')
  if (Buffer.byteLength(request.body, 'utf8') > 64 * 1024 * 1024) throw new Error('AI 请求超过 64 MB。请缩短内容，或在全文评价中改用转换后的文档文字。')
  const requestedTimeout = typeof request.timeoutMs === 'number' && Number.isFinite(request.timeoutMs) ? request.timeoutMs : 600_000
  const timeoutMs = Math.round(Math.max(5_000, Math.min(3_600_000, requestedTimeout)))
  let target: URL
  try { target = new URL(request.url) } catch { throw new Error('接口地址无效，请检查 URL 是否完整（需以 http:// 或 https:// 开头）。') }
  if (target.protocol !== 'https:' && target.protocol !== 'http:') throw new Error('接口地址只支持 http:// 或 https://。')
  if (target.username || target.password) throw new Error('接口地址不能包含账号或密码。')
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (request.headers && typeof request.headers === 'object') {
    for (const [name, value] of Object.entries(request.headers)) {
      if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]+$/.test(name) || typeof value !== 'string' || value.length > 20_000) continue
      headers[name] = value
    }
  }
  const controller = new AbortController()
  const activeRequest: ActiveAiRequest = { controller }
  const requestKey = request.requestId === undefined ? undefined : aiRequestKey(sender.id, request.requestId)
  if (requestKey && activeAiRequests.has(requestKey)) throw new Error('AI 请求无效。')
  if (requestKey) activeAiRequests.set(requestKey, activeRequest)
  const abort = (reason: ActiveAiRequest['abortReason']): void => {
    if (controller.signal.aborted) return
    activeRequest.abortReason = reason
    controller.abort()
  }
  const timeout = setTimeout(() => abort('timeout'), timeoutMs)
  let phase: 'first' | 'stream' = 'first'
  let watchdog = setTimeout(() => abort('timeout'), timeoutMs)
  const senderClosed = () => abort('user')
  sender.once('destroyed', senderClosed)
  try {
    const response = await net.fetch(target.toString(), { method: 'POST', headers, body: request.body, signal: controller.signal })
    const retryAfter = response.headers.get('retry-after')
    const retryAfterMs = retryAfter ? Math.max(0, /^\d+(?:\.\d+)?$/.test(retryAfter) ? Number(retryAfter) * 1000 : Date.parse(retryAfter) - Date.now()) : undefined
    const reader = response.body?.getReader()
    if (!reader) {
      const body = await response.text()
      if (Buffer.byteLength(body, 'utf8') > MAX_AI_RESPONSE_BYTES) throw new Error('ui.aiResponseTooLarge')
      if (request.requestId && !sender.isDestroyed()) sender.send('ai:chunk', request.requestId, body)
      return { status: response.status, statusText: response.statusText, body, ...(Number.isFinite(retryAfterMs) ? { retryAfterMs } : {}) }
    }
    const decoder = new TextDecoder()
    let body = ''
    let receivedBytes = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      phase = 'stream'
      clearTimeout(watchdog)
      watchdog = setTimeout(() => abort('timeout'), timeoutMs)
      receivedBytes += value.byteLength
      if (receivedBytes > MAX_AI_RESPONSE_BYTES) { await reader.cancel(); throw new Error('ui.aiResponseTooLarge') }
      const chunk = decoder.decode(value, { stream: true })
      body += chunk
      if (chunk && request.requestId && !sender.isDestroyed()) sender.send('ai:chunk', request.requestId, chunk)
    }
    const tail = decoder.decode()
    body += tail
    if (tail && request.requestId && !sender.isDestroyed()) sender.send('ai:chunk', request.requestId, tail)
    return { status: response.status, statusText: response.statusText, body, ...(Number.isFinite(retryAfterMs) ? { retryAfterMs } : {}) }
  } catch (error) {
    if (activeRequest.abortReason === 'user') throw new Error('AI 请求已取消。')
    if (activeRequest.abortReason === 'timeout') throw new Error(phase === 'first' ? 'ui.aiFirstOutputTimeout' : 'ui.aiStreamIdleTimeout')
    if (error instanceof Error && error.message === 'ui.aiResponseTooLarge') throw error
    const detail = error instanceof Error ? error.message : String(error)
    if (/ERR_CERT|CERT_|certificate/iu.test(detail)) throw new Error('ui.aiCertificateFailure')
    if (/ENOTFOUND|ERR_NAME_NOT_RESOLVED/iu.test(detail)) throw new Error('ui.aiDnsFailure')
    throw new Error('无法连接模型服务，请检查接口地址、网络或证书。')
  } finally {
    clearTimeout(timeout); clearTimeout(watchdog)
    sender.removeListener('destroyed', senderClosed)
    if (requestKey && activeAiRequests.get(requestKey) === activeRequest) activeAiRequests.delete(requestKey)
  }
}

const isPdf = (value: string): boolean => extname(value).toLowerCase() === '.pdf'
const importFormat = (value: string): PdfImportFile['format'] | undefined => {
  const extension = extname(value).toLowerCase()
  if (extension === '.pdf') return 'pdf'
  if (extension === '.png') return 'png'
  if (extension === '.jpg' || extension === '.jpeg') return 'jpg'
  return undefined
}

function imageFormat(value: string): ImageImportFile['format'] | undefined {
  const extension = extname(value).toLowerCase()
  if (extension === '.png') return 'png'
  if (extension === '.jpg' || extension === '.jpeg') return 'jpg'
  return undefined
}

function matchesImageSignature(data: Uint8Array, format: ImageImportFile['format']): boolean {
  if (format === 'png') return data.length >= 8 && data[0] === 137 && data[1] === 80 && data[2] === 78 && data[3] === 71 && data[4] === 13 && data[5] === 10 && data[6] === 26 && data[7] === 10
  return data.length >= 3 && data[0] === 255 && data[1] === 216 && data[2] === 255
}

async function ghostscriptCandidates(): Promise<string[]> {
  const names = process.platform === 'win32' ? ['gswin64c.exe', 'gswin32c.exe'] : ['gs']
  const paths = (process.env.PATH || '').split(delimiter).filter(Boolean)
  const bundled = [join(process.resourcesPath, 'ghostscript', 'bin'), join(process.resourcesPath, 'ghostscript'), ...(process.platform === 'darwin' ? ['/opt/homebrew/bin', '/usr/local/bin'] : [])]
  const programFiles = [...new Set([process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter((value): value is string => Boolean(value))) ]
  const installed = (await Promise.all(programFiles.map(async (root) => {
    try { return (await readdir(join(root, 'gs'), { withFileTypes: true })).filter((entry) => entry.isDirectory()).map((entry) => join(root, 'gs', entry.name, 'bin')) } catch { return [] }
  }))).flat()
  return [...bundled, ...paths, ...installed].flatMap((folder) => names.map((name) => join(folder, name))).filter(existsSync)
}

async function rasterizeEps(source: string): Promise<Uint8Array> {
  const command = (await ghostscriptCandidates())[0]
  if (!command) throw new Error('导入 EPS 需要本机 Ghostscript。请安装 Ghostscript 后重试。')
  const temporary = await mkdtemp(join(app.getPath('temp'), 'pdfuck-eps-'))
  const output = join(temporary, 'page.png')
  try {
    await execFileAsync(command, ['-dSAFER', '-dEPSCrop', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pngalpha', '-r144', `-sOutputFile=${output}`, source], { windowsHide: true, maxBuffer: 2 * 1024 * 1024 })
    return new Uint8Array(await readFile(output))
  } catch {
    throw new Error('无法转换 EPS 文件。请确认该文件有效且 Ghostscript 可用。')
  } finally {
    await rm(temporary, { recursive: true, force: true }).catch(() => undefined)
  }
}

async function openPdfImports(paths: string[]): Promise<PdfImportFile[]> {
  const files: PdfImportFile[] = []
  for (const path of paths) {
    const format = importFormat(path)
    const sourceFormat = officeImportSourceFormat(path)
    const extension = extname(path).toLowerCase()
    if (format) files.push({ name: basename(path), format, data: new Uint8Array(await readFile(path)) })
    else if (extension === '.eps') files.push({ name: basename(path), format: 'png', data: await rasterizeEps(path) })
    else if (sourceFormat) {
      try {
        const data = await convertOfficeDocument(path, {
          platform: process.platform,
          resourcesPath: process.resourcesPath,
          homePath: app.getPath('home'),
          temporaryPath: app.getPath('temp'),
          environment: process.env,
          execute: async (command, args, options) => { await execFileAsync(command, args, options) }
        })
        files.push({ name: basename(path), format: 'pdf', sourceFormat, data })
      } catch (error) {
        if (error instanceof OfficeImportError && error.code === 'converter-unavailable') {
          throw new Error(process.platform === 'darwin' ? 'ui.officeMacConverterMissing' : 'ui.importingWordOrPowerpointDocumentsRequiresLibreofficeOrMicrosoftOffice')
        }
        throw new Error(process.platform === 'darwin' ? 'ui.officeMacConversionFailed' : 'ui.cannotConvertTheWordOrPowerpointDocumentConfirmThatThe')
      }
    } else throw new Error('仅支持导入 PDF、PNG、JPG、JPEG、EPS、Word 或 PowerPoint 文件。')
  }
  return files
}

async function openImageImport(path: string): Promise<ImageImportFile> {
  const format = imageFormat(path)
  if (!format) throw new Error('仅支持导入 PNG、JPG 或 JPEG 图片。')
  const data = new Uint8Array(await readFile(path))
  if (!matchesImageSignature(data, format)) throw new Error('所选文件不是有效的 PNG 或 JPEG 图片。')
  return { name: basename(path), format, data }
}

function candidateFromArgs(args: string[]): string | null {
  const value = args.find((arg) => isDocumentPath(arg) && existsSync(resolve(arg)))
  return value ? resolve(value) : null
}

async function refreshMacPdfAssociation(): Promise<void> {
  if (process.platform !== 'darwin' || !app.isPackaged) return
  const lsregister = '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister'
  const currentBundle = resolve(dirname(process.execPath), '..', '..')
  const roots = [
    '/Applications',
    join(app.getPath('home'), 'Applications')
  ]
  const stale: string[] = []
  for (const root of roots) {
    let entries: string[] = []
    try { entries = await readdir(root) } catch { continue }
    entries.filter((entry) => /^PDFuck(?:[- _].*)?\.app$/i.test(entry)).forEach((entry) => {
      const bundle = resolve(root, entry)
      if (bundle !== currentBundle) stale.push(bundle)
    })
  }
  for (const bundle of stale) await execFileAsync(lsregister, ['-u', bundle]).catch(() => undefined)
  await execFileAsync(lsregister, ['-f', currentBundle]).catch(() => undefined)
}

const pdfRangeFiles = new PdfRangeFiles()
const printJobFiles = new PrintJobFiles()
const rasterExports = new Map<string, { owner: number; format: RasterExportFormat; target: string; pages: Set<number>; many: boolean }>()
const qpdfCommand = () => bundledQpdf(process.resourcesPath, join(__dirname, '../..'))
let pdfiumTail: Promise<unknown> = Promise.resolve()

async function renderPdfium(path: string, index: number, width: number, height: number): Promise<Uint8Array> {
  if (process.platform !== 'win32' || !Number.isSafeInteger(index) || index < 0 ||
      !Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width <= 0 || height <= 0 || width * height > 12_000_000) {
    throw new Error('pdf.pageRenderFailed')
  }
  const appPath = app.isPackaged ? app.getAppPath() : join(__dirname, '../..')
  const unpacked = (name: string) => name.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')
  const dll = unpacked(join(appPath, 'node_modules/windows-pdf-printer-native/bin/pdfium.dll'))
  const workerPath = unpacked(join(__dirname, 'pdfium-render-worker.js'))
  const data = await new Promise<Uint8Array>((resolve, reject) => {
    const worker = utilityProcess.fork(workerPath, [JSON.stringify({ dll, appPath, path, index, width, height })], { stdio: 'ignore' })
    const done = (data?: Uint8Array) => {
      clearTimeout(timer)
      worker.removeAllListeners()
      worker.kill()
      if (data?.byteLength === width * height * 4) resolve(data)
      else reject(new Error('pdf.pageRenderFailed'))
    }
    const timer = setTimeout(() => done(), 120_000)
    worker.once('message', (message: { data?: Uint8Array }) => done(message.data))
    worker.once('exit', () => done())
    worker.once('error', () => done())
  })
  return nativeImage.createFromBitmap(Buffer.from(data.buffer, data.byteOffset, data.byteLength), { width, height }).toPNG()
}

function documentAccessError(error: NodeJS.ErrnoException): never {
  if (error.code === 'ENOENT' || error.code === 'ENOTDIR') throw new Error('ui.fileMissing')
  throw error
}

async function openPdfAt(path: string, owner: WebContents) {
  if (typeof path !== 'string' || !isDocumentPath(path)) throw new Error('md.invalid')
  const absolute = resolve(path)
  if (isTextPath(absolute)) {
    const { source: markdown, encoding, lineEnding } = await readTextDocument(absolute).catch(documentAccessError)
    await rememberRecentPdf(absolute).catch(() => undefined)
    return { path: absolute, name: basename(absolute), data: new Uint8Array(), credentialKey: '', markdown, encoding, lineEnding }
  }
  const file = await open(absolute, 'r').catch(documentAccessError)
  let retain = false
  try {
    const stat = await file.stat()
    if (!stat.isFile()) throw new Error('md.invalid')
    if (stat.size >= LARGE_PDF_THRESHOLD) {
      await rememberRecentPdf(absolute).catch(() => undefined)
      if (owner.isDestroyed()) throw new Error('pdf.largeReadFailed')
      const rangeSource = pdfRangeFiles.add(owner.id, file, stat.size, stat.mtimeMs, absolute)
      retain = true
      return { path: absolute, name: basename(absolute), data: new Uint8Array(), credentialKey: '', rangeSource }
    }
    const data = await file.readFile()
    const credentialKey = createHash('sha256').update(data).digest('hex')
    await rememberRecentPdf(absolute).catch(() => undefined)
    return { path: absolute, name: basename(absolute), data: new Uint8Array(data.buffer, data.byteOffset, data.byteLength), credentialKey }
  } finally { if (!retain) await file.close() }
}

function recentPdfsPath(): string { return join(app.getPath('userData'), 'recent-pdfs.json') }
function readingPositionsPath(): string { return join(app.getPath('userData'), 'reading-positions.json') }

async function readReadingPositions(): Promise<Record<string, ReadingPosition>> {
  try {
    const parsed = JSON.parse(await readFile(readingPositionsPath(), 'utf8')) as unknown
    if (!parsed || typeof parsed !== 'object') return {}
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).flatMap(([path, value]) => {
      if (!value || typeof value !== 'object') return []
      const position = value as Partial<ReadingPosition>
      if (!Number.isFinite(position.page) || !Number.isFinite(position.zoom)) return []
      return [[resolve(path), {
        page: Math.max(0, Math.floor(position.page!)),
        zoom: Math.max(0.25, Math.min(4, position.zoom!)),
        offset: Math.max(0, Math.min(1, Number.isFinite(position.offset) ? position.offset! : 0))
      } satisfies ReadingPosition]]
    }))
  } catch { return {} }
}

async function readReadingPosition(path: string): Promise<ReadingPosition | null> {
  const positions = await readReadingPositions()
  return positions[resolve(path)] || null
}

function queueReadingPositionWrite(write: () => Promise<void>): Promise<void> {
  readingPositionWriteQueue = readingPositionWriteQueue.catch(() => undefined).then(write)
  return readingPositionWriteQueue
}

function rememberReadingPosition(path: string, position: ReadingPosition, observedAt: number): Promise<void> {
  return queueReadingPositionWrite(async () => {
    if (!Number.isFinite(observedAt) || observedAt <= readingPositionsResetAt) return
    const positions = await readReadingPositions()
    positions[resolve(path)] = {
      page: Math.max(0, Math.floor(position.page)),
      zoom: Math.max(0.25, Math.min(4, position.zoom)),
      offset: Math.max(0, Math.min(1, Number.isFinite(position.offset) ? position.offset! : 0))
    }
    await atomicWrite(readingPositionsPath(), new TextEncoder().encode(JSON.stringify(positions, null, 2)))
  })
}

function getPasswordStore(): PdfPasswordStore {
  if (!passwordStore) passwordStore = new PdfPasswordStore(join(app.getPath('userData'), 'pdf-passwords.json'), safeStorage)
  return passwordStore
}

async function readRecentPdfs(): Promise<RecentPdf[]> {
  try {
    const parsed = JSON.parse(await readFile(recentPdfsPath(), 'utf8')) as unknown
    if (!Array.isArray(parsed)) return []
    return parsed.flatMap((value): RecentPdf[] => {
      if (!value || typeof value !== 'object') return []
      const entry = value as Partial<RecentPdf>
      if (typeof entry.path !== 'string' || !isDocumentPath(entry.path) || !existsSync(entry.path)) return []
      return [{ path: resolve(entry.path), name: typeof entry.name === 'string' ? entry.name : basename(entry.path), lastOpened: typeof entry.lastOpened === 'string' ? entry.lastOpened : new Date(0).toISOString() }]
    }).slice(0, RECENT_PDF_LIMIT)
  } catch { return [] }
}

async function rememberRecentPdf(path: string): Promise<void> {
  recentWriteQueue = recentWriteQueue.catch(() => undefined).then(async () => {
    const absolute = resolve(path)
    const current = await readRecentPdfs()
    const next: RecentPdf[] = [{ path: absolute, name: basename(absolute), lastOpened: new Date().toISOString() }, ...current.filter((entry) => entry.path.toLowerCase() !== absolute.toLowerCase())].slice(0, RECENT_PDF_LIMIT)
    await atomicWrite(recentPdfsPath(), new TextEncoder().encode(JSON.stringify(next, null, 2)))
  })
  return recentWriteQueue
}

async function clearRecentPdfs(): Promise<void> {
  recentWriteQueue = recentWriteQueue.catch(() => undefined).then(() => atomicWrite(recentPdfsPath(), new TextEncoder().encode('[]')))
  return recentWriteQueue
}

function requireWindowSession(sender: WebContents): MainWindowSession {
  const session = windowSessions.get(sender.id)
  if (!session || session.window.isDestroyed() || session.window.webContents !== sender) throw new Error('无效的窗口请求。')
  return session
}

function requireMainWindow(sender: WebContents): BrowserWindow {
  return requireWindowSession(sender).window
}

function showMainWindow(): void {
  const window = mainSession?.window
  if (!window || window.isDestroyed()) return
  showAndFocusWindow(window)
}

function queuePdfPath(path: string): void {
  const absolute = resolve(path)
  if (!isDocumentPath(absolute) || !existsSync(absolute)) return
  const primary = mainSession && !mainSession.window.isDestroyed() ? mainSession : undefined
  if (!primary) {
    pendingPaths.push(absolute)
    if (app.isReady()) createMainWindow()
    return
  }
  else if (!primary.initialDelivered) primary.initialPaths.push(absolute)
  else primary.window.webContents.send('pdf:open-external', absolute)
  showMainWindow()
}

async function listPrinters(contents: WebContents): Promise<PrinterDescriptor[]> {
  if (process.platform === 'win32') {
    try { return await listWindowsPrinters() }
    catch (error) { console.error('Native Windows printer discovery failed; using Electron discovery.', error) }
  }
  const printers = describePrinters(await contents.getPrintersAsync())
  if (process.platform !== 'darwin') return printers
  const capabilities = new Map<string, string | null>()
  await Promise.all(printers.map(async (printer) => {
    try {
      const { stdout } = await execFileAsync('/usr/bin/lpoptions', ['-p', printer.name, '-l'], { windowsHide: true, timeout: 5000, maxBuffer: 256 * 1024 })
      capabilities.set(printer.name, stdout)
    } catch { capabilities.set(printer.name, null) }
  }))
  return setPrinterDuplexSupport(printers, capabilities)
}

async function openPrinterSettings(printerName: string, parent: BrowserWindow): Promise<void> {
  const language = requireWindowSession(parent.webContents).interfaceLanguage
  if (process.platform !== 'win32') throw new Error(nativeText(language, "ui.couldNotOpenPrinterSettings"))
  if (typeof printerName !== 'string' || !printerName || printerName.length > 512 || printerName.includes('\0')) throw new Error(nativeText(language, "ui.selectAnAvailablePrinter"))
  const printers = await listPrinters(parent.webContents)
  if (!printers.some((printer) => printer.name === printerName)) throw new Error(nativeText(language, "ui.theSelectedPrinterIsUnavailableRefreshTheListAndTry"))
  try {
    await execFileAsync('rundll32.exe', windowsPrinterPreferencesArguments(printerName), { windowsHide: true })
  } catch (error) {
    console.error('Could not open printer-specific preferences; opening Windows printer settings.', error)
    try { await shell.openExternal('ms-settings:printers') }
    catch { throw new Error(nativeText(language, "ui.couldNotOpenPrinterSettings")) }
  }
}

function checkedPrintSettings(request: PrintJobSettings, parent: BrowserWindow): PrintJobSettings {
  const language = requireWindowSession(parent.webContents).interfaceLanguage
  if (!validPrintOptions(request?.options)) throw new Error(nativeText(language, "ui.thePrintSettingsAreInvalid"))
  if (typeof request.printerName !== 'string' || !request.printerName || request.printerName.length > 512 || request.printerName.includes('\0')) throw new Error(nativeText(language, "ui.selectAnAvailablePrinter"))
  const name = basename(typeof request.name === 'string' ? request.name : '').replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 240) || 'document.pdf'
  return { name, printerName: request.printerName, options: request.options }
}

function printWithWindowsWorker(files: string[], settings: PrintJobSettings): Promise<void> {
  const appPath = app.isPackaged ? app.getAppPath() : join(__dirname, '../..')
  const unpacked = (path: string) => path.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1')
  const dll = unpacked(join(appPath, 'node_modules/windows-pdf-printer-native/bin/pdfium.dll'))
  return new Promise((resolvePrint, rejectPrint) => {
    const worker = utilityProcess.fork(unpacked(join(__dirname, 'windows-print-worker.js')), [], { stdio: 'ignore', serviceName: 'PDFuck print' })
    const done = (error?: string, queueError?: boolean) => {
      worker.removeAllListeners()
      worker.kill()
      if (error) rejectPrint(Object.assign(new Error(error), { queueError }))
      else resolvePrint()
    }
    worker.once('message', (message: { success?: boolean; error?: string; queueError?: boolean }) => done(message.success ? undefined : message.error || 'Windows print failed', message.queueError))
    worker.once('exit', (code) => done(`Windows print worker exited (${code})`))
    worker.once('error', () => done('Windows print worker failed'))
    worker.postMessage({ appPath, dll, files, name:settings.name, printer:settings.printerName, options:buildNativePrintJobOptions(settings.options), requested: settings.options })
  })
}

async function dispatchPrintJob({ folder, files, settings }: { folder: string; files: string[]; settings: PrintJobSettings }, parent: BrowserWindow): Promise<PrintPdfResult> {
  const language = requireWindowSession(parent.webContents).interfaceLanguage
  if (nativePrintBusy || (printWindow && !printWindow.isDestroyed())) throw new Error(nativeText(language, "ui.aPrintJobIsAlreadyBeingDispatchedPleaseWait"))
  nativePrintBusy = true
  try {
    const printers = await listPrinters(parent.webContents)
    const printer = printers.find(candidate => candidate.name === settings.printerName)
    if (!printer) throw new Error(nativeText(language, "ui.theSelectedPrinterIsUnavailableRefreshTheListAndTry"))
    if (settings.options.duplex !== 'simplex' && printer.supportsDuplex === false) throw new Error(nativeText(language, "ui.theSelectedPrinterDoesNotSupportDuplexPrinting"))
    if (process.platform === 'win32') {
      try { await printWithWindowsWorker(files, settings); return { status: 'printed' } }
      catch (error) {
        console.error('Native Windows print dispatch failed.', error)
        const message = nativeText(language, (error as { queueError?: boolean }).queueError ? "ui.printQueueReportedAnError" : "ui.theNativePrintJobCouldNotBeDispatchedCheckThe")
        const detail = error instanceof Error ? error.message.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 240) : ''
        throw new Error(detail ? message + '\n' + detail : message)
      }
    }
    if (process.platform === 'darwin') {
      try {
        await printMacosDocument(qpdfCommand(), folder, files, printer.name, settings.name, settings.options)
        return { status: 'printed' }
      } catch (error) {
        console.error('CUPS print dispatch failed.', error)
        const message = error instanceof PrintCopyPreparationError ? "ui.couldNotPreparePrintCopies"
          : error instanceof PrintQueueError ? "ui.printQueueReportedAnError" : "ui.thePrinterCouldNotReceiveTheJobCheckItsConnection"
        throw new Error(nativeText(language, message))
      }
    }
    const printable = files.length === 1 ? files[0] : join(folder, 'document.pdf')
    if (files.length > 1) await combinePrintChunks(qpdfCommand(), files, printable)
    const window = new BrowserWindow({
      width: 900, height: 720, show: false, skipTaskbar: true, parent, autoHideMenuBar: true, paintWhenInitiallyHidden: true,
      title: settings.name,
      webPreferences: { plugins: true, nodeIntegration: false, contextIsolation: true, sandbox: true, backgroundThrottling: false }
    })
    printWindow = window
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    try {
      await window.loadURL(pathToFileURL(printable).href)
      const ready = await waitForStablePrintPreview(
        async () => (await window.webContents.capturePage()).toPNG(),
        (milliseconds) => new Promise((resolveReady) => setTimeout(resolveReady, milliseconds))
      )
      if (!ready) throw new Error(nativeText(language, "ui.thePrintContentCouldNotBeLoadedPleaseTryAgain"))
      return await new Promise<PrintPdfResult>((resolvePrint, rejectPrint) => {
        window.webContents.print(buildDirectPrintOptions(settings.options, printer.name), (success, failureReason) => {
          if (success) resolvePrint({ status: 'printed' })
          else rejectPrint(new Error(failureReason || nativeText(language, "ui.thePrinterCouldNotReceiveTheJobCheckItsConnection")))
        })
      })
    } finally {
      if (!window.isDestroyed()) window.destroy()
      if (printWindow === window) printWindow = null
    }
  } finally {
    nativePrintBusy = false
    returnFocusToWindow(parent)
  }
}

async function printPdf(request: PrintPdfRequest, parent: BrowserWindow): Promise<PrintPdfResult> {
  const settings = checkedPrintSettings(request, parent)
  if (!request.data?.length) throw new Error(nativeText(requireWindowSession(parent.webContents).interfaceLanguage, "ui.theCurrentPdfHasNoPrintableContent"))
  const owner = parent.webContents.id
  const id = printJobFiles.begin(owner, app.getPath('temp'), settings)
  try {
    await printJobFiles.append(owner, id, request.data)
    return await printJobFiles.submit(owner, id, job => dispatchPrintJob(job, parent))
  } finally { await printJobFiles.cancel(owner, id) }
}

function safeDetachedPosition(position?: DetachedWindowPosition): Partial<Electron.BrowserWindowConstructorOptions> {
  if (!Number.isFinite(position?.x) || !Number.isFinite(position?.y)) return {}
  return { x: Math.round(position!.x! - 320), y: Math.round(position!.y! - 44) }
}

function validDetachedDocument(value: unknown): value is DetachedPdfDocument {
  if (!value || typeof value !== 'object') return false
  const document = value as Partial<DetachedPdfDocument>
  const validNumber = (candidate: unknown) => typeof candidate === 'number' && Number.isFinite(candidate)
  return (document.data === undefined || document.data instanceof Uint8Array)
    && (document.rangePdf === undefined || document.rangePdf === true && typeof document.filePath === 'string' && !document.data && !document.markdown && !document.dirty)
    && (document.markdown === undefined || (typeof document.markdown.source === 'string' && document.markdown.source.length <= MAX_MARKDOWN_LENGTH && (document.markdown.unsaved === undefined || typeof document.markdown.unsaved === 'boolean') && typeof document.markdown.savedSource === 'string' && typeof document.markdown.path === 'string' && isTextPath(document.markdown.path) && (document.markdown.encoding === undefined || isTextEncoding(document.markdown.encoding)) && (document.markdown.savedEncoding === undefined || isTextEncoding(document.markdown.savedEncoding)) && (document.markdown.lineEnding === undefined || isTextLineEnding(document.markdown.lineEnding)) && typeof document.markdown.renderedKey === 'string' && Boolean(document.markdown.options)))
    && typeof document.fileName === 'string'
    && typeof document.encrypted === 'boolean'
    && (document.password === undefined || typeof document.password === 'string')
    && typeof document.dirty === 'boolean'
    && validNumber(document.pageCount) && validNumber(document.currentPage) && validNumber(document.zoom)
    && (document.viewMode === 'continuous' || document.viewMode === 'single')
    && (document.module === 'view' || document.module === 'edit' || document.module === 'annotate' || document.module === 'save')
    && Boolean(document.readingPosition) && validNumber(document.readingPosition?.page) && validNumber(document.readingPosition?.zoom)
}

const transferIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function cloneDetachedDocument(document: DetachedPdfDocument): DetachedPdfDocument {
  return {
    ...document,
    markdown: document.markdown ? { ...document.markdown, options: { ...document.markdown.options } } : undefined,
    data: document.data ? Uint8Array.from(document.data) : undefined,
    filePath: typeof document.filePath === 'string' ? document.filePath : undefined,
    password: typeof document.password === 'string' ? document.password : undefined,
    readingPosition: { page: document.readingPosition.page, zoom: document.readingPosition.zoom, offset: document.readingPosition.offset || 0 }
  }
}

function clearDocumentTransfer(transferId: string): PendingDocumentTransfer | undefined {
  const transfer = documentTransfers.get(transferId)
  if (transfer) {
    clearTimeout(transfer.expiry)
    documentTransfers.delete(transferId)
  }
  return transfer
}

function rememberDocumentTransfer(transferId: string, source: MainWindowSession, sourceWebContentsId: number, document: DetachedPdfDocument): void {
  clearDocumentTransfer(transferId)
  const expiry = setTimeout(() => {
    const current = documentTransfers.get(transferId)
    if (current?.expiry === expiry) documentTransfers.delete(transferId)
  }, 60_000)
  expiry.unref?.()
  documentTransfers.set(transferId, { document: cloneDetachedDocument(document), source, sourceWebContentsId, expiry })
}

function createAppWindow(options: { initialPaths?: string[]; detachedDocument?: DetachedPdfDocument; position?: DetachedWindowPosition; primary?: boolean } = {}): BrowserWindow {
  if (options.primary && mainSession && !mainSession.window.isDestroyed()) { showMainWindow(); return mainSession.window }
  const window = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1080, minHeight: 680,
    ...safeDetachedPosition(options.position),
    ...(process.platform === 'darwin'
      ? { titleBarStyle: 'hiddenInset' as const, trafficLightPosition: { x: 14, y: 20 } }
      : { frame: false }),
    backgroundColor: '#f4f6fa', show: false, title: 'PDFuck',
    webPreferences: { preload: join(__dirname, '../preload/index.js'), nodeIntegration: false, contextIsolation: true, sandbox: true, spellcheck: false }
  })
  const session: MainWindowSession = { window, initialPaths: options.initialPaths || [], detachedDocument: options.detachedDocument, initialDelivered: false, closeApproved: false, interfaceLanguage: 'zh', fileName: '未打开文档', dirty: false, hasDocument: false, encrypted: false, documentCount: 0 }
  // BrowserWindow.webContents becomes invalid by the time the `closed` event
  // fires. Keep its id while the window is alive so cleanup never touches a
  // destroyed Electron object.
  const webContentsId = window.webContents.id
  windowSessions.set(webContentsId, session)
  if (options.primary) mainSession = session
  window.on('maximize', () => window.webContents.send('window:maximized', true))
  window.on('unmaximize', () => window.webContents.send('window:maximized', false))
  window.on('enter-full-screen', () => window.webContents.send('window:full-screen', true))
  window.on('leave-full-screen', () => window.webContents.send('window:full-screen', false))
  window.on('page-title-updated', (event) => { event.preventDefault(); window.setTitle(nativeWindowTitle(session, session.interfaceLanguage)) })
  window.on('close', (event) => {
    if (session.closeApproved || !session.hasDocument && !session.dirty && (session.documentCount || 0) <= 1) return
    event.preventDefault()
    if (!window.webContents.isDestroyed()) window.webContents.send('window:request-close')
  })
  const ocrOwner = window.webContents.id
  window.webContents.once('destroyed', () => {
    cancelOcr(ocrOwner); resourceService?.manager.closeOwner(ocrOwner); pdfRangeFiles.closeOwner(ocrOwner)
    for (const [id, job] of rasterExports) if (job.owner === ocrOwner) rasterExports.delete(id)
    void printJobFiles.closeOwner(ocrOwner)
  })
  window.on('closed', () => {
    windowSessions.delete(webContentsId)
    for (const [transferId, transfer] of documentTransfers) if (transfer.source === session) clearDocumentTransfer(transferId)
    if (mainSession === session) mainSession = null
  })
  window.once('ready-to-show', () => showAndFocusWindow(window))
  const captureTarget = process.env.PDFUCK_CAPTURE
  if (captureTarget) window.webContents.once('did-finish-load', () => setTimeout(async () => {
    if (window.isDestroyed()) return
    const image = await window.webContents.capturePage()
    await mkdir(dirname(captureTarget), { recursive: true }); await writeFile(captureTarget, image.toPNG())
  }, 6000))
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event) => event.preventDefault())
  if (process.env.ELECTRON_RENDERER_URL) void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  else void window.loadFile(join(__dirname, '../renderer/index.html'))
  return window
}

function createMainWindow(): BrowserWindow {
  if (mainSession && !mainSession.window.isDestroyed()) { showMainWindow(); return mainSession.window }
  return createAppWindow({ initialPaths: pendingPaths.splice(0), primary: true })
}

function createDetachedWindow(document: DetachedPdfDocument, position?: DetachedWindowPosition): BrowserWindow {
  return createAppWindow({ detachedDocument: document, position })
}

if (!app.requestSingleInstanceLock()) app.quit()
const commandLinePath = candidateFromArgs(process.argv.slice(1))
if (commandLinePath) pendingPaths.push(commandLinePath)

app.on('second-instance', (_event, argv) => {
  const next = candidateFromArgs(argv)
  if (next) queuePdfPath(next)
  else showMainWindow()
})

app.on('open-file', (event, path) => { event.preventDefault(); queuePdfPath(path) })

app.whenReady().then(async () => {
  if (process.platform === 'win32' && process.argv.includes('--validate-print-backend')) {
    try {
      await validateWindowsPrintBackend({ appPath: app.getAppPath(), temporaryPath: app.getPath('temp') })
      console.log('Packaged Windows native print backend validation passed.')
      app.exit(0)
    } catch (error) {
      console.error('Packaged Windows native print backend validation failed.', error)
      app.exit(1)
    }
    return
  }
  await clearQueuedRuntimeCaches(app.getPath('userData'), app.getPath('sessionData')).catch(error => console.warn('Runtime cache cleanup deferred.', error))
  void refreshMacPdfAssociation()
  ipcMain.handle('app:memory', event => {
    requireMainWindow(event.sender)
    const system = process.getSystemMemoryInfo()
    const available = system.available ?? (system.free + (process.platform === 'darwin' ? system.purgeable || 0 : 0))
    return {
      usedBytes: app.getAppMetrics().reduce((sum, { memory }) => sum + memory.workingSetSize, 0) * 1024,
      totalBytes: system.total * 1024,
      availableBytes: Math.min(system.total, available) * 1024,
    }
  })
  ipcMain.handle('cache:inventory', async event => {
    requireMainWindow(event.sender)
    const [files, bytes] = await Promise.all([cachedFiles(), event.sender.session.getCacheSize().catch(() => -1)])
    const web: CacheEntry = { id: 'web', group: 'app', kind: 'web', bytes: Math.max(0, bytes), status: bytes < 0 ? 'unknown' : bytes ? 'stored' : 'empty' }
    return [web, ...files.map(({ paths: _paths, ...entry }): CacheEntry => {
      if (cacheInUse(entry.group)) return { ...entry, status: 'busy' }
      if (entry.kind === 'update') {
        const state = updater().state
        if (state) return { ...entry, detail: [...new Set([entry.detail, state.name].filter(Boolean))].join(' · '),
          status: state.phase === 'ready' ? 'stored' : state.downloaded > 0 ? 'partial' : entry.status }
      }
      return entry
    })]
  })
  ipcMain.handle('cache:remove', async (event, ids: unknown): Promise<CacheRemoval> => {
    requireMainWindow(event.sender)
    if (!Array.isArray(ids) || ids.length > 32 || ids.some(id => typeof id !== 'string')) throw resourceError('invalidResource')
    if (cacheClearing) throw resourceError('busy')
    cacheClearing = true
    try {
      const files = await cachedFiles()
      const selected = [...new Set<string>(ids)]
      if (selected.some(id => id !== 'web' && !files.some(file => file.id === id))) throw resourceError('invalidResource')
      const result: CacheRemoval = { failed: [], restart: false }
      for (const id of selected) {
        try {
          if (id === 'web') { await event.sender.session.clearCache(); continue }
          const entry = files.find(file => file.id === id)!
          if (cacheInUse(entry.group) || entry.status === 'unknown') throw resourceError('busy')
          if (id === 'runtime') { await queueRuntimeCacheRemoval(app.getPath('userData')); result.restart = true; continue }
          if (id === 'grammar') await grammarEngine?.stopForCacheRemoval()
          if (id === 'updates') await updater().settled()
          if (entry.group === 'libraries') resources().manager.catalog.invalidateInstalledResources()
          await removeCachePaths(entry.paths)
          if (id === 'updates') updater().forgetCache()
        } catch { result.failed.push(id) }
      }
      return result
    } finally { cacheClearing = false }
  })
  ipcMain.handle('ocr:page', (event, request: OcrPageRequest) => withFeatureFiles(async () => {
    requireMainWindow(event.sender)
    const service=resources();await service.ready
    if(!validResourceRequest({kind:'ocr',language:request?.language})||(await service.manager.catalog.missing({kind:'ocr',language:request.language},new AbortController().signal)).length)throw resourceError('notReady')
    if(event.sender.isDestroyed())throw resourceError('canceled')
    return recognizeOcrPage(event.sender.id, request, service.manager.catalog.ocrModels, value => {
      if (!event.sender.isDestroyed()) event.sender.send('ocr:progress', request.jobId, value)
    },service.manager.catalog.ocrRuntime)
  }))
  ipcMain.on('ocr:cancel', (event, jobId: unknown) => {
    requireMainWindow(event.sender)
    if (typeof jobId === 'string') cancelOcr(event.sender.id, jobId)
  })
  ipcMain.handle('pdf:choose-open', async (event) => {
    const session = requireWindowSession(event.sender)
    const result = await dialog.showOpenDialog(session.window, { title: nativeText(session.interfaceLanguage, 'md.open'), properties: ['openFile'], filters: [{ name: nativeText(session.interfaceLanguage, 'md.files'), extensions: ['pdf', 'md', 'txt'] }] })
    return result.canceled ? null : openPdfAt(result.filePaths[0], event.sender)
  })
  ipcMain.handle('resources:ensure',async(event,request:unknown)=>{requireMainWindow(event.sender);if(!validResourceRequest(request))throw resourceError('invalidResource');const service=resources();await service.ready;if(cacheClearing)throw resourceError('busy');if(event.sender.isDestroyed())return false;return service.manager.request(event.sender.id,request)})
  ipcMain.handle('resources:state',event=>{requireMainWindow(event.sender);return resourceService?.manager.state(event.sender.id)})
  ipcMain.handle('resources:action',(event,id:unknown,action:unknown)=>{requireMainWindow(event.sender);if(typeof id!=='string'||!['start','pause','cancel'].includes(String(action)))throw resourceError('invalidResource');if(cacheClearing&&action==='start')throw resourceError('busy');resources().manager.action(event.sender.id,id,action as ResourceAction)})
  ipcMain.on('resources:cancel',(event,request:unknown)=>{requireMainWindow(event.sender);if(validResourceRequest(request))resources().manager.cancelRequest(event.sender.id,request)})
  ipcMain.handle('resources:proxy',event=>{requireMainWindow(event.sender);return resources().proxy.publicValue()})
  ipcMain.handle('resources:proxy-save',(event,proxy:unknown)=>{requireMainWindow(event.sender);const service=resources();if(service.manager.isActive())throw resourceError('busy');return service.proxy.save(proxy)})
  ipcMain.handle('grammar:check',(event,request:unknown)=>withFeatureFiles(async()=>{requireMainWindow(event.sender);const service=resources();await service.ready;if((await service.manager.catalog.missing({kind:'grammar'},new AbortController().signal)).length)throw resourceError('notReady');if(event.sender.isDestroyed())throw resourceError('canceled');grammarEngine??=new LocalGrammarEngine(service.manager.catalog.grammar);return grammarEngine.check(request as import('../shared/grammar').GrammarRequest)}))
  ipcMain.handle('pdf:read', (event, path: string) => { requireMainWindow(event.sender); return openPdfAt(path, event.sender) })
  ipcMain.handle('pdf:range-read', (event, id: string, begin: number, end: number) => {
    requireMainWindow(event.sender)
    return pdfRangeFiles.read(event.sender.id, id, begin, end)
  })
  ipcMain.handle('pdf:range-release', (event, id: string) => {
    requireMainWindow(event.sender)
    return pdfRangeFiles.release(event.sender.id, id)
  })
  ipcMain.handle('pdf:large-read-pages', async (event, id: string, pages: number[]) => {
    requireMainWindow(event.sender)
    const input = await pdfRangeFiles.currentPath(event.sender.id, id)
    const data = await readLargePages(qpdfCommand(), input, pages)
    await pdfRangeFiles.currentPath(event.sender.id, id)
    return data
  })
  ipcMain.handle('pdf:large-begin-edit', async (event, id: string, page: number, overlaySize?: { width: number; height: number }) => {
    requireMainWindow(event.sender)
    const owner = event.sender.id
    const input = await pdfRangeFiles.currentPath(owner, id)
    const staged = await pdfRangeFiles.stagedPage(owner, id, page)
    if (staged) return { data: staged.data, edit: { page, overlay: staged.overlay } }
    let data: Uint8Array
    let overlay = false
    try { data = await readLargePages(qpdfCommand(), input, [page]) }
    catch (error) {
      if (!(error instanceof Error) || error.message !== 'pdf.largeSliceLimit' ||
          !overlaySize || ![overlaySize.width, overlaySize.height].every(value => Number.isFinite(value) && value > 0 && value <= 200_000)) throw error
      const blank = await PDFDocument.create()
      blank.addPage([overlaySize.width, overlaySize.height])
      data = await blank.save()
      overlay = true
    }
    await pdfRangeFiles.currentPath(owner, id)
    return { data, edit: { page, overlay } }
  })
  ipcMain.handle('pdf:large-stage-page', async (event, id: string, page: number, overlay: boolean, data: Uint8Array) => {
    requireMainWindow(event.sender)
    const owner = event.sender.id
    largePageNumbers([page], await largePdfPageCount(qpdfCommand(), await pdfRangeFiles.currentPath(owner, id)))
    return pdfRangeFiles.stage(owner, id, page, overlay, data)
  })
  ipcMain.handle('pdf:large-preview', async (event, id: string, change: Parameters<DesktopApi['previewLargePdf']>[1] = {}) => {
    requireMainWindow(event.sender)
    const owner = event.sender.id
    const confirm = () => pdfRangeFiles.currentPath(owner, id)
    const input = await confirm()
    const folder = await mkdtemp(join(tmpdir(), 'pdfuck-edited-preview-'))
    let retained = false
    try {
      const path = join(folder, 'preview.pdf')
      await writeLargeOutput(qpdfCommand(), input, path, change, confirm, pdfRangeFiles.stagedPages(owner, id))
      const file = await open(path, 'r')
      try {
        const info = await file.stat()
        if (event.sender.isDestroyed()) throw new Error('pdf.largeReadFailed')
        const source = pdfRangeFiles.add(owner, file, info.size, info.mtimeMs, path, folder)
        retained = true
        await pdfRangeFiles.clearStages(owner, id)
        return source
      } finally { if (!retained) await file.close() }
    } finally { if (!retained) await removePdfScratch(folder) }
  })
  ipcMain.handle('pdf:large-commit', async (event, id: string, original: string, saveAs: boolean) => {
    const session = requireWindowSession(event.sender)
    const owner = event.sender.id
    const originalPath = pdfRangeFiles.path(owner, original)
    const confirm = () => pdfRangeFiles.currentPath(owner, id)
    const input = await confirm()
    let target = originalPath
    if (saveAs) {
      const result = await dialog.showSaveDialog(session.window, { title: nativeText(session.interfaceLanguage, 'ui.saveAsPdf'),
        defaultPath: originalPath, filters: [{ name: nativeText(session.interfaceLanguage, 'ui.pdfFiles'), extensions: ['pdf'] }] })
      if (result.canceled || !result.filePath) return { status: 'canceled' as const }
      target = result.filePath
    }
    if (!isPdf(target)) target += '.pdf'
    target = resolve(target)
    const sameSource = process.platform === 'win32' ? originalPath.toLowerCase() === target.toLowerCase() : originalPath === target
    const check = async () => {
      await confirm()
      if (sameSource) await pdfRangeFiles.currentPath(owner, original)
    }
    try {
      await check()
      await writeLargeOutput(qpdfCommand(), input, target, {}, check, pdfRangeFiles.stagedPages(owner, id), async (output, target) => {
        await pdfiumTail
        await check()
        await pdfRangeFiles.replaceFile(output, target)
      })
    } catch (error) {
      if (requiresSaveAs(error)) return { status: 'save-as-required' as const, target }
      throw error
    }
    const file = await open(target, 'r')
    let retained = false
    try {
      const info = await file.stat()
      if (event.sender.isDestroyed()) throw new Error('pdf.largeReadFailed')
      const source = pdfRangeFiles.add(owner, file, info.size, info.mtimeMs, target)
      retained = true
      await pdfRangeFiles.clearStages(owner, id)
      await rememberRecentPdf(target).catch(() => undefined)
      return { status: 'saved' as const, source, path: target, name: basename(target) }
    } finally { if (!retained) await file.close() }
  })
  ipcMain.handle('pdf:large-native-render', async (event, id: string, page: number, width: number, height: number) => {
    requireMainWindow(event.sender)
    const next = pdfiumTail.then(async () => renderPdfium(await pdfRangeFiles.currentPath(event.sender.id, id), page, width, height))
    pdfiumTail = next.catch(() => undefined)
    return next
  })
  const saveSplitFiles = async (session: ReturnType<typeof requireWindowSession>, sourceName: string, count: number,
    prepare: (folder: string, index: number, file: string) => Promise<void>) => {
    const result = await dialog.showSaveDialog(session.window, {
      title: nativeText(session.interfaceLanguage, 'page.saveSplit'),
      defaultPath: `${parse(sourceName || 'document').name}-split.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    })
    if (result.canceled || !result.filePath) return null
    const selected = parse(result.filePath)
    const folder = await mkdtemp(join(selected.dir, '.pdfuck-split-'))
    const published: string[] = []
    try {
      const files = Array.from({ length: count }, (_, index) => join(folder, `${index + 1}.pdf`))
      for (const [index, file] of files.entries()) await prepare(folder, index, file)
      for (const [index, file] of files.entries()) {
        const target = join(selected.dir, `${selected.name}_${String(index + 1).padStart(3, '0')}.pdf`)
        try {
          try { await link(file, target) }
          catch (error) {
            if (!['EPERM', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error
            await copyFile(file, target, constants.COPYFILE_EXCL)
          }
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code === 'EEXIST') throw new Error('page.splitConflict')
          throw error
        }
        published.push(target)
      }
      return published
    } catch (error) {
      await Promise.all(published.map(path => unlink(path).catch(() => undefined)))
      throw error
    } finally { await removePdfScratch(folder) }
  }
  ipcMain.handle('pdf:large-write', async (event, request: LargePdfOutput) => {
    const session = requireWindowSession(event.sender)
    const confirmSource = () => pdfRangeFiles.currentPath(event.sender.id, request.sourceId)
    const input = await confirmSource()
    const format = request.format ?? 'pdf'
    if (format !== 'pdf' && format !== 'eps' || request.separate && !request.pages?.length) {
      throw new Error('pdf.largeInvalidPages')
    }
    const command = qpdfCommand()
    if (request.splitAt) {
      const { pages, splitAt } = request
      if (format !== 'pdf' || !pages?.length || !splitAt.length ||
        splitAt.some((cut, index) => !Number.isInteger(cut) || cut <= (splitAt[index - 1] ?? 0) || cut >= pages.length)) throw new Error('pdf.largeInvalidPages')
      const boundaries = [0, ...splitAt, pages.length]
      const stages = pdfRangeFiles.stagedPages(event.sender.id, request.sourceId)
      return saveSplitFiles(session, request.sourceName || parse(input).base, boundaries.length - 1, async (folder, index, target) => {
        const arranged = join(folder, 'arranged.pdf')
        if (!index) await writeLargeOutput(command, input, arranged, request, confirmSource, stages)
        const group = Array.from({ length: boundaries[index + 1] - boundaries[index] }, (_, offset) => boundaries[index] + offset)
        await writeLargeOutput(command, arranged, target, { pages: group }, confirmSource)
      })
    }
    if (request.pages) largePageNumbers(request.pages, await largePdfPageCount(command, input))
    const eps = format === 'eps' ? findPdfToCairo(process.resourcesPath) : undefined
    if (format === 'eps' && !eps) throw new Error('ui.epsNeedsPoppler')
    const result = await dialog.showSaveDialog(session.window, {
      title: nativeText(session.interfaceLanguage, !request.pages ? 'ui.saveAsPdf' : 'ui.export'),
      defaultPath: join(dirname(input), `${parse(input).name}${'-export'}.${format}`),
      filters: [{ name: format.toUpperCase(), extensions: [format] }]
    })
    if (result.canceled || !result.filePath) return null
    const selected = parse(result.filePath)
    const output = (page?: number) => join(selected.dir, `${selected.name}${page === undefined ? '' : `_${String(page + 1).padStart(3, '0')}`}.${format}`)
    if (!request.separate && format === 'pdf') {
      const target = output()
      await writeLargeOutput(command, input, target, request, confirmSource)
      return [target]
    }
    const outputs: string[] = []
    for (const page of request.pages ?? []) {
      const target = output(request.pages!.length > 1 ? page : undefined)
      if (eps) await writeLargeEps(command, eps, input, page, target, confirmSource)
      else await writeLargeOutput(command, input, target, { pages: [page] }, confirmSource)
      outputs.push(target)
    }
    return outputs
  })
  ipcMain.handle('pdf:large-raster-begin', async (event, id: string, format: RasterExportFormat, pages: number[]) => {
    const session = requireWindowSession(event.sender)
    const input = await pdfRangeFiles.currentPath(event.sender.id, id)
    if (format !== 'png' && format !== 'jpg') throw new Error('pdf.largeInvalidPages')
    const selectedPages = largePageNumbers(pages, await largePdfPageCount(qpdfCommand(), input))
    const result = await dialog.showSaveDialog(session.window, {
      title: nativeText(session.interfaceLanguage, 'ui.export'), defaultPath: `${parse(input).name}.${format}`,
      filters: [{ name: format.toUpperCase(), extensions: [format] }]
    })
    if (result.canceled || !result.filePath || event.sender.isDestroyed()) return null
    const token = randomUUID()
    rasterExports.set(token, { owner: event.sender.id, format, target: result.filePath,
      pages: new Set(selectedPages.map(page => page + 1)), many: selectedPages.length > 1 })
    return token
  })
  ipcMain.handle('pdf:large-raster-page', async (event, id: string, page: ExportPage) => {
    requireMainWindow(event.sender)
    const job = rasterExports.get(id)
    if (!job || job.owner !== event.sender.id || !(page?.data instanceof Uint8Array) || !page.data.length ||
        page.data.length > LARGE_PDF_THRESHOLD || !job.pages.delete(page.pageNumber)) throw new Error('pdf.largeOperationFailed')
    const target = parse(job.target)
    const output = join(target.dir, `${target.name}${job.many ? `_${String(page.pageNumber).padStart(3, '0')}` : ''}.${job.format}`)
    await atomicWrite(output, page.data)
    return output
  })
  ipcMain.handle('pdf:large-raster-close', (event, id: string) => {
    requireMainWindow(event.sender)
    if (rasterExports.get(id)?.owner === event.sender.id) rasterExports.delete(id)
  })
  ipcMain.handle('pdf:password-get', (event, credentialKey: string) => {
    requireMainWindow(event.sender)
    return getPasswordStore().get(credentialKey)
  })
  ipcMain.handle('pdf:open-folder', async (event, path: string) => {
    requireMainWindow(event.sender)
    if (typeof path !== 'string' || !isDocumentPath(path)) throw new Error('md.invalid')
    const absolute = resolve(path)
    await stat(absolute).catch(documentAccessError)
    shell.showItemInFolder(absolute)
  })
  ipcMain.handle('pdf:password-update', (event, request: PdfPasswordUpdate) => {
    requireMainWindow(event.sender)
    if (!request || typeof request !== 'object') throw new Error('PDF 密码保存请求无效。')
    return getPasswordStore().set(request.credentialKey, request.password)
  })
  ipcMain.handle('pdf:initial', (event) => {
    const session = requireWindowSession(event.sender)
    session.initialDelivered = true
    return session.initialPaths.splice(0)
  })
  ipcMain.handle('pdf:choose-imports', async (event) => {
    const session = requireWindowSession(event.sender)
    const result = await dialog.showOpenDialog(session.window, {
      title: nativeText(session.interfaceLanguage, "ui.mergePdfFromFiles"),
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: nativeText(session.interfaceLanguage, "ui.importableFiles"), extensions: ['pdf', 'png', 'jpg', 'jpeg', 'eps', 'doc', 'docx', 'ppt', 'pptx'] }]
    })
    return result.canceled ? null : openPdfImports(result.filePaths)
  })
  ipcMain.handle('pdf:import-file', (event, path: unknown) => {
    requireMainWindow(event.sender)
    if (typeof path !== 'string' || !path.trim()) throw new Error('ui.onlyPdfPngJpgJpegEpsWordOrPowerpointFiles')
    return openPdfImports([path]).then((files) => {
      const file = files[0]
      if (!file) throw new Error('ui.onlyPdfPngJpgJpegEpsWordOrPowerpointFiles')
      return file
    })
  })
  ipcMain.handle('image:choose', async (event) => {
    const session = requireWindowSession(event.sender)
    const result = await dialog.showOpenDialog(session.window, {
      title: nativeText(session.interfaceLanguage, "ui.chooseAnImageToAdd"),
      properties: ['openFile'],
      filters: [{ name: nativeText(session.interfaceLanguage, "ui.imageFiles"), extensions: ['png', 'jpg', 'jpeg'] }]
    })
    return result.canceled ? null : openImageImport(result.filePaths[0])
  })
  ipcMain.handle('window:initial-detached-document', (event) => {
    const session = requireWindowSession(event.sender)
    const document = session.detachedDocument
    session.detachedDocument = undefined
    return document || null
  })
  ipcMain.handle('window:detach-document', (event, document: unknown, position: unknown) => {
    requireWindowSession(event.sender)
    if (!validDetachedDocument(document)) throw new Error('文档窗口转移请求无效。')
    const handoff = cloneDetachedDocument(document)
    const requestedPosition = position && typeof position === 'object' ? position as DetachedWindowPosition : undefined
    createDetachedWindow(handoff, requestedPosition)
  })
  ipcMain.handle('window:begin-document-transfer', (event, transferId: unknown, document: unknown) => {
    const source = requireWindowSession(event.sender)
    if (typeof transferId !== 'string' || !transferIdPattern.test(transferId) || !validDetachedDocument(document)) throw new Error('文档窗口转移请求无效。')
    rememberDocumentTransfer(transferId, source, event.sender.id, document)
  })
  ipcMain.handle('window:claim-document-transfer', (event, transferId: unknown) => {
    requireWindowSession(event.sender)
    if (typeof transferId !== 'string' || !transferIdPattern.test(transferId)) return null
    const transfer = documentTransfers.get(transferId)
    if (!transfer || transfer.sourceWebContentsId === event.sender.id || transfer.source.window.isDestroyed() || (transfer.claimedBy !== undefined && transfer.claimedBy !== event.sender.id)) return null
    transfer.claimedBy = event.sender.id
    return cloneDetachedDocument(transfer.document)
  })
  ipcMain.handle('window:complete-document-transfer', (event, transferId: unknown) => {
    requireWindowSession(event.sender)
    if (typeof transferId !== 'string') return
    const transfer = documentTransfers.get(transferId)
    if (!transfer || transfer.claimedBy !== event.sender.id) return
    clearDocumentTransfer(transferId)
    if (!transfer.source.window.isDestroyed() && !transfer.source.window.webContents.isDestroyed()) transfer.source.window.webContents.send('window:document-transfer-complete', transferId)
  })
  ipcMain.handle('pdf:recent', (event) => { requireMainWindow(event.sender); return readRecentPdfs() })
  ipcMain.handle('pdf:recent-clear', (event) => { requireMainWindow(event.sender); return clearRecentPdfs() })
  ipcMain.handle('pdf:reading-position-get', async (event, path: string) => {
    requireMainWindow(event.sender)
    if (typeof path !== 'string' || !isDocumentPath(path)) throw new Error('阅读位置请求无效。')
    await readingPositionWriteQueue.catch(() => undefined)
    return readReadingPosition(path)
  })
  ipcMain.handle('pdf:reading-positions-reset', event => {
    requireMainWindow(event.sender)
    readingPositionsResetAt = Date.now()
    return queueReadingPositionWrite(() => atomicWrite(readingPositionsPath(), Buffer.from('{}')))
  })
  ipcMain.handle('pdf:reading-position-set', (event, request: { path: string; position: ReadingPosition; observedAt: number }) => {
    requireMainWindow(event.sender)
    if (!request || typeof request.path !== 'string' || !isDocumentPath(request.path) || !request.position) throw new Error('阅读位置请求无效。')
    return rememberReadingPosition(request.path, request.position, request.observedAt)
  })
  ipcMain.on('pdf:reading-position-flush', (event, request: { path: string; position: ReadingPosition; observedAt: number }) => {
    requireMainWindow(event.sender)
    if (!request || typeof request.path !== 'string' || !isDocumentPath(request.path) || !request.position) return
    void rememberReadingPosition(request.path, request.position, request.observedAt).catch(() => undefined)
  })
  ipcMain.handle('markdown:render', (event, request) => { requireMainWindow(event.sender); return renderMarkdownPdf(request) })
  ipcMain.handle('pdf:render-page-text', (event, request) => { requireMainWindow(event.sender); return renderPageText(request) })
  ipcMain.handle('text:read-encoding', (event, path: string, encoding: TextEncoding) => {
    requireMainWindow(event.sender)
    if (typeof path !== 'string' || !isTextPath(path) || !isTextEncoding(encoding)) throw new Error('text.invalidEncoding')
    return readTextDocument(resolve(path), encoding)
  })
  ipcMain.handle('markdown:save', async (event, request: SaveMarkdownRequest) => {
    const session = requireWindowSession(event.sender)
    if (!request || typeof request.source !== 'string' || request.source.length > MAX_MARKDOWN_LENGTH || typeof request.currentPath !== 'string' || !isTextPath(request.currentPath) || request.encoding !== undefined && !isTextEncoding(request.encoding)) throw new Error('md.invalid')
    if (request.lineEnding !== undefined && !isTextLineEnding(request.lineEnding)) throw new Error('md.invalid')
    const data = encodeText(request.source.replace(/\r\n?/g, '\n').replace(/\n/g, request.lineEnding || '\n'), request.encoding)
    if (data.length > MAX_MARKDOWN_LENGTH) throw new Error('md.invalid')
    let target = request.currentPath
    if (request.saveAs) {
      const extension = documentType(target) === 'TXT' ? 'txt' : 'md'
      const result = await dialog.showSaveDialog(session.window, { title: nativeText(session.interfaceLanguage, 'md.saveSource'), defaultPath: target, filters: [{ name: documentType(target), extensions: [extension] }] })
      if (result.canceled || !result.filePath) return { status: 'canceled' as const }
      target = new RegExp(`\\.${extension}$`, 'i').test(result.filePath) ? result.filePath : `${result.filePath}.${extension}`
    }
    const absolute = resolve(target)
    try { await atomicWrite(absolute, data); await rememberRecentPdf(absolute).catch(() => undefined); return { status: 'saved' as const, path: absolute } }
    catch (error) { if (requiresSaveAs(error)) return { status: 'save-as-required' as const, target: absolute }; throw error }
  })
  ipcMain.handle('pdf:save', async (event, request: SavePdfRequest) => {
    const session = requireWindowSession(event.sender)
    const window = session.window
    const copy = request.copyOnly || !!request.protection
    const suggested = request.currentPath || 'document.pdf'
    let target = request.saveAs || copy ? undefined : request.currentPath
    if (!target) {
      const result = await dialog.showSaveDialog(window, { title: nativeText(session.interfaceLanguage, "ui.savePdf"), defaultPath: copy ? suggested.replace(/\.pdf$/i, '-copy.pdf') : suggested, filters: [{ name: nativeText(session.interfaceLanguage, "ui.pdfFiles"), extensions: ['pdf'] }] })
      if (result.canceled || !result.filePath) return { status: 'canceled' as const }
      target = result.filePath
    }
    if (!isPdf(target)) target += '.pdf'
    const absolute = resolve(target)
    if (copy && request.currentPath && absolute.toLowerCase() === resolve(request.currentPath).toLowerCase()) throw new Error('info.copyOnly')
    const data = request.protection ? await changePdfProtection(qpdfCommand(), request.data, request.protection) : request.data
    try {
      await atomicWrite(absolute, data)
      return { status: 'saved' as const, path: absolute }
    } catch (error) {
      if (requiresSaveAs(error)) return { status: 'save-as-required' as const, target: absolute }
      throw error
    }
  })
  ipcMain.handle('pdf:list-printers', (event) => listPrinters(requireMainWindow(event.sender).webContents))
  ipcMain.handle('pdf:open-printer-settings', (event, printerName: string) => openPrinterSettings(printerName, requireMainWindow(event.sender)))
  ipcMain.handle('pdf:print', (event, request: PrintPdfRequest) => printPdf(request, requireMainWindow(event.sender)))
  ipcMain.handle('pdf:print-begin', (event, settings: PrintJobSettings) =>
    printJobFiles.begin(event.sender.id, app.getPath('temp'), checkedPrintSettings(settings, requireMainWindow(event.sender))))
  ipcMain.handle('pdf:print-append', (event, id: string, data: Uint8Array) => {
    requireMainWindow(event.sender)
    return printJobFiles.append(event.sender.id, id, data)
  })
  ipcMain.handle('pdf:print-submit', (event, id: string) => {
    const parent = requireMainWindow(event.sender)
    return printJobFiles.submit(event.sender.id, id, job => dispatchPrintJob(job, parent))
  })
  ipcMain.handle('pdf:print-cancel', (event, id: string) => {
    requireMainWindow(event.sender)
    return printJobFiles.cancel(event.sender.id, id)
  })
  ipcMain.handle('pdf:export-lab-report', async (event, request: LabReportRequest) => {
    const session = requireWindowSession(event.sender)
    const bytes = await createLabReport(request)
    const name = request.name.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 100) || 'AI'
    const result = await dialog.showSaveDialog(session.window, { title: nativeText(session.interfaceLanguage, 'ui.exportPdfReport'), defaultPath: `${name}.pdf`, filters: [{ name: 'PDF', extensions: ['pdf'] }] })
    if (result.canceled || !result.filePath) return null
    await atomicWrite(result.filePath, bytes)
    return result.filePath
  })
  ipcMain.handle('pdf:export', async (event, request: ExportRequest) => {
    const session = requireWindowSession(event.sender)
    const window = session.window
    if (!['pdf', 'png', 'jpg', 'eps'].includes(request.format)) throw new Error('不支持的导出格式。')
    if (request.split) {
      if (request.format !== 'pdf' || request.pages.length < 2 || request.pages.some(page => !(page.data instanceof Uint8Array) || !page.data.length)) throw new Error('pdf.largeInvalidPages')
      return saveSplitFiles(session, request.sourceName, request.pages.length,
        (_folder, index, target) => writeFile(target, request.pages[index].data))
    }
    const epsCommand = request.format === 'eps' ? findPdfToCairo(process.resourcesPath) : undefined
    if (request.format === 'eps' && !epsCommand) throw new Error('ui.epsNeedsPoppler')
    const stem = parse(request.sourceName || 'document').name
    const result = await dialog.showSaveDialog(window, { title: `${nativeText(session.interfaceLanguage, "ui.export")} ${request.format.toUpperCase()}`, defaultPath: `${stem}.${request.format}`, filters: [{ name: request.format.toUpperCase(), extensions: [request.format] }] })
    if (result.canceled || !result.filePath) return null
    const selected = parse(result.filePath), many = request.pages.length > 1
    const outputs: string[] = []
    for (const page of request.pages) {
      const suffix = many ? `_${String(page.pageNumber).padStart(3, '0')}` : ''
      const target = join(selected.dir, `${selected.name}${suffix}.${request.format}`)
      const data = request.format === 'eps' ? await convertPdfToEps(epsCommand!, page.data) : page.data
      await atomicWrite(target, data); outputs.push(target)
    }
    return outputs
  })
  ipcMain.handle('clipboard:write', (event, text: string) => {
    requireMainWindow(event.sender)
    if (typeof text !== 'string' || text.length > 5_000_000) throw new Error('复制内容无效或过长。')
    clipboard.writeText(text)
  })
  ipcMain.handle('ai:request', (event, request: AiRequest) => { requireMainWindow(event.sender); return requestAiCompletion(request, event.sender) })
  ipcMain.on('ai:cancel', (event, requestId: unknown) => {
    requireMainWindow(event.sender)
    if (typeof requestId !== 'string' || requestId.length < 1 || requestId.length > 200) return
    const activeRequest = activeAiRequests.get(aiRequestKey(event.sender.id, requestId))
    if (!activeRequest || activeRequest.controller.signal.aborted) return
    activeRequest.abortReason = 'user'
    activeRequest.controller.abort()
  })
  ipcMain.handle('app:update-state',async(event)=>{requireMainWindow(event.sender);const service=updater();await updateReady;return service.state})
  ipcMain.handle('app:update-download', async event => {
    requireMainWindow(event.sender)
    const check = await checkForUpdates()
    if (!['available', 'skipped'].includes(check.status) || !latestInstaller || check.latestVersion !== latestInstaller.version) throw Error('updates.unavailable')
    const service = updater()
    await updateReady
    if (cacheClearing) throw resourceError('busy')
    updatePreparing++
    try { await service.prepare(latestInstaller.version, latestInstaller.asset); service.action('start') }
    finally { updatePreparing-- }
  })
  ipcMain.handle('app:update-action',(event,action:unknown)=>{requireMainWindow(event.sender);if(!['start','pause','cancel'].includes(String(action)))throw Error('updates.unavailable');if(cacheClearing)throw resourceError('busy');updater().action(action as ResourceAction)})
  ipcMain.handle('app:update-open-folder',async event=>{
    requireMainWindow(event.sender)
    const service=updater()
    await updateReady
    const file=await service.installer()
    if(await shell.openPath(dirname(file)))throw Error('updates.folderUnavailable')
  })
  ipcMain.handle('app:update-install',async event=>{
    const {interfaceLanguage}=requireWindowSession(event.sender)
    if(cacheClearing)throw resourceError('busy')
    if(!app.isPackaged||checkingInstaller||launchUpdate||launchingUpdate)throw Error('updates.installUnavailable')
    checkingInstaller=true
    const service=updater()
    try{
      await updateReady
      const state=service.state
      const file=await service.installer()
      if(!state||state!==service.state||event.sender.isDestroyed())throw Error('updates.installUnavailable')
      const launch=await prepareUpdateLaunch(service.root,file,state.version,app.getPath('exe'),process.platform,process.arch,nativeText(interfaceLanguage,'updates.installUnavailable'))
      if(state!==service.state||event.sender.isDestroyed())throw Error('updates.installUnavailable')
      launchUpdate=launch
      service.setInstalling(true)
    }catch(error){
      console.error('Could not prepare the update installer.',error)
      throw Error('updates.installUnavailable')
    }finally{checkingInstaller=false}
    app.quit()
  })
  ipcMain.on('app:update-cancel-install',event=>{
    requireMainWindow(event.sender)
    if(!launchUpdate)return
    launchUpdate=undefined
    updateDownload?.setInstalling(false)
  })
  ipcMain.handle('app:check-update', (event) => { requireMainWindow(event.sender); return checkForUpdates() })
  ipcMain.handle('app:skip-update-version', async (event, version: string) => {
    requireMainWindow(event.sender)
    if (!/^\d+(?:\.\d+){1,3}(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) throw new Error('版本号无效。')
    await writeUpdatePreferences({ skippedVersion: version })
  })
  ipcMain.handle('app:open-release-page', async (event, url: string) => {
    requireMainWindow(event.sender)
    if (!validReleasePage(url)) throw new Error('更新链接无效。')
    await shell.openExternal(url)
  })
  ipcMain.handle('app:open-external-link', async (event, url: unknown) => {
    requireMainWindow(event.sender)
    if (!validExternalLink(url)) throw new Error('pdfLink.openFailed')
    await shell.openExternal(url)
  })
  ipcMain.on('app:set-interface-language', (event, language: unknown) => {
    const session = requireWindowSession(event.sender)
    session.interfaceLanguage = isInterfaceLanguage(language) ? language : 'zh'
    session.window.setTitle(nativeWindowTitle(session, session.interfaceLanguage))
  })
  ipcMain.on('window:update-document', (event, state: WindowDocumentState) => {
    const session = requireWindowSession(event.sender)
    session.fileName = typeof state.fileName === 'string' ? state.fileName.slice(0, 260) : '未打开文档'
    session.dirty = Boolean(state.dirty); session.hasDocument = Boolean(state.hasDocument); session.encrypted = Boolean(state.encrypted)
    session.documentCount = Number.isInteger(state.documentCount) ? Math.max(0, Math.min(1000, state.documentCount!)) : Number(session.hasDocument)
    session.window.setTitle(nativeWindowTitle(session, session.interfaceLanguage))
  })
  ipcMain.handle('window:titlebar-cursor', (event, bounds: Parameters<DesktopApi['titlebarContainsCursor']>[0]) => {
    const window = requireMainWindow(event.sender)
    if (!window.isFocused() || !bounds || ![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) return false
    const origin = window.getContentBounds()
    const zoom = event.sender.getZoomFactor()
    const cursor = screen.getCursorScreenPoint()
    const x = (cursor.x - origin.x) / zoom, y = (cursor.y - origin.y) / zoom
    return x >= bounds.x && x < bounds.x + bounds.width && y >= bounds.y && y < bounds.y + bounds.height
  })
  ipcMain.on('window:minimize', (event) => requireMainWindow(event.sender).minimize())
  ipcMain.on('window:toggle-maximize', (event) => { const window = requireMainWindow(event.sender); window.isMaximized() ? window.unmaximize() : window.maximize() })
  ipcMain.on('window:close', (event) => {
    const window = requireMainWindow(event.sender)
    requireWindowSession(event.sender).closeApproved = true
    window.close()
  })
  ipcMain.handle('window:is-maximized', (event) => requireMainWindow(event.sender).isMaximized())
  ipcMain.handle('window:is-full-screen', (event) => requireMainWindow(event.sender).isFullScreen())
  createMainWindow()
})

app.on('window-all-closed', () => { if (process.platform !== 'darwin'||launchUpdate) app.quit() })
app.on('activate', () => createMainWindow())
