import type { AppUpdateState } from './app-update'
import type { FeatureResourceRequest, ResourceAction, ResourceDownloadState, ResourceProxy } from './resources'
import type { GrammarRequest, GrammarResponse } from './grammar'
import type { OcrPageRequest, OcrPageResult } from './ocr'
import type { InterfaceLanguage } from './i18n-catalogue'
import type { MarkdownDocument, MarkdownRenderRequest, SaveMarkdownRequest, TextEncoding, TextLineEnding } from './markdown'

export type ExportFormat = 'pdf' | 'png' | 'jpg' | 'eps'
export type RasterExportFormat = Exclude<ExportFormat, 'pdf' | 'eps'>

export interface PageTextRenderRequest {
  text: string; originalText: string; width: number; size: number; color: string; family: string
  bold: boolean; italic: boolean; align: 'left' | 'center' | 'right'; leading: number; baseline: number
  spacing: number; wordSpacing: number; scale: number; firstIndent: number
  justified?: boolean
  preserveLineBreaks?: boolean
  bottom?: number
  kerning?: Record<string, number>
  source?: { name: string; loadedName: string; postscriptName?: string; program: Uint8Array; unicode: Record<number, string>; fontChars: Record<number, number>; widths: Record<number, number>; matrix: number }
}
export interface PageTextRenderResult { pdf: Uint8Array; width: number; height: number; fallbackUsed: boolean }

export interface PdfRangeSource { id: string; length: number }
export const LARGE_PDF_THRESHOLD = 128 * 1024 * 1024
export const PDF_RANGE_CHUNK_SIZE = 64 * 1024
export const PDF_RANGE_IPC_BYTES = 1024 * 1024
export const PDF_RANGE_REQUEST_BYTES = 128 * 1024 * 1024
export const PDF_EDIT_SLICE_MAX_BYTES = 96 * 1024 * 1024
export interface LargePdfEdit { page: number; overlay: boolean }
export interface LargePdfBookmark {
  title: string
  pageIndex?: number
  left?: number
  top?: number
  url?: string
  color?: string
  bold?: boolean
  italic?: boolean
  open?: boolean
  children?: LargePdfBookmark[]
}
export type BlankPages = Record<number, { width: number; height: number }>
export interface PageArrangement {
  pages?: number[]
  rotations?: Record<number, number>
  blanks?: BlankPages
}
export interface LargePdfOutput extends PageArrangement {
  splitAt?: number[]
  sourceName?: string
  sourceId: string
  format?: 'pdf' | 'eps'
  separate?: boolean
}

export interface OpenedPdf {
  markdown?: string
  encoding?: TextEncoding
  lineEnding?: TextLineEnding
  path: string
  name: string
  data: Uint8Array
  credentialKey: string
  rangeSource?: PdfRangeSource
}

export interface PdfPasswordUpdate {
  credentialKey: string
  password?: string
}

export interface RecentPdf {
  path: string
  name: string
  lastOpened: string
}

export interface ReadingPosition {
  page: number
  zoom: number
  /** Normalized distance from the top of the active page. */
  offset?: number
}

export interface PdfPermissions {
  print: boolean
  copy: boolean
  modify: boolean
  annotate: boolean
}

export interface PdfSignatureInfo {
  status: 'valid' | 'invalid' | 'unsupported' | 'unsigned'
  coversWholeDocument: boolean
  signer?: string
  issuer?: string
  validFrom?: string
  validTo?: string
}

export interface PdfSecurityInfo {
  encrypted: boolean
  permissions?: PdfPermissions
  signatures: PdfSignatureInfo[]
  changedAfterSigning?: boolean
}

export interface PdfProtection {
  action: 'protect' | 'remove'
  password: string
}

export interface SavePdfRequest {
  protection?: PdfProtection
  copyOnly?: boolean
  data: Uint8Array
  currentPath?: string
  saveAs?: boolean
}

