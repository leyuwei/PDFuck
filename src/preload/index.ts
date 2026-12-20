import { contextBridge, ipcRenderer, webFrame, webUtils } from 'electron'
import type { AiRequest, DesktopApi, DetachedPdfDocument, DetachedWindowPosition, ExportRequest, PdfPasswordUpdate, PrintPdfRequest, ReadingPosition, SavePdfRequest, WindowDocumentState } from '../shared/contracts'

const api: DesktopApi = {
  memorySnapshot: () => ipcRenderer.invoke('app:memory'),
  releaseInactiveMemory: () => webFrame.clearCache(),
  updateState:()=>ipcRenderer.invoke('app:update-state'),
  cacheInventory:()=>ipcRenderer.invoke('cache:inventory'),
  removeCachedItems:ids=>ipcRenderer.invoke('cache:remove',ids),
  onUpdateState:callback=>{const listener=(_event:Electron.IpcRendererEvent,state:import('../shared/app-update').AppUpdateState|undefined)=>callback(state);ipcRenderer.on('app:update-state',listener);return()=>ipcRenderer.removeListener('app:update-state',listener)},
  downloadUpdate:()=>ipcRenderer.invoke('app:update-download'),
  updateAction:action=>ipcRenderer.invoke('app:update-action',action),
  installUpdate:()=>ipcRenderer.invoke('app:update-install'),
  openUpdateFolder:()=>ipcRenderer.invoke('app:update-open-folder'),
  cancelUpdateInstall:()=>ipcRenderer.send('app:update-cancel-install'),
  platform: process.platform,
  ensureFeatureResources: request => ipcRenderer.invoke('resources:ensure',request),
  resourceState: () => ipcRenderer.invoke('resources:state'),
  onResourceState: callback => {const listener=(_event:Electron.IpcRendererEvent,state:import('../shared/resources').ResourceDownloadState|undefined)=>callback(state);ipcRenderer.on('resources:state',listener);return()=>ipcRenderer.removeListener('resources:state',listener)},
  resourceAction: (id,action) => ipcRenderer.invoke('resources:action',id,action),
  cancelFeatureResources: request => ipcRenderer.send('resources:cancel',request),
  resourceProxy: () => ipcRenderer.invoke('resources:proxy'),
  saveResourceProxy: proxy => ipcRenderer.invoke('resources:proxy-save',proxy),
  checkGrammar: request => ipcRenderer.invoke('grammar:check',request),
  openPdf: () => ipcRenderer.invoke('pdf:choose-open'),
  choosePdfImports: () => ipcRenderer.invoke('pdf:choose-imports'),
  importPdfFile: (path) => ipcRenderer.invoke('pdf:import-file', path),
  chooseImage: () => ipcRenderer.invoke('image:choose'),
  recognizeOcrPage: async (request, onProgress) => {
    const listener = (_event: Electron.IpcRendererEvent, jobId: string, value: number) => { if (jobId === request.jobId) onProgress(value) }
    ipcRenderer.on('ocr:progress', listener)
    try { return await ipcRenderer.invoke('ocr:page', request) }
    finally { ipcRenderer.removeListener('ocr:progress', listener) }
  },
  cancelOcr: jobId => ipcRenderer.send('ocr:cancel', jobId),
  readPdf: (path) => ipcRenderer.invoke('pdf:read', path),
  readPdfRange: (id, begin, end) => ipcRenderer.invoke('pdf:range-read', id, begin, end),
  releasePdfRange: (id) => ipcRenderer.invoke('pdf:range-release', id),
  readLargePdfPages: (id, pages) => ipcRenderer.invoke('pdf:large-read-pages', id, pages),
  beginLargePdfEdit: (id, page, overlaySize) => ipcRenderer.invoke('pdf:large-begin-edit', id, page, overlaySize),
  stageLargePdfPage: (id, page, overlay, data) => ipcRenderer.invoke('pdf:large-stage-page', id, page, overlay, data),
  previewLargePdf: (id, change) => ipcRenderer.invoke('pdf:large-preview', id, change),
  commitLargePdf: (id, original, saveAs) => ipcRenderer.invoke('pdf:large-commit', id, original, saveAs),
  renderLargePdfPage: (id, page, width, height) => ipcRenderer.invoke('pdf:large-native-render', id, page, width, height),
  writeLargePdf: (request) => ipcRenderer.invoke('pdf:large-write', request),
  beginLargeRasterExport: (id, format, pages) => ipcRenderer.invoke('pdf:large-raster-begin', id, format, pages),
  writeLargeRasterPage: (id, page) => ipcRenderer.invoke('pdf:large-raster-page', id, page),
  closeLargeRasterExport: (id) => ipcRenderer.invoke('pdf:large-raster-close', id),
  getPdfPassword: (credentialKey) => ipcRenderer.invoke('pdf:password-get', credentialKey),
  openPdfFolder: (path) => ipcRenderer.invoke('pdf:open-folder', path),
  updatePdfPassword: (request: PdfPasswordUpdate) => ipcRenderer.invoke('pdf:password-update', request),
  savePdf: (request: SavePdfRequest) => ipcRenderer.invoke('pdf:save', request),
  saveMarkdown: (request) => ipcRenderer.invoke('markdown:save', request),
  readTextEncoding: (path, encoding) => ipcRenderer.invoke('text:read-encoding', path, encoding),
  renderMarkdown: (request) => ipcRenderer.invoke('markdown:render', request),
  renderPageText: (request) => ipcRenderer.invoke('pdf:render-page-text', request),
  listPrinters: () => ipcRenderer.invoke('pdf:list-printers'),
  openPrinterSettings: (printerName) => ipcRenderer.invoke('pdf:open-printer-settings', printerName),
  printPdf: (request: PrintPdfRequest) => ipcRenderer.invoke('pdf:print', request),
  beginPrintJob: (settings) => ipcRenderer.invoke('pdf:print-begin', settings),
  appendPrintChunk: (id, data) => ipcRenderer.invoke('pdf:print-append', id, data),
  submitPrintJob: (id) => ipcRenderer.invoke('pdf:print-submit', id),
  cancelPrintJob: (id) => ipcRenderer.invoke('pdf:print-cancel', id),
  exportLabReport: (request) => ipcRenderer.invoke('pdf:export-lab-report', request),
  exportPages: (request: ExportRequest) => ipcRenderer.invoke('pdf:export', request),
  copyText: (text) => ipcRenderer.invoke('clipboard:write', text),
  aiRequest: async (request: AiRequest, onChunk?: (chunk: string) => void) => {
    if (!onChunk || !request.requestId) return ipcRenderer.invoke('ai:request', request)
    const listener = (_event: Electron.IpcRendererEvent, requestId: string, chunk: string) => {
      if (requestId === request.requestId && typeof chunk === 'string') onChunk(chunk)
    }
    ipcRenderer.on('ai:chunk', listener)
    try { return await ipcRenderer.invoke('ai:request', request) }
    finally { ipcRenderer.removeListener('ai:chunk', listener) }
  },
  cancelAiRequest: (requestId: string) => ipcRenderer.send('ai:cancel', requestId),
  checkForUpdates: () => ipcRenderer.invoke('app:check-update'),
  skipUpdateVersion: (version) => ipcRenderer.invoke('app:skip-update-version', version),
  openReleasePage: (url) => ipcRenderer.invoke('app:open-release-page', url),
  openExternalLink: (url) => ipcRenderer.invoke('app:open-external-link', url),
  filePath: (file) => webUtils.getPathForFile(file),
  initialPdfs: () => ipcRenderer.invoke('pdf:initial'),
  initialDetachedDocument: () => ipcRenderer.invoke('window:initial-detached-document'),
  detachDocument: (document: DetachedPdfDocument, position?: DetachedWindowPosition) => ipcRenderer.invoke('window:detach-document', document, position),
  beginDocumentTransfer: (transferId: string, document: DetachedPdfDocument) => ipcRenderer.invoke('window:begin-document-transfer', transferId, document),
  claimDocumentTransfer: (transferId: string) => ipcRenderer.invoke('window:claim-document-transfer', transferId),
  completeDocumentTransfer: (transferId: string) => ipcRenderer.invoke('window:complete-document-transfer', transferId),
  recentPdfs: () => ipcRenderer.invoke('pdf:recent'),
  clearRecentPdfs: () => ipcRenderer.invoke('pdf:recent-clear'),
  getReadingPosition: (path) => ipcRenderer.invoke('pdf:reading-position-get', path),
  setReadingPosition: (path, position: ReadingPosition, observedAt = Date.now()) => ipcRenderer.invoke('pdf:reading-position-set', { path, position, observedAt }),
  flushReadingPosition: (path, position: ReadingPosition, observedAt = Date.now()) => ipcRenderer.send('pdf:reading-position-flush', { path, position, observedAt }),
  resetReadingPositions: () => ipcRenderer.invoke('pdf:reading-positions-reset'),
  updateWindowDocument: (state: WindowDocumentState) => ipcRenderer.send('window:update-document', state),
  setInterfaceLanguage: (language) => ipcRenderer.send('app:set-interface-language', language),
  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowToggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
  titlebarContainsCursor: (bounds) => ipcRenderer.invoke('window:titlebar-cursor', bounds),
  windowClose: () => ipcRenderer.send('window:close'),
  windowIsMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  windowIsFullScreen: () => ipcRenderer.invoke('window:is-full-screen'),
  onWindowFullScreen: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, fullScreen: boolean) => callback(fullScreen)
    ipcRenderer.on('window:full-screen', listener)
    return () => ipcRenderer.removeListener('window:full-screen', listener)
  },
  onWindowMaximized: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, maximized: boolean) => callback(maximized)
    ipcRenderer.on('window:maximized', listener)
    return () => ipcRenderer.removeListener('window:maximized', listener)
  },
  onWindowRequestClose: (callback) => {
    const listener = () => callback()
    ipcRenderer.on('window:request-close', listener)
    return () => ipcRenderer.removeListener('window:request-close', listener)
  },
  onDocumentTransferComplete: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, transferId: string) => callback(transferId)
    ipcRenderer.on('window:document-transfer-complete', listener)
    return () => ipcRenderer.removeListener('window:document-transfer-complete', listener)
  },
  onOpenPdf: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, path: string) => callback(path)
    ipcRenderer.on('pdf:open-external', listener)
    return () => ipcRenderer.removeListener('pdf:open-external', listener)
  }
}

contextBridge.exposeInMainWorld('desktop', api)
