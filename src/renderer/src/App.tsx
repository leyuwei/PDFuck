import { AppUpdateDownload } from './components/AppUpdateDownload'
import { ButtonHints } from './components/ButtonHints'
import { ResourceDownloadDialog } from './components/ResourceDownloadDialog'
import { ensureFeatureResources } from './lib/feature-resources'
import { HistoryIcon } from './components/HistoryIcon'
import { useFloatingWindow } from './lib/floating-window'
import { loadReadingTools, saveReadingTools, READING_TOOLS_OFF, READING_TOOLS_STORAGE_KEY, type ReadingTool } from './lib/reading-tools'
import { PAGE_LAYOUT_OVERRIDES_KEY } from './lib/page-layout-overrides'
import { rasterizeMacPrintJob } from './lib/macos-print-raster'
import { NewDocumentDialog, NewDocumentIcon } from './components/NewDocumentDialog'
import { AboutDialog } from './components/AboutDialog'
import { MemoryMonitor } from './components/MemoryMonitor'
import { MarkdownWorkspace, type MarkdownWorkspaceHandle } from './components/MarkdownWorkspace'
import { recordMarkdownEdit, stepMarkdownHistory, type MarkdownEdit, type MarkdownHistory, type MarkdownSelection } from './lib/markdown-history'
import { documentType, isDocumentPath, markdownRenderKey, normalizeMarkdownOptions, sourceDirty, type TextEncoding, type MarkdownDocument } from '../../shared/markdown'
import { applySourceResult, applySourceFindings, countTextWords, sourceAnnotationPages, type SourceTarget } from './lib/text-document'
import { loadMarkdownPreferences, markdownHtml, MARKDOWN_REFRESH_DELAY, saveMarkdownPreferences, type MarkdownView } from './lib/markdown-document'
import { OcrDialog } from './components/OcrDialog'
import appLogo from '../../../resources/icon.svg'
import { TitlebarWordmark } from './components/TitlebarWordmark'
import { recognizePdf, type OcrOptions, type OcrProgress } from './lib/ocr'
import type { AnnotationSuggestionEditor } from './components/AnnotationLab'
import type { TextMark } from './lib/annotation-rich-text'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { AnnotationPanel } from './components/AnnotationPanel'
import { activeBookmarkIdForPosition, BookmarkPanel } from './components/BookmarkPanel'
import { BookmarkRecognitionDialog, type BookmarkWriteMode } from './components/BookmarkRecognitionDialog'
import { AnnotationDialog, type AnnotationDialogResult, type AnnotationDialogState, ConfirmDialog, ErrorDialog, MergeFilesDialog, type MergeInsertion, OpenPdfDialog, PageManagerDialog, PageNumberDialog, PageSelectionDialog, PrintDialog, PdfPasswordDialog, type PdfPasswordDialogResult, type PdfPasswordDialogState, SaveAsRequiredDialog, SecureStorageNoticeDialog, TextDialog, type TextDialogValue, Toast, TranslationDialog, UnsavedCloseDialog, type UnsavedCloseDecision, UpdateDialog, WatermarkDialog } from './components/Dialogs'
import { PdfViewer, type ViewerHandle } from './components/PdfViewer'
import { PdfSecurityNotice } from './components/PdfSecurityNotice'
import { createPracticeDocument } from './lib/guide-document'
import { FeatureGuide, guideNeeded, markGuideSeen, type GuideStep, type GuideAction } from './components/FeatureGuide'
import { ToolPanel } from './components/ToolPanel'
import { CacheSettings } from './components/CacheSettings'
import { copyDocumentMemo, DocumentMemo, memoStorageKey, resetDocumentMemoPreferences, useDocumentMemo } from './components/DocumentMemo'
import { AnnotationLab, type AnnotationSuggestionRequest } from './components/AnnotationLab'
import { WindowManagerBar, reorderDocumentTabs } from './components/WindowManagerBar'
import { documentPathKey } from './lib/document-archives'
import { ModuleIcon } from './components/ModuleIcon'
import { exportPdfPages, renderExportPage, rasterPrintPages } from './lib/export'
import { paintNativePdfPage } from './lib/range-page-render'
import { canvasOutputScale } from './lib/rendering'
import { RatioInput } from './components/RatioInput'
import { isImeCompositionKey, isTextEntryEvent } from './lib/keyboard-input'
import { DocumentInfo } from './components/DocumentInfo'
import { KIND_LABEL, PdfDocumentModel } from './lib/pdf-document'
import type { AnnotationKind, AnnotationRecord, AnnotationReply, CanvasAction, ImageDraft, ImageObjectRecord, ModuleKey, PageNumberSettings, PdfBookmark, PdfRect, TextObjectRecord, TextSelection, Tool, ViewMode, WatermarkSettings } from './types'
import { commitFocusedFormField, writeFormField } from './lib/pdf-form-fields'
import type { DetachedPdfDocument, DocumentTabsSnapshot, ImageImportFile, ManagedPdfDocument, PdfImportFile, PdfRangeSource, PdfSecurityInfo, PrinterDescriptor, PrintPdfOptions, ReadingPosition, RecentPdf } from '../../shared/contracts'
import type { BlankPages, ExportFormat, LargePdfBookmark, LargePdfEdit } from '../../shared/contracts'
import { cleanDocumentName } from '../../shared/window-session'
import { isInterfaceLanguage, translateMessage, type InterfaceLanguage } from '../../shared/i18n-catalogue'
import { normalizeCopiedText } from './lib/clipboard-text'
import type { UpdateCheckResult } from '../../shared/contracts'
import { createImposedPrintSides, imposePrintChunks, type PrintSide } from './lib/print-layout'
import { submitPreparedPrint } from './lib/print-job'
import { fontCssFamily } from './lib/text-fonts'
import { styledTextRaster } from './lib/styled-text'
import { watermarkTiles } from './lib/watermarks'
import { PdfPasswordError, probePdfPassword, type PdfPasswordFailure } from './lib/pdf-password'
import { getRangeDocument, type PDFDocumentProxy } from './lib/pdfjs'
import { isTemporaryDocumentPath, type CitationLink, type GrammarIssue, type InsightHit } from './lib/document-insights'
import { bindTextSelectionToPage, type PageTextSelection } from './lib/page-text-selection'
import { AI_LANGUAGE_NAMES, cancelAiRequest, loadAiSettings, translateText, type AiStreamProgress, type FullReviewSendMode } from './lib/ai-polish'
import { DEFAULT_ANNOTATION_COLOR } from './lib/annotation-style'
import { DEFAULT_ACCENT, SIDEBAR_PREFERENCES_KEY, DOCUMENT_PREFERENCES_RESET_KEY, contrastText, titlebarAccent, loadPreferences, savePreferences, loadSidebarPreferences, saveSidebarPreferences, type AppPreferences, type PageFitPreference, type SidebarKey } from './lib/app-preferences'
import { documentTransferToken, isDocumentTransferDrag } from './lib/document-transfer'
import { initialImageRect } from './lib/image-geometry'
import type { AutomaticAnnotationContextRequest, AutomaticAnnotationContextResult } from './lib/automatic-annotation-context'
import type { AutomaticAnnotationDraft } from './lib/automatic-annotation'
import { countBookmarks, type BookmarkRecognitionOptions, type RecognizedBookmark } from './lib/bookmark-recognition'
import { t, translateUiText, ui, useInterfaceLanguage } from './lib/i18n'
import { adaptShortcutText, shortcutLabel } from './lib/platform-shortcuts'
import packageMetadata from '../../../package.json'

const APP_VERSION = packageMetadata.version
const LAB_PREFERENCES_KEY = 'pdfuck.lab-preferences.v1'
type PdfExportMode = 'combined' | 'separate'
type AvailableUpdate = UpdateCheckResult & { status: 'available'; latestVersion: string; releaseUrl: string }
type TargetedAnnotationSuggestionRequest = AnnotationSuggestionRequest & { documentId: number }
interface TranslationTask { token: number; documentId: number; selection: TextSelection; source: string; sourceTarget?: SourceTarget; context?: string; target: InterfaceLanguage; busy: boolean; adding?: boolean; result?: string; error?: string; progress?: AiStreamProgress }

function isExternalFileDrag(dataTransfer: DataTransfer): boolean {
  return Array.from(dataTransfer.types).includes('Files')
}

function editableCopyName(name: string): string {
  return `${name.replace(/\.pdf$/i, '')}-editable-copy.pdf`
}

type DialogState = { type: 'document_info' } | { type: 'cache_settings' } | { type: 'new_document' } | { type: 'ocr' } | { type: 'annotation'; value: AnnotationDialogState } | { type: 'text'; initial?: TextDialogValue; edit?: boolean } | { type: 'page_numbers'; initial?: PageNumberSettings; existingCount: number } | { type: 'watermark'; initial?: WatermarkSettings; existingCount: number } | { type: 'password'; value: PdfPasswordDialogState } | { type: 'secure_storage_notice' } | { type: 'save_as_required'; target: string } | { type: 'manage_pages' } | { type: 'open_pdf' } | { type: 'merge_destination' } | { type: 'merge_files'; files: PdfImportFile[]; pageCount: number; creating: boolean } | { type: 'convert_drop'; path: string; name: string } | { type: 'page_selection'; purpose: 'export' } | { type: 'print' } | { type: 'recognize_bookmarks' } | { type: 'crop_confirm'; pageIndex: number; rect: PdfRect } | { type: 'confirm'; message: string; title?: string; confirmLabel?: string; destructive: true } | { type: 'unsaved_close'; message: string; title?: string; discardLabel?: string; saveLabel?: string } | null

interface DocumentSession {
  markdown?: MarkdownDocument
  id: number
  model?: PdfDocumentModel
  data?: Uint8Array
  rangeSource?: PdfRangeSource
  largeEdit?: LargePdfEdit & { total: number }
  largeOriginal?: PdfRangeSource
  stagedPages?: boolean
  pageBackdrop?: string
  filePath?: string
  module: ModuleKey
  tool: Tool
  viewMode: ViewMode
  zoom: number
  fitWidthRequest: number
  fitPageRequest: number
  pageCount: number
  currentPage: number
  readingPosition: ReadingPosition
  annotations: AnnotationRecord[]
  textObjects: TextObjectRecord[]
  imageObjects: ImageObjectRecord[]
  bookmarks: PdfBookmark[]
  selectedAnnotation?: string
  annotationFocusToken: number
  selection?: PageTextSelection
  dirty: boolean
  canUndo: boolean
  canRedo: boolean
  encrypted: boolean
  security?: PdfSecurityInfo
  password?: string
  documentName: string
  status: string
}

function emptySession(id: number): DocumentSession {
  return { id, module: 'view', tool: 'none', viewMode: 'continuous', zoom: 1, fitWidthRequest: 0, fitPageRequest: 0, pageCount: 0, currentPage: 0, readingPosition: { page: 0, zoom: 1, offset: 0 }, annotations: [], textObjects: [], imageObjects: [], bookmarks: [], annotationFocusToken: 0, dirty: false, canUndo: false, canRedo: false, encrypted: false, documentName: '未打开文档', status: '准备就绪' }
}

function sessionSummary(session: DocumentSession): ManagedPdfDocument {
  const hasDocument = Boolean(session.rangeSource || session.data?.length)
  return { id: session.id, fileName: session.documentName, title: cleanDocumentName(session.documentName, hasDocument), filePath: session.markdown?.unsaved ? undefined : session.filePath, dirty: session.dirty, hasDocument, encrypted: session.encrypted }
}


function labSelectionKey(documentId: number, selection?: PageTextSelection): string | undefined {
  if (!selection) return undefined
  const geometry = selection.segments?.map((segment) => `${segment.pageIndex}:${segment.rects.map((rect) => `${rect.x},${rect.y},${rect.width},${rect.height}`).join(';')}`).join('|')
    || `${selection.pageIndex}:${selection.rects.map((rect) => `${rect.x},${rect.y},${rect.width},${rect.height}`).join(';')}`
  return `${documentId}:${geometry}`
}

function loadLabPreferences(): { annotationSuggestionsEnabled?: boolean; translationEnabled?: boolean; translationTarget?: InterfaceLanguage } {
  try { return JSON.parse(localStorage.getItem(LAB_PREFERENCES_KEY) || '{}') } catch { return {} }
}

function watermarkRaster(settings: WatermarkSettings): Promise<{ data: Uint8Array; width: number; height: number }> {
  const scale = 2
  const measureCanvas = document.createElement('canvas'), measure = measureCanvas.getContext('2d')!
  measure.font = `${settings.size}px ${fontCssFamily(settings.font)}`
  const textWidth = Math.max(settings.size * 2.4, measure.measureText(settings.text).width + settings.size * .6)
  const textHeight = settings.size * 1.35
  const angle = settings.rotation * Math.PI / 180
  const width = Math.abs(textWidth * Math.cos(angle)) + Math.abs(textHeight * Math.sin(angle))
  const height = Math.abs(textWidth * Math.sin(angle)) + Math.abs(textHeight * Math.cos(angle))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(8, Math.ceil(width * scale)); canvas.height = Math.max(8, Math.ceil(height * scale))
  const context = canvas.getContext('2d')!
  context.scale(scale, scale); context.translate(width / 2, height / 2); context.rotate(angle)
  context.globalAlpha = settings.opacity; context.fillStyle = settings.color
  context.font = `${settings.size}px ${fontCssFamily(settings.font)}`; context.textAlign = 'center'; context.textBaseline = 'middle'
  context.fillText(settings.text, 0, 0)
  return new Promise((resolve, reject) => canvas.toBlob(async (blob) => blob ? resolve({ data: new Uint8Array(await blob.arrayBuffer()), width, height }) : reject(new Error(ui('ui.textImageEncodingFailed'))), 'image/png'))
}

function saveLabPreferences(value: Partial<ReturnType<typeof loadLabPreferences>>): void {
  localStorage.setItem(LAB_PREFERENCES_KEY, JSON.stringify({ ...loadLabPreferences(), ...value }))
}

async function imagePreviewSource(file: ImageImportFile): Promise<{ source: string; width: number; height: number }> {
  const bytes = new Uint8Array(file.data.length); bytes.set(file.data)
  const source = URL.createObjectURL(new Blob([bytes.buffer], { type: file.format === 'png' ? 'image/png' : 'image/jpeg' }))
  try {
    const dimensions = await new Promise<{ width: number; height: number }>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight })
      image.onerror = () => reject(new Error(ui("ui.unableToReadTheSelectedImageCheckThatTheFile")))
      image.src = source
    })
    if (!dimensions.width || !dimensions.height) throw new Error(ui("ui.theSelectedImageHasNoUsableDimensions"))
    return { source, ...dimensions }
  } catch (error) {
    URL.revokeObjectURL(source)
    throw error
  }
}