/** A file selected specifically for insertion into the active document. */
export interface PdfImportFile {
  name: string
  /** EPS sources are rasterized and Office sources are converted to PDF by the trusted main process. */
  format: 'pdf' | 'png' | 'jpg'
  /** Preserves the visible source type after a Word or PowerPoint file is converted to PDF. */
  sourceFormat?: 'doc' | 'docx' | 'ppt' | 'pptx'
  data: Uint8Array
}

/** A raster image selected for placement on an existing PDF page. */
export interface ImageImportFile {
  name: string
  /** PNG keeps its alpha channel; JPEG is embedded without a transparency mask. */
  format: 'png' | 'jpg'
  data: Uint8Array
}

/** The renderer needs to distinguish a canceled save from a target it cannot write. */
export type SavePdfResult =
  | { status: 'saved'; path: string }
  | { status: 'canceled' }
  | { status: 'save-as-required'; target: string }

export interface PrintJobSettings {
  name: string
  /** Exact operating-system printer name returned by listPrinters(). */
  printerName: string
  options: PrintPdfOptions
}

export interface PrintPdfRequest extends PrintJobSettings {
  data: Uint8Array
}

/** Safe renderer-facing subset of Electron's platform-dependent printer data. */
export interface PrinterDescriptor {
  /** Stable operating-system device name used when dispatching the print job. */
  name: string
  /** Human-friendly printer name shown in the print panel. */
  displayName: string
  description: string
  isDefault: boolean
  /** null means that this platform/driver did not expose the capability. */
  supportsDuplex: boolean | null
}

export type PrintPaperPreset = 'A4' | 'A3' | 'A5' | 'Letter' | 'Legal' | 'Tabloid'
export type PrintScaleMode = 'fit' | 'width' | 'height' | 'fill'
export interface PrintMargins { top: number; right: number; bottom: number; left: number }

export interface PrintPdfOptions {
  pageSize: PrintPaperPreset | 'custom'
  /** Physical dimensions and margins in millimetres. */
  customPaper?: { width: number; height: number }
  margins?: PrintMargins
  scaleMode?: PrintScaleMode
  /** Physical position in a row-major 3 × 3 grid. */
  anchor?: number
  smartSplit?: boolean
  /** Auto resolves the orientation independently for every imposed sheet. */
  orientation: 'auto' | 'portrait' | 'landscape'
  duplex: 'simplex' | 'longEdge' | 'shortEdge'
  grayscale?: boolean
  reverseOrder?: boolean
  printAnnotations?: boolean
  copies: number
  /** PDF rasterization resolution sent to the printer backend. */
  quality: 150 | 300 | 600
  multiPage: boolean
  rows: number
  columns: number
  scale: number
  frame: boolean
}

export interface PrintPdfResult {
  status: 'printed' | 'canceled'
}

export interface LabReportRequest {
  name: string
  html: string
  markdown: string
  sourceText?: string
  fontSizes: { small: number; body: number; title: number }
  sourcePdf?: Uint8Array
}

export interface ExportPage {
  data: Uint8Array
  pageNumber: number
}

export interface ExportRequest {
  split?: boolean
  format: ExportFormat
  /** For EPS, each page contains a single-page PDF for vector conversion in the main process. */
  pages: ExportPage[]
  sourceName: string
}

export interface WindowDocumentState {
  fileName: string
  dirty: boolean
  hasDocument: boolean
  encrypted: boolean
  /** Number of real document tabs in this native window. */
  documentCount?: number
}

export interface ManagedPdfDocument extends WindowDocumentState {
  id: number
  title: string
  filePath?: string
}

export interface DocumentTabsSnapshot {
  currentId: number
  documents: ManagedPdfDocument[]
}

/**
 * A self-contained active document hand-off between Electron windows.
 *
 * The document data is the current in-memory PDF, so a tab can be moved to a
 * new window without writing unsaved edits to disk first. UI-only transient
 * selection state is intentionally not carried over.
 */
export interface DetachedPdfDocument {
  rangePdf?: boolean
  markdown?: MarkdownDocument
  pdfDirty?: boolean
  pdfPath?: string
  data?: Uint8Array
  filePath?: string
  fileName: string
  encrypted: boolean
  security?: PdfSecurityInfo
  password?: string
  dirty: boolean
  pageCount: number
  currentPage: number
  zoom: number
  viewMode: 'continuous' | 'single'
  module: 'view' | 'edit' | 'annotate' | 'save'
  readingPosition: ReadingPosition
}

export interface DetachedWindowPosition {
  x?: number
  y?: number
}

export interface UpdateCheckResult {
  canDownload?: boolean
  status: 'available' | 'current' | 'skipped' | 'unavailable'
  currentVersion: string
  latestVersion?: string
  releaseUrl?: string
  releaseNotes?: string
}

export interface AiRequest {
  /** Optional renderer-generated identifier used to cancel this request. */
  requestId?: string
  url: string
  headers: Record<string, string>
  body: string
  /** Renderer-selected response deadline. The main process validates its range. */
  timeoutMs: number
}

export interface AiResponse {
  retryAfterMs?: number
  status: number
  statusText: string
  body: string
}

export interface MemorySnapshot {
  usedBytes: number
  totalBytes: number
  availableBytes: number
}