function RecentWelcome({ recent, accent, onOpen, onChoose, onClear }: { recent: RecentPdf[]; accent: string; onOpen(path: string): void; onChoose(): void; onClear(): void }) {
  const language = useInterfaceLanguage()
  const recentTime = (value: string) => {
    const date = new Date(value)
    const locale = { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ru: 'ru-RU', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-BR', ko: 'ko-KR', ar: 'ar-SA' }[language]
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }
  return <div className="welcome-layout">
    <section className="welcome-hero" style={{ '--theme-accent-on': contrastText(accent, true) } as CSSProperties}><img className="welcome-icon" src={appLogo} alt="" aria-hidden="true" /><h1>{ui('md.welcome')}</h1><button className="primary" onClick={onChoose}>{ui('md.choose')}</button><small>{ui('md.drop')}</small></section>
    <section className="recent-panel"><div className="recent-heading"><div><small>{ui("ui.quickOpen")}</small><h2>{ui("ui.recentFiles")}</h2></div><div className="recent-heading-actions"><span>{recent.length ? `${recent.length} ${ui("ui.files")}` : ui("ui.noRecentFiles")}</span>{recent.length > 0 && <button type="button" onClick={onClear}>{ui('ui.clearRecentFiles')}</button>}</div></div>
      <div className="recent-list">{recent.length ? recent.map((item) => <button key={item.path} className="recent-item" onClick={() => onOpen(item.path)} title={item.path}><span className="recent-pdf-icon">{documentType(item.path) === "Markdown" ? "MD" : documentType(item.path)}</span><span className="recent-copy"><b>{item.name}</b><small>{item.path}</small></span><time>{recentTime(item.lastOpened)}</time><i>›</i></button>) : <div className="recent-empty"><span>⌁</span><b>{ui("ui.noRecentFiles")}</b><small>{ui("ui.recentlyOpenedPdfsAppearHere")}</small></div>}</div>
    </section>
  </div>
}

function detachedDocument(session: DocumentSession): DetachedPdfDocument {
  const model = session.model
  return {
    markdown: session.markdown,
    pdfDirty: Boolean(model?.dirty),
    pdfPath: session.markdown ? model?.filePath : undefined,
    data: model?.bytes || session.data,
    rangePdf: session.rangeSource ? true : undefined,
    filePath: session.markdown?.unsaved ? undefined : session.markdown?.path || model?.filePath || session.filePath,
    fileName: session.markdown ? session.documentName : model?.fileName || session.documentName,
    encrypted: session.encrypted,
    security: session.security,
    password: session.password,
    dirty: session.dirty,
    pageCount: session.pageCount,
    currentPage: session.currentPage,
    zoom: session.zoom,
    viewMode: session.viewMode,
    module: session.module,
    readingPosition: session.readingPosition
  }
}

async function reopenPdfRange(handoff: DetachedPdfDocument): Promise<PdfRangeSource | undefined> {
  if (!handoff.rangePdf || !handoff.filePath) return undefined
  const opened = await window.desktop.readPdf(handoff.filePath)
  if (!opened.rangeSource) throw new Error('pdf.largeReadFailed')
  return opened.rangeSource
}

function moduleName(key: ModuleKey): string {
  return key === 'view' ? ui("ui.view") : key === 'edit' ? ui("ui.edit") : key === 'annotate' ? ui("ui.annotate") : ui("ui.save")
}

function moduleTitle(key: ModuleKey, encrypted: boolean, activeModule: ModuleKey, collapsed: boolean): string {
  if (encrypted && key !== 'view') return ui("ui.encryptedPdfOpenedReadOnly")
  const name = moduleName(key)
  if (activeModule !== key) return collapsed ? name : `${ui("ui.open")} ${name} ${ui("ui.tools")}`
  return `${ui(collapsed ? "ui.expand" : "ui.collapse")} ${name} ${ui("ui.tools")}`
}

function FitIcon({ mode }: { mode: 'width' | 'page' }) {
  return <svg className="fit-icon" viewBox="0 0 24 24" aria-hidden="true"><path d={mode === 'width' ? 'M3 5v14M21 5v14M7 8h10v8H7zM3 12h4m-2-2-2 2 2 2m16-2h-4m2-2 2 2-2 2' : 'M3 8V3h5m8 0h5v5M3 16v5h5m8 0h5v-5M8 6h8v12H8z'} /></svg>
}

function DocumentTitle({ text, encrypted, onCopy }: { text: string; encrypted: boolean; onCopy?: () => void }) {
  const titleRef = useRef<HTMLDivElement>(null)
  const viewportRef = useRef<HTMLSpanElement>(null)
  const trackRef = useRef<HTMLSpanElement>(null)
  const [distance, setDistance] = useState(0)
  useEffect(() => {
    const viewport = viewportRef.current, track = trackRef.current
    if (!viewport || !track) return
    const measure = () => {
      setDistance(Math.max(0, track.getBoundingClientRect().width - viewport.getBoundingClientRect().width))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(viewport); observer.observe(track)
    return () => observer.disconnect()
  }, [text])
  const canCopy = Boolean(onCopy)
  useEffect(() => {
    const title = titleRef.current
    const containsCursor = window.desktop?.titlebarContainsCursor
    if (!canCopy || !title || !containsCursor) return
    let disposed = false, timer: number
    // Native draggable regions do not dispatch browser hover events.
    const sample = async () => {
      const hovered = document.visibilityState === 'visible' && document.hasFocus() &&
        await containsCursor(title.getBoundingClientRect().toJSON()).catch(() => false)
      if (disposed) return
      title.toggleAttribute('data-copy-hover', hovered)
      timer = window.setTimeout(sample, 120)
    }
    void sample()
    return () => {
      disposed = true
      window.clearTimeout(timer)
      title.removeAttribute('data-copy-hover')
    }
  }, [canCopy])
  const overflowing = distance > 1
  return <div ref={titleRef} className={`document-title${encrypted ? ' encrypted' : ''}${overflowing ? ' scrolling' : ''}`} title={`${text}${encrypted ? ui("ui.encryptedReadOnly") : ''}`} data-overflowing={overflowing || undefined} style={{ '--document-title-distance': `${distance}px`, '--document-title-duration': `${Math.max(5, distance / 38 + 3)}s` } as CSSProperties}>
    {encrypted && <span className="document-encrypted-badge">{ui("ui.encrypted")}</span>}
    <span ref={viewportRef} className="document-title-viewport" dir="auto"><span ref={trackRef} key={text} className="document-title-track">{text}</span></span>
    {onCopy && <button type="button" className="document-title-copy" aria-label={ui('ui.copyDocumentName')} title={ui('ui.copyDocumentName')} onClick={onCopy}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>
      <span>{ui('ui.copyDocumentName')}</span>
    </button>}
  </div>
}

function viewerTextObjects(model?: PdfDocumentModel): TextObjectRecord[] {
  if (!model) return []
  const watermarks = model.watermarks().flatMap(({ id, pdfAnnotationId, pageIndex, settings }) => watermarkTiles(model.getPageSize(pageIndex), settings).map((rect, index): TextObjectRecord => ({
    id: `${id}-${index}`, pdfAnnotationId, pageIndex, text: settings.text, rect, locked: true, rotation: settings.rotation, opacity: settings.opacity, watermark: true,
    style: { font: settings.font, size: settings.size, color: settings.color, bold: false, italic: false, align: 'center', lineHeight: 1 }
  })))
  return [...model.textObjects(), ...model.editedPageTextBlocks(), ...model.pageNumbers().map(({ id, pdfAnnotationId, pageIndex, text, rect, settings }) => ({
    id, pdfAnnotationId, pageIndex, text, rect, locked: true,
    style: { font: settings.font, size: settings.size, color: settings.color, bold: settings.bold, italic: settings.italic, align: settings.horizontal, lineHeight: 1.25 as const }
  })), ...watermarks]
}

export default function App() {
  const interfaceLanguage = useInterfaceLanguage()
  const markdownWorkspaceRef = useRef<MarkdownWorkspaceHandle>(null)
  const openDocumentSearch = () => { if (markdownWorkspaceRef.current) markdownWorkspaceRef.current.openSearch(); else viewerRef.current?.openSearch(selection?.text?.trim() || '') }
  const viewerRef = useRef<ViewerHandle>(null)
  const modelRef = useRef<PdfDocumentModel | undefined>(undefined)
  const dirtyRef = useRef(false)
  const formDraftsRef = useRef(new Map<number, Map<string, string>>())
  const printingRef = useRef(false)
  const annotationFocusTimer = useRef<number | undefined>(undefined)
  const sessionsRef = useRef<Map<number, DocumentSession>>(new Map())
  const liveSessionRef = useRef<DocumentSession>(emptySession(1))
  const activeDocumentIdRef = useRef(1)
  const readingPositionRef = useRef<ReadingPosition>({ page: 0, zoom: 1, offset: 0 })
  const readingPositionTimersRef = useRef<Map<number, number>>(new Map())
  const readingObservedAtRef = useRef(0)
  const tabsSnapshotRef = useRef<DocumentTabsSnapshot>({ currentId: 1, documents: [sessionSummary(emptySession(1))] })
  const nextDocumentId = useRef(2)
  const nextUntitled = useRef(1)
  const [creatingDocument, setCreatingDocument] = useState(false)
  const nextFitRequest = useRef(1)
  const nextAnnotationSuggestionToken = useRef(1)
  const outboundDocumentTransfers = useRef<Map<string, number>>(new Map())
  const annotationResolve = useRef<((value: AnnotationDialogResult | null) => void) | undefined>(undefined)
  const textResolve = useRef<((value: TextDialogValue | null) => void) | undefined>(undefined)
  const passwordResolve = useRef<((value: PdfPasswordDialogResult | null) => void) | undefined>(undefined)
  const secureStorageResolve = useRef<((value: boolean) => void) | undefined>(undefined)
  const confirmResolve = useRef<((value: boolean) => void) | undefined>(undefined)
  const closeDecisionResolve = useRef<((value: UnsavedCloseDecision) => void) | undefined>(undefined)
  const bookmarkAutoCollapsedRef = useRef(false)
  const deletingAnnotationIds = useRef(new Map<number, Set<string>>())
  const allowWindowCloseRef = useRef(false)
  const pendingDocumentOperationsRef = useRef(new Map<number, Promise<void>>())
  const pendingImageDocumentsRef = useRef(new Set<number>())
  const documentLifecycleLocksRef = useRef(new Set<number>())
  const windowClosingRef = useRef(false)
  const [data, setData] = useState<Uint8Array>()
  const [rangeSource, setRangeSource] = useState<PdfRangeSource>()
  const [largeBusy, setLargeBusy] = useState(false)
  const largeBusyRef = useRef(false)
  const [viewerDocument, setViewerDocument] = useState<PDFDocumentProxy>()
  const rangePasswords = useRef(new Map<string, string>())
  const releaseRangeSource = useCallback((source?: Pick<PdfRangeSource, 'id'>) => {
    if (!source) return
    rangePasswords.current.delete(source.id)
    void window.desktop.releasePdfRange(source.id).catch(() => undefined)
  }, [])
  const [markdown, setMarkdown] = useState<MarkdownDocument>()
  const [markdownView, setMarkdownView] = useState<MarkdownView>(() => loadMarkdownPreferences().view)
  const [sourceRange, setSourceRange] = useState<MarkdownSelection>({ start: 0, end: 0 })
  const sourceRanges = useRef(new Map<number, MarkdownSelection>())
  const selectSourceRange = useCallback((range: MarkdownSelection) => {
    sourceRanges.current.set(activeDocumentIdRef.current, range)
    setSourceRange(current => current.start === range.start && current.end === range.end ? current : range)
  }, [])
  const [markdownRendering, setMarkdownRendering] = useState(false)
  const [markdownComposing, setMarkdownComposing] = useState(false)
  const markdownHistories = useRef(new Map<number, MarkdownHistory>())
  const [markdownHistoryTarget, setMarkdownHistoryTarget] = useState<'source' | 'pdf'>('source')
  const [markdownSelection, setMarkdownSelection] = useState<MarkdownSelection & { token: number }>()
  const markdownRenderRequestsRef = useRef(new Set<number>())
  const [markdownError, setMarkdownError] = useState<string>()
  const [module, setModule] = useState<ModuleKey>('view')
  const [tool, setTool] = useState<Tool>('none')
  const [viewMode, setViewMode] = useState<ViewMode>('continuous')
  const [zoom, setZoom] = useState(1)
  const [fitWidthRequest, setFitWidthRequest] = useState(0)
  const [fitPageRequest, setFitPageRequest] = useState(0)
  const [pageCount, setPageCount] = useState(0)
  const [currentPage, setCurrentPage] = useState(0)
  const [annotations, setAnnotations] = useState<AnnotationRecord[]>([])
  const [textObjects, setTextObjects] = useState<TextObjectRecord[]>([])
  const [imageObjects, setImageObjects] = useState<ImageObjectRecord[]>([])
  const [bookmarks, setBookmarks] = useState<PdfBookmark[]>([])
  const [activeBookmarkId, setActiveBookmarkId] = useState<string>()
  const clickedBookmarkRef = useRef<{ id: string; documentId: number; page: number } | undefined>(undefined)
  useEffect(() => {
    const release = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('.bookmark-panel')) return
      clickedBookmarkRef.current = undefined
    }
    window.addEventListener('wheel', release, true)
    window.addEventListener('pointerdown', release, true)
    window.addEventListener('keydown', release, true)
    return () => { window.removeEventListener('wheel', release, true); window.removeEventListener('pointerdown', release, true); window.removeEventListener('keydown', release, true) }
  }, [])
  const [figureSelection, setFigureSelection] = useState<{ documentId: number; pageIndex: number; rect: PdfRect; png: string }>()
  const [imageDraft, setImageDraft] = useState<ImageDraft>()
  const [imagePlacementBusy, setImagePlacementBusy] = useState(false)
  const [selectedAnnotation, setSelectedAnnotation] = useState<string>()
  const [selectedAnnotationIds, setSelectedAnnotationIds] = useState<string[]>([])
  const [focusedAnnotation, setFocusedAnnotation] = useState<string>()
  const [annotationFocusToken, setAnnotationFocusToken] = useState(0)
  const [selection, setSelection] = useState<PageTextSelection>()
  const [dirty, setDirty] = useState(false)
  const [canUndo, setCanUndo] = useState(false)
  const [canRedo, setCanRedo] = useState(false)
  const [encrypted, setEncrypted] = useState(false)
  const [security, setSecurity] = useState<PdfSecurityInfo>()
  const [securityConversionBusy, setSecurityConversionBusy] = useState(false)
  const [documentPassword, setDocumentPassword] = useState<string>()
  const [documentName, setDocumentName] = useState('未打开文档')
  const [status, setStatus] = useState('准备就绪')
  const [aboutOpen, setAboutOpen] = useState(false)
  const [guideOpen, setGuideOpen] = useState(() => guideNeeded())
  const guideDocumentId = useRef<number | undefined>(undefined)
  const guideSourceId = useRef<number | undefined>(undefined)
  const [ocrDocuments, setOcrDocuments] = useState<number[]>([])
  const [dialog, setDialog] = useState<DialogState>(null)
  const [errorMessage, setErrorMessage] = useState<string>()
  const [maximized, setMaximized] = useState(false)
  const [fullScreen, setFullScreen] = useState(false)
  const [draggingFile, setDraggingFile] = useState(false)
  const [draggingDocumentTransfer, setDraggingDocumentTransfer] = useState(false)
  const [draggingDocumentTab, setDraggingDocumentTab] = useState(false)
  const [exportFormat, setExportFormat] = useState<ExportFormat>('pdf')
  const [exportDpi, setExportDpi] = useState(150)
  const [pdfExportMode, setPdfExportMode] = useState<PdfExportMode>('combined')
  const [printing, setPrinting] = useState(false)
  const [printers, setPrinters] = useState<PrinterDescriptor[]>([])
  const [printersLoading, setPrintersLoading] = useState(false)
  const [printerError, setPrinterError] = useState<string>()
  const [readingPreferences, setReadingPreferences] = useState(loadReadingTools)
  const [readingRequest, setReadingRequest] = useState<{documentId:number;kind:ReadingTool;token:number}>()
  const nextReadingRequest = useRef(0)
  const [dismissedTemporaryDocuments, setDismissedTemporaryDocuments] = useState<Set<number>>(() => new Set())
  const [insight, setInsight] = useState<{ kind: 'visual' | 'citation' | 'grammar' | 'abbreviation'; hits: InsightHit[] | CitationLink[] | GrammarIssue[]; notice?: string }>()
  const insightFloating = useFloatingWindow(Boolean(insight), true, { storageKey: 'pdfuck.insight-window.v1' })
  const [bookmarkPanelCollapsed, setBookmarkPanelCollapsed] = useState(false)
  const [bookmarkHasPriority, setBookmarkHasPriority] = useState(false)
  const [annotationSuggestionsEnabled, setAnnotationSuggestionsEnabled] = useState(() => loadLabPreferences().annotationSuggestionsEnabled === true)
  const [translationEnabled, setTranslationEnabled] = useState(() => loadLabPreferences().translationEnabled === true)
  const [translationTarget, setTranslationTarget] = useState<InterfaceLanguage>(() => { const target = loadLabPreferences().translationTarget; return isInterfaceLanguage(target) ? target : interfaceLanguage })
  const [translationTask, setTranslationTask] = useState<TranslationTask>()
  const translationToken = useRef(0)
  const [annotationSuggestionRequest, setAnnotationSuggestionRequest] = useState<TargetedAnnotationSuggestionRequest>()
  const [annotationSuggestionEditor, setAnnotationSuggestionEditor] = useState<AnnotationSuggestionEditor & { documentId: number }>()
  const endAnnotationSuggestion = useCallback(() => { setAnnotationSuggestionEditor(undefined); setAnnotationSuggestionRequest(undefined) }, [])
  const [activeDocumentId, setActiveDocumentId] = useState(1)
  const [documentTabs, setDocumentTabs] = useState<DocumentTabsSnapshot>(() => ({ currentId: 1, documents: [sessionSummary(emptySession(1))] }))
  const [windowDocumentReady, setWindowDocumentReady] = useState(false)
  const [availableUpdate, setAvailableUpdate] = useState<AvailableUpdate>()
  const [recentFiles, setRecentFiles] = useState<RecentPdf[]>([])
  const [preferences, setPreferences] = useState<AppPreferences>(loadPreferences)
  const [sidebarPreferences, setSidebarPreferences] = useState(loadSidebarPreferences)
  const [guideSidebarModule, setGuideSidebarModule] = useState<ModuleKey>()
  const guideSidebarOpen = guideOpen && guideSidebarModule === module
  const annotationPanelCollapsed = !(guideSidebarOpen && module === 'annotate') && sidebarPreferences.annotationList === true
  const bookmarkNeedsRoom = module === 'annotate' && bookmarks.length > 0 && !annotationPanelCollapsed && window.innerWidth < 1240
  const toolPanelCollapsed = !guideSidebarOpen && ((sidebarPreferences[module] ?? Boolean(markdown)) || (bookmarkNeedsRoom && bookmarkHasPriority && !bookmarkPanelCollapsed))
  const saveSidebarCollapsed = (key: SidebarKey, collapsed: boolean) => {
    const next = { ...sidebarPreferences, ...loadSidebarPreferences(), [key]: collapsed }
    saveSidebarPreferences(next)
    setSidebarPreferences(next)
    setGuideSidebarModule(undefined)
  }
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === SIDEBAR_PREFERENCES_KEY || event.key === null) setSidebarPreferences(loadSidebarPreferences())
      if (event.key === DOCUMENT_PREFERENCES_RESET_KEY) {
        setPreferences(loadPreferences())
        setReadingPreferences(loadReadingTools())
        setReadingRequest(undefined)
      }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])
  const resetDocumentPreferences = async () => {
    await window.desktop.resetReadingPositions()
    savePreferences({ ...loadPreferences(), documentBackgrounds: {} })
    localStorage.removeItem(READING_TOOLS_STORAGE_KEY)
    localStorage.removeItem(PAGE_LAYOUT_OVERRIDES_KEY)
    resetDocumentMemoPreferences()
    const newValue = crypto.randomUUID()
    localStorage.setItem(DOCUMENT_PREFERENCES_RESET_KEY, newValue)
    window.dispatchEvent(new StorageEvent('storage', { key: DOCUMENT_PREFERENCES_RESET_KEY, newValue }))
  }
  const hasDocument = Boolean(rangeSource || data?.length)
  const readOnlyPdf = encrypted
  const receiveViewerDocument = useCallback((count: number, pdf?: PDFDocumentProxy) => {
    setPageCount(count)
    setViewerDocument(pdf)
    setCurrentPage(current => Math.min(current, Math.max(0, count - 1)))
  }, [])
  const pdfAvailable = hasDocument && (!rangeSource || Boolean(viewerDocument)) && (!markdown || markdownView !== 'source')
  const pdfSelectionWords = useMemo(() => countTextWords(selection?.text || '', interfaceLanguage), [selection?.text, interfaceLanguage])
  const sourceWords = useMemo(() => countTextWords(markdown?.source || '', interfaceLanguage), [markdown?.source, interfaceLanguage])
  const selectedSourceWords = useMemo(() => countTextWords(markdown?.source.slice(sourceRange.start, sourceRange.end) || '', interfaceLanguage), [markdown?.source, sourceRange, interfaceLanguage])
  const appAccent = preferences.accent || DEFAULT_ACCENT
  useLayoutEffect(() => {
    const root=document.documentElement
    root.style.setProperty('--app-accent',appAccent)
    root.style.setProperty('--theme-accent-on',contrastText(appAccent))
    return () => { root.style.removeProperty('--app-accent'); root.style.removeProperty('--theme-accent-on') }
  },[appAccent])
  useLayoutEffect(() => {
    const root = document.documentElement
    root.dataset.theme = preferences.theme
    return () => { delete root.dataset.theme }
  }, [preferences.theme])
  const documentBackgroundKey = markdown?.path || modelRef.current?.filePath || documentName
  const documentBackground = preferences.documentBackgrounds[documentBackgroundKey] || (preferences.theme === 'dark' ? markdown ? '#202a3b' : '#afbbd0' : '#ffffff')
  const readingDocumentKey = markdown?.path || modelRef.current?.filePath || liveSessionRef.current.filePath || `session:${activeDocumentId}`
  const readingTools = readingPreferences[readingDocumentKey] || READING_TOOLS_OFF
  const previewData = useMemo(() => dialog && ['print','manage_pages','watermark'].includes(dialog.type) ? modelRef.current?.bytes || data : data, [dialog,data,annotations,textObjects,imageObjects])
  const toggleReadingTool = (kind: ReadingTool) => {
    if (!readingTools[kind]) setReadingRequest({documentId:activeDocumentId,kind,token:++nextReadingRequest.current})
    else setReadingRequest(current => current?.kind === kind ? undefined : current)
    setReadingPreferences(current => {
      const tools = current[readingDocumentKey] || READING_TOOLS_OFF
      const next = { ...current, [readingDocumentKey]: { ...tools, [kind]: !tools[kind] } }
      saveReadingTools(next)
      return next
    })
    setInsight(current => current?.kind === kind ? undefined : current)
  }

  useEffect(() => { if (!pdfAvailable) { setTool('none'); setInsight(undefined) } }, [pdfAvailable])

  useEffect(() => { window.desktop.setInterfaceLanguage(interfaceLanguage) }, [interfaceLanguage])
  const imageDraftSource = imageDraft?.source
  useEffect(() => () => { if (imageDraftSource) URL.revokeObjectURL(imageDraftSource) }, [imageDraftSource])
  // A staged image belongs to the active document only. Do not let it leak to
  // an equally numbered page in another tab when the user switches documents.
  useEffect(() => { setImageDraft(undefined); setMarkdownComposing(false) }, [activeDocumentId])

  activeDocumentIdRef.current = activeDocumentId
  tabsSnapshotRef.current = documentTabs
  liveSessionRef.current = { id: activeDocumentId, markdown, model: modelRef.current, data, rangeSource, largeEdit: liveSessionRef.current.largeEdit, pageBackdrop: liveSessionRef.current.pageBackdrop, largeOriginal: liveSessionRef.current.largeOriginal, stagedPages: liveSessionRef.current.stagedPages, filePath: markdown?.path || liveSessionRef.current.markdown?.path || modelRef.current?.filePath || liveSessionRef.current.filePath, module, tool, viewMode, zoom, fitWidthRequest, fitPageRequest, pageCount, currentPage, readingPosition: readingPositionRef.current, annotations, textObjects, imageObjects, bookmarks, selectedAnnotation, annotationFocusToken, selection, dirty, canUndo, canRedo, encrypted, security, password: documentPassword, documentName, status }
  sessionsRef.current.set(activeDocumentId, liveSessionRef.current)

  const publishSession = useCallback((session: DocumentSession) => {
    sessionsRef.current.set(session.id, session)
    const current = tabsSnapshotRef.current
    const snapshot = { ...current, documents: current.documents.map(item => item.id === session.id ? sessionSummary(session) : item) }
    tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot)
    if (session.id === activeDocumentIdRef.current) { liveSessionRef.current = session; setMarkdown(session.markdown); setDirty(session.dirty); dirtyRef.current = session.dirty; setDocumentName(session.documentName); setStatus(session.status) }
  }, [])
  const syncModel = useCallback((message: string, refreshDocument = true, model = modelRef.current, documentId = activeDocumentIdRef.current, activatePdfHistory = true) => {
    if (!model) return
    const active = documentId === activeDocumentIdRef.current && model === modelRef.current
    const session = active ? liveSessionRef.current : sessionsRef.current.get(documentId)
    if (!session || !active && session.model !== model) return
    const nextData = refreshDocument ? model.bytes : session.data
    const nextSession: DocumentSession = {
      ...session,
      model,
      data: nextData,
      filePath: session.markdown?.path || model.filePath || session.filePath,
      pageCount: model.pageCount,
      currentPage: Math.min(session.currentPage, model.pageCount - 1),
      annotations: model.annotations(),
      textObjects: viewerTextObjects(model),
      imageObjects: model.images(),
      bookmarks: session.largeEdit ? session.bookmarks : model.bookmarks(),
      dirty: Boolean(session.largeOriginal || session.stagedPages) || model.dirty || Boolean(formDraftsRef.current.get(documentId)?.size) || Boolean(session.markdown && sourceDirty(session.markdown)),
      markdown: session.markdown ? { ...session.markdown, pdfModified: session.markdown.pdfModified || model.canUndo || model.dirty } : undefined,
      canUndo: model.canUndo,
      canRedo: model.canRedo,
      documentName: session.markdown || session.largeEdit ? session.documentName : model.fileName,
      status: message,
      security: session.security?.signatures.length ? { ...session.security, changedAfterSigning: true } : session.security
    }
    sessionsRef.current.set(documentId, nextSession)
    const current = tabsSnapshotRef.current
    const snapshot = { ...current, documents: current.documents.map((item) => item.id === documentId ? sessionSummary(nextSession) : item) }
    tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot)
    if (!active) return
    if (activatePdfHistory) setMarkdownHistoryTarget('pdf')
    liveSessionRef.current = nextSession
    if (refreshDocument) setData(nextData)
    setAnnotations(nextSession.annotations); setTextObjects(nextSession.textObjects); setImageObjects(nextSession.imageObjects); setBookmarks(nextSession.bookmarks); setMarkdown(nextSession.markdown); setDirty(nextSession.dirty); setCanUndo(model.canUndo); setCanRedo(model.canRedo); setSecurity(nextSession.security); dirtyRef.current = nextSession.dirty
    setPageCount(model.pageCount); setCurrentPage(nextSession.currentPage); setDocumentName(nextSession.documentName); setStatus(message)
  }, [])
  const runDocumentOperation = useCallback(async <T,>(documentId: number, operation: () => Promise<T>, allowLifecycleLock = false): Promise<T> => {
    if (!allowLifecycleLock && (windowClosingRef.current || documentLifecycleLocksRef.current.has(documentId))) throw new Error('ui.waitForTheDocumentToFinishClosingOrMoving')
    const previous = pendingDocumentOperationsRef.current.get(documentId) || Promise.resolve()
    const pending = previous.then(operation)
    const settled = pending.then(() => undefined, () => undefined)
    pendingDocumentOperationsRef.current.set(documentId, settled)
    try { return await pending } finally { if (pendingDocumentOperationsRef.current.get(documentId) === settled) pendingDocumentOperationsRef.current.delete(documentId) }
  }, [])
  const waitForDocumentOperations = useCallback(async (documentId?: number) => {
    while (true) {
      const pending = documentId === undefined
        ? [...pendingDocumentOperationsRef.current.values()]
        : [pendingDocumentOperationsRef.current.get(documentId)].filter((operation): operation is Promise<void> => Boolean(operation))
      if (!pending.length) return
      await Promise.allSettled(pending)
    }
  }, [])
  useEffect(() => {
    window.addEventListener('blur', commitFocusedFormField)
    return () => window.removeEventListener('blur', commitFocusedFormField)
  }, [])
  const showError = useCallback((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error)
    const key = /^Error invoking remote method '[^']+': Error: ((?:pdf|ui)\.[a-zA-Z]+)$/.exec(message)?.[1]
    const printError = message.replace(/^Error invoking remote method 'pdf:print(?:-(?:begin|append|submit|cancel))?': Error: /, '')
    const translated = translateUiText(key || printError)
    setStatus(`操作失败：${translated}`)
    // Native window.alert can leave Chromium's IME detached from the active
    // editor after a rapid failure path. Keep errors inside React so focus can
    // be restored deterministically when the user dismisses the message.
    setErrorMessage(translated)
  }, [])
  const askConfirmation = useCallback((message: string, options?: { title?: string; confirmLabel?: string }): Promise<boolean> => new Promise((resolve) => { confirmResolve.current = resolve; setDialog({ type: 'confirm', message, title: options?.title, confirmLabel: options?.confirmLabel, destructive: true }) }), [])
  const clearRecentFiles = useCallback(async (restoreOpenDialog = false) => {
    const confirmed = await askConfirmation(ui('ui.clearRecentFilesMessage'), { title: ui('ui.clearRecentFilesTitle'), confirmLabel: ui('ui.clearRecentFiles') })
    if (confirmed) {
      try { await window.desktop.clearRecentPdfs(); setRecentFiles([]) }
      catch (error) { showError(error) }
    }
    if (restoreOpenDialog) setDialog({ type: 'open_pdf' })
  }, [askConfirmation, showError])
  const memoKey = hasDocument ? memoStorageKey(markdown?.path || liveSessionRef.current.filePath, markdown?.draftMemoId) : undefined
  const [memo, changeMemo] = useDocumentMemo(memoKey, showError)
  const copySavedMemo = useCallback((oldPath: string | undefined, newPath: string, draftId?: string) => {
    try { copyDocumentMemo(memoStorageKey(oldPath, draftId), memoStorageKey(newPath)) }
    catch { showError(new Error('memo.saveFailed')) }
  }, [showError])
  const askUnsavedClose = useCallback((message: string, options?: { title?: string; discardLabel?: string; saveLabel?: string }): Promise<UnsavedCloseDecision> => new Promise((resolve) => { closeDecisionResolve.current = resolve; setDialog({ type: 'unsaved_close', message, title: options?.title, discardLabel: options?.discardLabel, saveLabel: options?.saveLabel }) }), [])
  const alignLegacyInsertions = useCallback(async (model: PdfDocumentModel) => {
    if (modelRef.current !== model || !model.annotations().some(annotation => annotation.kind === 'insert' && annotation.insertionAligned === false)) return
    const documentId = activeDocumentIdRef.current
    const layouts = await viewerRef.current?.insertionLayouts()
    if (modelRef.current !== model || documentId !== activeDocumentIdRef.current) throw new Error(ui('ui.theActiveDocumentChangedOpenTheToolAgain'))
    if (layouts && await model.alignInsertionMarkers(layouts)) syncModel(ui('ui.insertText'), false, model, documentId)
  }, [syncModel])
  const activateSession = useCallback((session: DocumentSession) => {
    if (session.id !== activeDocumentIdRef.current) readingObservedAtRef.current = 0
    commitFocusedFormField()
    if (session.model) session = { ...session, data: session.model.bytes }
    const absolutePage = session.largeEdit?.page ?? session.currentPage
    if (absolutePage !== session.readingPosition.page) {
      session = { ...session, readingPosition: { page: absolutePage, zoom: session.zoom, offset: 0 } }
    }
    if (annotationFocusTimer.current !== undefined) window.clearTimeout(annotationFocusTimer.current)
    const pendingAnnotation = annotationResolve.current, pendingText = textResolve.current, pendingPassword = passwordResolve.current, pendingSecureStorage = secureStorageResolve.current, pendingConfirmation = confirmResolve.current, pendingCloseDecision = closeDecisionResolve.current
    annotationResolve.current = undefined; textResolve.current = undefined; passwordResolve.current = undefined; secureStorageResolve.current = undefined; confirmResolve.current = undefined; closeDecisionResolve.current = undefined
    pendingAnnotation?.(null); pendingText?.(null); pendingPassword?.(null); pendingSecureStorage?.(false); pendingConfirmation?.(false); pendingCloseDecision?.('cancel')
    annotationFocusTimer.current = undefined; setFocusedAnnotation(undefined)
    sessionsRef.current.set(session.id, session); liveSessionRef.current = session; activeDocumentIdRef.current = session.id; modelRef.current = session.model; dirtyRef.current = session.dirty; readingPositionRef.current = session.readingPosition
    setActiveDocumentId(session.id); setData(session.data); setRangeSource(session.rangeSource); setViewerDocument(undefined); setImageDraft(undefined); setBookmarkHasPriority(false); setModule(session.module); setTool(session.tool); setViewMode(session.viewMode); setZoom(session.zoom); setFitWidthRequest(session.fitWidthRequest); setFitPageRequest(session.fitPageRequest)
    setSourceRange(sourceRanges.current.get(session.id) || { start: 0, end: 0 }); setMarkdown(session.markdown); setMarkdownError(undefined); setMarkdownRendering(false); setMarkdownHistoryTarget(session.markdown && !session.markdown.unsaved && loadMarkdownPreferences().view === 'pdf' ? 'pdf' : 'source'); setMarkdownSelection(undefined)
    setPageCount(session.pageCount); setCurrentPage(session.currentPage); setAnnotations(session.annotations); setTextObjects(session.textObjects); setImageObjects(session.imageObjects); setBookmarks(session.bookmarks)
    setSelectedAnnotation(session.selectedAnnotation); setSelectedAnnotationIds(session.selectedAnnotation ? [session.selectedAnnotation] : []); setAnnotationFocusToken(session.annotationFocusToken); setSelection(session.selection)
    setDirty(session.dirty); setCanUndo(session.canUndo); setCanRedo(session.canRedo); setEncrypted(session.encrypted); setSecurity(session.security); setDocumentPassword(session.password); setDocumentName(session.documentName); setStatus(session.status); setDialog(null); setErrorMessage(undefined)
    setImagePlacementBusy(pendingImageDocumentsRef.current.has(session.id))
    setInsight(undefined)
    setReadingRequest(undefined)
  }, [])
  const stageRangePage = useCallback(async (session: DocumentSession) => {
    if (!session.rangeSource || !session.largeEdit || !session.model?.dirty) return
    const { page, overlay } = session.largeEdit
    await window.desktop.stageLargePdfPage(session.rangeSource.id, page, overlay, (await session.model.prepareSave()).data)
    session.stagedPages = true
  }, [])
  const fullRangeSession = useCallback((session: DocumentSession, source: PdfRangeSource, module: ModuleKey,
    dirty: boolean, path = session.filePath, name = session.documentName): DocumentSession => {
    const page = session.largeEdit?.page ?? session.currentPage
    const count = session.largeEdit?.total ?? session.pageCount
    return { ...session, rangeSource: source, filePath: path, documentName: name, module, dirty, largeEdit: undefined, stagedPages: false,
      model: undefined, data: undefined, tool: 'none', pageBackdrop: undefined, selection: undefined, selectedAnnotation: undefined,
      annotations: [], textObjects: [], imageObjects: [], canUndo: false, canRedo: false, pageCount: count, currentPage: page,
      readingPosition: { ...session.readingPosition, page } }
  }, [])
  const saveSession = useCallback(async (session: DocumentSession, saveAs = false, automaticSaveAs = false, allowLifecycleLock = false, target: 'all' | 'source' | 'pdf' = 'all'): Promise<boolean> => {
    if (!await commitFocusedFormField()) return false
    if (!session.model && !session.rangeSource) return false
    try { return await runDocumentOperation(session.id, async () => {
      session = sessionsRef.current.get(session.id) || session
      const model = session.model
      if (session.rangeSource) {
        if (!session.dirty && !saveAs) return true
        if (formDraftsRef.current.get(session.id)?.size) return false
        if (session.id === activeDocumentIdRef.current && model) await alignLegacyInsertions(model)
        await stageRangePage(session)
        const original = session.largeOriginal ?? session.rangeSource
        if (session.id === activeDocumentIdRef.current) setStatus('pdf.largeProcessing')
        let result = await window.desktop.commitLargePdf(session.rangeSource.id, original.id, saveAs)
        if (result.status === 'save-as-required' && automaticSaveAs) result = await window.desktop.commitLargePdf(session.rangeSource.id, original.id, true)
        if (result.status === 'save-as-required') { setDialog({ type: 'save_as_required', target: result.target }); return false }
        if (result.status === 'canceled') return false
        copySavedMemo(session.filePath, result.path)
        const next = { ...fullRangeSession(session, result.source, session.largeEdit ? 'view' : session.module, false, result.path, result.name),
          largeOriginal: undefined, status: t('pdf.largeSaved', { path: result.path }) }
        publishSession(next)
        if (session.id === activeDocumentIdRef.current) activateSession(next)
        releaseRangeSource(session.rangeSource)
        if (original.id !== session.rangeSource.id) releaseRangeSource(original)
        return true
      }
      if (!model) return false
      if (formDraftsRef.current.get(session.id)?.size) return false
      if (session.markdown && target !== 'pdf') {
        const latest = sessionsRef.current.get(session.id)
        const md = latest?.markdown
        if (!latest || !md) return false
        if (saveAs || sourceDirty(md)) {
          let result = await window.desktop.saveMarkdown({ source: md.source, currentPath: md.path, encoding: md.encoding, lineEnding: md.lineEnding, saveAs: saveAs || md.unsaved })
          if (result.status === 'save-as-required') result = await window.desktop.saveMarkdown({ source: md.source, currentPath: md.path, encoding: md.encoding, lineEnding: md.lineEnding, saveAs: true })
          if (result.status !== 'saved') return false
          const current = sessionsRef.current.get(session.id)
          if (!current?.markdown) return false
          copySavedMemo(md.path, result.path, md.draftMemoId)
          const nextMd = { ...current.markdown, path: result.path, draftMemoId: undefined, unsaved: false, savedSource: md.source, savedEncoding: md.encoding }
          publishSession({ ...current, markdown: nextMd, filePath: result.path, documentName: result.path.split(/[\\/]/).pop()!, dirty: model.dirty || sourceDirty(nextMd), status: `已保存 · ${result.path}` })
          window.desktop.recentPdfs().then(setRecentFiles).catch(() => undefined)
        }
        if (target === 'source' || !model.dirty) return true
      }
      await alignLegacyInsertions(model)
      try {
        const prepared = await model.prepareSave(preferences.annotationAuthor)
        if (!saveAs && !model.dirty && !prepared.repairedDocument) return true
        let result = await window.desktop.savePdf({ data: prepared.data, currentPath: model.filePath || session.markdown?.path.replace(/\.(md|txt)$/i, '.pdf'), saveAs: saveAs || Boolean(session.markdown && !model.filePath) })
        if (result.status === 'save-as-required' && automaticSaveAs) result = await window.desktop.savePdf({ data: prepared.data, currentPath: model.filePath, saveAs: true })
        if (result.status === 'canceled') return false
        if (result.status === 'save-as-required') { setStatus('无法直接保存：请选择其他位置另存'); setDialog({ type: 'save_as_required', target: result.target }); return false }
        if (!session.markdown) copySavedMemo(model.filePath || session.filePath, result.path)
        model.markSaved(result.path, prepared)
        const latest = session.id === activeDocumentIdRef.current && modelRef.current === model ? liveSessionRef.current : sessionsRef.current.get(session.id)
        if (!latest || latest.model !== model) return false
        const nextSession = { ...latest, filePath: latest.markdown?.path || model.filePath, documentName: latest.markdown ? latest.documentName : model.fileName, data: model.bytes, dirty: Boolean(latest.markdown && sourceDirty(latest.markdown)), status: `已保存 · ${result.path}` }
        if (prepared.repairedDocument && session.id === activeDocumentIdRef.current) setData(nextSession.data)
        publishSession(nextSession)
        return true
      } catch (error) { showError(error); return false }
    }, allowLifecycleLock) } catch (error) { showError(error); return false }
  }, [preferences.annotationAuthor, activateSession, alignLegacyInsertions, copySavedMemo, fullRangeSession, publishSession, releaseRangeSource, runDocumentOperation, showError, stageRangePage])
  const materializeRange = useCallback(async (session: DocumentSession, module: ModuleKey, change?: Parameters<typeof window.desktop.previewLargePdf>[1]) => {
    const source = session.rangeSource
    if (!source) return
    await stageRangePage(session)
    const preview = session.stagedPages || change ? await window.desktop.previewLargePdf(source.id, change) : source
    const next = fullRangeSession(session, preview, module, session.dirty || Boolean(change))
    if (preview.id !== source.id) {
      next.largeOriginal = session.largeOriginal ?? source
      if (session.largeOriginal) releaseRangeSource(source)
    }
    next.status = 'pdf.largeWorkspace'
    publishSession(next)
    if (activeDocumentIdRef.current === session.id) activateSession(next)
  }, [activateSession, fullRangeSession, publishSession, releaseRangeSource, stageRangePage])
  const runRangeTransition = useCallback(async (operation: (session: DocumentSession) => Promise<void>) => {
    if (largeBusyRef.current) return
    const { id } = liveSessionRef.current
    largeBusyRef.current = true
    setLargeBusy(true)
    try {
      if (!await commitFocusedFormField()) return
      await runDocumentOperation(id, async () => {
        const session = sessionsRef.current.get(id)
        if (!session?.rangeSource || formDraftsRef.current.get(id)?.size) return
        await operation(session)
      })
    } catch (error) { if (id === activeDocumentIdRef.current) showError(error) }
    finally { largeBusyRef.current = false; setLargeBusy(false) }
  }, [runDocumentOperation, showError])
  const saveDirtySessions = useCallback(async (allowLifecycleLock = false): Promise<boolean> => {
    sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
    const sessions = [...sessionsRef.current.values()].filter((session) => session.dirty).sort((left, right) => Number(right.id === activeDocumentIdRef.current) - Number(left.id === activeDocumentIdRef.current))
    for (const session of sessions) if (!await saveSession(session, false, true, allowLifecycleLock)) return false
    return true
  }, [saveSession])
  const closeCurrentWindow = useCallback(async () => {
    if (!await commitFocusedFormField()) return
    if (windowClosingRef.current || documentLifecycleLocksRef.current.size) { showError(new Error('ui.waitForTheDocumentToFinishClosingOrMoving')); return }
    windowClosingRef.current = true
    let closing = false
    try {
      await waitForDocumentOperations()
      sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
      const dirtyCount = [...sessionsRef.current.values()].filter((session) => session.dirty).length
      const documentCount = tabsSnapshotRef.current.documents.filter((document) => document.hasDocument).length
      if (dirtyCount) {
        const decision = await askUnsavedClose(documentCount > 1 ? t('close.multipleDirty', { count: documentCount, dirty: dirtyCount }) : t('close.app', { count: dirtyCount }), documentCount > 1 ? { title: ui("ui.closeMultipleDocuments"), discardLabel: ui("ui.closeAllWithoutSaving"), saveLabel: ui("ui.saveAllAndClose") } : undefined)
        if (decision === 'cancel') return
        if (decision === 'save') {
          do {
            if (!await saveDirtySessions(true)) return
            await waitForDocumentOperations()
            sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
          } while ([...sessionsRef.current.values()].some((session) => session.dirty))
        } else await waitForDocumentOperations()
      } else if (documentCount > 1 && !await askConfirmation(t('close.multiple', { count: documentCount }), { title: ui("ui.closeMultipleDocuments"), confirmLabel: ui("ui.closeAll") })) return
      allowWindowCloseRef.current = true; dirtyRef.current = false; closing = true
      window.setTimeout(() => { allowWindowCloseRef.current = false; windowClosingRef.current = false }, 1500)
      window.desktop.windowClose()
    } finally { if (!closing) { windowClosingRef.current = false; window.desktop.cancelUpdateInstall() } }
  }, [askConfirmation, askUnsavedClose, saveDirtySessions, showError, waitForDocumentOperations])
  const askPdfPassword = useCallback((value: PdfPasswordDialogState): Promise<PdfPasswordDialogResult | null> => new Promise((resolve) => { passwordResolve.current = resolve; setDialog({ type: 'password', value }) }), [])
  const askSecureStorageNotice = useCallback((): Promise<boolean> => new Promise((resolve) => { secureStorageResolve.current = resolve; setDialog({ type: 'secure_storage_notice' }) }), [])
  const addOpened = useCallback(async (opened: Awaited<ReturnType<typeof window.desktop.readPdf>>, unsaved = false) => {
    if (!await commitFocusedFormField()) { releaseRangeSource(opened.rangeSource); return }
    if (opened.markdown !== undefined) {
      const options = loadMarkdownPreferences().options
      const bytes = await window.desktop.renderMarkdown({ html: markdownHtml(opened.markdown, opened.path), sourcePath: opened.path, options, unsaved })
      const model = await PdfDocumentModel.load(bytes, undefined, opened.name.replace(/\.(md|txt)$/i, '.pdf'))
      sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
      const replaceBlank = !sessionSummary(liveSessionRef.current).hasDocument && tabsSnapshotRef.current.documents.length === 1
      const id = replaceBlank ? activeDocumentIdRef.current : nextDocumentId.current++
      const md: MarkdownDocument = { unsaved, draftMemoId: unsaved ? crypto.randomUUID() : undefined, path: opened.path, source: opened.markdown, savedSource: opened.markdown, encoding: opened.encoding || 'utf-8', savedEncoding: opened.encoding || 'utf-8', lineEnding: opened.lineEnding, options, renderedKey: markdownRenderKey({ path: opened.path, source: opened.markdown, options }) }
      const session: DocumentSession = { ...emptySession(id), markdown: md, model, data: model.bytes, filePath: unsaved ? undefined : opened.path, documentName: opened.name, dirty: unsaved, pageCount: model.pageCount, fitWidthRequest: nextFitRequest.current++, status: unsaved ? 'text.unsavedWarning' : `已打开 · ${opened.path}` }
      const current = tabsSnapshotRef.current
      const snapshot = { currentId: id, documents: replaceBlank ? [sessionSummary(session)] : [...current.documents, sessionSummary(session)] }
      tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot); setBookmarkPanelCollapsed(true); activateSession(session)
      window.desktop.recentPdfs().then(setRecentFiles).catch(() => undefined)
      return true
    }
    let password: string | undefined
    let usingSavedPassword = false
    let prompted = false
    let rememberPassword = false
    let encryptedDocument = usingSavedPassword
    let secureStorageApproved = false
    let pageCountFromProbe = 0
    let security: PdfSecurityInfo | undefined
    let passwordSaveFailed = false
    while (!opened.rangeSource) {
      try {
        const probe = await probePdfPassword(opened.data, password)
        pageCountFromProbe = probe.pageCount
        security = probe.security
        encryptedDocument = probe.security.encrypted
        break
      } catch (error) {
        if (!(error instanceof PdfPasswordError)) throw error
        encryptedDocument = true
        let reason: PdfPasswordDialogState['reason'] = error.reason
        if (!usingSavedPassword && !secureStorageApproved) {
          secureStorageApproved = await askSecureStorageNotice()
          if (secureStorageApproved) {
            const savedPassword = await window.desktop.getPdfPassword(opened.credentialKey).catch(() => undefined)
            if (savedPassword !== undefined) {
              password = savedPassword
              usingSavedPassword = true
              continue
            }
          }
        }
        if (usingSavedPassword) {
          reason = 'saved-password-failed'
          usingSavedPassword = false
          await window.desktop.updatePdfPassword({ credentialKey: opened.credentialKey }).catch(() => false)
        }
        const response = await askPdfPassword({ fileName: opened.name, reason })
        if (!response) return
        password = response.password
        rememberPassword = response.remember
        prompted = true
      }
    }
    if (encryptedDocument && prompted) {
      if (rememberPassword && !secureStorageApproved) secureStorageApproved = await askSecureStorageNotice()
      const shouldSave = rememberPassword && secureStorageApproved
      const saved = shouldSave ? await window.desktop.updatePdfPassword({ credentialKey: opened.credentialKey, password }).catch(() => false) : true
      passwordSaveFailed = rememberPassword && !saved
    }
    const model = encryptedDocument || opened.rangeSource ? undefined : await PdfDocumentModel.load(opened.data, opened.path, opened.name)
    const readingPosition = await window.desktop.getReadingPosition(opened.path).catch(() => null)
    sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
    const replaceBlank = !sessionSummary(liveSessionRef.current).hasDocument && tabsSnapshotRef.current.documents.length === 1
    const id = replaceBlank ? activeDocumentIdRef.current : nextDocumentId.current++
    const position = readingPosition?.page || 0
    const initialPage = opened.rangeSource ? position : Math.min(position, Math.max(0, (model?.pageCount || pageCountFromProbe) - 1))
    const session: DocumentSession = {
      ...emptySession(id), model, data: opened.rangeSource ? undefined : model?.bytes || opened.data, rangeSource: opened.rangeSource, filePath: model?.filePath || opened.path, encrypted: encryptedDocument, security, password,
      currentPage: initialPage, zoom: readingPosition?.zoom || 1,
      fitWidthRequest: preferences.pageFit === 'width' ? nextFitRequest.current++ : 0,
      fitPageRequest: preferences.pageFit === 'page' ? nextFitRequest.current++ : 0,
      readingPosition: readingPosition
        ? { ...readingPosition, page: initialPage }
        : { page: 0, zoom: 1, offset: 0 },
      documentName: model?.fileName || opened.name, pageCount: model?.pageCount || pageCountFromProbe,
      annotations: model?.annotations() || [], textObjects: viewerTextObjects(model), imageObjects: model?.images() || [], bookmarks: model?.bookmarks() || [],
      status: opened.rangeSource ? 'pdf.largeWorkspace' : encryptedDocument ? `${prompted ? ui('ui.openedWithPassword') : ui('ui.encryptedPdfOpenedReadOnly')}${passwordSaveFailed ? ui('ui.secureStorageUnavailablePasswordNotSaved') : ''}` : `已打开 · ${opened.path}`
    }
    sessionsRef.current.set(id, session)
    setDocumentTabs((current) => {
      const documents = replaceBlank ? current.documents.map((item) => item.id === id ? sessionSummary(session) : item) : [...current.documents, sessionSummary(session)]
      const snapshot = { currentId: id, documents }; tabsSnapshotRef.current = snapshot; return snapshot
    })
    if (session.bookmarks.length) { setBookmarkPanelCollapsed(false); bookmarkAutoCollapsedRef.current = false }
    activateSession(session)
    window.desktop.recentPdfs().then(setRecentFiles).catch(() => undefined)
    return true
  }, [activateSession, askPdfPassword, askSecureStorageNotice, preferences.pageFit, releaseRangeSource])
  const changeMarkdown = useCallback((source: string, options: MarkdownDocument['options'], edit?: MarkdownEdit) => {
    const session = liveSessionRef.current
    if (!session.markdown || windowClosingRef.current || documentLifecycleLocksRef.current.has(session.id)) return
    if (edit && source !== session.markdown.source) {
      markdownHistories.current.set(session.id, recordMarkdownEdit(markdownHistories.current.get(session.id), session.markdown.source, source, edit))
      setMarkdownHistoryTarget('source')
    }
    const next = { ...session.markdown, source, options: normalizeMarkdownOptions(options) }
    if (JSON.stringify(next.options) !== JSON.stringify(session.markdown.options)) saveMarkdownPreferences({ options: next.options })
    publishSession({ ...session, markdown: next, dirty: Boolean(session.model?.dirty) || sourceDirty(next) })
    setMarkdownError(undefined)
  }, [publishSession])
  const writeSourceChange = useCallback((id: number, source: string, range?: MarkdownSelection, status = ui('text.applied')) => {
    const session = id === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(id)
    if (!session?.markdown || windowClosingRef.current || documentLifecycleLocksRef.current.has(id)) throw new Error('text.sourceChanged')
    const before = sourceRanges.current.get(id) || { start: 0, end: 0 }, after = range || before
    markdownHistories.current.set(id, recordMarkdownEdit(markdownHistories.current.get(id), session.markdown.source, source, { before, after }))
    const next = { ...session.markdown, source }
    publishSession({ ...session, markdown: next, dirty: Boolean(session.model?.dirty) || sourceDirty(next), status })
    if (id === activeDocumentIdRef.current) { setMarkdownHistoryTarget('source'); selectSourceRange(after); setMarkdownSelection(current => ({ ...after, token: (current?.token || 0) + 1 })) }
  }, [publishSession, selectSourceRange])
  const applyTextResult = useCallback((id: number, target: SourceTarget, content: string, append = false) => {
    const session = id === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(id)
    if (!session?.markdown) throw new Error('text.sourceChanged')
    const result = applySourceResult(session.markdown.source, target, content, append)
    writeSourceChange(id, result.source, { start: result.start, end: result.end })
  }, [writeSourceChange])
  const changeSourceEncoding = useCallback(async (encoding: TextEncoding, reread: boolean) => {
    const session = liveSessionRef.current, md = session.markdown
    if (!md || (reread && md.unsaved)) return false
    try {
      if (reread && sourceDirty(md) && !await askConfirmation(ui('text.rereadConfirm'))) return false
      return await runDocumentOperation(session.id, async () => {
        const decoded = reread ? await window.desktop.readTextEncoding(md.path, encoding) : undefined
        const latest = session.id === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(session.id)
        if (!latest?.markdown || latest.markdown.path !== md.path || latest.markdown.source !== md.source || latest.markdown.encoding !== md.encoding) throw new Error('text.sourceChanged')
        if (decoded) writeSourceChange(session.id, decoded.source, { start: 0, end: 0 }, `${ui('text.encoding')} · ${encoding.toUpperCase()}`)
        const current = session.id === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(session.id)!
        const next = { ...current.markdown!, encoding, ...(decoded ? { savedSource: decoded.source, savedEncoding: encoding, lineEnding: decoded.lineEnding } : {}) }
        publishSession({ ...current, markdown: next, dirty: Boolean(current.model?.dirty) || sourceDirty(next) })
        return true
      })
    } catch (cause) { showError(cause); return false }
  }, [askConfirmation, publishSession, runDocumentOperation, showError, writeSourceChange])
  const sourceHistory = useCallback((direction: 'undo' | 'redo') => {
    const session = liveSessionRef.current, history = markdownHistories.current.get(session.id)
    if (!session.markdown || !history || markdownComposing || windowClosingRef.current || documentLifecycleLocksRef.current.has(session.id)) return
    const next = stepMarkdownHistory(history, direction)
    if (!next) return
    markdownHistories.current.set(session.id, next)
    changeMarkdown(next.current.source, session.markdown.options)
    setMarkdownSelection(current => ({ ...next.current.selection, token: (current?.token || 0) + 1 }))
  }, [changeMarkdown, markdownComposing])
  const refreshMarkdown = useCallback(async (documentId: number, force = false) => {
    const session = sessionsRef.current.get(documentId), md = session?.markdown
    if (!md || !session?.model || markdownRenderRequestsRef.current.has(documentId)) return
    if (md.pdfModified && (!force || !await askConfirmation(ui('md.replace'), { confirmLabel: ui('md.refresh') }))) return
    const key = markdownRenderKey(md)
    if (!force && key === md.renderedKey) return
    markdownRenderRequestsRef.current.add(documentId)
    try {
      await runDocumentOperation(documentId, async () => {
        const current = sessionsRef.current.get(documentId)
        if (!current?.markdown || !force && current.markdown.pdfModified || markdownRenderKey(current.markdown) !== key) return
        if (documentId === activeDocumentIdRef.current) { setMarkdownRendering(true); setMarkdownError(undefined) }
        const bytes = await window.desktop.renderMarkdown({ html: markdownHtml(md.source, md.path), sourcePath: md.path, options: md.options, unsaved: md.unsaved })
        const latest = sessionsRef.current.get(documentId)
        if (!latest?.markdown || markdownRenderKey(latest.markdown) !== key) return
        const model = await PdfDocumentModel.load(bytes, undefined, latest.documentName.replace(/\.(md|txt)$/i, '.pdf'))
        const ready = sessionsRef.current.get(documentId)
        if (!ready?.markdown || markdownRenderKey(ready.markdown) !== key || !force && ready.markdown.pdfModified) return
        const next = { ...ready, model, markdown: { ...ready.markdown, renderedKey: key, pdfModified: false }, selectedAnnotation: undefined, selection: undefined }
        sessionsRef.current.set(documentId, next)
        if (documentId === activeDocumentIdRef.current) { liveSessionRef.current = next; modelRef.current = model; setSelection(undefined); setSelectedAnnotation(undefined); setSelectedAnnotationIds([]); setImageDraft(undefined) }
        syncModel('准备就绪', true, model, documentId, false)
      })
    } catch { if (documentId === activeDocumentIdRef.current) setMarkdownError('md.error') }
    finally { markdownRenderRequestsRef.current.delete(documentId); if (documentId === activeDocumentIdRef.current) setMarkdownRendering(false) }
  }, [askConfirmation, runDocumentOperation, syncModel])
  useEffect(() => {
    if (!markdown || markdown.pdfModified || markdownComposing || markdownRendering || markdownError || markdownRenderKey(markdown) === markdown.renderedKey) return
    const timer = window.setTimeout(() => void refreshMarkdown(activeDocumentId), MARKDOWN_REFRESH_DELAY)
    return () => window.clearTimeout(timer)
  }, [activeDocumentId, markdown?.source, markdown?.path, markdown?.options, markdown?.renderedKey, markdown?.pdfModified, markdownComposing, markdownRendering, markdownError, refreshMarkdown])
  const forceEditableCopy = useCallback(async () => {
    const session = liveSessionRef.current
    if (!session.encrypted || !session.data?.length || securityConversionBusy) return
    if (!await askConfirmation(ui('ui.forceEditableCopyMessage'), { title: ui('ui.forceEditableCopyTitle'), confirmLabel: ui('ui.forceEditableCopy') })) return
    const documentId = session.id
    setSecurityConversionBusy(true); setStatus(ui('ui.creatingEditableCopy'))
    try {
      await runDocumentOperation(documentId, async () => {
        const dpi = 144
        const pages = await exportPdfPages(session.data!, 'png', dpi, (completed, total) => {
          if (activeDocumentIdRef.current === documentId) setStatus(`${ui('ui.creatingEditableCopy')} ${completed}/${total}`)
        }, undefined, session.password)
        const model = await PdfDocumentModel.fromRasterPages(pages.map((page) => page.data), dpi, editableCopyName(session.documentName))
        const latest = sessionsRef.current.get(documentId)
        if (!latest) return
        const next: DocumentSession = {
          ...latest, model, data: model.bytes, filePath: undefined, encrypted: false, security: undefined, password: undefined,
          module: 'edit', tool: 'none', pageCount: model.pageCount, currentPage: Math.min(latest.currentPage, model.pageCount - 1),
          annotations: [], textObjects: [], imageObjects: [], bookmarks: [], dirty: true, canUndo: false, canRedo: false,
          documentName: model.fileName, status: ui('ui.editableCopyReady')
        }
        sessionsRef.current.set(documentId, next)
        const current = tabsSnapshotRef.current
        const snapshot = { ...current, documents: current.documents.map((item) => item.id === documentId ? sessionSummary(next) : item) }
        tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot)
        if (activeDocumentIdRef.current === documentId) activateSession(next)
      })
    } catch (error) { showError(error) }
    finally { setSecurityConversionBusy(false) }
  }, [activateSession, askConfirmation, runDocumentOperation, securityConversionBusy, showError])
  const restoreDetachedDocument = useCallback(async (handoff: DetachedPdfDocument) => {
    const id = activeDocumentIdRef.current
    const rangeSource = await reopenPdfRange(handoff)
    const model = handoff.encrypted || !handoff.data?.length ? undefined : await PdfDocumentModel.load(handoff.data, handoff.markdown ? handoff.pdfPath : handoff.filePath, handoff.markdown ? handoff.fileName.replace(/\.(md|txt)$/i, '.pdf') : handoff.fileName)
    if ((handoff.markdown ? handoff.pdfDirty : handoff.dirty) && model) model.markUnsaved()
    const pageCountFromModel = model?.pageCount || handoff.pageCount
    const currentPage = Math.min(Math.max(0, handoff.currentPage), Math.max(0, pageCountFromModel - 1))
    const readingPosition = { ...handoff.readingPosition, page: Math.min(Math.max(0, handoff.readingPosition.page), Math.max(0, pageCountFromModel - 1)) }
    const session: DocumentSession = {
      ...emptySession(id), markdown: handoff.markdown, model, data: model?.bytes || handoff.data, rangeSource, filePath: handoff.markdown?.path || model?.filePath || handoff.filePath,
      encrypted: handoff.encrypted, security: handoff.security, password: handoff.password, dirty: Boolean(handoff.dirty), canUndo: false, canRedo: false,
      module: handoff.encrypted ? 'view' : handoff.module, viewMode: handoff.viewMode, zoom: handoff.zoom, fitWidthRequest: 0, fitPageRequest: 0,
      pageCount: pageCountFromModel, currentPage, readingPosition, documentName: handoff.markdown ? handoff.fileName : model?.fileName || handoff.fileName,
      annotations: model?.annotations() || [], textObjects: viewerTextObjects(model), imageObjects: model?.images() || [], bookmarks: model?.bookmarks() || [], status: '已在独立窗口中打开文档'
    }
    sessionsRef.current.set(id, session)
    const snapshot = { currentId: id, documents: [sessionSummary(session)] }
    tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot); if (session.bookmarks.length) { setBookmarkPanelCollapsed(false); bookmarkAutoCollapsedRef.current = false }; activateSession(session)
  }, [activateSession])
  const addTransferredDocument = useCallback(async (handoff: DetachedPdfDocument) => {
    sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
    const rangeSource = await reopenPdfRange(handoff)
    const model = handoff.encrypted || !handoff.data?.length ? undefined : await PdfDocumentModel.load(handoff.data, handoff.markdown ? handoff.pdfPath : handoff.filePath, handoff.markdown ? handoff.fileName.replace(/\.(md|txt)$/i, '.pdf') : handoff.fileName)
    if ((handoff.markdown ? handoff.pdfDirty : handoff.dirty) && model) model.markUnsaved()
    const pageCountFromModel = model?.pageCount || handoff.pageCount
    const currentPage = Math.min(Math.max(0, handoff.currentPage), Math.max(0, pageCountFromModel - 1))
    const readingPosition = { ...handoff.readingPosition, page: Math.min(Math.max(0, handoff.readingPosition.page), Math.max(0, pageCountFromModel - 1)) }
    const current = tabsSnapshotRef.current
    const replaceBlank = !sessionSummary(liveSessionRef.current).hasDocument && current.documents.length === 1
    const id = replaceBlank ? activeDocumentIdRef.current : nextDocumentId.current++
    const session: DocumentSession = {
      ...emptySession(id), markdown: handoff.markdown, model, data: model?.bytes || handoff.data, rangeSource, filePath: handoff.markdown?.path || model?.filePath || handoff.filePath,
      encrypted: handoff.encrypted, security: handoff.security, password: handoff.password, dirty: Boolean(handoff.dirty), canUndo: false, canRedo: false,
      module: handoff.encrypted ? 'view' : handoff.module, viewMode: handoff.viewMode, zoom: handoff.zoom, fitWidthRequest: 0, fitPageRequest: 0,
      pageCount: pageCountFromModel, currentPage, readingPosition, documentName: handoff.markdown ? handoff.fileName : model?.fileName || handoff.fileName,
      annotations: model?.annotations() || [], textObjects: viewerTextObjects(model), imageObjects: model?.images() || [], bookmarks: model?.bookmarks() || [], status: '已移回文档标签页'
    }
    sessionsRef.current.set(id, session)
    const documents = replaceBlank ? current.documents.map((item) => item.id === id ? sessionSummary(session) : item) : [...current.documents, sessionSummary(session)]
    const snapshot = { currentId: id, documents }
    tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot); if (session.bookmarks.length) { setBookmarkPanelCollapsed(false); bookmarkAutoCollapsedRef.current = false }; activateSession(session)
  }, [activateSession])
  const beginDocumentTransfer = useCallback((id: number, transferId: string) => {
    if (pendingDocumentOperationsRef.current.has(id)) return false
    sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
    const session = sessionsRef.current.get(id)
    if (!session || session.largeEdit || session.largeOriginal) return false
    outboundDocumentTransfers.current.set(transferId, id)
    void window.desktop.beginDocumentTransfer(transferId, { ...detachedDocument(session), password: session.rangeSource ? rangePasswords.current.get(session.rangeSource.id) || session.password : session.password }).catch((error) => {
      outboundDocumentTransfers.current.delete(transferId)
      showError(error)
    })
    return true
  }, [showError])
  const receiveDocumentTransfer = useCallback(async (transferId: string) => {
    try {
      const handoff = await window.desktop.claimDocumentTransfer(transferId)
      if (!handoff) return
      await addTransferredDocument(handoff)
      await window.desktop.completeDocumentTransfer(transferId)
    } catch (error) { showError(error) }
  }, [addTransferredDocument, showError])
  const finishDocumentTransfer = useCallback((transferId: string) => {
    const id = outboundDocumentTransfers.current.get(transferId)
    outboundDocumentTransfers.current.delete(transferId)
    if (id === undefined) return
    sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
    const session = sessionsRef.current.get(id)
    if (!session) {
      if (!tabsSnapshotRef.current.documents.some((document) => document.hasDocument)) window.setTimeout(() => window.desktop.windowClose(), 0)
      return
    }
    const current = tabsSnapshotRef.current
    const removedIndex = current.documents.findIndex((item) => item.id === id)
    const remaining = current.documents.filter((item) => item.id !== id)
    sessionsRef.current.delete(id); markdownHistories.current.delete(id); releaseRangeSource(session.rangeSource); releaseRangeSource(session.largeOriginal)
    if (!remaining.length) { window.desktop.windowClose(); return }
    if (id !== activeDocumentIdRef.current) {
      const snapshot = { ...current, documents: remaining }
      tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot)
      return
    }
    const nextSummary = remaining[Math.min(Math.max(0, removedIndex), remaining.length - 1)]
    const next = sessionsRef.current.get(nextSummary.id)
    if (!next) return
    const snapshot = { currentId: next.id, documents: remaining }
    tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot); activateSession(next)
  }, [activateSession, releaseRangeSource])
  const openPath = useCallback(async (path: string) => {
    try { await addOpened(await window.desktop.readPdf(path)) } catch (error) { showError(error) }
  }, [addOpened, showError])
  const createTextDocument = async (type: 'md' | 'txt') => {
    if (creatingDocument || windowClosingRef.current) return
    setCreatingDocument(true)
    try {
      const name = `${ui('text.untitled')}-${nextUntitled.current++}.${type}`
      if (await addOpened({ path: name, name, markdown: '', data: new Uint8Array(), credentialKey: '' }, true)) setMarkdownSelection({ start: 0, end: 0, token: Date.now() })
    } catch (error) { showError(error) }
    finally { setCreatingDocument(false) }
  }
  const restoreArchive = useCallback(async (paths: string[]) => {
    const failed: string[] = []
    for (const path of paths) {
      if (windowClosingRef.current) { failed.push(path); continue }
      const key = documentPathKey(path, window.desktop.platform)
      if ([...sessionsRef.current.values()].some(session => session.filePath && documentPathKey(session.filePath, window.desktop.platform) === key)) continue
      try { if (!await addOpened(await window.desktop.readPdf(path))) failed.push(path) }
      catch { failed.push(path) }
    }
    return failed
  }, [addOpened])
  const openCurrentFolder = useCallback(async () => {
    const path = liveSessionRef.current.markdown?.path || modelRef.current?.filePath || liveSessionRef.current.filePath
    if (!path) return
    try { await window.desktop.openPdfFolder(path) } catch (error) { showError(error) }
  }, [showError])
  const chooseOpen = useCallback(async () => {
    try { const opened = await window.desktop.openPdf(); if (opened) await addOpened(opened) } catch (error) { showError(error) }
  }, [addOpened, showError])
  const switchDocument = useCallback(async (id: number) => {
    if (id === activeDocumentIdRef.current) return
    if (!await commitFocusedFormField()) return
    await waitForDocumentOperations()
    sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
    const session = sessionsRef.current.get(id)
    if (!session) return
    setDocumentTabs((current) => { const snapshot = { ...current, currentId: id }; tabsSnapshotRef.current = snapshot; return snapshot })
    activateSession(session)
  }, [activateSession, waitForDocumentOperations])
  const isSavedBackgroundTab = useCallback((id: number) => {
    if (id === activeDocumentIdRef.current || ocrDocuments.includes(id) ||
      pendingImageDocumentsRef.current.has(id) || formDraftsRef.current.get(id)?.size) return false
    const session = sessionsRef.current.get(id)
    return Boolean(session?.filePath && !isTemporaryDocumentPath(session.filePath) &&
      !session.dirty && !session.model?.dirty && !session.stagedPages && !session.largeOriginal &&
      (!session.markdown || !session.markdown.unsaved && !sourceDirty(session.markdown)))
  }, [ocrDocuments])
  const closeDocument = useCallback(async (id: number, savedBackgroundOnly = false) => {
    if (savedBackgroundOnly) {
      if (!isSavedBackgroundTab(id) || pendingDocumentOperationsRef.current.has(id)) return
    } else if (!await commitFocusedFormField()) return
    if (windowClosingRef.current || documentLifecycleLocksRef.current.has(id)) return
    documentLifecycleLocksRef.current.add(id)
    try {
      await waitForDocumentOperations(id)
      sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
      let session = sessionsRef.current.get(id)
      if (!session || savedBackgroundOnly && !isSavedBackgroundTab(id)) return
      if (session.dirty) {
        const decision = await askUnsavedClose(t('close.document', { name: session.documentName }))
        if (decision === 'cancel') return
        if (decision === 'save') {
          do {
            if (!await saveSession(session, false, true, true)) return
            await waitForDocumentOperations(id)
            session = sessionsRef.current.get(id)
            if (!session) return
          } while (session.dirty)
        } else await waitForDocumentOperations(id)
      }
      const current = tabsSnapshotRef.current
      const closedIndex = current.documents.findIndex((item) => item.id === id)
      const remaining = current.documents.filter((item) => item.id !== id)
      sessionsRef.current.delete(id); markdownHistories.current.delete(id); formDraftsRef.current.delete(id); releaseRangeSource(session.rangeSource); releaseRangeSource(session.largeOriginal)
      if (id !== activeDocumentIdRef.current) {
        const snapshot = { ...current, documents: remaining }; tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot); return
      }
      let next: DocumentSession
      if (remaining.length) {
        const nextSummary = remaining[Math.min(Math.max(0, closedIndex), remaining.length - 1)]
        next = sessionsRef.current.get(nextSummary.id)!
      } else {
        next = emptySession(nextDocumentId.current++)
        sessionsRef.current.set(next.id, next); remaining.push(sessionSummary(next))
      }
      const snapshot = { currentId: next.id, documents: remaining }; tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot); activateSession(next)
    } finally { documentLifecycleLocksRef.current.delete(id) }
  }, [activateSession, askUnsavedClose, isSavedBackgroundTab, releaseRangeSource, saveSession, waitForDocumentOperations])
  const savedBackgroundTabs = documentTabs.documents.filter(({ id }) => !documentLifecycleLocksRef.current.has(id) &&
    !pendingDocumentOperationsRef.current.has(id) && isSavedBackgroundTab(id))
  const closeSavedBackgroundTabs = async () => {
    let count = 0
    for (const { id } of savedBackgroundTabs) {
      if (!sessionsRef.current.has(id)) continue
      await closeDocument(id, true)
      if (!sessionsRef.current.has(id)) count += 1
    }
    return count
  }
  const requestRangePassword = useCallback(async (source: PdfRangeSource, reason: PdfPasswordFailure) => {
    const session = liveSessionRef.current
    if (session.rangeSource?.id !== source.id) return undefined
    const cached = rangePasswords.current.get(source.id)
    if (cached !== undefined && reason === 'required') return cached
    rangePasswords.current.delete(source.id)
    const response = await askPdfPassword({ fileName: session.documentName, reason, allowRemember: false })
    if (liveSessionRef.current.rangeSource?.id !== source.id) return undefined
    if (!response) { void closeDocument(session.id); return undefined }
    rangePasswords.current.set(source.id, response.password)
    return response.password
  }, [askPdfPassword, closeDocument])
  const reorderDocuments = useCallback((sourceId: number, targetId: number) => {
    setDocumentTabs((current) => {
      const snapshot = reorderDocumentTabs(current, sourceId, targetId)
      tabsSnapshotRef.current = snapshot
      return snapshot
    })
  }, [])
  const detachDocument = useCallback(async (id: number, position: { x: number; y: number }) => {
    if (!await commitFocusedFormField()) return
    if (windowClosingRef.current || documentLifecycleLocksRef.current.has(id)) return
    documentLifecycleLocksRef.current.add(id)
    try {
      await waitForDocumentOperations(id)
      sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
      const session = sessionsRef.current.get(id)
      if (!session || session.largeEdit || session.largeOriginal) return
      await window.desktop.detachDocument({ ...detachedDocument(session), password: session.rangeSource ? rangePasswords.current.get(session.rangeSource.id) || session.password : session.password }, position)
      const current = tabsSnapshotRef.current
      const closedIndex = current.documents.findIndex((item) => item.id === id)
      const remaining = current.documents.filter((item) => item.id !== id)
      sessionsRef.current.delete(id); markdownHistories.current.delete(id); formDraftsRef.current.delete(id); releaseRangeSource(session.rangeSource)
      if (id !== activeDocumentIdRef.current) {
        const snapshot = { ...current, documents: remaining }
        tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot)
        return
      }
      let next: DocumentSession
      if (remaining.length) {
        const nextSummary = remaining[Math.min(Math.max(0, closedIndex), remaining.length - 1)]
        next = sessionsRef.current.get(nextSummary.id)!
      } else {
        next = emptySession(nextDocumentId.current++)
        sessionsRef.current.set(next.id, next); remaining.push(sessionSummary(next))
      }
      const snapshot = { currentId: next.id, documents: remaining }
      tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot); activateSession(next)
    } catch (error) { showError(error) }
    finally { documentLifecycleLocksRef.current.delete(id) }
  }, [activateSession, releaseRangeSource, showError, waitForDocumentOperations])

  useEffect(() => {
    let active = true, changed = false
    const off = window.desktop.onWindowFullScreen((value) => { changed = true; setFullScreen(value) })
    window.desktop.windowIsFullScreen().then((value) => { if (active && !changed) setFullScreen(value) }).catch(() => undefined)
    return () => { active = false; off() }
  }, [])

  useEffect(() => {
    window.desktop.windowIsMaximized().then(setMaximized)
    const offMaximize = window.desktop.onWindowMaximized(setMaximized)
    const offRequestClose = window.desktop.onWindowRequestClose(closeCurrentWindow)
    const offOpen = window.desktop.onOpenPdf((path) => void openPath(path))
    const offTransferComplete = window.desktop.onDocumentTransferComplete(finishDocumentTransfer)
    window.desktop.initialDetachedDocument().then(async (handoff) => {
      if (handoff) await restoreDetachedDocument(handoff)
      const paths = await window.desktop.initialPdfs()
      for (const path of paths) await openPath(path)
      setWindowDocumentReady(true)
    }).catch((error) => { showError(error); setWindowDocumentReady(true) })
    return () => { offMaximize(); offRequestClose(); offOpen(); offTransferComplete() }
  }, [closeCurrentWindow, finishDocumentTransfer, openPath, restoreDetachedDocument, showError])
  useEffect(() => { window.desktop.recentPdfs().then(setRecentFiles).catch(() => undefined) }, [])
  useEffect(() => {
    const clearDragOverlay = () => { setDraggingFile(false); setDraggingDocumentTransfer(false) }
    window.addEventListener('dragend', clearDragOverlay)
    window.addEventListener('drop', clearDragOverlay)
    window.addEventListener('blur', clearDragOverlay)
    return () => { window.removeEventListener('dragend', clearDragOverlay); window.removeEventListener('drop', clearDragOverlay); window.removeEventListener('blur', clearDragOverlay) }
  }, [])
  useEffect(() => {
    let active = true
    window.desktop.checkForUpdates().then((result) => {
      if (active && result.status === 'available' && result.latestVersion && result.releaseUrl) setAvailableUpdate(result as AvailableUpdate)
    }).catch(() => undefined)
    return () => { active = false }
  }, [])
  useEffect(() => { const handler = (event: BeforeUnloadEvent) => { if (allowWindowCloseRef.current) return; sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current); if ([...sessionsRef.current.values()].some((session) => session.dirty)) { event.preventDefault(); event.returnValue = '' } }; window.addEventListener('beforeunload', handler); return () => window.removeEventListener('beforeunload', handler) }, [])
  useEffect(() => {
    const captures = new Map<number, Set<Element>>()
    const rememberCapture = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return
      const elements = captures.get(event.pointerId) || new Set<Element>()
      elements.add(event.target)
      captures.set(event.pointerId, elements)
    }
    const forgetCapture = (event: PointerEvent) => {
      if (!(event.target instanceof Element)) return
      const elements = captures.get(event.pointerId)
      elements?.delete(event.target)
      if (!elements?.size) captures.delete(event.pointerId)
    }
    const release = (pointerId?: number) => {
      const ids = pointerId === undefined ? [...captures.keys()] : [pointerId]
      for (const id of ids) {
        for (const element of captures.get(id) || []) {
          if (!element.hasPointerCapture(id)) continue
          try { element.releasePointerCapture(id) } catch { /* The element may unmount during a dialog transition. */ }
        }
        captures.delete(id)
      }
    }
    const releaseAfterDispatch = (event: PointerEvent) => queueMicrotask(() => release(event.pointerId))
    const releaseOnBlur = () => release()
    window.addEventListener('gotpointercapture', rememberCapture, true)
    window.addEventListener('lostpointercapture', forgetCapture, true)
    window.addEventListener('pointerup', releaseAfterDispatch, true)
    window.addEventListener('pointercancel', releaseAfterDispatch, true)
    window.addEventListener('blur', releaseOnBlur)
    return () => {
      window.removeEventListener('gotpointercapture', rememberCapture, true)
      window.removeEventListener('lostpointercapture', forgetCapture, true)
      window.removeEventListener('pointerup', releaseAfterDispatch, true)
      window.removeEventListener('pointercancel', releaseAfterDispatch, true)
      window.removeEventListener('blur', releaseOnBlur)
      release()
    }
  }, [])
  useEffect(() => () => {
    if (annotationFocusTimer.current !== undefined) window.clearTimeout(annotationFocusTimer.current)
    readingPositionTimersRef.current.forEach((timer) => window.clearTimeout(timer))
  }, [])
  useEffect(() => {
    if (!windowDocumentReady) return
    sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
    const documentCount = tabsSnapshotRef.current.documents.filter((document) => document.hasDocument).length
    const anyDirty = [...sessionsRef.current.values()].some((session) => session.dirty)
    window.desktop.updateWindowDocument({ fileName: documentName, dirty: anyDirty, hasDocument, encrypted, documentCount })
  }, [dirty, documentName, documentTabs, encrypted, hasDocument, windowDocumentReady])
  const handleReadingPositionChange = useCallback((position: ReadingPosition) => {
    const id = activeDocumentIdRef.current
    const normalized = { page: liveSessionRef.current.largeEdit?.page ?? position.page, zoom: position.zoom, offset: position.offset || 0 }
    const last = readingPositionRef.current
    if (last.page === normalized.page && last.zoom === normalized.zoom && last.offset === normalized.offset) return
    const observedAt = Date.now()
    readingObservedAtRef.current = observedAt
    readingPositionRef.current = normalized
    setActiveBookmarkId((current) => {
      const next = clickedBookmarkRef.current?.documentId === id ? clickedBookmarkRef.current.id : activeBookmarkIdForPosition(liveSessionRef.current.bookmarks, normalized.page, normalized.offset)
      return current === next ? current : next
    })
    const session = sessionsRef.current.get(id)
    if (session) session.readingPosition = normalized
    const path = liveSessionRef.current.markdown?.path || modelRef.current?.filePath || liveSessionRef.current.filePath
    if (!path) return
    const previous = readingPositionTimersRef.current.get(id)
    if (previous !== undefined) window.clearTimeout(previous)
    const timer = window.setTimeout(() => {
      readingPositionTimersRef.current.delete(id)
      void window.desktop.setReadingPosition(path, normalized, observedAt).catch(() => undefined)
    }, 250)
    readingPositionTimersRef.current.set(id, timer)
  }, [])
  useEffect(() => {
    const target = clickedBookmarkRef.current
    if (target && (target.documentId !== activeDocumentId || target.page !== currentPage)) clickedBookmarkRef.current = undefined
    setActiveBookmarkId(clickedBookmarkRef.current?.id ?? activeBookmarkIdForPosition(bookmarks, currentPage, readingPositionRef.current.page === currentPage ? readingPositionRef.current.offset : 0))
  }, [activeDocumentId, bookmarks, currentPage])
  const activatePageFit = useCallback((pageFit: Exclude<PageFitPreference, 'none'>) => {
    if (!hasDocument) return
    const request = nextFitRequest.current++
    const session = { ...liveSessionRef.current, fitWidthRequest: pageFit === 'width' ? request : 0, fitPageRequest: pageFit === 'page' ? request : 0 }
    liveSessionRef.current = session; sessionsRef.current.set(session.id, session)
    if (pageFit === 'width') { setFitWidthRequest(request); setFitPageRequest(0) }
    else { setFitPageRequest(request); setFitWidthRequest(0) }
    setPreferences((value) => {
      if (value.pageFit === pageFit) return value
      const next = { ...value, pageFit }
      savePreferences(next)
      return next
    })
  }, [hasDocument])
  const openPageNumbers = useCallback(() => {
    const existing = modelRef.current?.pageNumbers() || []
    setDialog({ type: 'page_numbers', initial: existing[0]?.settings, existingCount: existing.length })
  }, [])
  useEffect(() => {
    const persist = () => {
      const path = liveSessionRef.current.markdown?.path || modelRef.current?.filePath || liveSessionRef.current.filePath
      if (path && (rangeSource || data?.length)) window.desktop.flushReadingPosition(path, readingPositionRef.current, readingObservedAtRef.current)
    }
    window.addEventListener('beforeunload', persist)
    return () => window.removeEventListener('beforeunload', persist)
  }, [data, rangeSource])
  useEffect(() => {
    setDocumentTabs((current) => {
      const documents = current.documents.map((item) => item.id === activeDocumentId ? sessionSummary(liveSessionRef.current) : item)
      const snapshot = { currentId: activeDocumentId, documents }; tabsSnapshotRef.current = snapshot; return snapshot
    })
  }, [activeDocumentId, data, rangeSource, dirty, documentName, encrypted])

  const askAnnotation = (value: AnnotationDialogState, request?: AutomaticAnnotationContextRequest): Promise<AnnotationDialogResult | null> => new Promise((resolve) => {
    const pending = annotationResolve.current
    annotationResolve.current = undefined; pending?.(null)
    const initial = { ...value, sourceLoading: Boolean(request) }
    annotationResolve.current = resolve; setDialog({ type: 'annotation', value: initial })
    if (request) {
      const documentId = activeDocumentIdRef.current, model = modelRef.current
      const update = (source: AnnotationDialogState['source']) => setDialog(current => activeDocumentIdRef.current === documentId && modelRef.current === model && current?.type === 'annotation' && current.value === initial
        ? { type: 'annotation', value: { ...initial, source, sourceLoading: false } } : current)
      void (viewerRef.current?.annotationSourceContext(request) || Promise.resolve([])).then(update, () => update([]))
    }
  })
  const askText = (initial?: TextDialogValue): Promise<TextDialogValue | null> => new Promise((resolve) => { textResolve.current = resolve; setDialog({ type: 'text', initial, edit: Boolean(initial) }) })
  const recognizeDocument = useCallback(async (options: OcrOptions, signal: AbortSignal, progress: (value: OcrProgress) => void) => {
    const model = modelRef.current, documentId = activeDocumentIdRef.current
    if (!model || liveSessionRef.current.encrypted) throw new Error('ocr.invalidRequest')
    await ensureFeatureResources({kind:'ocr',language:options.language},signal)
    return runDocumentOperation(documentId, async () => {
      signal.throwIfAborted()
      const source = await model.ocrSource(options.pages)
      const layers = await recognizePdf(source, options, signal, progress)
      signal.throwIfAborted()
      await model.applyOcrLayers(layers, signal)
      syncModel(layers.length ? t('ocr.done', { count: layers.length }) : ui('ocr.empty'), layers.length > 0, model, documentId)
      return layers.length
    })
  }, [runDocumentOperation, syncModel])
  const mutate = useCallback(async (operation: (model: PdfDocumentModel) => Promise<unknown>, message: string, refreshDocument = true, onFailure = showError) => {
    const model = modelRef.current, documentId = activeDocumentIdRef.current; if (!model) return false
    try { return await runDocumentOperation(documentId, async () => { if (sessionsRef.current.get(documentId)?.model !== model) return false; await operation(model); syncModel(message, refreshDocument, model, documentId); return true }) } catch (error) { onFailure(error); return false }
  }, [runDocumentOperation, showError, syncModel])
  const chooseMergeFiles = useCallback(async (creating: boolean) => {
    const documentId = activeDocumentIdRef.current
    try {
      const files = await window.desktop.choosePdfImports()
      if (!files?.length || activeDocumentIdRef.current !== documentId) return
      setDialog({ type: 'merge_files', files, pageCount: creating ? 0 : modelRef.current?.pageCount || 0, creating })
    } catch (error) { showError(error) }
  }, [showError])
  const mergeFiles = useCallback(async () => {
    if (modelRef.current) setDialog({ type: 'merge_destination' })
    else await chooseMergeFiles(true)
  }, [chooseMergeFiles])
  const confirmMergeFiles = useCallback(async (files: PdfImportFile[], insertion?: MergeInsertion, createNew = !modelRef.current) => {
    try {
      if (!await commitFocusedFormField()) return
      const documentId = activeDocumentIdRef.current
      if (createNew) {
        const model = await PdfDocumentModel.create(ui("ui.mergedDocumentPdf"))
        await model.importFiles(files, 0)
        if (activeDocumentIdRef.current !== documentId) return
        sessionsRef.current.set(documentId, liveSessionRef.current)
        const current = tabsSnapshotRef.current
        const replaceBlank = !sessionSummary(liveSessionRef.current).hasDocument && current.documents.length === 1
        const id = replaceBlank ? documentId : nextDocumentId.current++
        const session: DocumentSession = { ...emptySession(id), model, data: model.bytes, documentName: model.fileName, pageCount: model.pageCount, dirty: model.dirty, canUndo: model.canUndo, canRedo: model.canRedo, annotations: model.annotations(), textObjects: viewerTextObjects(model), imageObjects: model.images(), bookmarks: model.bookmarks(), module: 'edit', fitWidthRequest: nextFitRequest.current++, status: ui('ui.mergedDocumentPdf') }
        const snapshot = { currentId: id, documents: replaceBlank ? [sessionSummary(session)] : [...current.documents, sessionSummary(session)] }
        tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot); activateSession(session)
        return
      }
      const model = modelRef.current
      if (!model) return
      const insertionIndex = !insertion || insertion.position === 'start' ? 0 : insertion.position === 'end' ? model.pageCount : insertion.position === 'before' ? (insertion.page || 1) - 1 : insertion.page || model.pageCount
      await runDocumentOperation(documentId, async () => {
        await model.importFiles(files, insertionIndex)
        syncModel(`已合并 ${files.length} 个文件`, true, model, documentId)
      })
    } catch (error) { showError(error) }
  }, [activateSession, runDocumentOperation, showError, syncModel])
  const convertDroppedFile = useCallback(async (path: string) => {
    try {
      const file = await window.desktop.importPdfFile(path)
      await confirmMergeFiles([file])
    } catch (error) { showError(error) }
  }, [confirmMergeFiles, showError])
  const previewRecognizedBookmarks = useCallback(async (options: BookmarkRecognitionOptions): Promise<RecognizedBookmark[]> => viewerRef.current?.recognizeBookmarks(options) || [], [])
  const writeLargeBookmarks = useCallback(async (items: PdfBookmark[]) => {
    if (!viewerDocument) return
    await runRangeTransition(async session => {
      const convert = async (item: PdfBookmark): Promise<LargePdfBookmark> => {
        const { title, pageIndex, url, color, bold, italic, open } = item
        const result: LargePdfBookmark = { title, pageIndex, url, color, bold, italic, open }
        if (pageIndex !== undefined && pageIndex >= 0 && pageIndex < viewerDocument.numPages &&
            (item.position !== undefined || item.horizontalPosition !== undefined)) {
          const page = await viewerDocument.getPage(pageIndex + 1)
          const view = page.getViewport({ scale: 1 })
          const [x, y] = view.convertToPdfPoint((item.horizontalPosition || 0) * view.width, (item.position || 0) * view.height)
          result.left = x
          result.top = y
        }
        if (item.children.length) {
          result.children = []
          for (const child of item.children) result.children.push(await convert(child))
        }
        return result
      }
      const bookmarks: LargePdfBookmark[] = []
      for (const item of items) bookmarks.push(await convert(item))
      await materializeRange(session, 'view', { bookmarks })
      if (activeDocumentIdRef.current !== session.id) return
      setDialog(null); setBookmarkPanelCollapsed(false); bookmarkAutoCollapsedRef.current = false
    })
  }, [materializeRange, runRangeTransition, viewerDocument])
  const writeRecognizedBookmarks = useCallback(async (items: PdfBookmark[], mode: BookmarkWriteMode) => {
    if (liveSessionRef.current.rangeSource) return writeLargeBookmarks(mode === 'append' ? [...liveSessionRef.current.bookmarks, ...items] : items)
    const written = await mutate((model) => mode === 'append' ? model.appendBookmarks(items) : model.replaceBookmarks(items), mode === 'append' ? '已识别并追加书签；可双击书签修改文字' : '已识别并写入书签；可双击书签修改文字', false)
    if (!written) return
    setDialog(null); setBookmarkPanelCollapsed(false); bookmarkAutoCollapsedRef.current = false
  }, [mutate, writeLargeBookmarks])
  const deleteAllBookmarks = useCallback(async () => {
    if (liveSessionRef.current.rangeSource) return writeLargeBookmarks([])
    const deleted = await mutate((model) => model.deleteAllBookmarks(), '已删除所有书签，可按 Ctrl/⌘Z 撤销', false)
    if (!deleted) return
    setDialog(null); setBookmarkPanelCollapsed(false); bookmarkAutoCollapsedRef.current = false
  }, [mutate, writeLargeBookmarks])
  const renameBookmark = useCallback(async (id: string, title: string) => {
    if (liveSessionRef.current.rangeSource) {
      const rename = (items: PdfBookmark[]): PdfBookmark[] => items.map(item => ({ ...item, title: item.id === id ? title : item.title, children: rename(item.children) }))
      return writeLargeBookmarks(rename(liveSessionRef.current.bookmarks))
    }
    await mutate((model) => model.renameBookmark(id, title), '书签文字已更新', false)
  }, [mutate, writeLargeBookmarks])
  const deleteBookmark = useCallback(async (id: string) => {
    if (liveSessionRef.current.rangeSource) {
      const remove = (items: PdfBookmark[]): PdfBookmark[] => items.filter(item => item.id !== id).map(item => ({ ...item, children: remove(item.children) }))
      return writeLargeBookmarks(remove(liveSessionRef.current.bookmarks))
    }
    await mutate((model) => model.deleteBookmark(id), '已删除书签，可按 Ctrl/⌘Z 撤销', false)
  }, [mutate, writeLargeBookmarks])
  const navigateBookmark = useCallback((bookmark: PdfBookmark) => {
    if (bookmark.url) { void window.desktop.openExternalLink(bookmark.url).catch(() => showError(new Error(ui('pdfLink.openFailed')))); return }
    if (bookmark.pageIndex === undefined) return
    clickedBookmarkRef.current = { id: bookmark.id, documentId: activeDocumentIdRef.current, page: bookmark.pageIndex }
    setActiveBookmarkId(bookmark.id)
    setMarkdownHistoryTarget('pdf'); viewerRef.current?.focusBookmark(bookmark); setStatus(t('bookmark.navigated', { title: bookmark.title, page: bookmark.pageIndex + 1 }))
  }, [showError])
  const receiveReadOnlyBookmarks = useCallback((items: PdfBookmark[]) => {
    const session = sessionsRef.current.get(activeDocumentIdRef.current)
    if (!session || !session.encrypted && !session.rangeSource) return
    session.bookmarks = items
    setBookmarks(items)
    if (items.length) { setBookmarkPanelCollapsed(false); bookmarkAutoCollapsedRef.current = false }
  }, [])
  const stageImagePlacement = useCallback(async (file: ImageImportFile, options: { model: PdfDocumentModel; documentId: number; pageIndex: number; lockAspectRatio: boolean; status: string }) => {
    const { model, documentId, pageIndex, lockAspectRatio, status } = options
    if (modelRef.current !== model || activeDocumentIdRef.current !== documentId) throw new Error(ui("ui.theActiveDocumentChangedOpenTheToolAgain"))
    const preview = await imagePreviewSource(file)
    if (modelRef.current !== model || activeDocumentIdRef.current !== documentId) { URL.revokeObjectURL(preview.source); throw new Error(ui("ui.theActiveDocumentChangedOpenTheToolAgain")) }
    const rect = initialImageRect({ width: preview.width, height: preview.height }, model.getPageSize(pageIndex))
    setTool('none')
    setImageDraft({ pageIndex, name: file.name, data: file.data, format: file.format, source: preview.source, rect, aspectRatio: preview.width / preview.height, lockAspectRatio, rotation: 0 })
    setStatus(status); setMarkdownHistoryTarget('pdf')
    viewerRef.current?.goToPage(pageIndex)
  }, [])
  const beginImagePlacement = useCallback(async () => {
    const model = modelRef.current
    if (!model) return
    const pageIndex = currentPage, documentId = activeDocumentIdRef.current
    try {
      const file = await window.desktop.chooseImage()
      if (file) await stageImagePlacement(file, { model, documentId, pageIndex, lockAspectRatio: true, status: 'ui.imageImportedToTheCurrentPageToggleTheAspectLock' })
    } catch (error) { showError(error) }
  }, [currentPage, showError, stageImagePlacement])
  const addGeneratedImage = useCallback(async (documentId: number, data: Uint8Array, name: string, status: string, lockAspectRatio: boolean) => {
    const model = sessionsRef.current.get(documentId)?.model
    if (!model || documentId !== activeDocumentIdRef.current || modelRef.current !== model) throw new Error(ui("ui.theActiveDocumentChangedOpenTheToolAgain"))
    await stageImagePlacement({ name, format: 'png', data }, { model, documentId, pageIndex: currentPage, lockAspectRatio, status })
  }, [currentPage, stageImagePlacement])
  const exportDrawing = useCallback(async (data: Uint8Array) => {
    const outputs = await window.desktop.exportPages({ format: 'png', pages: [{ data, pageNumber: 1 }], sourceName: `${ui("ui.freeDrawingBoard")}.png` })
    setStatus(outputs?.length ? t('status.exportedFiles', { count: 1, path: outputs[0] }) : 'ui.exportCanceled')
  }, [])
  const confirmImagePlacement = useCallback(async () => {
    const draft = imageDraft, model = modelRef.current, documentId = activeDocumentIdRef.current
    if (!draft || !model || pendingImageDocumentsRef.current.has(documentId)) return
    pendingImageDocumentsRef.current.add(documentId)
    setImagePlacementBusy(true)
    try {
      await runDocumentOperation(documentId, async () => {
        if (draft.id) {
          await model.updateImage(draft.id, draft.rect, draft.rotation, draft.aspectRatio, draft.lockAspectRatio, draft.pageIndex)
          syncModel('ui.imageUpdatedSaveThePdfToKeepTheChange', true, model, documentId)
        } else {
          await model.addImage(draft.pageIndex, draft.data, draft.format, draft.rect, draft.rotation, draft.name, draft.aspectRatio, draft.lockAspectRatio)
          syncModel('ui.imageAddedToTheCurrentPageSaveThePdfTo', true, model, documentId)
        }
        setImageDraft((current) => current?.source === draft.source ? undefined : current)
      })
    } catch (error) { showError(error) } finally { pendingImageDocumentsRef.current.delete(documentId); if (activeDocumentIdRef.current === documentId) setImagePlacementBusy(false) }
  }, [imageDraft, runDocumentOperation, showError, syncModel])
  const beginImageEdit = useCallback(async (image: ImageObjectRecord) => {
    const model = modelRef.current
    if (!model || imageDraft) return
    try {
      const preview = await imagePreviewSource(image)
      if (modelRef.current !== model || !model.images().some((candidate) => candidate.id === image.id)) { URL.revokeObjectURL(preview.source); return }
      setTool('none')
      setImageDraft({ ...image, source: preview.source })
      setMarkdownHistoryTarget('pdf'); setCurrentPage(image.pageIndex)
      viewerRef.current?.goToPage(image.pageIndex)
      setStatus('正在编辑已添加图片；可调整位置、尺寸、旋转和比例锁后确认')
    } catch (error) { showError(error) }
  }, [imageDraft, showError])
  const deleteImagePlacement = useCallback(async () => {
    const draft = imageDraft, model = modelRef.current, documentId = activeDocumentIdRef.current
    if (!draft?.id || !model || pendingImageDocumentsRef.current.has(documentId)) return
    pendingImageDocumentsRef.current.add(documentId)
    setImagePlacementBusy(true)
    try {
      await runDocumentOperation(documentId, async () => {
        await model.deleteImage(draft.id!)
        syncModel('ui.imageDeletedPressCtrlZToUndo', true, model, documentId)
        setImageDraft((current) => current?.source === draft.source ? undefined : current)
      })
    } catch (error) { showError(error) } finally { pendingImageDocumentsRef.current.delete(documentId); if (activeDocumentIdRef.current === documentId) setImagePlacementBusy(false) }
  }, [imageDraft, runDocumentOperation, showError, syncModel])
  const cancelImagePlacement = useCallback(() => {
    if (!imageDraft || pendingImageDocumentsRef.current.has(activeDocumentIdRef.current)) return
    setImageDraft(undefined)
    setStatus('已取消添加图片')
  }, [imageDraft])
  const addSelectionAnnotations = useCallback(async (kind: AnnotationKind, value: TextSelection, content = '', color?: string, fallbackPageIndex = currentPage, marks?: TextMark[], aiGenerated = false) => {
    const segments = value.segments?.length ? value.segments : [{ pageIndex: fallbackPageIndex, text: value.text, rects: value.rects }]
    await mutate(async (model) => {
      const groupId = segments.length > 1 ? `pdfuck-group-${Date.now()}-${crypto.randomUUID()}` : undefined
      await model.addAnnotations(segments.map(segment=>({pageIndex:segment.pageIndex,kind,rects:segment.rects,content,color,groupId,author:preferences.annotationAuthor,marks,aiGenerated,aiRevision:aiGenerated})))
    }, segments.length > 1 ? `已在 ${segments.length} 页添加${translateMessage('zh', KIND_LABEL[kind])}` : `${translateMessage('zh', KIND_LABEL[kind])}已添加`, false)
  }, [currentPage, mutate, preferences.annotationAuthor])

  const requestTranslation = useCallback(async (value: TextSelection, target = translationTarget, context?: string, sourceTarget?: SourceTarget) => {
    const source = sourceTarget ? value.text : normalizeCopiedText(value.text || '')
    if (!source) return
    const token = ++translationToken.current
    const documentId = activeDocumentIdRef.current
    setTranslationTask({ token, documentId, selection: value, source, sourceTarget, context, target, busy: true })
    try {
      const result = await translateText(loadAiSettings(), target, source, (progress) => setTranslationTask((current) => current?.token === token ? { ...current, progress } : current), context)
      setTranslationTask((current) => current?.token === token ? { ...current, busy: false, result } : current)
    } catch (cause) {
      setTranslationTask((current) => current?.token === token ? { ...current, busy: false, error: cause instanceof Error ? cause.message : String(cause) } : current)
    }
  }, [translationTarget])

  const closeTranslation = useCallback(() => {
    translationToken.current += 1
    setTranslationTask((current) => { cancelAiRequest(current?.progress?.requestId); return undefined })
  }, [])
  const openWatermarks = useCallback(() => {
    const existing = modelRef.current?.watermarks() || []
    setDialog({ type: 'watermark', initial: existing[0]?.settings, existingCount: existing.length })
  }, [])

  const addTranslationHighlight = useCallback(async () => {
    const task = translationTask
    if (!task?.result || task.adding) return
    if (task.documentId !== activeDocumentIdRef.current) { setTranslationTask((current) => current ? { ...current, error: 'ui.translationDocumentChanged' } : current); return }
    setTranslationTask({ ...task, adding: true, error: undefined })
    try {
      if (task.sourceTarget) applyTextResult(task.documentId, task.sourceTarget, task.result)
      else await addSelectionAnnotations('highlight', task.selection, task.result, DEFAULT_ANNOTATION_COLOR.highlight, task.selection.segments?.[0]?.pageIndex ?? currentPage, undefined, true)
      setStatus(ui(task.sourceTarget ? 'text.applied' : 'ui.translationAddedAsHighlight')); setTranslationTask(undefined)
    } catch (cause) { setTranslationTask((current) => current?.token === task.token ? { ...current, adding: false, error: cause instanceof Error ? cause.message : String(cause) } : current) }
  }, [addSelectionAnnotations, applyTextResult, currentPage, translationTask])

  const handleCanvasAction = useCallback(async (action: CanvasAction) => {
    const model = modelRef.current; if (!model) return
    const documentId = activeDocumentIdRef.current
    const originIsActive = () => modelRef.current === model && activeDocumentIdRef.current === documentId
    if (action.tool === 'explain_image' && action.rect) {
      try {
        const png = await viewerRef.current!.captureFigure(action.pageIndex, action.rect)
        if (originIsActive()) { setFigureSelection({ documentId, pageIndex: action.pageIndex, rect: action.rect, png }); setTool('none') }
      } catch (cause) { showError(cause) }
    } else if (action.tool === 'crop' && action.rect) {
      setDialog({ type: 'crop_confirm', pageIndex: action.pageIndex, rect: action.rect })
    } else if (action.tool === 'add_text' && action.rect) {
      const value = await askText(); if (!value || !originIsActive()) return
      const image = await styledTextRaster(value.text, action.rect, value)
      if (!originIsActive()) return
      await mutate((modelValue) => modelValue.addText(action.pageIndex, action.rect!, value.text, value.style, image), '文字已添加；可拖动位置，双击重新编辑', false)
    } else if (action.tool === 'edit_text' && action.formFieldDraft) {
      const draft = action.formFieldDraft
      const drafts = formDraftsRef.current.get(documentId) || new Map<string, string>()
      if (draft.value === undefined) drafts.delete(draft.id); else drafts.set(draft.id, draft.value)
      formDraftsRef.current.set(documentId, drafts)
      publishSession({ ...liveSessionRef.current, dirty: model.dirty || drafts.size > 0 || Boolean(liveSessionRef.current.markdown && sourceDirty(liveSessionRef.current.markdown)) })
    } else if (action.tool === 'edit_text' && action.formFieldEdit) {
      try {
        return await runDocumentOperation(documentId, async () => {
          await model.editFormField(action.formFieldEdit!, (bytes, edit) => writeFormField(bytes, edit, window.desktop.renderPageText))
          const drafts = formDraftsRef.current.get(documentId)
          if (drafts?.get(action.formFieldEdit!.id) === action.formFieldEdit!.value) drafts.delete(action.formFieldEdit!.id)
          syncModel(ui('form.updated'), false, model, documentId)
          return true
        })
      } catch (error) { showError(error); return false }
    } else if (action.tool === 'edit_text' && action.pageTextEdit) {
      const edit = action.pageTextEdit
      return mutate((modelValue) => modelValue.editPageText(action.pageIndex, edit.region, edit.text, edit.style, Boolean(edit.preserveSourceAppearance), window.desktop.renderPageText, edit.targetRect), 'ui.pageTextUpdatedClickAnotherTextBlockOnThisPage', true, edit.onFailure)
    } else if (action.tool === 'highlight' && action.selection) {
      const annotation = await askAnnotation({ kind: 'highlight', optional: true }, { kind: 'highlight', anchors: action.selection.segments || [{ pageIndex: action.pageIndex, rects: action.selection.rects }] }); if (annotation === null || !originIsActive()) return
      await addSelectionAnnotations('highlight', action.selection, annotation.content, annotation.color, action.pageIndex, annotation.marks)
    } else if (action.tool === 'replace' && action.selection) {
      const annotation = await askAnnotation({ kind: 'replace' }, { kind: 'replace', anchors: action.selection.segments || [{ pageIndex: action.pageIndex, rects: action.selection.rects }] }); if (annotation === null || !originIsActive()) return
      await addSelectionAnnotations('replace', action.selection, annotation.content, annotation.color, action.pageIndex, annotation.marks)
    } else if (action.tool === 'delete_text' && action.selection) await addSelectionAnnotations('delete', action.selection, '标记删除', undefined, action.pageIndex)
    else if (action.tool === 'underline' && action.selection) await addSelectionAnnotations('underline', action.selection, '', undefined, action.pageIndex)
    else if ((action.tool === 'note' || action.tool === 'insert') && action.point) {
      const kind: AnnotationKind = action.tool
      const annotation = await askAnnotation({ kind }, { kind, anchors: [{ pageIndex: action.pageIndex, rects: [{ ...action.point, width: 1, height: 1 }] }] }); if (annotation === null || !originIsActive()) return
      await mutate((value) => value.addAnnotation(action.pageIndex, kind, [], annotation.content, action.point, annotation.color, undefined, preferences.annotationAuthor, undefined, annotation.marks), kind === 'note' ? '便笺已添加' : '插入文字标记已添加', false)
    }
  }, [addSelectionAnnotations, mutate, preferences.annotationAuthor, publishSession, runDocumentOperation, showError, syncModel])

  const requestAnnotationSuggestion = useCallback((annotation: AnnotationRecord, editor: AnnotationSuggestionEditor) => {
    setAnnotationSuggestionEditor({ ...editor, documentId: activeDocumentIdRef.current })
    const related = annotation.groupId ? annotations.filter((candidate) => candidate.groupId === annotation.groupId) : [annotation]
    setAnnotationSuggestionRequest({
      documentId: activeDocumentIdRef.current,
      token: nextAnnotationSuggestionToken.current++,
      annotationId: annotation.id,
      annotationContent: annotation.content,
      embedded: true,
      pageIndex: annotation.pageIndex,
      kind: annotation.kind,
      anchors: related.map((candidate) => ({ pageIndex: candidate.pageIndex, rects: candidate.rects.map((rect) => ({ ...rect })) }))
    })
  }, [annotations])
  const editAnnotation = useCallback(async (annotation: AnnotationRecord) => {
    if (encrypted) return
    setModule('annotate'); setTool('none')
    const model = modelRef.current, documentId = activeDocumentIdRef.current
    const related = annotation.groupId ? model!.annotations().filter(item => item.groupId === annotation.groupId) : [annotation]
    const value = await askAnnotation({ kind: annotation.kind, annotationId: annotation.id, initial: annotation.content, marks: annotation.marks, initialColor: annotation.color, reply: annotation.reply, optional: true, edit: true }, { kind: annotation.kind, anchors: related.map(item => ({ pageIndex: item.pageIndex, rects: item.rects })) })
    if (value === null || modelRef.current !== model || activeDocumentIdRef.current !== documentId) return
    await mutate((model) => model.updateAnnotationProperties(annotation.id, value.content, value.color, value.reply, value.marks), '批注内容、颜色和回复已更新', false)
  }, [encrypted, mutate])

  const handleSelectionChange = useCallback((pageIndex: number, value?: TextSelection) => {
    setSelection(value ? bindTextSelectionToPage(pageIndex, value) : undefined)
  }, [])
  const addAiAnnotation = useCallback(async (content: string) => {
    const source = selection, model = modelRef.current, documentId = activeDocumentIdRef.current
    if (!source || !model) return
    const segments = source.segments?.length ? source.segments : [{ pageIndex: source.pageIndex, rects: source.rects }]
    await runDocumentOperation(documentId,async()=>{
      const groupId = segments.length > 1 ? `pdfuck-group-${Date.now()}-${crypto.randomUUID()}` : undefined
      await model.addAnnotations(segments.map(segment=>({pageIndex:segment.pageIndex,kind:'highlight',rects:segment.rects,content,groupId,author:preferences.annotationAuthor,aiGenerated:true,aiRevision:true})))
      syncModel('智能润色已添加到批注列表',false,model,documentId)
    })
  }, [runDocumentOperation, syncModel, preferences.annotationAuthor, selection])
  const getLabDocument = useCallback(async (mode: FullReviewSendMode) => {
    const model = modelRef.current
    if (!model) throw new Error('请先打开 PDF 文档。')
    const payload = { name: model.fileName, bytes: model.bytes, text: undefined as string | undefined }
    try { payload.text = await viewerRef.current?.documentText() }
    catch (error) { if (mode === 'text') throw error }
    return payload
  }, [])
  const getAutomaticAnnotationContext = useCallback(async (request: AutomaticAnnotationContextRequest, level: number): Promise<AutomaticAnnotationContextResult> => {
    return viewerRef.current?.automaticAnnotationContext(request, level) || { issue: 'no-text' }
  }, [])
  const getAutomaticAnnotationPages = useCallback(async (pageIndices?: number[]) => {
    const viewer = viewerRef.current
    return viewer ? viewer.autoAnnotationPages(pageIndices) : []
  }, [])
  const addFullReviewAnnotation = useCallback(async (content: string) => {
    const model = modelRef.current, documentId = activeDocumentIdRef.current
    if (!model) throw new Error('请先打开 PDF 文档。')
    await runDocumentOperation(documentId, async () => {
      const size = model.getPageSize(0)
      await model.addAnnotation(0, 'note', [], content, { x: Math.max(24, size.width - 42), y: 42 }, undefined, undefined, preferences.annotationAuthor, undefined, undefined, true)
      syncModel('全文评价已作为第一页便笺添加到批注列表', false, model, documentId)
    })
  }, [preferences.annotationAuthor, runDocumentOperation, syncModel])
  const addAutomaticAnnotations = useCallback(async (documentId: number, annotations: AutomaticAnnotationDraft[]) => {
    if (!annotations.length) return
    const session = documentId === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(documentId)
    const model = session?.model
    if (!session || !model) throw new Error('目标文档已关闭，无法显示写入结果。')
    return runDocumentOperation(documentId, async () => {
      const current = documentId === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(documentId)
      if (!current || current.model !== model) throw new Error('目标文档已关闭，无法显示写入结果。')
      const before = model.annotations().length
      await model.addAnnotations(annotations.map((annotation) => ({ ...annotation, author: preferences.annotationAuthor, aiGenerated: true })))
      const latest = documentId === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(documentId)
      if (!latest || latest.model !== model) throw new Error('目标文档已关闭，无法显示写入结果。')
      syncModel('ui.automaticAnnotationsAddedSaveThePdfToKeepTheChanges', false, model, documentId)
      return Math.max(0,model.annotations().length-before)
    })
  }, [preferences.annotationAuthor, runDocumentOperation, syncModel])
  const addAnnotationSuggestion = useCallback(async (documentIdOrAnnotationId: number | string, annotationIdOrContent: string, suggestionContent?: string) => {
    const documentId = typeof documentIdOrAnnotationId === 'number' ? documentIdOrAnnotationId : activeDocumentIdRef.current
    const annotationId = typeof documentIdOrAnnotationId === 'number' ? annotationIdOrContent : documentIdOrAnnotationId
    const content = typeof documentIdOrAnnotationId === 'number' ? suggestionContent || '' : annotationIdOrContent
    const initialSession = documentId === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(documentId)
    const model = initialSession?.model
    if (!initialSession || !model) throw new Error('请先打开 PDF 文档。')
    const target = model.annotations().find((annotation) => annotation.id === annotationId)
    if (!target) throw new Error('目标批注已不存在，请重新选择。')

    await runDocumentOperation(documentId, async () => {
      await model.updateAnnotationReply(annotationId, { status: 'custom', content, aiGenerated: true })
      const nextAnnotations = model.annotations()
      const writtenAnnotations = target.groupId
        ? nextAnnotations.filter((annotation) => annotation.groupId === target.groupId)
        : nextAnnotations.filter((annotation) => annotation.id === annotationId)
      if (!writtenAnnotations.length || writtenAnnotations.some((annotation) => annotation.reply?.status !== 'custom' || annotation.reply.content !== content.trim())) {
        throw new Error('AI 修改建议写入失败，请重试。')
      }

      const successMessage = 'AI 修改建议已写入批注回复'
      const latestSession = documentId === activeDocumentIdRef.current && modelRef.current === model
        ? liveSessionRef.current
        : sessionsRef.current.get(documentId)
      if (!latestSession || latestSession.model !== model) throw new Error('目标文档已关闭，无法显示写入结果。')
      const nextSession: DocumentSession = {
        ...latestSession,
        model,
        annotations: nextAnnotations,
        textObjects: viewerTextObjects(model),
        imageObjects: model.images(),
        bookmarks: model.bookmarks(),
        selectedAnnotation: annotationId,
        dirty: model.dirty || Boolean(latestSession.markdown && sourceDirty(latestSession.markdown)),
        markdown: latestSession.markdown ? { ...latestSession.markdown, pdfModified: true } : undefined,
        canUndo: model.canUndo,
        canRedo: model.canRedo,
        status: successMessage
      }
      sessionsRef.current.set(documentId, nextSession)
      setDocumentTabs((current) => {
        const snapshot = { ...current, documents: current.documents.map((item) => item.id === documentId ? sessionSummary(nextSession) : item) }
        tabsSnapshotRef.current = snapshot
        return snapshot
      })

      if (documentId === activeDocumentIdRef.current && modelRef.current === model) {
        liveSessionRef.current = nextSession; setMarkdownHistoryTarget('pdf')
        setAnnotations(nextAnnotations); setTextObjects(nextSession.textObjects); setImageObjects(nextSession.imageObjects); setBookmarks(nextSession.bookmarks)
        setSelectedAnnotation(annotationId); setSelectedAnnotationIds(writtenAnnotations.map((annotation) => annotation.id)); setCurrentPage(target.pageIndex)
        setMarkdown(nextSession.markdown); setDirty(nextSession.dirty); setCanUndo(model.canUndo); setCanRedo(model.canRedo); dirtyRef.current = nextSession.dirty; setStatus(successMessage)
        viewerRef.current?.focusAnnotation(annotationId, target.pageIndex)
      }
    })
  }, [runDocumentOperation])
  const toggleAnnotationSuggestions = useCallback((enabled: boolean) => {
    setAnnotationSuggestionsEnabled(enabled); saveLabPreferences({ annotationSuggestionsEnabled: enabled })
    if (!enabled) setAnnotationSuggestionRequest(undefined)
  }, [])
  const changeTranslationSettings = useCallback((enabled: boolean, target: InterfaceLanguage) => {
    setTranslationEnabled(enabled); setTranslationTarget(target); saveLabPreferences({ translationEnabled: enabled, translationTarget: target })
    if (!enabled) closeTranslation()
  }, [closeTranslation])
  const consumeAnnotationSuggestionRequest = useCallback((token: number) => {
    setAnnotationSuggestionRequest((current) => current?.token === token ? undefined : current)
  }, [])
  const deleteAnnotations = useCallback((ids: string[]) => {
    const model = modelRef.current, documentId = activeDocumentIdRef.current
    if (!model || !ids.length) return
    const requests = deletingAnnotationIds.current
    const pending = requests.get(documentId) ?? new Set<string>()
    const selected = new Set(ids.filter(id => !pending.has(id)))
    const groups = new Set(annotations.flatMap(annotation =>
      selected.has(annotation.id) && annotation.groupId ? [annotation.groupId] : []))
    const trackedIds = annotations.filter(({ id, groupId }) => selected.has(id) || groupId && groups.has(groupId)).map(({ id }) => id)
    if (!trackedIds.length) return
    trackedIds.forEach(id => pending.add(id))
    requests.set(documentId, pending)
    const removed = new Set(trackedIds)
    setSelectedAnnotation(current => current && removed.has(current) ? undefined : current)
    setSelectedAnnotationIds(current => current.filter(id => !removed.has(id)))
    setFocusedAnnotation(current => current && removed.has(current) ? undefined : current)
    void runDocumentOperation(documentId, async () => {
      const deleted = await model.deleteAnnotations(trackedIds)
      // Refresh the source as well as the overlay, including after undo has
      // reopened a snapshot that contains the native appearance stream.
      if (deleted) syncModel(deleted === 1 ? 'ui.annotationDeletedPressCtrlZToUndo' : `已删除 ${deleted} 条批注，可按 Ctrl/⌘Z 撤销`, true, model, documentId)
    }).catch(showError).finally(() => {
      trackedIds.forEach(id => pending.delete(id))
      if (!pending.size) requests.delete(documentId)
    })
  }, [annotations, runDocumentOperation, showError, syncModel])
  const deleteAnnotation = useCallback((annotation: AnnotationRecord) => deleteAnnotations([annotation.id]), [deleteAnnotations])
  const selectAnnotationRange = useCallback((ids: string[]) => {
    setMarkdownHistoryTarget('pdf')
    viewerRef.current?.clearSelection()
    setSelectedAnnotationIds(ids)
    setSelectedAnnotation(undefined)
    setFocusedAnnotation(undefined)
  }, [])
  const recolorAnnotation = useCallback(async (id: string, color: string) => {
    await mutate((model) => model.updateAnnotationColor(id, color), '批注颜色已更新', false)
  }, [mutate])
  const replyAnnotation = useCallback(async (id: string, reply?: AnnotationReply) => {
    await mutate((model) => model.updateAnnotationReply(id, reply), reply ? `已回复：${reply.content}` : '批注回复已清除', false)
  }, [mutate])
  const revealAnnotation = useCallback((id: string) => {
    if (annotationFocusTimer.current !== undefined) window.clearTimeout(annotationFocusTimer.current)
    setFocusedAnnotation(id); setAnnotationFocusToken((value) => value + 1)
    annotationFocusTimer.current = window.setTimeout(() => { setFocusedAnnotation((current) => current === id ? undefined : current); annotationFocusTimer.current = undefined }, 5500)
  }, [])
  const selectAnnotation = useCallback((annotation: AnnotationRecord, options?: { additive?: boolean; range?: boolean }) => {
    setMarkdownHistoryTarget('pdf')
    const ordered = annotations
    setSelectedAnnotationIds((current) => {
      if (options?.range && current.length) {
        const anchor = ordered.findIndex((item) => item.id === current[0])
        const target = ordered.findIndex((item) => item.id === annotation.id)
        if (anchor >= 0 && target >= 0) { const next = ordered.slice(Math.min(anchor, target), Math.max(anchor, target) + 1).map((item) => item.id); setSelectedAnnotation(next.at(-1)); return next }
      }
      if (options?.additive) { const next = current.includes(annotation.id) ? current.filter((id) => id !== annotation.id) : [...current, annotation.id]; setSelectedAnnotation(next.at(-1)); return next }
      setSelectedAnnotation(annotation.id); return [annotation.id]
    })
    revealAnnotation(annotation.id)
    viewerRef.current?.focusAnnotation(annotation.id, annotation.pageIndex)
  }, [annotations, revealAnnotation])
  const selectPageAnnotation = useCallback((annotation: AnnotationRecord, options?: { additive?: boolean; range?: boolean }) => {
    const ordered = annotations
    setSelectedAnnotationIds((current) => {
      if (options?.range && current.length) {
        const anchor = ordered.findIndex((item) => item.id === current[0])
        const target = ordered.findIndex((item) => item.id === annotation.id)
        if (anchor >= 0 && target >= 0) { const next = ordered.slice(Math.min(anchor, target), Math.max(anchor, target) + 1).map((item) => item.id); setSelectedAnnotation(next.at(-1)); return next }
      }
      if (options?.additive) { const next = current.includes(annotation.id) ? current.filter((id) => id !== annotation.id) : [...current, annotation.id]; setSelectedAnnotation(next.at(-1)); return next }
      setSelectedAnnotation(annotation.id); return [annotation.id]
    })
    revealAnnotation(annotation.id)
  }, [annotations, revealAnnotation])
  const editTextObject = useCallback(async (textObject: TextObjectRecord) => {
    const model = modelRef.current, documentId = activeDocumentIdRef.current
    const value = await askText({ text: textObject.text, style: textObject.style }); if (!value) return
    if (modelRef.current !== model || activeDocumentIdRef.current !== documentId) return
    const image = await styledTextRaster(value.text, textObject.rect, value, Boolean(textObject.fixedToSource))
    if (modelRef.current !== model || activeDocumentIdRef.current !== documentId) return
    await mutate((model) => model.updateTextObject(textObject.id, value.text, value.style, image), '文字内容和格式已更新', false)
  }, [mutate])
  const resizeTextObject = useCallback(async (textObject: TextObjectRecord, rect: PdfRect) => {
    const model = modelRef.current, documentId = activeDocumentIdRef.current
    if (!model || textObject.fixedToSource) return
    const image = await styledTextRaster(textObject.text, rect, { style: textObject.style })
    if (modelRef.current !== model || activeDocumentIdRef.current !== documentId) return
    await mutate((modelValue) => modelValue.resizeTextObject(textObject.id, rect, image), 'ui.textBoxSizeUpdated', false)
  }, [mutate])
  const deleteTextObject = useCallback(async (id: string) => {
    await mutate((model) => model.deleteTextObject(id), '文字已删除，可按 Ctrl/⌘Z 撤销')
  }, [mutate])

  const savePdf = useCallback(async (saveAs = false): Promise<boolean> => {
    const documentId = activeDocumentIdRef.current
    const session = documentId === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(documentId)
    if (!session) return false
    sessionsRef.current.set(documentId, session)
    return saveSession(session, saveAs, false)
  }, [saveSession])

  const undoDocument = useCallback(async () => {
    if (liveSessionRef.current.markdown && markdownHistoryTarget === 'source') { sourceHistory('undo'); return }
    const model = modelRef.current, documentId = activeDocumentIdRef.current
    if (!model) return
    try { await runDocumentOperation(documentId, async () => { if (!model.canUndo) return; await model.undo(); if (modelRef.current === model && activeDocumentIdRef.current === documentId) setSelection(undefined); syncModel('已撤销上一步操作', true, model, documentId) }) } catch (error) { showError(error) }
  }, [markdownHistoryTarget, sourceHistory, runDocumentOperation, showError, syncModel])
  const redoDocument = useCallback(async () => {
    if (liveSessionRef.current.markdown && markdownHistoryTarget === 'source') { sourceHistory('redo'); return }
    const model = modelRef.current, documentId = activeDocumentIdRef.current
    if (!model) return
    try { await runDocumentOperation(documentId, async () => { if (!model.canRedo) return; await model.redo(); if (modelRef.current === model && activeDocumentIdRef.current === documentId) setSelection(undefined); syncModel('已重做上一步操作', true, model, documentId) }) } catch (error) { showError(error) }
  }, [markdownHistoryTarget, sourceHistory, runDocumentOperation, showError, syncModel])

  const copyText = useCallback(async (value: string, preserveEdgeWhitespace = false) => {
    const normalized = normalizeCopiedText(value, preserveEdgeWhitespace)
    if (!normalized) return
    try {
      await window.desktop.copyText(normalized)
      setStatus(`已复制 ${Array.from(normalized).length} 个字符 · 已智能合并回行`)
    } catch (error) { showError(error) }
  }, [showError])
  const copyAiResponse = useCallback(async (value: string) => {
    const markdown = value.replace(/\r\n?/g, '\n').trim()
    if (!markdown) return
    try {
      await window.desktop.copyText(markdown)
      setStatus(ui("ui.aiResponseCopiedWithMarkdownFormattingPreserved"))
    } catch (error) { showError(error) }
  }, [showError])

  const copyDocumentName = async () => {
    try {
      await window.desktop.copyText(documentName)
      setStatus('ui.documentNameCopied')
    } catch (error) { showError(error) }
  }

  const refreshPrinters = useCallback(async () => {
    setPrintersLoading(true); setPrinterError(undefined)
    try { setPrinters(await window.desktop.listPrinters()) }
    catch { setPrinters([]); setPrinterError(ui("ui.couldNotLoadThePrinterListPleaseTryAgain")) }
    finally { setPrintersLoading(false) }
  }, [])

  useEffect(() => { if (dialog?.type === 'print') void refreshPrinters() }, [dialog?.type, refreshPrinters])

  const printPdf = useCallback(async (pages: number[], options: PrintPdfOptions, printerName: string, sides: PrintSide[]) => {
    const session = liveSessionRef.current
    const model = session.model
    if ((!model && !session.rangeSource) || printingRef.current) return
    printingRef.current = true; setPrinting(true); setStatus(t('status.preparingPrint', { count: pages.length }))
    try {
      if (model) await alignLegacyInsertions(model)
      const desktop = window.desktop
      const settings = { name: session.documentName, printerName, options }
      const chunks = Array.from({ length: Math.ceil(sides.length / 4) }, (_, index) => sides.slice(index * 4, index * 4 + 4))
      const send = (pdfs: AsyncIterable<Uint8Array>) => submitPreparedPrint(desktop, settings, chunks.length, pdfs, async (data) => {
        if (desktop.platform !== 'darwin') return data
        return rasterizeMacPrintJob(data, options.quality, options.grayscale)
      })
      let result
      if (session.rangeSource) {
        const source = session.rangeSource
        if (!viewerDocument) throw new Error('ui.thePrintContentCouldNotBeLoadedPleaseTryAgain')
        const document = viewerDocument
        async function* prepareRange() {
          for (const chunk of chunks) {
            const selectedPages = [...new Set(chunk.flatMap(side => side.pages))]
            let data: Uint8Array
            try { data = await desktop.readLargePdfPages(source.id, selectedPages) }
            catch (error) {
              if (!(error instanceof Error) || !error.message.endsWith('pdf.largeSliceLimit')) throw error
              data = await rasterPrintPages(document, selectedPages, source, options.printAnnotations === true)
            }
            const localIndices = new Map(selectedPages.map((page, index) => [page, index]))
            const localSides = chunk.map(side => ({ ...side, pages: side.pages.map(page => localIndices.get(page)!) }))
            yield (await createImposedPrintSides(data, localSides, options)).data
          }
        }
        result = await runDocumentOperation(session.id, () => send(prepareRange()))
      } else {
        result = await send(imposePrintChunks(model!.bytes, chunks, options))
      }
      const printed = result.status === 'printed'
      setStatus(printed ? t('status.sentPrint', { count: pages.length }) : ui("ui.printingCanceled"))
    } catch (error) { showError(error) }
    finally { printingRef.current = false; setPrinting(false) }
  }, [alignLegacyInsertions, runDocumentOperation, showError, viewerDocument])

  const enterLargePage = (page: number, targetModule: 'edit' | 'annotate') => {
    void runRangeTransition(async session => {
      const source = session.rangeSource!
      const total = session.largeEdit?.total ?? session.pageCount
      if (page < 0 || page >= total) return
      if (session.id === activeDocumentIdRef.current && session.model) await alignLegacyInsertions(session.model)
      await stageRangePage(session)
      if (activeDocumentIdRef.current === session.id) setStatus('pdf.largeProcessing')
      let size: { width: number; height: number } | undefined
      if (window.desktop.platform === 'win32') {
        const task = session.largeEdit ? getRangeDocument(source, window.desktop.readPdfRange, () => undefined, session.password) : undefined
        try {
          const document = task ? await task.promise : viewerDocument
          const viewport = (await document?.getPage(page + 1))?.getViewport({ scale: 1 })
          if (viewport) size = { width: viewport.width, height: viewport.height }
        } finally { if (task) await task.destroy().catch(() => undefined) }
      }
      const extracted = await window.desktop.beginLargePdfEdit(source.id, page, size)
      let pageBackdrop: string | undefined
      if (extracted.edit.overlay && size) {
        const canvas = document.createElement('canvas')
        const scale = canvasOutputScale(size.width, size.height, 2, 4_000_000)
        canvas.width = Math.max(1, Math.floor(size.width * scale))
        canvas.height = Math.max(1, Math.floor(size.height * scale))
        try {
          await paintNativePdfPage(source, page, canvas)
          pageBackdrop = canvas.toDataURL('image/jpeg', .9)
        } finally { canvas.width = canvas.height = 0 }
      }
      const model = await PdfDocumentModel.load(extracted.data, undefined, session.documentName)
      const next: DocumentSession = { ...session, model, data: model.bytes, largeEdit: { ...extracted.edit, total }, pageBackdrop,
        module: targetModule, tool: session.module === targetModule ? session.tool : 'none', pageCount: 1, currentPage: 0,
        readingPosition: { ...session.readingPosition, page, offset: session.largeEdit || page !== session.currentPage ? 0 : session.readingPosition.offset },
        annotations: model.annotations(), textObjects: viewerTextObjects(model), imageObjects: model.images(),
        selection: undefined, selectedAnnotation: undefined, canUndo: false, canRedo: false,
        status: 'pdf.largeWorkspace' }
      publishSession(next)
      if (activeDocumentIdRef.current === session.id) activateSession(next)
    })
  }
  const goDocumentPage = (page: number) => {
    const edit = liveSessionRef.current.largeEdit
    if (edit) {
      if (page !== edit.page) enterLargePage(page, module === 'annotate' ? 'annotate' : 'edit')
    } else { setCurrentPage(page); viewerRef.current?.goToPage(page) }
  }
  const showFullRangeDialog = (type: 'print' | 'manage_pages') => {
    if (!liveSessionRef.current.largeEdit) { setDialog({ type }); return }
    void runRangeTransition(async session => {
      await materializeRange(session, 'view')
      if (activeDocumentIdRef.current === session.id) setDialog({ type })
    })
  }
  const applyStoryboard = async (pages: number[], rotations: Record<number, number>, blanks: BlankPages, splitAt: number[]) => {
    const { id, model, rangeSource, pageCount, documentName } = liveSessionRef.current
    const changed = pages.length !== pageCount || pages.some((page, index) => page !== index || rotations[page])
    const change = { pages, rotations, blanks }
    const finish = (outputs: string[]) => {
      if (activeDocumentIdRef.current !== id) return
      setDialog(null)
      setStatus(t('page.splitSaved', { count: outputs.length, path: outputs[0] }))
    }
    if (!splitAt.length) {
      setDialog(null)
      if (rangeSource) await runRangeTransition(session => materializeRange(session, session.module, change))
      else await mutate(current => current.arrangePages(pages, rotations, blanks), '页面已调整；可保存 PDF 以保留修改')
      return
    }
    if (rangeSource) {
      await runRangeTransition(async session => {
        await stageRangePage(session)
        const outputs = await window.desktop.writeLargePdf({ ...change, sourceId: session.rangeSource!.id, sourceName: documentName, splitAt })
        if (!outputs) return
        if (changed) await materializeRange(session, session.module, change)
        finish(outputs)
      })
      return
    }
    if (!model) return
    try {
      await runDocumentOperation(id, async () => {
        if (sessionsRef.current.get(id)?.model !== model) return
        const arranged = await PdfDocumentModel.load(model.bytes)
        await arranged.arrangePages(pages, rotations, blanks)
        const boundaries = [0, ...splitAt, pages.length]
        const parts = []
        for (let index = 0; index < boundaries.length - 1; index++) {
          const group = Array.from({ length: boundaries[index + 1] - boundaries[index] }, (_, offset) => boundaries[index] + offset)
          parts.push({ pageNumber: index + 1, data: await arranged.pageSubset(group, true) })
        }
        const outputs = await window.desktop.exportPages({ format: 'pdf', split: true, sourceName: model.fileName, pages: parts })
        if (!outputs) return
        if (changed) {
          await model.arrangePages(pages, rotations, blanks)
          syncModel('页面已调整；可保存 PDF 以保留修改', true, model, id)
        }
        finish(outputs)
      })
    } catch (error) { if (activeDocumentIdRef.current === id) showError(error) }
  }
  const selectModule = (value: ModuleKey) => {
    if (encrypted && value !== 'view') return
    setBookmarkHasPriority(false)
    if (value === module) {
      saveSidebarCollapsed(value, !toolPanelCollapsed)
      return
    }
    if (rangeSource) {
      if (value === 'edit' || value === 'annotate') {
        if (!liveSessionRef.current.largeEdit) { enterLargePage(currentPage, value); return }
      } else if (liveSessionRef.current.largeEdit) {
        void runRangeTransition(session => materializeRange(session, value))
        return
      }
    }
    setModule(value)
    setTool('none')
    setStatus(markdown && markdownView === 'source' ? ui('text.selectFirst') : value === 'annotate' ? '批注模式：按字符精准框选文字；右键可复制或添加批注' : '可直接按字符框选 PDF 文字，按 Ctrl+C 或右键复制')
  }
  const activeRangeEdit = liveSessionRef.current.largeEdit
  const visiblePage = activeRangeEdit?.page ?? currentPage
  const totalPages = activeRangeEdit?.total ?? pageCount

  useEffect(() => { const handler = (event: KeyboardEvent) => {
    if (isImeCompositionKey(event)) return
    const command = event.ctrlKey || event.metaKey
    const editingText = isTextEntryEvent(event)
    if (event.key === 'Escape' && !editingText) setTool((current) => current === 'explain_image' ? 'none' : current)
    if (pdfAvailable && event.altKey && !command && !editingText && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault(); setMarkdownHistoryTarget('pdf')
      if (!largeBusy) goDocumentPage(Math.max(0, Math.min(totalPages - 1, visiblePage + (event.key === 'ArrowLeft' ? -1 : 1))))
    }
    else if (command && !event.altKey && !event.shiftKey && !editingText && event.key.toLowerCase() === 'f') { event.preventDefault(); openDocumentSearch() }
    else if (pdfAvailable && !editingText && module === 'annotate' && (event.key === 'Delete' || event.key === 'Backspace')) {
      event.preventDefault()
      if (selection?.text) { void handleCanvasAction({ pageIndex: selection.pageIndex, tool: 'delete_text', selection }); setSelection(undefined); return }
      deleteAnnotations(selectedAnnotationIds)
    }
    else if (pdfAvailable && module === 'annotate' && !editingText && selection?.text && (event.key === 'Insert' || (command && ['u', 'h', 'r', 'n'].includes(event.key.toLowerCase())))) {
      event.preventDefault()
      const key = event.key.toLowerCase()
      const selectedTool: Tool = event.key === 'Insert' ? 'insert' : key === 'u' ? 'underline' : key === 'h' ? 'highlight' : key === 'r' ? 'replace' : 'note'
      if (['highlight', 'replace', 'underline'].includes(selectedTool)) void handleCanvasAction({ pageIndex: selection.pageIndex, tool: selectedTool, selection })
      else {
        const rect = selection.rects.at(-1)
        if (rect) void handleCanvasAction({ pageIndex: selection.pageIndex, tool: selectedTool, point: { x: rect.x + (selectedTool === 'insert' ? rect.width : rect.width / 2), y: rect.y + rect.height / 2 } })
      }
      setSelection(undefined)
    }
    else if (command && !editingText && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) void redoDocument(); else void undoDocument() }
    else if (command && !editingText && event.key.toLowerCase() === 'y') { event.preventDefault(); void redoDocument() }
    else if (command && event.key.toLowerCase() === 's') { event.preventDefault(); if (largeBusy) return; if (liveSessionRef.current.markdown && (markdownView === 'source' || document.activeElement?.classList.contains('md-source-editor'))) void saveSession(liveSessionRef.current, isTemporaryDocumentPath(liveSessionRef.current.markdown.path), true, false, 'source'); else void savePdf(!liveSessionRef.current.rangeSource && isTemporaryDocumentPath(liveSessionRef.current.markdown?.path || modelRef.current?.filePath || liveSessionRef.current.filePath)) }
    else if (command && event.key.toLowerCase() === 'p') { event.preventDefault(); if (pdfAvailable && !readOnlyPdf && !largeBusy) showFullRangeDialog('print') }
    else if (pdfAvailable && command && event.key.toLowerCase() === 'c' && selection?.text) {
      // A native text selection can coexist with the custom PDF selection.
      if (editingText || window.getSelection()?.isCollapsed === false) return
      event.preventDefault(); void copyText(selection.text, true)
    }
  }; window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler) }, [copyText, currentPage, goDocumentPage, showFullRangeDialog, visiblePage, totalPages, largeBusy, deleteAnnotations, handleCanvasAction, markdownView, module, openDocumentSearch, pageCount, pdfAvailable, readOnlyPdf, redoDocument, savePdf, saveSession, selectedAnnotationIds, selection, undoDocument])

  const exportPages = useCallback(async (selectedPages: number[]) => {
    const session = liveSessionRef.current
    const model = session.model
    if (session.rangeSource && viewerDocument) {
      const sourceId = session.rangeSource.id
      try {
        await runDocumentOperation(session.id, async () => {
          setStatus('pdf.largeProcessing')
          if (exportFormat === 'pdf' || exportFormat === 'eps') {
            const outputs = await window.desktop.writeLargePdf({ sourceId, pages: selectedPages, format: exportFormat, separate: pdfExportMode === 'separate' })
            setStatus(outputs?.length ? t('pdf.largeSaved', { path: outputs[0] }) : ui('ui.cancel'))
            return
          }
          const token = await window.desktop.beginLargeRasterExport(sourceId, exportFormat, selectedPages)
          if (!token) { setStatus(ui('ui.cancel')); return }
          try {
            let output = ''
            for (const index of selectedPages) {
              const page = await renderExportPage(viewerDocument, index + 1, exportFormat, exportDpi, session.rangeSource)
              output = await window.desktop.writeLargeRasterPage(token, page)
            }
            setStatus(t('pdf.largeSaved', { path: output }))
          } finally { await window.desktop.closeLargeRasterExport(token).catch(() => undefined) }
        })
      } catch (error) { showError(error) }
      return
    }
    if (!model) return
    try {
      await alignLegacyInsertions(model)
      setStatus(`正在准备导出 ${selectedPages.length} 页…`)
      if (exportFormat === 'pdf') {
        if (pdfExportMode === 'combined') {
          const bytes = selectedPages.length === model.pageCount ? (await model.prepareSave()).data : await model.pageSubset(selectedPages)
          const path = await window.desktop.savePdf({ data: bytes, saveAs: true })
          setStatus(path ? `已合并导出 ${selectedPages.length} 页 PDF · ${path}` : '已取消导出')
        } else {
          const pages = await Promise.all(selectedPages.map(async (page) => ({ data: await model.pageSubset([page]), pageNumber: page + 1 })))
          const outputs = await window.desktop.exportPages({ format: 'pdf', pages, sourceName: model.fileName })
          if (outputs) setStatus(`已导出 ${outputs.length} 个 PDF 文件 · ${outputs[0]}`); else setStatus('已取消导出')
        }
        return
      }
      const pages = exportFormat === 'eps'
        ? await Promise.all(selectedPages.map(async (page) => ({ data: await model.pageSubset([page]), pageNumber: page + 1 })))
        : await exportPdfPages(model.bytes, exportFormat, exportDpi, (completed, total, originalPage) => setStatus(`正在导出 ${completed}/${total} · 原文档第 ${originalPage} 页…`), selectedPages)
      const outputs = await window.desktop.exportPages({ format: exportFormat, pages, sourceName: model.fileName })
      if (outputs) setStatus(`已导出 ${outputs.length} 个文件 · ${outputs[0]}`); else setStatus('已取消导出')
    } catch (error) { showError(error) }
  }, [alignLegacyInsertions, exportDpi, exportFormat, pdfExportMode, runDocumentOperation, showError, viewerDocument])

  const toggleBookmarkPanel = () => {
    setBookmarkHasPriority(bookmarkPanelCollapsed)
    setBookmarkPanelCollapsed(!bookmarkPanelCollapsed)
    bookmarkAutoCollapsedRef.current = false
  }
  useEffect(() => {
    if (bookmarkNeedsRoom && !toolPanelCollapsed) {
      if (!bookmarkPanelCollapsed) { setBookmarkPanelCollapsed(true); bookmarkAutoCollapsedRef.current = true }
    } else if (bookmarkAutoCollapsedRef.current) {
      setBookmarkPanelCollapsed(false)
      bookmarkAutoCollapsedRef.current = false
    }
  }, [bookmarkNeedsRoom, bookmarkPanelCollapsed, toolPanelCollapsed])

  const sourceHistoryActive = Boolean(markdown) && markdownHistoryTarget === 'source'
  const activeSourceHistory = markdownHistories.current.get(activeDocumentId)
  const historyCanUndo = sourceHistoryActive ? !markdownComposing && Boolean(activeSourceHistory?.past.length) : canUndo
  const historyCanRedo = sourceHistoryActive ? !markdownComposing && Boolean(activeSourceHistory?.future.length) : canRedo
  const legacyAnnotationText = useMemo(() => modelRef.current?.hasLegacyAnnotationRichText(), [activeDocumentId, annotations, data])
  const canSavePdf = dirty || Boolean(legacyAnnotationText)
  const quickSaveDirty = markdown ? sourceDirty(markdown) : canSavePdf
  const temporaryDocument = hasDocument && isTemporaryDocumentPath(liveSessionRef.current.markdown?.path || modelRef.current?.filePath || liveSessionRef.current.filePath)
  const insightTitle = insight?.kind === 'abbreviation' ? ui('ui.abbreviationLookup') : insight?.kind === 'visual' ? ui("ui.figuresTables") : insight?.kind === 'citation' ? ui("ui.citationLinks") : ui("ui.grammarResults")

  const isMac = window.desktop.platform === 'darwin'
  const visibleStatus = adaptShortcutText(translateUiText(status), window.desktop.platform)
  const visibleDocumentName = translateUiText(documentName)
  const annotationLabHost = documentTabs.documents.map(({ id }) => {
    const session = id === activeDocumentId ? liveSessionRef.current : sessionsRef.current.get(id)
    if (!session) return null
    const visible = id === activeDocumentId && module === 'annotate'
    const request = annotationSuggestionRequest?.documentId === id ? annotationSuggestionRequest : undefined
    let range = sourceRanges.current.get(id) || { start: 0, end: 0 }
    if (session.markdown && id === activeDocumentId && markdownHistoryTarget === 'pdf' && session.selection?.text) {
      const start = session.markdown.source.indexOf(session.selection.text)
      range = start >= 0 && session.markdown.source.indexOf(session.selection.text, start + 1) < 0 ? { start, end: start + session.selection.text.length } : { start: 0, end: 0 }
    }
    const sourceTarget = session.markdown ? { source: session.markdown.source, ...range } : undefined
    return <AnnotationLab key={id} pageCount={session.pageCount} sourceTarget={sourceTarget} pdfAvailable={id !== activeDocumentId || pdfAvailable} onApplySource={(content, target, append) => applyTextResult(id, target, content, append)} getSourcePages={async range => { const current = id === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(id); if (!current?.markdown) throw new Error('text.sourceChanged'); return sourceAnnotationPages(current.markdown.source, range) }} onApplySourceFindings={async (findings, blocks) => { const current = id === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(id); if (!current?.markdown) throw new Error('text.sourceChanged'); const result = applySourceFindings(current.markdown.source, findings, blocks); writeSourceChange(id, result.source); return result.editDelta }} onTranslateSource={target => { if (!sourceTarget || !sourceTarget.source.slice(sourceTarget.start, sourceTarget.end).trim()) { showError(new Error('text.selectFirst')); return } void requestTranslation({ text: sourceTarget.source.slice(sourceTarget.start, sourceTarget.end), rects: [] }, target, sourceTarget.source.slice(Math.max(0, sourceTarget.start - 1000), sourceTarget.end + 1000), sourceTarget) }} visible={visible} platform={window.desktop.platform} disabled={!session.data?.length || session.encrypted} selection={session.selection} selectionKey={sourceTarget ? `source:${id}:${sourceTarget.start}:${sourceTarget.end}` : labSelectionKey(id, session.selection)} documentKey={session.model?.filePath || session.filePath} annotationSuggestionsEnabled={annotationSuggestionsEnabled} translationEnabled={translationEnabled} translationTarget={translationTarget} suggestionRequest={request} suggestionEditor={annotationSuggestionEditor?.documentId === id ? annotationSuggestionEditor : undefined} onSuggestionRequestConsumed={consumeAnnotationSuggestionRequest} onAnnotationSuggestionsEnabledChange={toggleAnnotationSuggestions} onTranslationSettingsChange={changeTranslationSettings} getDocument={visible ? async mode => { const current = id === activeDocumentIdRef.current ? liveSessionRef.current : sessionsRef.current.get(id); return current?.markdown ? { name: current.documentName, bytes: current.model?.bytes || new Uint8Array(), text: current.markdown.source } : getLabDocument(mode) } : undefined} getAutomaticContext={id === activeDocumentId ? getAutomaticAnnotationContext : undefined} getAutomaticAnnotationPages={visible ? getAutomaticAnnotationPages : undefined} onAdd={addAiAnnotation} onAddFullReview={addFullReviewAnnotation} onAddSuggestion={(annotationId, content) => addAnnotationSuggestion(id, annotationId, content)} onAddAutomaticAnnotations={(annotations) => addAutomaticAnnotations(id, annotations)} figureSelection={figureSelection?.documentId === id ? figureSelection : undefined} onSelectFigure={() => { setTool('explain_image'); setStatus('ui.figureSelecting') }} onCancelFigureSelection={() => { if (activeDocumentIdRef.current === id) setTool((current) => current === 'explain_image' ? 'none' : current) }} onAddFigureExplanation={async (figure, content) => {
      const model = id === activeDocumentIdRef.current ? modelRef.current : sessionsRef.current.get(id)?.model
      if (!model || figure.documentId !== id) throw new Error('ui.translationDocumentChanged')
      await runDocumentOperation(id, async () => {
        await model.addAnnotation(figure.pageIndex, 'note', [figure.rect], content, { x: figure.rect.x + figure.rect.width, y: figure.rect.y }, undefined, undefined, preferences.annotationAuthor, undefined, undefined, true)
        syncModel(t('status.annotationAdded', { annotation: ui('ui.explainImage') }), true, model, id)
      })
    }} onAddDrawing={(png) => addGeneratedImage(id, png, `${ui("ui.freeDrawingBoard")}.png`, 'ui.drawingReadyToPlace', true)} onExportDrawing={exportDrawing} onCopy={(content) => void copyAiResponse(content)} />
  })
  async function openGuidePractice() {
    if (!await commitFocusedFormField()) throw new Error('practice')
    const existing = guideDocumentId.current === undefined ? undefined : sessionsRef.current.get(guideDocumentId.current)
    if (existing) { activateSession(existing); return }
    const model = await createPracticeDocument(interfaceLanguage)
    sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current)
    const replaceBlank = !sessionSummary(liveSessionRef.current).hasDocument && tabsSnapshotRef.current.documents.length === 1
    const id = replaceBlank ? activeDocumentIdRef.current : nextDocumentId.current++
    const session: DocumentSession = { ...emptySession(id), model, data: model.bytes, documentName: model.fileName, pageCount: model.pageCount, annotations: model.annotations(), bookmarks: model.bookmarks(), textObjects: viewerTextObjects(model), fitPageRequest: nextFitRequest.current++, status: ui('tour.practice') }
    const current = tabsSnapshotRef.current
    const snapshot = { currentId: id, documents: replaceBlank ? [sessionSummary(session)] : [...current.documents, sessionSummary(session)] }
    guideDocumentId.current = id; tabsSnapshotRef.current = snapshot; setDocumentTabs(snapshot); activateSession(session); setBookmarkPanelCollapsed(false)
  }
  function showGuideStep(step: GuideStep) {
    const id = step.id === 'saving' && guideSourceId.current !== undefined ? guideSourceId.current : guideDocumentId.current
    const session = id === activeDocumentIdRef.current ? liveSessionRef.current : id === undefined ? undefined : sessionsRef.current.get(id)
    if (!session) { setGuideOpen(false); return }
    if (session && id !== activeDocumentIdRef.current) { sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current); activateSession(session) }
    setModule(step.module); setTool(step.tool || 'none'); setGuideSidebarModule(step.module)
    if (step.module !== 'view') setBookmarkPanelCollapsed(true)
    if (step.id === 'reading') setBookmarkPanelCollapsed(false)
    if (step.page !== undefined) { setViewMode('single'); const page = Math.min(step.page, Math.max(0, (session?.pageCount || 1) - 1)); setCurrentPage(page); viewerRef.current?.goToPage(page) }
  }
  async function performGuideAction(action: GuideAction) {
    if (activeDocumentIdRef.current !== guideDocumentId.current && activeDocumentIdRef.current !== guideSourceId.current) { setGuideOpen(false); return }
    if (action === 'note') { const note = liveSessionRef.current.model?.annotations().find(note => note.kind === 'note'); if (note) void editAnnotation(note) }
    if (action === 'status') document.querySelector<HTMLButtonElement>('.annotation-meta-trigger')?.click()
    if (action === 'pages') setDialog({ type: 'manage_pages' })
    if (action === 'lab') document.querySelector<HTMLButtonElement>('.annotation-lab-settings-trigger')?.click()
    if (action === 'writing') {
      const existing = guideSourceId.current === undefined ? undefined : sessionsRef.current.get(guideSourceId.current)
      if (existing) { sessionsRef.current.set(activeDocumentIdRef.current, liveSessionRef.current); activateSession(existing) }
      else { await addOpened({ path: 'PDFuck-Practice.md', name: `${ui('tour.practice')}.md`, markdown: `# ${ui('tour.article')}\n\n${ui('tour.paragraph')}\n\n## ${ui('tour.editing')}\n\n${ui('tour.editParagraph')}\n`, data: new Uint8Array(), credentialKey: '' }, true); guideSourceId.current = activeDocumentIdRef.current }
      await new Promise(requestAnimationFrame)
      document.querySelector<HTMLButtonElement>('.md-view-controls button')?.click()
    }
    if (action === 'save') void saveSession(liveSessionRef.current, true, true, false, liveSessionRef.current.markdown ? 'source' : 'pdf')
  }
  const temporaryNotice = temporaryDocument && !dismissedTemporaryDocuments.has(activeDocumentId) && <div className="temporary-document-warning" role="status"><span aria-hidden="true">!</span><b>{ui("ui.thisFileMayBeInATemporaryFolderSaveIt")}</b><button type="button" onClick={() => setDismissedTemporaryDocuments((current) => new Set(current).add(activeDocumentId))} aria-label={ui("ui.dismissTemporaryFolderNotice")} title={ui("ui.dismissNotice")}>×</button></div>
  const documentWorkspace = <section className={activeRangeEdit ? 'document-area range-page-editing' : 'document-area'} aria-busy={largeBusy || undefined}>
    {largeBusy && <div className="large-pdf-busy" role="status">{ui('pdf.largeProcessing')}</div>}
    {activeRangeEdit && <section className="large-page-notice" aria-labelledby="large-page-notice-title">
      <div>
        <h2 id="large-page-notice-title" aria-live="polite">{t('pdf.largePageMode', {
          page: (visiblePage + 1).toLocaleString(interfaceLanguage),
          total: totalPages.toLocaleString(interfaceLanguage)
        })}</h2>
        <p>{ui('pdf.largePageReason')}{totalPages > 1 && <> <span className="large-page-navigation-hint">{ui('pdf.largePageNavigate')}</span></>}</p>
        {activeRangeEdit.overlay && <p className="large-page-overlay-hint">{ui('pdf.largeOverlayHint')}</p>}
      </div>
      <button type="button" disabled={largeBusy} onClick={() => selectModule('view')}>{ui('pdf.largePageReturn')}</button>
    </section>}
    {hasDocument ? <PdfViewer key={activeRangeEdit ? activeDocumentId + ":page:" + activeRangeEdit.page : activeDocumentId + ":full:" + (rangeSource?.id || "")} ref={viewerRef} notice={temporaryNotice} rangeSource={activeRangeEdit ? undefined : rangeSource} pageBackdrop={liveSessionRef.current.pageBackdrop} onRangePassword={requestRangePassword} readingTools={activeRangeEdit ? READING_TOOLS_OFF : readingTools} readingRequest={readingRequest?.documentId === activeDocumentId ? readingRequest : undefined} data={data} password={documentPassword} mode={viewMode} activeTool={readOnlyPdf || largeBusy ? "none" : tool} annotations={annotations} focusedAnnotationId={focusedAnnotation} annotationFocusToken={annotationFocusToken} textObjects={textObjects} imageObjects={imageObjects} imageDraft={imageDraft} imageDraftBusy={imagePlacementBusy} editableTextObjects={!readOnlyPdf && module === 'edit'} annotationMode={!readOnlyPdf && module === 'annotate'} zoom={zoom} fitWidthRequest={fitWidthRequest} fitPageRequest={fitPageRequest} currentPage={currentPage} initialReadingPosition={activeRangeEdit ? { ...readingPositionRef.current, page: 0 } : readingPositionRef.current} onZoomChange={setZoom} onPageChange={setCurrentPage} onReadingPositionChange={handleReadingPositionChange} onDocumentReady={receiveViewerDocument} onDocumentBookmarks={readOnlyPdf || rangeSource && !activeRangeEdit ? receiveReadOnlyBookmarks : undefined} onAction={handleCanvasAction} onSelectionChange={handleSelectionChange} onCopyText={(value) => void copyText(value, true)} translationEnabled={translationEnabled} onTranslateSelection={(value, context) => void requestTranslation(value, translationTarget, context)} onAnnotationMove={(id, dx, dy) => void mutate((model) => model.moveAnnotation(id, dx, dy), '批注位置已更新', false)} onAnnotationReply={replyAnnotation} onAnnotationSelect={selectPageAnnotation} onAnnotationEdit={(annotation) => void editAnnotation(annotation)} onAnnotationColor={(annotation, color) => void recolorAnnotation(annotation.id, color)} onAnnotationDelete={deleteAnnotation} onTextObjectMove={(id, dx, dy) => void mutate((model) => model.moveTextObject(id, dx, dy), '文字位置已更新', false)} onTextObjectResize={(textObject, rect) => void resizeTextObject(textObject, rect)} onTextObjectEdit={(textObject) => void editTextObject(textObject)} onTextObjectDelete={(id) => void deleteTextObject(id)} onImageEdit={(image) => void beginImageEdit(image)} onImageDraftChange={(draft) => { if (!pendingImageDocumentsRef.current.has(activeDocumentIdRef.current)) setImageDraft(draft) }} onImageDraftConfirm={() => void confirmImagePlacement()} onImageDraftCancel={cancelImagePlacement} onImageDraftDelete={() => void deleteImagePlacement()} onError={showError} onInsight={(kind, hits, notice) => setInsight({ kind, hits, notice })} /> : <RecentWelcome recent={recentFiles} accent={appAccent} onOpen={(path) => void openPath(path)} onChoose={() => void chooseOpen()} onClear={() => void clearRecentFiles()} />}</section>
  return <div className={`app-shell theme-${preferences.theme} ${isMac ? 'platform-macos' : 'platform-windows'}${isMac && fullScreen ? ' window-fullscreen' : ''}`} style={{ '--app-accent': appAccent, '--theme-accent-on': contrastText(appAccent), '--pdf-paper-background': documentBackground, '--titlebar-brand-accent': titlebarAccent(appAccent, preferences.theme) } as CSSProperties} onDragEnter={(event) => {
    if (isExternalFileDrag(event.dataTransfer)) { event.preventDefault(); setDraggingFile(true); return }
    if (!draggingDocumentTab && isDocumentTransferDrag(event.dataTransfer)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDraggingDocumentTransfer(true) }
  }} onDragOver={(event) => {
    if (isExternalFileDrag(event.dataTransfer)) { event.preventDefault(); setDraggingFile(true); return }
    if (!draggingDocumentTab && isDocumentTransferDrag(event.dataTransfer)) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDraggingDocumentTransfer(true) }
  }} onDragLeave={(event) => { if (!event.relatedTarget || !event.currentTarget.contains(event.relatedTarget as Node)) { setDraggingFile(false); setDraggingDocumentTransfer(false) } }} onDrop={(event) => {
    const transferId = documentTransferToken(event.dataTransfer)
    if (transferId && !draggingDocumentTab) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; setDraggingDocumentTransfer(false); void receiveDocumentTransfer(transferId); return }
    if (!isExternalFileDrag(event.dataTransfer)) return
    event.preventDefault(); setDraggingFile(false); const file = [...event.dataTransfer.files][0]
    if (!file) return
    const path = window.desktop.filePath(file)
    if (isDocumentPath(file.name)) void openPath(path)
    else setDialog({ type: 'convert_drop', path, name: file.name })
  }}>
    <header className="titlebar"><div className="titlebar-identity"><div className="brand"><img className="app-logo" src={appLogo} alt="" aria-hidden="true" /><TitlebarWordmark /></div><DocumentTitle text={`${visibleDocumentName}${dirty ? ui("ui.unsaved") : ''}`} encrypted={encrypted} onCopy={hasDocument ? () => void copyDocumentName() : undefined} /></div><div className="titlebar-tools"><div className="history-controls" role="group" aria-label={ui("ui.titlebarHistory")}><button disabled={!historyCanUndo} title={`${ui("ui.undo")} (${shortcutLabel('undo', window.desktop.platform)})`} aria-label={ui("ui.undo")} onClick={() => void undoDocument()}><HistoryIcon direction="undo"/></button><button disabled={!historyCanRedo} title={`${ui("ui.redo")} (${shortcutLabel('redo', window.desktop.platform)})`} aria-label={ui("ui.redo")} onClick={() => void redoDocument()}><HistoryIcon direction="redo"/></button></div><div className="file-actions" role="group" aria-label={ui("ui.titlebarFiles")}><button type="button" className="new-document-button" disabled={creatingDocument} title={ui('text.new')} aria-label={ui('text.new')} aria-haspopup="dialog" aria-expanded={dialog?.type === 'new_document'} onClick={() => setDialog({ type: 'new_document' })}><NewDocumentIcon /></button><button type="button" className="open-button" aria-haspopup="dialog" aria-expanded={dialog?.type === 'open_pdf'} onClick={() => setDialog({ type: 'open_pdf' })}>{ui('md.open')}</button><button className="folder-button" disabled={!hasDocument || Boolean(markdown?.unsaved)} title={ui("ui.showTheCurrentPdfInFinderOrFileExplorer")} aria-label={ui("ui.openFolder")} onClick={() => void openCurrentFolder()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7V4h6l2 3h8v2M3 7h6l2 2h10l-2 11H3z" /></svg></button><button className={`quick-save${quickSaveDirty ? ' primary' : ''}`} disabled={!hasDocument || !quickSaveDirty || encrypted || largeBusy} onClick={() => void (markdown ? saveSession(liveSessionRef.current, false, true, false, 'source') : savePdf(false))}>{ui("ui.save")}</button></div>
      <div className="page-controls" role="group" aria-label={ui("ui.page2")} dir="ltr" onPointerDownCapture={() => setMarkdownHistoryTarget('pdf')} onFocusCapture={() => setMarkdownHistoryTarget('pdf')}>
        <button type="button" title={ui('interaction.previous')} aria-label={ui('interaction.previous')} disabled={!pdfAvailable || largeBusy || visiblePage <= 0} onClick={() => goDocumentPage(visiblePage - 1)}>
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M7.5 2.75 4.25 6l3.25 3.25" /></svg>
        </button>
        <div>
          {activeRangeEdit ? <RatioInput aria-label={ui("ui.page2")} min={1} max={totalPages} decimals={0} value={visiblePage + 1} style={{ width: String(totalPages).length + .6 + "ch" }} disabled={!pdfAvailable || largeBusy} onCommit={value => goDocumentPage(value - 1)} /> : <input aria-label={ui("ui.page2")} inputMode="numeric" disabled={!pdfAvailable || largeBusy} value={hasDocument ? currentPage + 1 : 0} style={{ width: `${String(pageCount).length + .4}ch` }} onChange={(event) => { const page = Math.max(0, Math.min(pageCount - 1, Number(event.target.value) - 1)); goDocumentPage(page) }} />}
          <span className="page-count" aria-hidden="true">/</span><span className="page-count">{totalPages}</span>
        </div>
        <button type="button" title={ui('interaction.next')} aria-label={ui('interaction.next')} disabled={!pdfAvailable || largeBusy || visiblePage >= totalPages - 1} onClick={() => goDocumentPage(visiblePage + 1)}>
          <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.5 2.75 7.75 6 4.5 9.25" /></svg>
        </button>
      </div>
      <div className="zoom-controls" role="group" aria-label={ui("ui.scale")}><button title={ui('interaction.zoomOut')} aria-label={ui('interaction.zoomOut')} disabled={!pdfAvailable} onClick={() => setZoom(Math.max(.25, zoom / 1.15))}>−</button><RatioInput key={activeDocumentId} className="zoom-value" aria-label={ui("ui.scale")} value={zoom*100} min={25} max={400} decimals={1} suffix="%" disabled={!pdfAvailable} onCommit={value=>setZoom(value/100)} /><button title={ui('interaction.zoomIn')} aria-label={ui('interaction.zoomIn')} disabled={!pdfAvailable} onClick={() => setZoom(Math.min(4, zoom * 1.15))}>＋</button><button className="fit-control" disabled={!pdfAvailable} onClick={() => activatePageFit('width')} title={ui("ui.fitWidth")} aria-label={ui("ui.fitWidth")}><FitIcon mode="width" /></button><button className="fit-control" disabled={!pdfAvailable} onClick={() => activatePageFit('page')} title={ui("ui.fitPage")} aria-label={ui("ui.fitPage")}><FitIcon mode="page" /></button></div></div>{!isMac && <div className="window-controls"><button className="window-minimize" aria-label={ui("ui.minimizeWindow")} title={ui("ui.minimizeWindow")} onClick={window.desktop.windowMinimize}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M1.5 6.5h9" /></svg></button><button className={maximized ? 'window-restore' : 'window-maximize'} aria-label={maximized ? ui("ui.restoreWindow") : ui("ui.maximizeWindow")} title={maximized ? ui("ui.restoreWindow") : ui("ui.maximizeWindow")} onClick={window.desktop.windowToggleMaximize}>{maximized ? <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 1.5h7v7M1.5 3.5h7v7h-7z" /></svg> : <svg viewBox="0 0 12 12" aria-hidden="true"><rect x="1.5" y="1.5" width="9" height="9" /></svg>}</button><button className="close window-close" aria-label={ui("ui.close")} title={ui("ui.close")} onClick={closeCurrentWindow}><svg viewBox="0 0 12 12" aria-hidden="true"><path d="m2 2 8 8M10 2 2 10" /></svg></button></div>}</header>
    <WindowManagerBar onRestoreArchive={restoreArchive} snapshot={documentTabs} onFocus={switchDocument} onClose={closeDocument} onReorder={reorderDocuments} onDetach={(id, position) => void detachDocument(id, position)} onBeginTransfer={beginDocumentTransfer} onTabDragStateChange={setDraggingDocumentTab} />
    <main className="workspace"><div className={`left-dock${toolPanelCollapsed ? ' collapsed' : ''}`}><nav className="nav-rail">{(['view', 'edit', 'annotate', 'save'] as ModuleKey[]).map((key) => <button key={key} disabled={largeBusy || readOnlyPdf && key !== 'view' || Boolean(rangeSource && !pdfAvailable && key !== 'view')} className={module === key ? 'active' : ''} aria-expanded={module === key ? !toolPanelCollapsed : undefined} aria-label={moduleName(key)} title={moduleTitle(key, encrypted, module, key === module ? toolPanelCollapsed : sidebarPreferences[key] ?? Boolean(markdown))} onClick={() => selectModule(key)}><ModuleIcon module={key} /><span className="nav-module-label">{ui(({ view: "ui.navView", edit: "ui.navEdit", annotate: "ui.navAnnotate", save: "ui.navSave" } as const)[key])}</span></button>)}<button type="button" disabled={!pdfAvailable || readOnlyPdf || largeBusy || printing} className={dialog?.type === 'print' ? 'active' : ''} aria-label={ui("ui.print")} title={ui("ui.print")} onClick={() => showFullRangeDialog('print')}><ModuleIcon module="print" /><span className="nav-module-label">{ui("ui.print")}</span></button><MemoryMonitor savedTabs={savedBackgroundTabs.length} onCloseTabs={closeSavedBackgroundTabs} /><button type="button" className="about-trigger" onClick={() => setAboutOpen(true)} title={ui('about.title')}><span aria-hidden="true">ⓘ</span><span>{ui('about.title')}</span><small>v{APP_VERSION}</small></button></nav>
      <ToolPanel onDocumentInfo={() => setDialog({ type: 'document_info' })} onMemo={() => changeMemo({ open: !memo.open })} memoOpen={memo.open} onCacheSettings={() => setDialog({ type: 'cache_settings' })} onHide={() => saveSidebarCollapsed(module, true)} annotationLabHost={annotationLabHost} platform={window.desktop.platform} module={module} activeTool={tool} mode={viewMode} hasDocument={hasDocument} dirty={canSavePdf} readOnly={readOnlyPdf} largePdf={Boolean(rangeSource)} overlayEdit={Boolean(liveSessionRef.current.largeEdit?.overlay)} onTool={setTool} onMode={setViewMode} onDeletePages={() => showFullRangeDialog('manage_pages')} onMergeFiles={() => void mergeFiles()} onAddImage={() => void beginImagePlacement()} onAddShape={(png) => addGeneratedImage(activeDocumentId, png, `${ui("ui.shape")}.png`, 'ui.shapeReadyToPlace', false)} onPageNumbers={openPageNumbers} onWatermark={openWatermarks} ocrWindowState={ocrDocuments.includes(activeDocumentId) ? dialog?.type === 'ocr' ? 'open' : 'minimized' : 'closed'} onOcr={() => { setOcrDocuments(ids => ids.includes(activeDocumentId) ? ids : [...ids, activeDocumentId]); setDialog({ type: 'ocr' }) }} onSave={(as) => void saveSession(liveSessionRef.current, as, true, false, 'pdf')} pdfAvailable={pdfAvailable && !largeBusy} sourceType={markdown ? documentType(markdown.path) as 'TXT' | 'Markdown' : undefined} sourceDirty={markdown && sourceDirty(markdown)} onSaveSource={as => void saveSession(liveSessionRef.current, as, true, false, 'source')} onExport={() => setDialog({ type: 'page_selection', purpose: 'export' })} exportFormat={exportFormat} exportDpi={exportDpi} pdfExportMode={pdfExportMode} onExportFormat={setExportFormat} onExportDpi={setExportDpi} onPdfExportMode={setPdfExportMode} searchSource={Boolean(markdown)} onSearch={openDocumentSearch} onRecognizeBookmarks={() => setDialog({ type: 'recognize_bookmarks' })} onVisuals={() => toggleReadingTool('visual')} onAbbreviations={() => toggleReadingTool('abbreviation')} onCitations={() => toggleReadingTool('citation')} citationsEnabled={readingTools.citation} visualsEnabled={readingTools.visual} abbreviationsEnabled={readingTools.abbreviation} onGrammar={() => void viewerRef.current?.checkGrammar()} theme={preferences.theme} accent={appAccent} hasCustomAccent={Boolean(preferences.accent)} documentBackground={documentBackground} hasCustomDocumentBackground={Boolean(preferences.documentBackgrounds[documentBackgroundKey])} onTheme={(theme) => setPreferences((value) => { const next = { ...value, theme }; savePreferences(next); return next })} onAccent={(accent) => setPreferences((value) => { const next = { ...value, accent }; savePreferences(next); return next })} onClearAccent={() => setPreferences((value) => { const { accent: _removed, ...next } = value; savePreferences(next); return next })} onDocumentBackground={(background) => setPreferences((value) => { const next = { ...value, documentBackgrounds: { ...value.documentBackgrounds, [documentBackgroundKey]: background } }; savePreferences(next); return next })} onClearDocumentBackground={() => setPreferences((value) => { const { [documentBackgroundKey]: _removed, ...documentBackgrounds } = value.documentBackgrounds; const next = { ...value, documentBackgrounds }; savePreferences(next); return next })} selection={selection} selectionKey={selection ? `${activeDocumentId}:${selection.segments?.map((segment) => `${segment.pageIndex}:${segment.rects.map((rect) => `${rect.x},${rect.y},${rect.width},${rect.height}`).join(';')}`).join('|') || `${selection.pageIndex}:${selection.rects.map((rect) => `${rect.x},${rect.y},${rect.width},${rect.height}`).join(';')}`}` : undefined} labDocumentKey={modelRef.current?.filePath || liveSessionRef.current.filePath} documentSessionKey={activeDocumentId} annotationSuggestionsEnabled={annotationSuggestionsEnabled} suggestionRequest={annotationSuggestionRequest} onAnnotationSuggestionRequestConsumed={consumeAnnotationSuggestionRequest} onAnnotationSuggestionsEnabledChange={toggleAnnotationSuggestions} getLabDocument={getLabDocument} onAddAiAnnotation={addAiAnnotation} onAddFullReview={addFullReviewAnnotation} onAddAnnotationSuggestion={addAnnotationSuggestion} onCopy={(content) => void copyAiResponse(content)} /></div>
      {pdfAvailable && !activeRangeEdit && bookmarks.length > 0 && <BookmarkPanel bookmarks={bookmarks} collapsed={bookmarkPanelCollapsed} activeId={activeBookmarkId} readOnly={readOnlyPdf} onToggle={toggleBookmarkPanel} onNavigate={navigateBookmark} onEdit={renameBookmark} onDelete={deleteBookmark} />}
      {markdown ? <MarkdownWorkspace ref={markdownWorkspaceRef} key={activeDocumentId} onSearchPdf={() => viewerRef.current?.openSearch()} onClosePdfSearch={() => viewerRef.current?.closeSearch()} document={markdown} background={documentBackground} foreground={contrastText(documentBackground, true)} onViewChange={setMarkdownView} onSelection={selectSourceRange} onEncoding={changeSourceEncoding} rendering={markdownRendering} error={markdownError ? ui('md.error') : undefined} onChange={changeMarkdown} onHistory={sourceHistory} onHistoryTarget={setMarkdownHistoryTarget} historyTarget={markdownHistoryTarget} selectionRequest={markdownSelection} pdfMode={viewMode} pdfPageCount={pageCount} pdfPage={currentPage} onPdfNavigate={(page, offset) => viewerRef.current?.goToPage(page, offset)} onCompositionChange={setMarkdownComposing} onSaveSource={as => void saveSession(liveSessionRef.current, as, true, false, 'source')} onSavePdf={() => void saveSession(liveSessionRef.current, true, true, false, 'pdf')} onRefresh={() => void refreshMarkdown(activeDocumentId, true)}>{documentWorkspace}</MarkdownWorkspace> : documentWorkspace}
      {module === 'annotate' && pdfAvailable && <AnnotationPanel pageOffset={activeRangeEdit?.page} focusToken={annotationFocusToken} collapsed={annotationPanelCollapsed} annotationAuthor={preferences.annotationAuthor} showAnnotationAuthors={preferences.showAnnotationAuthors} showAnnotationDates={preferences.showAnnotationDates} theme={preferences.theme} accent={appAccent} onAuthorSettings={(annotationAuthor, showAnnotationAuthors, showAnnotationDates) => setPreferences((value) => { const next = { ...value, annotationAuthor, showAnnotationAuthors, showAnnotationDates }; savePreferences(next); return next })} onToggle={() => saveSidebarCollapsed('annotationList', !annotationPanelCollapsed)} annotations={annotations} selectedId={selectedAnnotation} selectedIds={selectedAnnotationIds} onSelectRange={selectAnnotationRange} onSelect={selectAnnotation} onEdit={editAnnotation} onReply={replyAnnotation} onDelete={deleteAnnotations} />}
    </main><footer><span dir="auto">{visibleStatus}</span><span className="copyright">© 2026 github@leyuwei</span><span className={markdown ? 'text-document-statistics' : 'pdf-document-statistics'} title={markdown ? ui('text.countHint') : undefined}>{markdown ? <><b>{t('text.words', { count: sourceWords.toLocaleString() })}</b><b>{t('text.selectedWords', { count: selectedSourceWords.toLocaleString() })}</b><b>{(markdown.encoding || 'utf-8').toUpperCase()}</b></> : hasDocument ? <>{selection?.text && <span className="pdf-selection-statistics"><b className="pdf-selection-count" title={ui('text.countHint')}>{t('guide.selectionCount', { count: pdfSelectionWords.toLocaleString() })}</b><span className="pdf-selected-text" dir="auto">{ui('ui.selected3')}{selection.text.slice(0, 45)}{selection.text.length > 45 ? '…' : ''}</span></span>}<span className="pdf-page-information" dir="auto">{t('footer.page', { pages: totalPages, page: visiblePage + 1 })}</span></> : ui("ui.noDocumentOpen")}</span></footer>
    {draggingFile && <div className="drop-overlay"><div><b>{ui('md.drop')}</b><span>{hasDocument ? ui("ui.aNewDocumentTabWillOpenInThisWindow") : ui("ui.theDocumentWillOpenInThisTab")}</span></div></div>}
    {draggingDocumentTransfer && <div className="document-transfer-overlay"><div><b>{ui("ui.dropToMoveIntoDocumentTabs")}</b><span>{ui("ui.theCurrentPdfWillReturnHereFromItsSeparateWindow")}</span></div></div>}
    {dialog?.type === 'annotation' && <AnnotationDialog key={dialog.value.annotationId || 'new'} aiSuggestionsEnabled={annotationSuggestionsEnabled} state={dialog.value} onSuggestionEnd={endAnnotationSuggestion} onSuggest={(value, editor) => { const annotation = modelRef.current?.annotations().find(item => item.id === dialog.value.annotationId); if (annotation) requestAnnotationSuggestion({ ...annotation, content: value.content }, editor) }} onCancel={() => { const resolve = annotationResolve.current; annotationResolve.current = undefined; setDialog(null); resolve?.(null) }} onSubmit={(value) => { const resolve = annotationResolve.current; annotationResolve.current = undefined; setDialog(null); resolve?.(value) }} />}
    {dialog?.type === 'text' && <TextDialog initial={dialog.initial} edit={dialog.edit} onCancel={() => { setDialog(null); textResolve.current?.(null) }} onSubmit={(value) => { setDialog(null); textResolve.current?.(value) }} />}
    {memoKey && memo.open && <DocumentMemo key={memoKey} storageKey={memoKey} text={memo.text} onChange={text => changeMemo({ text })} onClose={() => changeMemo({ open: false })} />}
    {dialog?.type === 'document_info' && <DocumentInfo key={activeDocumentId} model={rangeSource ? undefined : modelRef.current} viewer={activeRangeEdit ? undefined : viewerDocument}
      filename={markdown ? modelRef.current?.fileName || documentName : documentName} bytes={rangeSource?.length || data?.byteLength}
      pages={pageCount} encrypted={encrypted} security={security}
      canProtect={!rangeSource && !!data} onClose={() => setDialog(null)} onSave={async (changes, fonts, protection) => {
        const session = liveSessionRef.current
        if (protection || fonts.remove.length) {
          await runDocumentOperation(session.id, async () => {
            if (!session.data) throw new Error('info.invalid')
            let bytes = session.model?.bytes || session.data
            if (session.model && (Object.keys(changes).length || fonts.remove.length || fonts.add.length)) {
              const copy = await PdfDocumentModel.load(bytes)
              await copy.updateDocumentInfo(changes, fonts)
              bytes = (await copy.prepareSave(preferences.annotationAuthor)).data
            }
            const result = await window.desktop.savePdf({data:bytes,currentPath:session.model?.filePath || session.filePath,saveAs:true,copyOnly:true,protection})
            if (result.status === 'save-as-required') throw new Error('info.copyOnly')
            if (result.status === 'saved' && activeDocumentIdRef.current === session.id) {
              setStatus(`已保存 · ${result.path}`)
              setDialog(current => current?.type === 'document_info' ? null : current)
            }
          })
          return
        }
        if (!await mutate(model => model.updateDocumentInfo(changes,fonts), ui('info.title'), false)) return
        if (await saveSession(session, false, true, false, 'pdf')) setDialog(current => current?.type === 'document_info' ? null : current)
      }} />}
    {dialog?.type === 'cache_settings' && <CacheSettings onClose={() => setDialog(null)} onResetDocumentPreferences={resetDocumentPreferences} />}
    {translationTask && <TranslationDialog sourceDocument={Boolean(translationTask.sourceTarget)} source={translationTask.source} target={AI_LANGUAGE_NAMES[translationTask.target]} result={translationTask.result} busy={translationTask.busy} adding={translationTask.adding} error={translationTask.error} recovery={Boolean(translationTask.progress?.recovery)} onCancel={closeTranslation} onRetry={() => void requestTranslation(translationTask.selection, translationTask.target, translationTask.context, translationTask.sourceTarget)} onAdd={() => void addTranslationHighlight()} />}
    <ButtonHints/>
    <ResourceDownloadDialog/>
    <AppUpdateDownload/>
    {guideOpen && <FeatureGuide ready={windowDocumentReady} onStart={openGuidePractice} onStep={showGuideStep} onAction={performGuideAction} onClose={() => { markGuideSeen(); setGuideOpen(false) }} />}
    {aboutOpen && <AboutDialog version={APP_VERSION} onClose={() => setAboutOpen(false)} onGuide={() => { setAboutOpen(false); setGuideOpen(true) }} />}
    {security && (security.encrypted || security.signatures.length > 0) && <PdfSecurityNotice security={security} busy={securityConversionBusy} onForceEditableCopy={() => void forceEditableCopy()} />}
    {documentTabs.documents.filter(({ id }) => ocrDocuments.includes(id)).map(({ id }) => <OcrDialog key={id} hidden={id !== activeDocumentId || dialog?.type !== 'ocr'} pageCount={id === activeDocumentId ? pageCount : sessionsRef.current.get(id)?.pageCount || 0} currentPage={id === activeDocumentId ? currentPage : sessionsRef.current.get(id)?.currentPage || 0} onMinimize={() => setDialog(null)} onClose={() => { setOcrDocuments(ids => ids.filter(value => value !== id)); if (id === activeDocumentId) setDialog(null) }} onRecognize={recognizeDocument} />)}
    {dialog?.type === 'page_numbers' && <PageNumberDialog initial={dialog.initial} existingCount={dialog.existingCount} pageCount={pageCount} onCancel={() => setDialog(null)} onSubmit={(value) => { setDialog(null); void mutate((model) => model.addPageNumbers(value, (text, rect, style) => styledTextRaster(text, rect, { style })), '页码已添加到全部页面，可按 Ctrl/⌘Z 撤销') }} onDelete={() => { setDialog(null); void mutate((model) => model.deletePageNumbers(), '已删除添加的页码，可按 Ctrl/⌘Z 撤销') }} />}
    {dialog?.type === 'watermark' && data && <WatermarkDialog data={previewData || data} currentPage={currentPage} initial={dialog.initial} existingCount={dialog.existingCount} pageCount={pageCount} onCancel={() => setDialog(null)} onSubmit={(value) => { setDialog(null); void watermarkRaster(value).then((raster) => mutate((model) => model.addWatermarks(value, raster), ui('ui.watermarksApplied'))).catch(showError) }} onDelete={() => { setDialog(null); void mutate((model) => model.deleteWatermarks(), ui('ui.watermarksRemoved')) }} />}
    {dialog?.type === 'password' && <PdfPasswordDialog state={dialog.value} onCancel={() => { setDialog(null); passwordResolve.current?.(null) }} onSubmit={(value) => { setDialog(null); passwordResolve.current?.(value) }} />}
    {dialog?.type === 'secure_storage_notice' && <SecureStorageNoticeDialog onCancel={() => { setDialog(null); secureStorageResolve.current?.(false) }} onContinue={() => { setDialog(null); secureStorageResolve.current?.(true) }} />}
    {dialog?.type === 'save_as_required' && <SaveAsRequiredDialog target={dialog.target} onCancel={() => setDialog(null)} onSaveAs={() => { setDialog(null); void savePdf(true) }} />}
    {dialog?.type === 'new_document' && <NewDocumentDialog busy={creatingDocument} onCancel={() => { setDialog(null); window.document.querySelector<HTMLButtonElement>('.new-document-button')?.focus() }} onCreate={type => void createTextDocument(type)} />}
    {dialog?.type === 'open_pdf' && <OpenPdfDialog recent={recentFiles} onCancel={() => setDialog(null)} onOpen={(path) => { setDialog(null); void openPath(path) }} onBrowse={() => { setDialog(null); void chooseOpen() }} onClear={() => void clearRecentFiles(true)} />}
    {dialog?.type === 'manage_pages' && (data || viewerDocument) && <PageManagerDialog rangeSource={rangeSource} sourceDocument={rangeSource || previewData === data ? viewerDocument : undefined} data={previewData || data} pageCount={pageCount} currentPage={currentPage} onCancel={() => setDialog(null)} onSubmit={applyStoryboard} />}
    {dialog?.type === 'merge_destination' && <UnsavedCloseDialog title={ui('ui.mergePdfFromFiles')} message={ui('ui.mergeDestinationQuestion')} saveLabel={ui('ui.insertIntoCurrentDocument')} discardLabel={ui('ui.createNewMergedDocument')} onDecision={(decision) => { setDialog(null); if (decision !== 'cancel') void chooseMergeFiles(decision === 'discard') }} />}
    {dialog?.type === 'merge_files' && <MergeFilesDialog files={dialog.files} pageCount={dialog.pageCount} creating={dialog.creating} onCancel={() => setDialog(null)} onSubmit={(result) => { setDialog(null); void confirmMergeFiles(result.files, result.insertion, dialog.creating) }} />}
    {dialog?.type === 'convert_drop' && <ConfirmDialog title={ui('ui.convertDroppedFileTitle')} message={t('ui.convertDroppedFileMessage', { name: dialog.name })} confirmLabel={ui('ui.convertDroppedFileConfirm')} destructive={false} onCancel={() => setDialog(null)} onConfirm={() => { const path = dialog.path; setDialog(null); void convertDroppedFile(path) }} />}
    {dialog?.type === 'page_selection' && <PageSelectionDialog purpose={dialog.purpose} pageCount={pageCount} currentPage={currentPage} onCancel={() => setDialog(null)} onSubmit={(pages) => { setDialog(null); void exportPages(pages) }} />}
    {dialog?.type === 'recognize_bookmarks' && <BookmarkRecognitionDialog existingCount={countBookmarks(bookmarks)} onPreview={previewRecognizedBookmarks} onCancel={() => setDialog(null)} onApply={writeRecognizedBookmarks} onDeleteAll={deleteAllBookmarks} />}
    {dialog?.type === 'crop_confirm' && <ConfirmDialog message={ui("ui.cropTheCurrentPageToTheSelectedArea")} onCancel={() => setDialog(null)} onConfirm={() => { const crop = dialog; setDialog(null); void mutate((value) => value.cropPage(crop.pageIndex, crop.rect), '页面已裁切；如需继续裁切，请再次点击“框选裁切页面”'); setTool('none') }} />}
    {dialog?.type === 'confirm' && <ConfirmDialog message={dialog.message} title={dialog.title} confirmLabel={dialog.confirmLabel} destructive={dialog.destructive} onCancel={() => { setDialog(null); confirmResolve.current?.(false); confirmResolve.current = undefined }} onConfirm={() => { setDialog(null); confirmResolve.current?.(true); confirmResolve.current = undefined }} />}
    {dialog?.type === 'unsaved_close' && <UnsavedCloseDialog message={dialog.message} title={dialog.title} discardLabel={dialog.discardLabel} saveLabel={dialog.saveLabel} onDecision={(decision) => { setDialog(null); closeDecisionResolve.current?.(decision); closeDecisionResolve.current = undefined }} />}
    {dialog?.type === 'print' && (data || viewerDocument) && <PrintDialog data={previewData || data} sourceDocument={rangeSource ? viewerDocument : undefined} rangeSource={rangeSource} pageCount={pageCount} currentPage={currentPage} printers={printers} printersLoading={printersLoading} printerError={printerError} onRefreshPrinters={() => void refreshPrinters()} onOpenPrinterSettings={window.desktop.platform === 'win32' ? (printerName) => window.desktop.openPrinterSettings(printerName) : undefined} onCancel={() => setDialog(null)} onSubmit={(pages, options, printerName, sides) => { setDialog(null); void printPdf(pages, options, printerName, sides) }} />}
    {errorMessage && <ErrorDialog message={errorMessage} onClose={() => setErrorMessage(undefined)} />}
    {availableUpdate && <UpdateDialog update={availableUpdate} onLater={() => setAvailableUpdate(undefined)} onSkip={() => { const version = availableUpdate.latestVersion; setAvailableUpdate(undefined); void window.desktop.skipUpdateVersion(version) }} onDownload={() => { if(availableUpdate.canDownload){setAvailableUpdate(undefined);void window.desktop.downloadUpdate().catch(()=>setErrorMessage(ui('updates.unavailable')));return} const url = availableUpdate.releaseUrl; setAvailableUpdate(undefined); void window.desktop.openReleasePage(url) }} />}
    <Toast message={status.startsWith('操作失败') ? visibleStatus : ''} />
    {insight && <div ref={insightFloating.ref} className="insight-panel" style={insightFloating.style ? {...insightFloating.style,right:'auto',bottom:'auto'} : undefined}><header {...insightFloating.dragHandlers}><div><b>{insightTitle}</b><small>{insight.notice || (insight.hits.length ? t('insight.items', { count: insight.hits.length }) : ui("ui.noMatchingItemsFound"))}</small></div><button type="button" onClick={() => { setInsight(undefined) }} aria-label={ui("ui.closeResults")} title={ui("ui.close")}>×</button></header><div className="insight-list">{insight.hits.map((hit, index) => <button type="button" key={`${hit.pageIndex}-${index}`} onClick={() => { setMarkdownHistoryTarget('pdf'); if (hit.rects?.length) viewerRef.current?.focusVisual(hit.pageIndex, hit.rects); else if (hit.anchor) viewerRef.current?.focusText(hit.pageIndex, hit.anchor, hit.anchorOccurrence || 0); else if (insight.kind === 'visual') viewerRef.current?.focusVisual(hit.pageIndex); else viewerRef.current?.goToPage(hit.pageIndex) }}><b>{t('insight.page', { page: hit.pageIndex + 1, label: translateUiText(hit.label) })}</b><span className={'message' in hit ? 'grammar-result-copy' : undefined}>{'message' in hit && hit.message && <><strong>{hit.message}</strong><br/></>}{'reference' in hit ? hit.reference : translateUiText(hit.context)}{'replacement' in hit && hit.replacement && <em>{ui('grammar.suggested')}: {hit.replacement}</em>}</span></button>)}</div></div>}
  </div>
}