export interface DesktopApi {
  memorySnapshot(): Promise<MemorySnapshot>
  releaseInactiveMemory(): void
  updateState():Promise<AppUpdateState|undefined>
  cacheInventory(): Promise<import('./cache').CacheEntry[]>
  removeCachedItems(ids: string[]): Promise<import('./cache').CacheRemoval>
  onUpdateState(callback:(state:AppUpdateState|undefined)=>void):()=>void
  downloadUpdate():Promise<void>
  updateAction(action:import('./resources').ResourceAction):Promise<void>
  installUpdate():Promise<void>
  openUpdateFolder():Promise<void>
  cancelUpdateInstall():void
  ensureFeatureResources(request:FeatureResourceRequest):Promise<boolean>
  resourceState():Promise<ResourceDownloadState|undefined>
  onResourceState(callback:(state:ResourceDownloadState|undefined)=>void):()=>void
  resourceAction(id:string,action:ResourceAction):Promise<void>
  cancelFeatureResources(request:FeatureResourceRequest):void
  resourceProxy():Promise<ResourceProxy>
  saveResourceProxy(proxy:ResourceProxy):Promise<ResourceProxy>
  checkGrammar(request: GrammarRequest): Promise<GrammarResponse>
  readonly platform: string
  openPdf(): Promise<OpenedPdf | null>
  choosePdfImports(): Promise<PdfImportFile[] | null>
  importPdfFile(path: string): Promise<PdfImportFile>
  chooseImage(): Promise<ImageImportFile | null>
  recognizeOcrPage(request: OcrPageRequest, onProgress: (value: number) => void): Promise<OcrPageResult>
  cancelOcr(jobId: string): void
  readPdf(path: string): Promise<OpenedPdf>
  readPdfRange(id: string, begin: number, end: number): Promise<Uint8Array>
  releasePdfRange(id: string): Promise<void>
  readLargePdfPages(id: string, pages: number[]): Promise<Uint8Array>
  beginLargePdfEdit(id: string, page: number, overlaySize?: { width: number; height: number }): Promise<{ data: Uint8Array; edit: LargePdfEdit }>
  stageLargePdfPage(id: string, page: number, overlay: boolean, data: Uint8Array): Promise<void>
  previewLargePdf(id: string, change?: PageArrangement & { bookmarks?: LargePdfBookmark[] }): Promise<PdfRangeSource>
  commitLargePdf(id: string, original: string, saveAs: boolean): Promise<({ status: 'saved'; source: PdfRangeSource } & Pick<OpenedPdf, 'path' | 'name'>) | { status: 'canceled' } | { status: 'save-as-required'; target: string }>
  renderLargePdfPage(id: string, page: number, width: number, height: number): Promise<Uint8Array>
  writeLargePdf(request: LargePdfOutput): Promise<string[] | null>
  beginLargeRasterExport(id: string, format: RasterExportFormat, pages: number[]): Promise<string | null>
  writeLargeRasterPage(id: string, page: ExportPage): Promise<string>
  closeLargeRasterExport(id: string): Promise<void>
  getPdfPassword(credentialKey: string): Promise<string | undefined>
  openPdfFolder(path: string): Promise<void>
  updatePdfPassword(request: PdfPasswordUpdate): Promise<boolean>
  savePdf(request: SavePdfRequest): Promise<SavePdfResult>
  saveMarkdown(request: SaveMarkdownRequest): Promise<SavePdfResult>
  readTextEncoding(path: string, encoding: TextEncoding): Promise<{ source: string; encoding: TextEncoding; lineEnding: TextLineEnding }>
  renderMarkdown(request: MarkdownRenderRequest): Promise<Uint8Array>
  renderPageText(request: PageTextRenderRequest): Promise<PageTextRenderResult>
  listPrinters(): Promise<PrinterDescriptor[]>
  openPrinterSettings(printerName: string): Promise<void>
  printPdf(request: PrintPdfRequest): Promise<PrintPdfResult>
  beginPrintJob(settings: PrintJobSettings): Promise<string>
  appendPrintChunk(id: string, data: Uint8Array): Promise<void>
  submitPrintJob(id: string): Promise<PrintPdfResult>
  cancelPrintJob(id: string): Promise<void>
  exportLabReport(request: LabReportRequest): Promise<string | null>
  exportPages(request: ExportRequest): Promise<string[] | null>
  copyText(text: string): Promise<void>
  aiRequest(request: AiRequest, onChunk?: (chunk: string) => void): Promise<AiResponse>
  cancelAiRequest(requestId: string): void
  checkForUpdates(): Promise<UpdateCheckResult>
  skipUpdateVersion(version: string): Promise<void>
  openReleasePage(url: string): Promise<void>
  openExternalLink(url: string): Promise<void>
  filePath(file: File): string
  initialPdfs(): Promise<string[]>
  initialDetachedDocument(): Promise<DetachedPdfDocument | null>
  detachDocument(document: DetachedPdfDocument, position?: DetachedWindowPosition): Promise<void>
  beginDocumentTransfer(transferId: string, document: DetachedPdfDocument): Promise<void>
  claimDocumentTransfer(transferId: string): Promise<DetachedPdfDocument | null>
  completeDocumentTransfer(transferId: string): Promise<void>
  recentPdfs(): Promise<RecentPdf[]>
  clearRecentPdfs(): Promise<void>
  getReadingPosition(path: string): Promise<ReadingPosition | null>
  setReadingPosition(path: string, position: ReadingPosition, observedAt?: number): Promise<void>
  flushReadingPosition(path: string, position: ReadingPosition, observedAt?: number): void
  resetReadingPositions(): Promise<void>
  updateWindowDocument(state: WindowDocumentState): void
  setInterfaceLanguage(language: InterfaceLanguage): void
  windowMinimize(): void
  windowToggleMaximize(): void
  titlebarContainsCursor(bounds: { x: number; y: number; width: number; height: number }): Promise<boolean>
  windowClose(): void
  windowIsMaximized(): Promise<boolean>
  onWindowMaximized(callback: (maximized: boolean) => void): () => void
  windowIsFullScreen(): Promise<boolean>
  onWindowFullScreen(callback: (fullScreen: boolean) => void): () => void
  onWindowRequestClose(callback: () => void): () => void
  onDocumentTransferComplete(callback: (transferId: string) => void): () => void
  onOpenPdf(callback: (path: string) => void): () => void
}
