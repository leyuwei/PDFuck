import { VisualReferencePreview } from './VisualReferencePreview'
import { indexVisualReferences, type VisualReferenceIndex, type VisualReferenceTarget } from '../lib/visual-references'
import { RatioInput } from './RatioInput'
import { insertionMarkerRect, insertionMarkerShape } from '../lib/insertion-marker'
import { SIDEBAR_RESIZE_END } from '../lib/sidebar-resize'
import { ScrollPageHint } from './ScrollPageHint'
import { ensureFeatureResources } from '../lib/feature-resources'
import { grammarPassages, grammarIssue } from '../lib/grammar-passages'
import { revealFocusRect } from '../lib/focus-navigation'
import { bookmarkFocusRects } from '../lib/bookmark-focus'
import { READING_TOOLS_OFF, type ReadingTools, type ReadingTool } from '../lib/reading-tools'
import { textLinkMatches, visualReferenceMatches } from '../lib/text-link-matches'
import { applyMatrix, type Matrix } from '../lib/page-coordinates'
import { classifyPageMargins, marginSamples, type MarginSample } from '../lib/page-margins'
import { SearchPanel, SearchSelectionBadge, type SearchPanelHandle } from './SearchPanel'
import { firstSearchResult, searchRectVisible, type SearchMatch } from '../lib/pdf-search'
import { AnnotationContent, AiAnnotationBadge } from './AnnotationContent'
import { AnnotationStatusControls, InlineAnnotation, PageAnnotationSummary } from './InlineAnnotation'
import { useAnnotationView } from '../lib/annotation-preferences'
import { normalizeTextSpacing } from '../../../shared/text-spacing'
import { createPortal } from 'react-dom'
import { ContextMenu } from './ContextMenu'
import { Fragment, forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { AnnotationMode, getDocument, getRangeDocument, normalizeUnicode, OPS, PDFJS_CANVAS_MAX_AREA_IN_BYTES, type PDFDocumentProxy, type PDFPageProxy } from '../lib/pdfjs'
import { nativePagePreferred, paintNativePdfPage } from '../lib/range-page-render'
import { pdfPasswordFailure, type PdfPasswordFailure } from '../lib/pdf-password'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import type { AnnotationRecord, AnnotationReply, CanvasAction, EditableTextRegion, ImageDraft, ImageObjectRecord, PdfBookmark, PdfPoint, PdfRect, TextObjectRecord, TextSelection, TextStyle, Tool, ViewMode } from '../types'
import { normalizeRect, rectsOverlap, rectUnion } from '../lib/geometry'
import { detectPageVisuals, isolateVisualWords, pageGraphics, type PageVisual } from '../lib/page-visuals'
import { PdfFormFields } from './PdfFormFields'
import { figureContentBounds, renderFigureRegion } from '../lib/figure-region'
import { adjustCropRect, protectCropBounds, type CropHandle } from '../lib/crop-geometry'
import { saveCropMargin, useCropMargin } from '../lib/crop-preferences'
import { captureZoomAnchor, ZoomScrollAnchor, type ZoomAnchor } from './ZoomScrollAnchor'
import { imageRotationForPointer, moveImageRect, resizeImageRect, rotateImageVector, rotatedImageBounds, type ImageResizeHandle } from '../lib/image-geometry'
import { caretForTextPosition, insertionPointAt, moveTextPosition, moveTextPositionByLine, textCaretAtPoint, textItemsToEditableRegions, textItemsToWordBoxes, textSelectionBetween, textSelectionForQuery, type PdfFontDetails, type TextPosition, type WordBox } from '../lib/text-layout'
import { isImeCompositionKey } from '../lib/keyboard-input'
import { selectionTextItems } from '../lib/selection-text-items'
import { canvasOutputScale, singlePageWheelDecision, virtualPageSpacerHeight, wheelZoom } from '../lib/rendering'
import { AnnotationIcon } from './AnnotationIcon'
import { AnnotationHoverHint } from './AnnotationHoverHint'
import { sampleCanvasRegionColors } from '../lib/page-text-color'
import { pageTextCaretOffsetAt, pageTextPreservesStyle, pageTextRegionHasReplacement } from '../lib/page-text-edit'
import { nativeTextFont } from '../lib/native-page-text'
import { PAGE_TEXT_BLOCK_PREFIX } from '../lib/page-text-blocks'
import { fontCssFamily, fontOptionsFor, normalizeFontFamily } from '../lib/text-fonts'
import { AnnotationColorPicker } from './AnnotationControls'
import { abbreviationLinks, citationLinks, visualHits, type CitationLink, type GrammarIssue, type InsightHit, type PageTextSnapshot } from '../lib/document-insights'
import { readingOffsetForPage, scrollTopForReadingPosition } from '../lib/reading-position'
import { pagePointerLossCancelsDrag, pageToolUsesPointerCapture } from '../lib/pointer-capture'
import type { PdfRangeSource, ReadingPosition } from '../../../shared/contracts'
import { bindTextSelectionToPage, bodySelectionBetween, mergePageTextSelections, type CrossPageSelection, type PageTextSelection } from '../lib/page-text-selection'
import { translationContextForSelection } from '../lib/automatic-annotation-context'
import { t, translateUiText, ui, useInterfaceLanguage } from '../lib/i18n'
import { shortcutLabel } from '../lib/platform-shortcuts'
import { reviewPageText, type AutomaticAnnotationSourcePage } from '../lib/automatic-annotation'
import { automaticPageContext, type AutomaticAnnotationContextRequest, type AutomaticAnnotationContextResult } from '../lib/automatic-annotation-context'
import { annotationSourceForPage, type AnnotationSourcePassage } from '../lib/annotation-source'
import { bookmarkLinesFromWords, recognizeBookmarkCandidates, type BookmarkRecognitionOptions, type RecognizedBookmark } from '../lib/bookmark-recognition'
import { pdfJsBookmarks } from '../lib/pdfjs-bookmarks'
import { pdfPageLinks, type PdfLinkTarget, type PdfPageLink } from '../lib/pdfjs-links'
import { loadPageLayoutOverride, savePageLayoutOverride, type PageLayoutOverride } from '../lib/page-layout-overrides'
import { DOCUMENT_PREFERENCES_RESET_KEY } from '../lib/app-preferences'

const EMPTY_CITATIONS: CitationLink[] = []

function searchBoxes(rects: PdfRect[]): string {
  return rects.map(({ x, y, width, height }) => `M${x} ${y}h${width}v${height}h${-width}Z`).join(' ')
}

export interface ViewerHandle { insertionLayouts(): Promise<Array<{ id: string; rect: PdfRect }>>; captureFigure(pageIndex: number, rect: PdfRect): Promise<string>; fitWidth(): void; fitPage(): void; goToPage(pageIndex: number, position?: number): void; focusBookmark(bookmark: PdfBookmark): void; clearSelection(): void; focusAnnotation(id: string, pageIndex: number): void; focusText(pageIndex: number, text: string, occurrence?: number): void; focusVisual(pageIndex: number, rects?: PdfRect[]): void; documentText(): Promise<string>; autoAnnotationPages(pageIndices?: number[]): Promise<AutomaticAnnotationSourcePage[]>; annotationSourceContext(request: AutomaticAnnotationContextRequest): Promise<AnnotationSourcePassage[]>; automaticAnnotationContext(request: AutomaticAnnotationContextRequest, level: number): Promise<AutomaticAnnotationContextResult>; recognizeBookmarks(options: BookmarkRecognitionOptions): Promise<RecognizedBookmark[]>; openSearch(initialQuery?: string): void; closeSearch(): void; showVisuals(): void; hideVisuals(): void; lookupAbbreviations(): void; linkCitations(): void; clearCitations(): void; checkGrammar(): void }

function centerPageHorizontally(viewport: HTMLElement, page: HTMLElement) {
  const viewportBounds = viewport.getBoundingClientRect(), pageBounds = page.getBoundingClientRect()
  viewport.scrollLeft += pageBounds.left + pageBounds.width / 2 - (viewportBounds.left + viewport.clientLeft + viewport.clientWidth / 2)
}

interface ViewerProps {
  notice?: ReactNode
  data?: Uint8Array
  rangeSource?: PdfRangeSource
  pageBackdrop?: string
  password?: string
  onRangePassword?(source: PdfRangeSource, reason: PdfPasswordFailure): Promise<string | undefined>
  mode: ViewMode
  activeTool: Tool
  annotations: AnnotationRecord[]
  focusedAnnotationId?: string
  annotationFocusToken: number
  textObjects: TextObjectRecord[]
  imageObjects: ImageObjectRecord[]
  imageDraft?: ImageDraft
  imageDraftBusy?: boolean
  editableTextObjects: boolean
  annotationMode: boolean
  zoom: number
  fitWidthRequest: number
  fitPageRequest: number
  currentPage: number
  initialReadingPosition?: ReadingPosition
  onZoomChange(zoom: number): void
  onPageChange(pageIndex: number): void
  onReadingPositionChange(position: ReadingPosition): void
  onDocumentReady(pageCount: number, document?: PDFDocumentProxy): void
  onDocumentBookmarks?(bookmarks: PdfBookmark[]): void
  onAction(action: CanvasAction): void | Promise<void | boolean>
  onSelectionChange(pageIndex: number, selection?: TextSelection): void
  onCopyText(text: string): void
  translationEnabled?: boolean
  onTranslateSelection?(selection: TextSelection, context?: string): void
  onAnnotationReply(id: string, reply?: AnnotationReply): void
  onAnnotationMove(id: string, dx: number, dy: number): void
  onAnnotationSelect(annotation: AnnotationRecord, options?: { additive?: boolean; range?: boolean }): void
  onAnnotationEdit(annotation: AnnotationRecord): void
  onAnnotationColor(annotation: AnnotationRecord, color: string): void
  onAnnotationDelete(annotation: AnnotationRecord): void
  onTextObjectMove(id: string, dx: number, dy: number): void
  onTextObjectResize(textObject: TextObjectRecord, rect: PdfRect): void
  onTextObjectEdit(textObject: TextObjectRecord): void
  onTextObjectDelete(id: string): void
  onImageEdit(image: ImageObjectRecord): void
  onImageDraftChange(draft: ImageDraft): void
  onImageDraftConfirm(): void
  onImageDraftCancel(): void
  onImageDraftDelete(): void
  onError(error: Error): void
  readingTools?: ReadingTools
  readingRequest?: {kind:ReadingTool;token:number}
  onInsight(kind: 'visual' | 'citation' | 'grammar' | 'abbreviation', hits: InsightHit[] | CitationLink[] | GrammarIssue[], notice?: string): void
}

interface PageTextPosition { pageIndex: number; position: TextPosition }
interface PdfCaretRange { anchor: PageTextPosition; focus: PageTextPosition; preferredX?: number }

interface PageProps {
  initialSize?: { width: number; height: number }
  rangeSource?: PdfRangeSource
  pageBackdrop?: string
  schedulePaint?: (paint: () => Promise<void>) => Promise<void>
  inlineAnnotationId?: string
  inlineMode: boolean
  annotationMarkdown: boolean
  onInlineClose(): void
  document: PDFDocumentProxy
  pageIndex: number
  zoom: number
  renderZoom: number
  tool: Tool
  annotations: AnnotationRecord[]
  nativeAnnotationIds?: Set<string>
  focusedAnnotationId?: string
  annotationFocusToken: number
  textObjects: TextObjectRecord[]
  imageObjects: ImageObjectRecord[]
  imageDraft?: ImageDraft
  imageDraftBusy?: boolean
  editableTextObjects: boolean
  activePage: boolean
  annotationMode: boolean
  onAction(action: CanvasAction): void | Promise<void | boolean>
  onSelectionChange(selection?: TextSelection, anchor?: TextPosition, focus?: TextPosition): void
  caretPosition?: TextPosition
  onTextKeyDown(event: React.KeyboardEvent): void
  onTextMap(pageIndex: number, words: WordBox[], visuals: PageVisual[]): void
  onCrossSelectionStart(pageIndex: number, position?: TextPosition, extend?: boolean): void
  onCrossSelectionMove(pageIndex: number, clientX: number, clientY: number): void
  onCrossSelectionEnd(pageIndex: number, clientX: number, clientY: number, cancel?: boolean): void
  externalSelection?: TextSelection
  crossSelection?: CrossPageSelection
  crossSelecting: boolean
  showSelectionToolbar: boolean
  selectionCancelToken: number
  onCopyText(text: string): void
  translationEnabled?: boolean
  onTranslateSelection?(selection: TextSelection, context?: string): void
  onAnnotationReply(id: string, reply?: AnnotationReply): void
  onAnnotationMove(id: string, dx: number, dy: number): void
  onAnnotationSelect(annotation: AnnotationRecord, options?: { additive?: boolean; range?: boolean }): void
  onAnnotationEdit(annotation: AnnotationRecord): void
  onAnnotationColor(annotation: AnnotationRecord, color: string): void
  onAnnotationDelete(annotation: AnnotationRecord): void
  onTextObjectMove(id: string, dx: number, dy: number): void
  onTextObjectResize(textObject: TextObjectRecord, rect: PdfRect): void
  onTextObjectEdit(textObject: TextObjectRecord): void
  onTextObjectDelete(id: string): void
  onImageEdit(image: ImageObjectRecord): void
  onImageDraftChange(draft: ImageDraft): void
  onImageDraftConfirm(): void
  onImageDraftCancel(): void
  onImageDraftDelete(): void
  onImageDraftPage(pageIndex: number): void
  onSize(pageIndex: number, size: { width: number; height: number }): void
  onError(error: Error): void
  onLink(target: PdfLinkTarget): void
  citationHits: CitationLink[]
  visualReferenceIndex: VisualReferenceIndex
  onVisualReference(target: VisualReferenceTarget, trigger: HTMLButtonElement): void
  textFocus?: { text: string; occurrence: number; caseSensitive: boolean; ignoreWhitespace: boolean; token: number }
  searchOutlines?: SearchMatch[]
  activeSearchMatch?: SearchMatch
  onRevealSearchRegion(area: PdfRect): void
  showVisualRegions: boolean
  visualFocus?: { rects?: PdfRect[]; token: number }
}

function insertionPoint(words: WordBox[], point: PdfPoint): PdfPoint {
  return insertionPointAt(words, point)
}

function openSelectionPolish() {
  window.dispatchEvent(new Event('pdfuck:open-ai-polish'))
}

function SelectionAnnotationToolbar({ selection, zoom, pageSize, onChoose }: { selection: TextSelection; zoom: number; pageSize: { width: number; height: number }; onChoose(tool: Tool): void }) {
  useInterfaceLanguage()
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number; offset: { x: number; y: number } } | undefined>(undefined)
  const bounds = rectUnion(selection.rects)
  useEffect(() => { setOffset({ x: 0, y: 0 }) }, [selection.text, bounds.x, bounds.y, bounds.width, bounds.height])
  const width = 272, height = 40
  const baseLeft = Math.max(5, Math.min(pageSize.width * zoom - width - 5, (bounds.x + bounds.width / 2) * zoom - width / 2))
  const baseTop = bounds.y * zoom >= height + 8 ? bounds.y * zoom - height - 7 : Math.min(pageSize.height * zoom - height - 5, (bounds.y + bounds.height) * zoom + 7)
  const beginDrag = (event: React.PointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault(); event.stopPropagation(); drag.current = { x: event.clientX, y: event.clientY, offset }; event.currentTarget.setPointerCapture(event.pointerId)
  }
  const moveDrag = (event: React.PointerEvent) => {
    if (!drag.current) return
    event.preventDefault(); event.stopPropagation()
    const nextX = event.clientX - drag.current.x + drag.current.offset.x, nextY = event.clientY - drag.current.y + drag.current.offset.y
    setOffset({ x: Math.max(5 - baseLeft, Math.min(pageSize.width * zoom - width - 5 - baseLeft, nextX)), y: Math.max(5 - baseTop, Math.min(pageSize.height * zoom - height - 5 - baseTop, nextY)) })
  }
  const finishDrag = (event: React.PointerEvent) => {
    if (!drag.current) return
    event.stopPropagation(); drag.current = undefined
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const tools: Array<{ tool: Tool; label: string; kind: 'highlight' | 'replace' | 'delete_text' | 'underline' | 'note' | 'insert' }> = [
    { tool: 'highlight', label: ui("ui.highlightText"), kind: 'highlight' }, { tool: 'replace', label: ui("ui.replaceText"), kind: 'replace' }, { tool: 'delete_text', label: ui("ui.deleteText"), kind: 'delete_text' }, { tool: 'underline', label: ui("ui.underlineText"), kind: 'underline' }, { tool: 'note', label: ui("ui.note"), kind: 'note' }, { tool: 'insert', label: ui("ui.insertText"), kind: 'insert' }
  ]
  return <div className="selection-annotation-toolbar" style={{ left: baseLeft + offset.x, top: baseTop + offset.y }} onPointerDown={(event) => event.stopPropagation()} onPointerCancel={finishDrag} onLostPointerCapture={finishDrag}>
    <button type="button" className="selection-toolbar-grip" aria-label={ui("ui.dragAnnotationToolbar")} title={ui("ui.dragToolbar")} onPointerDown={beginDrag} onPointerMove={moveDrag} onPointerUp={finishDrag}>⠿</button>
    {tools.map((item) => <button type="button" key={item.tool} className="selection-toolbar-button" aria-label={item.label} title={item.label} onClick={(event) => { event.stopPropagation(); onChoose(item.tool) }}><AnnotationIcon kind={item.kind} size={18} /></button>)}
    <button type="button" className="selection-toolbar-button" aria-label={ui("ui.aiPolish")} title={`${ui("ui.aiPolish")} (${shortcutLabel('aiPolish', window.desktop.platform)})`} onClick={(event) => { event.stopPropagation(); openSelectionPolish() }}><AnnotationIcon kind="ai_polish" size={18} /></button>
  </div>
}

function InsertionMarker({ width, height }: { width: number; height: number }) {
  const { triangle, stroke } = insertionMarkerShape(width, height), center = width / 2
  return <svg viewBox={`0 0 ${width} ${height}`} width="100%" height="100%" aria-hidden="true"><path d={`M${center} ${stroke / 2}V${height - triangle}`} fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round"/><path d={`M0 ${height}L${center} ${height - triangle}L${width} ${height}Z`} fill="currentColor"/></svg>
}

function AnnotationOverlay({ annotation, zoom, focused, focusToken, suppressHint, onMove, onSelect, onEdit, onContext }: { annotation: AnnotationRecord; zoom: number; focused: boolean; focusToken: number; suppressHint: boolean; onMove(id: string, dx: number, dy: number): void; onSelect(annotation: AnnotationRecord, options?: { additive?: boolean; range?: boolean }): void; onEdit(annotation: AnnotationRecord): void; onContext(annotation: AnnotationRecord, clientX: number, clientY: number): void }) {
  const [hint, setHint] = useState(false)
  const anchor = useRef<HTMLDivElement>(null)
  const closeHint = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearTimeout(closeHint.current), [])
  const showHint = () => { window.clearTimeout(closeHint.current); setHint(true) }
  const hideHint = () => {
    window.clearTimeout(closeHint.current)
    closeHint.current = window.setTimeout(() => setHint(false), 150)
  }
  const showContent = hint && !suppressHint && Boolean(annotation.content)
  const bounds = rectUnion(annotation.rects)
  const drag = useRef<{ pointerId: number; x: number; y: number } | null>(null)
  const note = annotation.kind === 'note'
  const markup = !note && annotation.kind !== 'insert'
  const style = {
    left: bounds.x * zoom, top: bounds.y * zoom, '--annotation-color': annotation.color,
    ...(!note && { width: Math.max(8, bounds.width * zoom), height: Math.max(8, bounds.height * zoom) })
  } as CSSProperties
  return <div ref={anchor}
    className={`annotation-hit ${markup ? 'markup' : 'point'} annotation-${annotation.kind}${focused ? ' focused' : ''}`}
    style={style}
    data-annotation-id={annotation.id}
    onPointerEnter={showHint} onPointerLeave={hideHint}
    onFocus={showHint} onBlur={hideHint}
    aria-describedby={showContent ? `annotation-hint-${annotation.id}` : undefined}
    role="button" tabIndex={0} aria-label={annotation.content || (note ? ui('ui.note') : annotation.kind)}
    onKeyDown={event => {
      if (event.key === 'Escape' && showContent) { event.preventDefault(); event.stopPropagation(); setHint(false) }
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); onSelect(annotation) }
    }}
    onPointerDown={(event) => { if (event.button !== 0) return; event.stopPropagation(); drag.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY }; onSelect(annotation, { additive: event.metaKey || event.ctrlKey, range: event.shiftKey }); event.currentTarget.setPointerCapture(event.pointerId) }}
    onPointerUp={(event) => {
      event.stopPropagation()
      if (!drag.current || drag.current.pointerId !== event.pointerId) return
      const dx = (event.clientX - drag.current.x) / zoom, dy = (event.clientY - drag.current.y) / zoom
      drag.current = null
      if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
      if (Math.hypot(dx, dy) > 2) onMove(annotation.id, dx, dy)
    }}
    onPointerCancel={(event) => { if (drag.current?.pointerId === event.pointerId) drag.current = null }}
    onLostPointerCapture={(event) => { if (drag.current?.pointerId === event.pointerId) drag.current = null }}
    onDoubleClick={(event) => { event.stopPropagation(); onSelect(annotation); onEdit(annotation) }}
    onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); onSelect(annotation); onContext(annotation, event.clientX, event.clientY) }}
  >
    {markup && annotation.rects.map((rect, index) => <span key={index} className="annotation-segment" style={{ left: (rect.x - bounds.x) * zoom, top: (rect.y - bounds.y) * zoom, width: rect.width * zoom, height: rect.height * zoom }} />)}
    {showContent && anchor.current && <AnnotationHoverHint anchor={anchor.current} annotation={annotation} onEnter={showHint} onLeave={hideHint} />}
    {annotation.aiGenerated && <span className="annotation-ai-pin"><AiAnnotationBadge /></span>}
    {note && <AnnotationIcon kind="note" />}
    {annotation.kind === 'insert' && <span className="insert-caret" style={{width: bounds.width * zoom, height: bounds.height * zoom}} aria-hidden="true"><InsertionMarker width={bounds.width} height={bounds.height}/></span>}
    {focused && <>
      {note ? <span key={focusToken} className="annotation-focus-ring" /> : annotation.rects.map((rect, index) => <span key={`${focusToken}-${index}`} className="annotation-focus-ring" style={{ left: (rect.x - bounds.x) * zoom - 2, top: (rect.y - bounds.y) * zoom - 2, width: Math.max(6, rect.width * zoom + 4), height: Math.max(6, rect.height * zoom + 4) }} />)}
      <span key={`badge-${focusToken}`} className="annotation-focus-badge" style={note ? undefined : { left: (annotation.rects[0].x - bounds.x + annotation.rects[0].width / 2) * zoom, top: (annotation.rects[0].y - bounds.y) * zoom - 7 }}>{t('annotation.current')}</span>
    </>}
  </div>
}

type TextResizeCorner = 'nw' | 'ne' | 'se' | 'sw'

function resizedTextRect(rect: PdfRect, corner: TextResizeCorner, dx: number, dy: number, pageSize: { width: number; height: number }): PdfRect {
  const minimum = 12
  const right = rect.x + rect.width, bottom = rect.y + rect.height
  const left = corner.includes('w') ? Math.max(0, Math.min(right - minimum, rect.x + dx)) : rect.x
  const top = corner.includes('n') ? Math.max(0, Math.min(bottom - minimum, rect.y + dy)) : rect.y
  const nextRight = corner.includes('e') ? Math.min(pageSize.width, Math.max(rect.x + minimum, right + dx)) : right
  const nextBottom = corner.includes('s') ? Math.min(pageSize.height, Math.max(rect.y + minimum, bottom + dy)) : bottom
  return { x: left, y: top, width: nextRight - left, height: nextBottom - top }
}

function TextObjectOverlay({ textObject, zoom, pageSize, editable, onMove, onResize, onEdit, onDelete }: { textObject: TextObjectRecord; zoom: number; pageSize: { width: number; height: number }; editable: boolean; onMove(id: string, dx: number, dy: number): void; onResize(textObject: TextObjectRecord, rect: PdfRect): void; onEdit(textObject: TextObjectRecord): void; onDelete(id: string): void }) {
  const drag = useRef<{ x: number; y: number } | null>(null)
  const resize = useRef<{ pointerId: number; x: number; y: number; corner: TextResizeCorner } | null>(null)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [draftRect, setDraftRect] = useState<PdfRect>()
  const [selected, setSelected] = useState(false)
  const [rasterSource, setRasterSource] = useState('')
  useEffect(() => { if (!editable) setSelected(false) }, [editable])
  useEffect(() => { setDraftRect((current) => current && Math.abs(current.x - textObject.rect.x) < .01 && Math.abs(current.y - textObject.rect.y) < .01 && Math.abs(current.width - textObject.rect.width) < .01 && Math.abs(current.height - textObject.rect.height) < .01 ? undefined : current) }, [textObject.rect.x, textObject.rect.y, textObject.rect.width, textObject.rect.height])
  useEffect(() => {
    if (!textObject.appearanceData?.length) { setRasterSource(''); return }
    const bytes = new Uint8Array(textObject.appearanceData.length); bytes.set(textObject.appearanceData)
    const url = URL.createObjectURL(new Blob([bytes.buffer], { type: 'image/png' }))
    setRasterSource(url)
    return () => URL.revokeObjectURL(url)
  }, [textObject.appearanceData, textObject.id])
  const { rect, style } = textObject
  const visibleRect = draftRect || rect
  const fontFamily = fontCssFamily(style.font)
  const previewFontFamily = style.sourceFont ? `"${style.sourceFont.replace(/["']/g, '')}", ${fontFamily}` : fontFamily
  const movable = editable && !textObject.fixedToSource
  return <div className={`text-object${textObject.watermark ? ' watermark' : ''}${editable ? ' editable' : ''}${movable ? ' movable' : ' fixed'}${selected && editable ? ' selected' : ''}`} data-text={textObject.text} tabIndex={editable ? 0 : undefined} style={{
    left: visibleRect.x * zoom + offset.x, top: visibleRect.y * zoom + offset.y, width: visibleRect.width * zoom, height: visibleRect.height * zoom,
    transform: textObject.rotation ? `rotate(${textObject.rotation}deg)` : undefined, transformOrigin: 'center', opacity: textObject.opacity
  }} title={editable ? textObject.fixedToSource ? ui("ui.editText") : ui("ui.dragToRepositionDoubleClickToEditTextAndFormatting") : textObject.text}
    onPointerDown={(event) => {
      if (!editable || event.button !== 0) return
      event.stopPropagation(); event.currentTarget.focus({ preventScroll: true }); setSelected(true)
      if (movable) { drag.current = { x: event.clientX, y: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId) }
    }}
    onPointerMove={(event) => { if (drag.current) setOffset({ x: event.clientX - drag.current.x, y: event.clientY - drag.current.y }) }}
    onPointerUp={(event) => {
      if (!drag.current) return
      event.stopPropagation()
      const dx = (event.clientX - drag.current.x) / zoom, dy = (event.clientY - drag.current.y) / zoom
      drag.current = null; setOffset({ x: 0, y: 0 })
      if (Math.hypot(dx, dy) > 1) onMove(textObject.id, dx, dy)
    }}
    onPointerCancel={(event) => { drag.current = null; setOffset({ x: 0, y: 0 }); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }}
    onLostPointerCapture={() => { drag.current = null; setOffset({ x: 0, y: 0 }) }}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setSelected(false) }}
    onKeyDown={(event) => { if (editable && (event.key === 'Delete' || event.key === 'Backspace')) { event.preventDefault(); event.stopPropagation(); onDelete(textObject.id) } }}
    onDoubleClick={(event) => { if (editable) { event.stopPropagation(); onEdit(textObject) } }}
  >
    {textObject.sourceRects?.map((source, index) => <span key={index} className="text-object-source-mask" aria-hidden style={{ left: (source.x - rect.x) * zoom, top: (source.y - rect.y) * zoom, width: source.width * zoom, height: source.height * zoom, color: textObject.backgroundColor || '#ffffff', backgroundColor: textObject.backgroundColor || '#ffffff' }} />)}
    {rasterSource && !draftRect ? <img className="text-object-raster" src={rasterSource} alt="" draggable={false} /> : <span className="text-object-content" style={{ color: style.color, fontFamily: previewFontFamily, fontSize: style.size * zoom, fontWeight: style.bold ? 700 : 400, fontStyle: style.italic ? 'italic' : 'normal', fontStretch: `${style.horizontalScale || 100}%`, letterSpacing: (style.letterSpacing || 0) * zoom, textAlign: style.align, lineHeight: style.lineHeight || 1.25, paddingTop: (style.paragraphBefore || 0) * zoom, paddingBottom: (style.paragraphAfter || 0) * zoom }}>{textObject.text}</span>}
    {selected && movable && (['nw', 'ne', 'se', 'sw'] as TextResizeCorner[]).map((corner) => <button key={corner} type="button" className={`text-object-resize ${corner}`} aria-label={ui('ui.dragHandleToResizeTextBox')} title={ui('ui.dragHandleToResizeTextBox')}
      onPointerDown={(event) => { if (event.button !== 0) return; event.preventDefault(); event.stopPropagation(); resize.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, corner }; event.currentTarget.setPointerCapture(event.pointerId) }}
      onPointerMove={(event) => { const active = resize.current; if (!active || active.pointerId !== event.pointerId) return; event.preventDefault(); event.stopPropagation(); setDraftRect(resizedTextRect(rect, active.corner, (event.clientX - active.x) / zoom, (event.clientY - active.y) / zoom, pageSize)) }}
      onPointerUp={(event) => { const active = resize.current; if (!active || active.pointerId !== event.pointerId) return; event.preventDefault(); event.stopPropagation(); const next = resizedTextRect(rect, active.corner, (event.clientX - active.x) / zoom, (event.clientY - active.y) / zoom, pageSize); resize.current = null; if (Math.abs(next.width - rect.width) > .5 || Math.abs(next.height - rect.height) > .5 || Math.abs(next.x - rect.x) > .5 || Math.abs(next.y - rect.y) > .5) { setDraftRect(next); onResize(textObject, next) } else setDraftRect(undefined); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }}
      onPointerCancel={(event) => { resize.current = null; setDraftRect(undefined); if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId) }} />)}
    {selected && editable && <button type="button" className="text-object-delete" aria-label={ui("ui.deleteText")} title={ui("ui.remove")} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onDelete(textObject.id) }}>×</button>}
  </div>
}

function automaticBoundaryFractions(words: WordBox[], pageWidth: number): number[] {
  return (words[0]?.columnBoundaries || []).map((boundary) => boundary / pageWidth)
}

function SavedImageOverlay({ image, zoom, editable, behindText, onEdit }: { image: ImageObjectRecord; behindText: boolean; zoom: number; editable: boolean; onEdit(image: ImageObjectRecord): void }) {
  useInterfaceLanguage()
  const [source, setSource] = useState('')
  useEffect(() => {
    const bytes = new Uint8Array(image.data.length); bytes.set(image.data)
    const url = URL.createObjectURL(new Blob([bytes.buffer], { type: image.format === 'png' ? 'image/png' : 'image/jpeg' }))
    setSource(url)
    return () => URL.revokeObjectURL(url)
  }, [image.data, image.format, image.id])
  return <div className={`saved-image${editable ? ' editable' : ''}`} style={{ opacity: behindText ? .2 : undefined, left: image.rect.x * zoom, top: image.rect.y * zoom, width: image.rect.width * zoom, height: image.rect.height * zoom, transform: `rotate(${image.rotation}deg)` }} title={editable ? ui("ui.clickAnAddedImageToEditItAgain") : image.name}
    onPointerDown={(event) => { if (editable) event.stopPropagation() }} onClick={(event) => { if (!editable) return; event.stopPropagation(); onEdit(image) }}>
    {source && <img src={source} alt={image.name} draggable={false} />}
  </div>
}

function ImageDraftOverlay({ draft, zoom, bounds, busy = false, onChange, onConfirm, onCancel, onDelete, pageCount, onPage }: { draft: ImageDraft; zoom: number; bounds: { width: number; height: number }; busy?: boolean; pageCount: number; onPage(pageIndex: number): void; onChange(draft: ImageDraft): void; onConfirm(): void; onCancel(): void; onDelete(): void }) {
  useInterfaceLanguage()
  const [dragPreview, setDragPreview] = useState<{ x: number; y: number }>()
  const interaction = useRef<{ kind: 'move' | 'resize' | 'rotate'; handle?: ImageResizeHandle; x: number; y: number; initial: ImageDraft } | undefined>(undefined)
  const sourceBounds = useRef({ left: 0, top: 0 })
  const scrollTimer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const pointerY = useRef(0)
  useEffect(() => () => clearInterval(scrollTimer.current), [])
  const begin = (kind: 'move' | 'resize' | 'rotate', event: React.PointerEvent, handle?: ImageResizeHandle) => {
    if (event.button !== 0 || busy) return
    event.preventDefault(); event.stopPropagation()
    const pageBounds = event.currentTarget.closest('.pdf-page')!.getBoundingClientRect()
    sourceBounds.current = { left: pageBounds.left + draft.rect.x * zoom, top: pageBounds.top + draft.rect.y * zoom }
    pointerY.current = event.clientY
    if (kind === 'move') {
      const viewer = event.currentTarget.closest<HTMLElement>('.viewer')!
      clearInterval(scrollTimer.current)
      scrollTimer.current = setInterval(() => {
        const box = viewer.getBoundingClientRect()
        const delta = pointerY.current > box.bottom - 48 ? 12 : pointerY.current < box.top + 48 ? -12 : 0
        if (delta) viewer.scrollBy({ top: delta })
      }, 16)
    }
    interaction.current = { kind, handle, x: event.clientX, y: event.clientY, initial: draft }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const move = (event: React.PointerEvent) => {
    const active = interaction.current
    if (!active) return
    event.preventDefault(); event.stopPropagation()
    pointerY.current = event.clientY
    const delta = { x: (event.clientX - active.x) / zoom, y: (event.clientY - active.y) / zoom }
    if (active.kind === 'move') {
      setDragPreview({ x: event.clientX - (active.x - sourceBounds.current.left), y: event.clientY - (active.y - sourceBounds.current.top) })
      onChange({ ...active.initial, rect: moveImageRect(active.initial.rect, delta, active.initial.rotation, bounds) })
    }
    else if (active.kind === 'resize' && active.handle) onChange({ ...active.initial, rect: resizeImageRect(active.initial.rect, active.handle, delta, active.initial.rotation, bounds, { lockAspectRatio: active.initial.lockAspectRatio, aspectRatio: active.initial.aspectRatio }) })
    else {
      const center = { x: active.initial.rect.x + active.initial.rect.width / 2, y: active.initial.rect.y + active.initial.rect.height / 2 }
      const knobOffset = rotateImageVector({ x: 0, y: -active.initial.rect.height / 2 - 27 / zoom }, active.initial.rotation)
      const pagePointer = { x: center.x + knobOffset.x + delta.x, y: center.y + knobOffset.y + delta.y }
      onChange({ ...active.initial, rotation: imageRotationForPointer(center, pagePointer, event.shiftKey) })
    }
  }
  const finish = (event: React.PointerEvent) => {
    if (!interaction.current) return
    event.preventDefault(); event.stopPropagation()
    const active = interaction.current
    clearInterval(scrollTimer.current)
    setDragPreview(undefined)
    interaction.current = undefined
    if (event.type === 'pointerup' && active.kind === 'move') {
      const viewer = event.currentTarget.closest('.viewer')!
      const target = Array.from(viewer.querySelectorAll<HTMLElement>('.pdf-page')).find((element) => {
        const box = element.getBoundingClientRect()
        return event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom
      })
      if (target) {
        const box = target.getBoundingClientRect(), scale = box.width / Number(target.dataset.pageWidth)
        const rect = { ...active.initial.rect, x: (event.clientX - box.left) / scale - (active.x - sourceBounds.current.left) / zoom, y: (event.clientY - box.top) / scale - (active.y - sourceBounds.current.top) / zoom }
        onChange({ ...active.initial, pageIndex: Number(target.dataset.page), rect: moveImageRect(rect, { x: 0, y: 0 }, active.initial.rotation, { width: Number(target.dataset.pageWidth), height: Number(target.dataset.pageHeight) }) })
      } else onChange(active.initial)
    } else if (event.type !== 'pointerup') onChange(active.initial)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const displayed = rotatedImageBounds(draft.rect, draft.rotation)
  const actionWidth = draft.id ? 540 : 450
  const actionLeft = Math.max(4, Math.min(bounds.width * zoom - actionWidth - 4, (displayed.x + displayed.width / 2) * zoom - actionWidth / 2))
  const actionTop = (displayed.y + displayed.height) * zoom + 8
  const handles: ImageResizeHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
  return <>
    {dragPreview && createPortal(<img className="image-cross-page-preview" src={draft.source} alt="" style={{ left: dragPreview.x, top: dragPreview.y, width: draft.rect.width * zoom, height: draft.rect.height * zoom, transform: `rotate(${draft.rotation}deg)` }} />, window.document.body)}
    <div className={`image-draft${busy ? ' busy' : ''}`} aria-busy={busy} style={{ left: draft.rect.x * zoom, top: draft.rect.y * zoom, width: draft.rect.width * zoom, height: draft.rect.height * zoom, transform: `rotate(${draft.rotation}deg)` }} title={ui("ui.dragImageToReposition")}
      onPointerDown={(event) => begin('move', event)} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
      <img src={draft.source} alt={draft.name} draggable={false} />
      <span className="image-draft-label">{draft.id ? ui("ui.editingAddedImage") : ui("ui.imagePreview")}</span>
      <span className="image-rotate-stem" aria-hidden />
      <span className="image-rotate-handle" aria-label={ui("ui.dragRotationHandleToRotateImage")} title={ui("ui.dragRotationHandleToRotateImage")} onPointerDown={(event) => begin('rotate', event)} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />
      {handles.map((handle) => <span key={handle} className={`image-resize-handle image-resize-handle-${handle}`} aria-label={ui("ui.dragHandleToResizeImage")} title={ui("ui.dragHandleToResizeImage")} onPointerDown={(event) => begin('resize', event, handle)} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />)}
    </div>
    <div className={`image-draft-actions${draft.id ? ' has-delete' : ''}`} style={{ left: actionLeft, top: actionTop, minWidth: actionWidth }} onPointerDown={(event) => event.stopPropagation()}>
      <label className="image-target-page">{ui('ui.targetPage')}<select aria-label={ui('ui.targetPage')} value={draft.pageIndex} disabled={busy} onChange={(event) => onPage(Number(event.target.value))}>{Array.from({ length: pageCount }, (_, index) => <option key={index} value={index}>{index + 1}</option>)}</select></label>
      <button type="button" disabled={busy} className={`image-aspect-lock${draft.lockAspectRatio ? ' active' : ''}`} aria-pressed={draft.lockAspectRatio} title={draft.lockAspectRatio ? ui("ui.originalAspectRatioLocked") : ui("ui.originalAspectRatioUnlocked")} onClick={(event) => { event.stopPropagation(); onChange({ ...draft, lockAspectRatio: !draft.lockAspectRatio }) }}>{draft.lockAspectRatio ? ui("ui.ratioLocked") : ui("ui.ratioUnlocked")}</button>
      <button type="button" disabled={busy} onClick={(event) => { event.stopPropagation(); onCancel() }}>{ui("ui.cancel")}</button>
      {draft.id && <button type="button" disabled={busy} className="danger" onClick={(event) => { event.stopPropagation(); onDelete() }}>{ui("ui.deleteImage")}</button>}
      <button type="button" disabled={busy} className="primary" onClick={(event) => { event.stopPropagation(); onConfirm() }}>{draft.id ? ui("ui.confirmImageChanges") : ui("ui.confirmAddImage")}</button>
    </div>
  </>
}

function usePageToolbarPosition(actionsRef: React.RefObject<HTMLDivElement | null>, rect: PdfRect, zoom: number) {
  useLayoutEffect(() => {
    const actions = actionsRef.current, page = actions?.parentElement, viewer = page?.closest('.viewer')
    if (!actions || !page || !viewer) return
    const place = () => {
      const area = viewer.getBoundingClientRect(), origin = page.getBoundingClientRect()
      actions.style.maxWidth = `${Math.max(1, viewer.clientWidth - 16)}px`
      actions.style.maxHeight = `${Math.max(1, viewer.clientHeight - 16)}px`
      const width = actions.offsetWidth, height = actions.offsetHeight
      const left = Math.max(area.left + 8, Math.min(origin.left + rect.x * zoom, area.left + viewer.clientWidth - width - 8))
      const below = origin.top + (rect.y + rect.height) * zoom + 9
      const above = origin.top + rect.y * zoom - height - 9
      const top = Math.max(area.top + 8, Math.min(below + height <= area.top + viewer.clientHeight - 8 ? below : above, area.top + viewer.clientHeight - height - 8))
      actions.style.left = `${left - origin.left}px`; actions.style.top = `${top - origin.top}px`
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(actions); observer.observe(viewer)
    viewer.addEventListener('scroll', place); window.addEventListener('resize', place)
    return () => { observer.disconnect(); viewer.removeEventListener('scroll', place); window.removeEventListener('resize', place) }
  }, [actionsRef, rect, zoom])
}

function PageTextEditor({ region, canvas, zoom, pageSize, initialColor, backgroundColor, initialCaret, onCancel, onSave }: { region: EditableTextRegion; canvas: HTMLCanvasElement | null; zoom: number; pageSize: { width: number; height: number }; initialColor: string; backgroundColor: string; initialCaret: number; onCancel(): void; onSave(text: string, style: TextStyle, rect: PdfRect, onFailure: () => void): Promise<void> }) {
  const [text, setText] = useState(region.text)
  const [style, setStyle] = useState<TextStyle>({ ...region.style, color: initialColor })
  const [rect, setRect] = useState(region.rect)
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState(false)
  const savingRef = useRef(false)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const drag = useRef<{ pointerId: number; handle: TextResizeCorner | 'move'; x: number; y: number; rect: PdfRect } | undefined>(undefined)
  const adjust = (start: PdfRect, handle: TextResizeCorner | 'move', dx: number, dy: number): PdfRect => handle === 'move'
    ? { ...start, x: Math.max(0, Math.min(pageSize.width - start.width, start.x + dx)), y: Math.max(0, Math.min(pageSize.height - start.height, start.y + dy)) }
    : resizedTextRect(start, handle, dx, dy, pageSize)
  const geometryHandle = (handle: TextResizeCorner | 'move') => ({
    onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
      if (event.button !== 0 || savingRef.current) return
      event.preventDefault(); event.stopPropagation()
      drag.current = { pointerId: event.pointerId, handle, x: event.clientX, y: event.clientY, rect }
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove: (event: React.PointerEvent<HTMLButtonElement>) => {
      const active = drag.current
      if (active?.pointerId === event.pointerId) setRect(adjust(active.rect, active.handle, (event.clientX - active.x) / zoom, (event.clientY - active.y) / zoom))
    },
    onPointerUp: (event: React.PointerEvent<HTMLButtonElement>) => {
      const active = drag.current
      if (active?.pointerId !== event.pointerId) return
      event.stopPropagation()
      setRect(adjust(active.rect, active.handle, (event.clientX - active.x) / zoom, (event.clientY - active.y) / zoom))
      drag.current = undefined
    },
    onLostPointerCapture: () => { if (drag.current) { setRect(drag.current.rect); drag.current = undefined } },
    onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
      const direction = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]
      if (!direction) return
      event.preventDefault(); event.stopPropagation()
      const step = event.shiftKey ? 10 : 1
      setRect(current => adjust(current, handle, direction[0] * step, direction[1] * step))
    }
  })
  useEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.focus({ preventScroll: true })
    const offset = Math.max(0, Math.min(textarea.value.length, initialCaret))
    textarea.setSelectionRange(offset, offset)
  }, [initialCaret])
  const lineHeight = style.lineHeight || 1.25
  const paragraphBefore = Math.max(0, style.paragraphBefore || 0), paragraphAfter = Math.max(0, style.paragraphAfter || 0)
  const sourceFont = style.sourceFont?.replace(/["']/g, '')
  const fontFamily = sourceFont ? `"${sourceFont}", ${fontCssFamily(style.font)}` : fontCssFamily(style.font)
  const fontOptions = fontOptionsFor(style.font)
  const originalLayout = rect.width === region.rect.width && rect.height === region.rect.height && text === region.text && pageTextPreservesStyle(region, style, initialColor)
  const unchanged = originalLayout && rect.x === region.rect.x && rect.y === region.rect.y
  const preview = useRef<HTMLCanvasElement>(null)
  const moving = originalLayout && !unchanged && !!canvas
  useLayoutEffect(() => {
    const copy = preview.current
    if (!moving || !copy || !canvas) return
    const sx = canvas.width / pageSize.width, sy = canvas.height / pageSize.height
    const source = region.rect
    copy.width = Math.max(1, Math.round(source.width * sx))
    copy.height = Math.max(1, Math.round(source.height * sy))
    copy.getContext('2d')?.drawImage(canvas, source.x * sx, source.y * sy, source.width * sx, source.height * sy, 0, 0, copy.width, copy.height)
  }, [moving, canvas, region.rect, pageSize, zoom])
  const horizontalScale = (style.horizontalScale || 100) / 100
  const editorWidth = rect.width * zoom
  const editorHeight = rect.height * zoom
  const editorPosition = { left: rect.x * zoom, top: rect.y * zoom, width: editorWidth, height: editorHeight }
  const toolbarRef = useRef<HTMLDivElement>(null)
  usePageToolbarPosition(toolbarRef, rect, zoom)
  const submit = async (value = text) => {
    if (savingRef.current) return
    savingRef.current = true; setSaving(true); setFailed(false)
    try { await onSave(value, style, rect, () => setFailed(true)) } finally { savingRef.current = false; setSaving(false) }
  }
  return <>
    {!unchanged && <div className="page-text-edit-masks" aria-hidden>{region.sourceRects.map((rect, index) => <span key={index} style={{ left: rect.x * zoom, top: rect.y * zoom, width: rect.width * zoom, height: rect.height * zoom, color: backgroundColor, backgroundColor }} />)}</div>}
    {moving && <canvas ref={preview} aria-hidden className="page-text-move-preview" style={editorPosition} />}
    <textarea ref={textareaRef} className="page-text-inline-editor" value={text} dir="auto" wrap={originalLayout ? "off" : "soft"} aria-label={ui("ui.editPageTextContent")} spellCheck={false} readOnly={saving}
      style={{ ...editorPosition, width: editorWidth / horizontalScale, transform: horizontalScale === 1 ? undefined : `scaleX(${horizontalScale})`, transformOrigin: 'left center', paddingTop: paragraphBefore * zoom, paddingBottom: paragraphAfter * zoom, color: originalLayout ? 'transparent' : style.color, overflow: originalLayout ? 'hidden' : 'auto', caretColor: style.color, backgroundColor: 'transparent', fontFamily, fontSize: style.size * zoom, fontWeight: style.bold ? 700 : 400, fontStyle: style.italic ? 'italic' : 'normal', letterSpacing: (style.letterSpacing || 0) * zoom, textAlign: style.align, lineHeight }}
      onChange={(event) => setText(event.target.value)} onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => { event.stopPropagation(); if (event.nativeEvent.isComposing) return; if (event.key === 'Escape' && !savingRef.current) onCancel(); else if ((event.ctrlKey || event.metaKey) && (event.key === 'Enter' || event.key.toLowerCase() === 's')) { event.preventDefault(); void submit() } }} />
    <div className="page-text-edit-frame" style={editorPosition}>{(['nw', 'ne', 'se', 'sw'] as const).map(corner =>
      <button key={corner} type="button" className={`text-object-resize ${corner}`} disabled={saving} aria-label={ui('ui.dragHandleToResizeTextBox')} title={ui('ui.dragHandleToResizeTextBox')} {...geometryHandle(corner)} />)}
    </div>
    <div ref={toolbarRef} className="page-text-format-toolbar" onPointerDown={(event) => event.stopPropagation()}>
      {failed && <div className="page-text-save-status" role="status">{ui('ui.pageTextSaveFailed')}</div>}
      <div className="format-toolbar-row"><button type="button" className="page-text-move" disabled={saving} aria-label={ui('ui.dragPageTextToMove')} title={ui('ui.dragPageTextToMove')} {...geometryHandle('move')}>
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2v16M2 10h16M7 5l3-3 3 3M7 15l3 3 3-3M5 7l-3 3 3 3M15 7l3 3-3 3" /></svg>
      </button>
        <label title={ui("ui.font")}><select aria-label={ui("ui.font")} value={style.sourceFont ? '' : normalizeFontFamily(style.font)} disabled={saving} onChange={(event) => setStyle({ ...style, font: event.target.value || region.style.font, sourceFont: event.target.value ? undefined : region.style.sourceFont })}><option value="">{ui("ui.originalFont")}</option>{fontOptions.map((option) => <option key={option.value} value={option.value}>{translateUiText(option.value)}</option>)}</select></label>
        <label className="format-size" title={ui("ui.fontSize")}><RatioInput aria-label={ui("ui.fontSize")} min={6} max={144} decimals={2} value={style.size} disabled={saving} onCommit={size => setStyle(current => ({ ...current, size }))} /></label>
        <button type="button" disabled={saving} className={style.bold ? 'active' : ''} aria-label={ui("ui.bold")} title={ui("ui.bold")} onClick={() => setStyle({ ...style, bold: !style.bold })}><b>B</b></button>
        <button type="button" disabled={saving} className={style.italic ? 'active' : ''} aria-label={ui("ui.italic")} title={ui("ui.italic")} onClick={() => setStyle({ ...style, italic: !style.italic })}><i>I</i></button>
        <label className="format-color" title={ui("ui.textColor")}><input aria-label={ui("ui.textColor")} type="color" value={style.color} onChange={(event) => setStyle({ ...style, color: event.target.value })} /></label>
        <span className="toolbar-spacer" />
        <button type="button" disabled={saving} className="toolbar-delete" aria-label={ui("ui.deleteTextBox")} title={ui("ui.deleteTextBox")} onClick={() => void submit('')}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M7 5V3h6v2M5 5l1 12h8l1-12M8.5 8v6m3-6v6" /></svg>
        </button>
        <button type="button" disabled={saving} className="toolbar-cancel" onClick={onCancel}>{ui("ui.cancel")}</button><button type="button" disabled={saving} className="primary toolbar-apply" onClick={() => void submit()}>{ui("ui.apply")}</button>
      </div>
      <div className="format-toolbar-row secondary"><span className="format-group-label">{ui("ui.paragraph")}</span>
        {(['left', 'center', 'right'] as const).map((align) => <button type="button" key={align} className={style.align === align ? 'active' : ''} aria-label={align === 'left' ? ui("ui.left") : align === 'center' ? ui("ui.center") : ui("ui.right")} title={align === 'left' ? ui("ui.left") : align === 'center' ? ui("ui.center") : ui("ui.right")} onClick={() => setStyle({ ...style, align })}><span className={`align-glyph ${align}`} /></button>)}
        <label className="format-line-height" title={ui("ui.paragraphLineSpacing")}><select aria-label={ui("ui.paragraphLineSpacing")} value={lineHeight} onChange={(event) => setStyle({ ...style, lineHeight: Number(event.target.value) })}>{![1, 1.25, 1.5, 2].includes(lineHeight) && <option value={lineHeight}>{Number(lineHeight.toFixed(4))}×</option>}<option value="1">{ui("ui.compact")}</option><option value="1.25">{ui("ui.body")}</option><option value="1.5">{ui("ui.relaxed")}</option><option value="2">{ui("ui.double")}</option></select></label>
        <label className="format-number" title={ui("ui.spaceBeforeParagraph")}><span>{ui("ui.before")}</span><input aria-label={ui("ui.spaceBeforeParagraph")} type="number" min="0" max="144" step=".5" value={paragraphBefore} onChange={(event) => setStyle({ ...style, paragraphBefore: Math.max(0, Math.min(144, Number(event.target.value) || 0)) })} /></label>
        <label className="format-number" title={ui("ui.spaceAfterParagraph")}><span>{ui("ui.after")}</span><input aria-label={ui("ui.spaceAfterParagraph")} type="number" min="0" max="144" step=".5" value={paragraphAfter} onChange={(event) => setStyle({ ...style, paragraphAfter: Math.max(0, Math.min(144, Number(event.target.value) || 0)) })} /></label>
        <div className="format-character-group">
          <span className="toolbar-divider" /><span className="format-group-label">{ui("ui.character")}</span>
          <label className="format-number" title={ui("ui.characterSpacing")}><span>{ui("ui.spacing")}</span><input aria-label={ui("ui.characterSpacing")} type="number" min="-5" max="20" step=".1" value={style.letterSpacing || 0} onChange={(event) => setStyle({ ...style, letterSpacing: Math.max(-5, Math.min(20, Number(event.target.value) || 0)) })} /></label>
          <label className="format-number format-width" title={ui("ui.textWidthScale")}><span>{ui("ui.width")}</span><RatioInput aria-label={ui("ui.textWidth")} min={50} max={200} value={style.horizontalScale || 100} onCommit={value=>setStyle(current=>({...current,horizontalScale:value}))} /><em>%</em></label>
        </div>
      </div>
    </div>
  </>
}

function CropDraftOverlay({ rect, zoom, bounds, marginMm, onMarginChange, onChange, onConfirm, onCancel, onSmartCrop, busy }: { rect: PdfRect; zoom: number; bounds: { width: number; height: number }; marginMm: number; onMarginChange(value: number): void; onChange(rect: PdfRect): void; onConfirm(): void; onCancel(): void; onSmartCrop(): void; busy: boolean }) {
  const interaction = useRef<{ handle: CropHandle; x: number; y: number; initial: PdfRect } | undefined>(undefined)
  const actionsRef = useRef<HTMLDivElement>(null)
  const [marginInput, setMarginInput] = useState(String(marginMm))
  useEffect(() => setMarginInput(String(marginMm)), [marginMm])
  usePageToolbarPosition(actionsRef, rect, zoom)
  const begin = (handle: CropHandle, event: React.PointerEvent) => {
    if (event.button !== 0) return
    event.preventDefault(); event.stopPropagation()
    interaction.current = { handle, x: event.clientX, y: event.clientY, initial: rect }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const move = (event: React.PointerEvent) => {
    const active = interaction.current
    if (!active) return
    event.preventDefault(); event.stopPropagation()
    onChange(adjustCropRect(active.initial, active.handle, (event.clientX - active.x) / zoom, (event.clientY - active.y) / zoom, bounds))
  }
  const finish = (event: React.PointerEvent) => {
    if (!interaction.current) return
    event.preventDefault(); event.stopPropagation(); interaction.current = undefined
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const handles: Exclude<CropHandle, 'move'>[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']
  return <>
    <div className="crop-draft" style={{ left: rect.x * zoom, top: rect.y * zoom, width: rect.width * zoom, height: rect.height * zoom }}
      onPointerDown={(event) => begin('move', event)} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
      <span className="crop-draft-label">{t('crop.label')}</span>
      {handles.map((handle) => <span key={handle} className={`crop-handle crop-handle-${handle}`} onPointerDown={(event) => begin(handle, event)} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish} />)}
    </div>
    <div ref={actionsRef} className="crop-actions" aria-busy={busy} onPointerDown={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
      <label className="crop-margin">
        <span>{t('crop.margin')}</span>
        <span className="crop-margin-input"><input type="number" min="0" max="50" step="0.5" disabled={busy} value={marginInput} aria-label={t('crop.margin')} title={t('crop.marginHint')}
          onChange={(event) => {
            const value = event.target.value
            setMarginInput(value)
            if (value !== '' && Number.isFinite(Number(value))) onMarginChange(Math.max(0, Math.min(50, Number(value))))
          }}
          onBlur={() => setMarginInput(String(marginMm))} /><abbr title={t('crop.marginUnit')}>mm</abbr></span>
      </label>
      <small className="crop-margin-hint">{t('crop.marginHint')}</small>
      <div className="crop-action-buttons">
        <button type="button" onClick={(event) => { event.stopPropagation(); onCancel() }}>{ui("ui.cancel")}</button>
        <button type="button" disabled={busy} onClick={onSmartCrop}>{t(busy ? 'crop.detecting' : 'crop.smart')}</button>
        <button type="button" disabled={busy} className="primary" onClick={(event) => { event.stopPropagation(); onConfirm() }}>{t('crop.confirm')}</button>
      </div>
    </div>
  </>
}

interface PageDrag { start: PdfPoint; current: PdfPoint; moved: boolean; anchor?: TextPosition }

function pdfDocumentKey(document: PDFDocumentProxy): string {
  return document.fingerprints.filter(Boolean).join('-') || String(document.numPages)
}

async function fontDetailsForPage(page: PDFPageProxy, items: TextItem[]): Promise<Record<string, PdfFontDetails>> {
  const operators = await page.getOperatorList()
  const operatorFonts = operators.argsArray.flatMap((args, index) => {
    if (operators.fnArray[index] === OPS.setFont) return [args[0] as string]
    if (operators.fnArray[index] === OPS.dependency) return args.filter((value: unknown): value is string => typeof value === 'string')
    if (operators.fnArray[index] === OPS.setGState) return args[0].flatMap(([key, value]: [string, unknown[]]) => key === 'Font' ? [value[0] as string] : [])
    return []
  })
  const details: Record<string, PdfFontDetails> = {}
  for (const fontName of new Set([...items.map((item) => item.fontName), ...operatorFonts])) {
    try {
      const font = page.commonObjs.get(fontName) as (PdfFontDetails & Parameters<typeof nativeTextFont>[0]) | undefined
      if (font?.name) details[fontName] = { name: font.name, loadedName: font.loadedName, bold: Boolean(font.bold || font.black || /bold|semibold|demi/i.test(font.name)), italic: font.italic, native: nativeTextFont(font, normalizeUnicode) }
    } catch { /* PDF.js can defer an uncommon font object; family/size still remain available. */ }
  }
  return details
}

const marginSampleCache = new WeakMap<PDFDocumentProxy, Map<number, Promise<MarginSample[]>>>()

function nearbyMarginSamples(document: PDFDocumentProxy, pageIndex: number): Promise<MarginSample[][]> {
  let cache = marginSampleCache.get(document)
  if (!cache) {
    cache = new Map()
    marginSampleCache.set(document,cache)
  }
  const samples = cache
  return Promise.all([pageIndex-2,pageIndex-1,pageIndex+1,pageIndex+2].filter(index => index >= 0 && index < document.numPages).map(index => {
    const cached = samples.get(index)
    if (cached) return cached
    const request = document.getPage(index+1).then(async page => {
      const viewport = page.getViewport({scale:1})
      const transform = viewport.transform as Matrix
      const content = await page.getTextContent()
      const items = content.items.filter((item): item is TextItem => {
        if (!('str' in item)) return false
        const y = applyMatrix(transform,{x:item.transform[4],y:item.transform[5]}).y
        return y <= viewport.height*.10 || y >= viewport.height*.90
      })
      return marginSamples(textItemsToWordBoxes(items,content.styles,transform,{}, {columnBoundaries:[]}),viewport.height)
    }).catch(() => {
      samples.delete(index)
      return []
    })
    samples.set(index,request)
    return request
  }))
}

function scaledLayoutOverride(override: PageLayoutOverride | undefined, width: number, height: number) {
  if (!override) return undefined
  return {
    ...(override.columnBoundaries === undefined ? {} : { columnBoundaries: override.columnBoundaries.map((value) => value * width) }),
    ...(override.spanningRegions?.length ? { spanningRegions: override.spanningRegions.map(([top, bottom]) => ({ top: top * height, bottom: bottom * height })) } : {})
  }
}

function PdfPage({ initialSize, schedulePaint, rangeSource, pageBackdrop, inlineAnnotationId, inlineMode, annotationMarkdown, onInlineClose, onAnnotationReply, document, pageIndex, zoom, renderZoom, tool, annotations, nativeAnnotationIds, focusedAnnotationId, annotationFocusToken, textObjects, imageObjects, imageDraft, imageDraftBusy, editableTextObjects, activePage, annotationMode, onAction, onSelectionChange, caretPosition, onTextKeyDown, onTextMap, onCrossSelectionStart, onCrossSelectionMove, onCrossSelectionEnd, externalSelection, crossSelection, crossSelecting, showSelectionToolbar, selectionCancelToken, onCopyText, translationEnabled, onTranslateSelection, onAnnotationMove, onAnnotationSelect, onAnnotationEdit, onAnnotationColor, onAnnotationDelete, onTextObjectMove, onTextObjectResize, onTextObjectEdit, onTextObjectDelete, onImageEdit, onImageDraftChange, onImageDraftPage, onImageDraftConfirm, onImageDraftCancel, onImageDraftDelete, onSize, onError, onLink, citationHits, visualReferenceIndex, onVisualReference, textFocus, searchOutlines, activeSearchMatch, onRevealSearchRegion, visualFocus, showVisualRegions }: PageProps) {
  useInterfaceLanguage()
  const documentKey = pdfDocumentKey(document)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const pageRef = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState<PDFPageProxy>()
  const [pageLinks, setPageLinks] = useState<PdfPageLink[]>([])
  const [formFieldIds, setFormFieldIds] = useState<string[]>([])
  const [rendered, setRendered] = useState(false)
  const [size, setSize] = useState(initialSize || { width: 612, height: 792 })
  const [words, setWords] = useState<WordBox[]>([])
  const [pageVisuals, setPageVisuals] = useState<PageVisual[]>([])
  const [textRegions, setTextRegions] = useState<EditableTextRegion[]>([])
  const [pageTextEditor, setPageTextEditor] = useState<{ region: EditableTextRegion; foreground: string; background: string; caretOffset: number }>()
  const [selection, setSelection] = useState<TextSelection>()
  const textCaret = caretPosition && caretForTextPosition(words, caretPosition)
  const [drag, setDrag] = useState<PageDrag>()
  const dragRef = useRef<PageDrag | undefined>(undefined)
  const [cropDraft, setCropDraft] = useState<PdfRect>()
  const cropMarginMm = useCropMargin()
  const cropContent = useRef<PdfRect | undefined>(undefined)
  const changeCropDraft = (rect: PdfRect | undefined) => { cropContent.current = undefined; setCropDraft(rect) }
  const [cropBusy, setCropBusy] = useState(false)
  useEffect(() => { if (cropContent.current) setCropDraft(protectCropBounds(cropContent.current, cropMarginMm, size)) }, [cropMarginMm, size])
  const cropToken = useRef(0)
  useEffect(() => { cropToken.current++; setCropBusy(false) }, [cropDraft, tool])
  useEffect(() => () => { cropToken.current++ }, [])
  const smartCrop = async () => {
    if (!cropDraft || cropBusy) return
    if (cropContent.current) { setCropDraft(protectCropBounds(cropContent.current, cropMarginMm, size)); return }
    const token = ++cropToken.current
    setCropBusy(true)
    try {
      const canvas = await renderFigureRegion(await document.getPage(pageIndex + 1), cropDraft)
      if (token !== cropToken.current) return
      const content = figureContentBounds(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height), cropDraft)
      if (content) { cropContent.current = content; setCropDraft(protectCropBounds(content, cropMarginMm, size)) }
      else onError(new Error(t('crop.empty')))
    } catch (cause) { if (token === cropToken.current) onError(cause instanceof Error ? cause : new Error(String(cause))) }
    finally { if (token === cropToken.current) setCropBusy(false) }
  }
  const [menu, setMenu] = useState<{ x: number; y: number; point: PdfPoint; annotation?: AnnotationRecord }>()
  const [hoverInsert, setHoverInsert] = useState<PdfPoint>()
  const [citationPopup, setCitationPopup] = useState<{ key: string; hits: CitationLink[]; rect: PdfRect }>()
  const [copiedCitation, setCopiedCitation] = useState(false)
  useEffect(() => setCitationPopup(undefined), [citationHits])
  const [boundaryEditing, setBoundaryEditing] = useState(false)
  const [automaticBoundaries, setAutomaticBoundaries] = useState<number[]>([])
  const [layoutOverride, setLayoutOverride] = useState<PageLayoutOverride | undefined>(() => loadPageLayoutOverride(documentKey, pageIndex))
  const [boundaryDraft, setBoundaryDraft] = useState<number[]>()
  const [spanningRegionsDraft, setSpanningRegionsDraft] = useState<Array<[number, number]>>()
  const [newSpanningRegion, setNewSpanningRegion] = useState<[number, number]>()
  const [drawingSpanningRegion, setDrawingSpanningRegion] = useState(false)
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== DOCUMENT_PREFERENCES_RESET_KEY) return
      setLayoutOverride(loadPageLayoutOverride(documentKey, pageIndex))
      setBoundaryDraft(undefined)
      setSpanningRegionsDraft(undefined)
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [documentKey, pageIndex])
  const layoutOverrideRef = useRef(layoutOverride)
  const rebuildTextMapRef = useRef<((override?: PageLayoutOverride) => void) | undefined>(undefined)
  const boundaryDragRef = useRef<{ index: number; values: number[] } | undefined>(undefined)
  const spanningDrawRef = useRef<{ start: number; current: number } | undefined>(undefined)
  const spanningEdgeDragRef = useRef<{ index: number; edge: 0 | 1; values: Array<[number, number]> } | undefined>(undefined)
  const [renderEligible, setRenderEligible] = useState(schedulePaint ? activePage : pageIndex < 2)
  const nativePreferred = nativePagePreferred(rangeSource, document.numPages)
  const [textRequested, setTextRequested] = useState(!schedulePaint && pageIndex < 2)
  const [renderFailed, setRenderFailed] = useState(false)
  const [paintAttempt, setPaintAttempt] = useState(0)
  const textLoadedRef = useRef(false)
  const editableRegions = useMemo(() => {
    const overlays = textObjects.filter(object => !object.pageTextBlock)
    return textRegions.filter(region => !pageTextRegionHasReplacement(region, overlays))
  }, [textObjects, textRegions])
  const crossPageSelection = crossSelection?.segments.find((segment) => segment.pageIndex === pageIndex)
  // During a cross-page drag, the live cross-page state is authoritative. Do
  // not fall back to a stale page-local selection while the pointer is down.
  const activeSelection = crossSelecting ? crossPageSelection : selection || externalSelection
  const actionSelection = crossSelection || activeSelection

  useEffect(() => {
    const element = pageRef.current
    if (!element || typeof IntersectionObserver === 'undefined') { setRenderEligible(true); return }
    const root = element.closest('.viewer')
    const observer = new IntersectionObserver(([entry]) => {
      setRenderEligible(entry.isIntersecting)
      if (entry.isIntersecting && !schedulePaint) setTextRequested(true)
    }, { root, rootMargin: schedulePaint ? '260px 0px' : '800px 0px' })
    observer.observe(element)
    return () => observer.disconnect()
  }, [schedulePaint])

  useEffect(() => {
    if (schedulePaint && !nativePreferred && activePage && rendered && renderEligible) setTextRequested(true)
  }, [activePage, nativePreferred, rendered, renderEligible, schedulePaint])

  const needsPage = !schedulePaint || renderEligible || activePage
  useEffect(() => {
    if (!needsPage || page) return
    let cancelled = false
    setRendered(false)
    canvasRef.current?.removeAttribute('data-rendered')
    setRenderFailed(false)
    document.getPage(pageIndex + 1).then((value) => {
      if (cancelled) return
      setPage(value)
      const viewport = value.getViewport({ scale: 1 })
      const next = { width: viewport.width, height: viewport.height }
      setSize(next); onSize(pageIndex, next)
    }).catch(() => { if (!cancelled) setRenderFailed(true) })
    return () => { cancelled = true }
  }, [document, needsPage, page, pageIndex, paintAttempt, onSize])

  useEffect(() => {
    if (!page || !renderEligible) return
    let active = true
    pdfPageLinks(document, pageIndex + 1).then((links) => { if (active) setPageLinks(links) }).catch(() => { if (active) setPageLinks([]) })
    return () => { active = false }
  }, [document, page, pageIndex, renderEligible])

  useEffect(() => {
    if (!page || !textRequested || textLoadedRef.current) return
    textLoadedRef.current = true
    let cancelled = false
    const viewport = page.getViewport({ scale: 1 })
    const savedBlocks = textObjects.filter(object => object.pageTextBlock)
    page.getTextContent({ includeMarkedContent: savedBlocks.length > 0 }).then(async content => {
      if (cancelled) return
      const items = content.items.filter((item): item is TextItem => 'str' in item)
      if (schedulePaint && !items.length) return
      const [fontDetails, peers] = await Promise.all([fontDetailsForPage(page, items), schedulePaint ? [] : nearbyMarginSamples(document,pageIndex)])
      if (cancelled) return
      const operators = await page.getOperatorList()
      const selectableItems = selectionTextItems(items, operators, OPS)
      const graphics = pageGraphics(operators, viewport.transform as Matrix, OPS)
      const classifyMargins = (words: WordBox[]) => classifyPageMargins(words,viewport,graphics,peers,pageIndex === 0)
      const itemsByBlock = new Map(savedBlocks.map(block => [block.id, [] as TextItem[]]))
      const ungrouped: TextItem[] = [], scopes: Array<TextItem[] | undefined> = []
      if (savedBlocks.length) for (const item of content.items) {
        if ('str' in item) (scopes.at(-1) ?? ungrouped).push(item)
        else if (item.type === 'endMarkedContent') scopes.pop()
        else {
          const tag = 'tag' in item && typeof item.tag === 'string' ? item.tag : ''
          scopes.push((tag.startsWith(PAGE_TEXT_BLOCK_PREFIX) ? itemsByBlock.get(tag) : undefined) ?? scopes.at(-1))
        }
      }
      const recognize = (textItems: TextItem[], boundaries?: number[]) => textItemsToEditableRegions(textItems, content.styles, viewport.transform as Matrix, fontDetails, boundaries)
      const savedRegions: EditableTextRegion[] = savedBlocks.map(block => {
        const parts = recognize(itemsByBlock.get(block.id) || [])
        return { id: block.id, savedBlock: true, text: block.text, rect: block.rect,
          lines: parts.flatMap(part => part.lines).sort((a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x),
          sourceRects: parts.flatMap(part => part.sourceRects), nativeFonts: parts[0]?.nativeFonts,
          style: { ...block.style, sourceFont: parts[0]?.style.sourceFont } }
      })
      const rebuild = (override?: PageLayoutOverride) => {
        const layoutWords = textItemsToWordBoxes(selectableItems, content.styles, viewport.transform as [number, number, number, number, number, number], fontDetails, scaledLayoutOverride(override, viewport.width, viewport.height), graphics, classifyMargins)
        const visuals = detectPageVisuals(layoutWords, graphics, viewport)
        const nextWords = isolateVisualWords(layoutWords, visuals)
        setPageVisuals(visuals); setWords(nextWords); onTextMap(pageIndex, nextWords, visuals)
        if (override?.columnBoundaries === undefined) setAutomaticBoundaries(automaticBoundaryFractions(nextWords, viewport.width))
        const boundaries = layoutWords[0]?.columnBoundaries || []
        const regions = recognize(savedBlocks.length ? ungrouped : items, boundaries)
        const margin = Math.max(12, Math.min(...layoutWords.map(word => word.rect.x)))
        const longEdges = regions.flatMap(region => region.lines.filter(line => line.rect.width > viewport.width * .45).map(line => line.rect.x + line.rect.width)).sort((a, b) => a - b)
        const bodyRight = longEdges.length >= 3 ? longEdges[Math.floor(longEdges.length * .75)] : viewport.width - margin
        setTextRegions([...regions.map(region => {
          const edge = boundaries.find(boundary => boundary > region.rect.x + region.rect.width / 2)
          const right = edge ? edge - region.style.size * .5 : boundaries.length ? viewport.width - margin : bodyRight
          return { ...region, layoutWidth: Math.max(region.rect.width, right - region.rect.x) }
        }), ...savedRegions])
      }
      rebuildTextMapRef.current = rebuild
      rebuild(layoutOverrideRef.current)
    }).catch((error) => {
      if (cancelled || (rangeSource && error?.message === 'pdf.largeReadLimit')) return
      textLoadedRef.current = false
      onError(error instanceof Error ? error : new Error(String(error)))
    })
    return () => { cancelled = true }
  }, [page, pageIndex, rangeSource, textRequested, onError, onTextMap])

  useEffect(() => {
    layoutOverrideRef.current = layoutOverride
    rebuildTextMapRef.current?.(layoutOverride)
  }, [layoutOverride])

  useEffect(() => {
    if (externalSelection) setSelection(externalSelection)
    else if (selectionCancelToken) setSelection(undefined)
  }, [externalSelection, selectionCancelToken])

  // Search and insight results can target a page that was not previously
  // visible. Request its text map immediately so the precise highlight does
  // not depend on the intersection observer or the scroll animation timing.
  useEffect(() => {
    if (textFocus || renderEligible && citationHits.length) setTextRequested(true)
  }, [textFocus, citationHits.length, renderEligible])

  // The active page must always expose its text layer, even when a fast
  // programmatic jump outruns the intersection observer during startup.
  useEffect(() => {
    if (activePage && !schedulePaint) setTextRequested(true)
  }, [activePage, schedulePaint])

  const suppressedObjects = useRef(new Set<string>())
  for (const id of [...formFieldIds, ...[...textObjects, ...imageObjects].map(object => object.pdfAnnotationId)]) {
    if (id) suppressedObjects.current.add(id)
  }
  const overlaidAnnotationIds = [...new Set([...nativeAnnotationIds ?? [], ...suppressedObjects.current])].join(',')

  useEffect(() => {
    const canvas = canvasRef.current
    if (!page || !canvas) return
    if (!renderEligible) {
      canvas.width = canvas.height = 0
      delete canvas.dataset.rendered
      setRendered(false)
      page.cleanup()
      return
    }
    let cancelled = false
    const viewport = page.getViewport({ scale: renderZoom })
    const outputScale = canvasOutputScale(viewport.width, viewport.height, window.devicePixelRatio || 1, schedulePaint ? 4_000_000 : undefined)
    let task: ReturnType<PDFPageProxy['render']> | undefined
    const paint = async () => {
      if (cancelled) return
      setRenderFailed(false)
      // PDF.js optimizes the render queue, so getOperatorList indices cannot
      // reliably identify native appearances. Hide by PDF object ID instead.
      if (overlaidAnnotationIds) {
        const ids = new Set(overlaidAnnotationIds.split(','))
        if (ids.delete('direct')) {
          // Inline dictionaries have no PDF reference. PDF.js assigns their IDs.
          for (const entry of await page.getAnnotations({ intent: 'display' })) {
            if (entry.id.startsWith('annot_') && ['Highlight','Underline','StrikeOut','Text','Caret'].includes(entry.subtype)) ids.add(entry.id)
          }
          if (cancelled) return
        }
        for (const id of ids) document.annotationStorage.setValue(id, { noView: true })
      }
      const target = canvas.dataset.rendered ? window.document.createElement('canvas') : canvas
      const render = async (scale: number) => {
        target.width = Math.max(1, Math.floor(viewport.width * scale))
        target.height = Math.max(1, Math.floor(viewport.height * scale))
        const context = target.getContext('2d', { alpha: false })
        if (!context) throw new Error('pdf.pageRenderFailed')
        task = page.render({ canvas: target, canvasContext: context, viewport, transform: scale === 1 ? undefined : [scale, 0, 0, scale, 0, 0], annotationMode: overlaidAnnotationIds ? AnnotationMode.ENABLE_STORAGE : AnnotationMode.ENABLE })
        await task.promise
      }
      try {
        try {
          if (nativePreferred && rangeSource) {
            target.width = Math.max(1, Math.floor(viewport.width * outputScale))
            target.height = Math.max(1, Math.floor(viewport.height * outputScale))
            await paintNativePdfPage(rangeSource, pageIndex, target)
          } else await render(outputScale)
        }
        catch (error) {
          if (cancelled || (error as Error)?.name === 'RenderingCancelledException') return
          if (rangeSource && window.desktop.platform === 'win32' && !nativePreferred) {
            target.width = Math.max(1, Math.floor(viewport.width * outputScale))
            target.height = Math.max(1, Math.floor(viewport.height * outputScale))
            await paintNativePdfPage(rangeSource, pageIndex, target)
          } else if (!nativePreferred) await render(outputScale / 2)
          else throw error
        }
        if (cancelled) return
        if (target !== canvas) {
          canvas.width = target.width; canvas.height = target.height
          const context = canvas.getContext('2d', { alpha: false })
          if (!context) throw new Error('pdf.pageRenderFailed')
          context.drawImage(target, 0, 0)
        }
        canvas.dataset.rendered = 'true'
        setRendered(true)
      } finally {
        if (target !== canvas) target.width = target.height = 0
      }
    }
    void (schedulePaint ? schedulePaint(paint) : paint()).catch(error => {
      if (!cancelled && error?.name !== 'RenderingCancelledException') setRenderFailed(true)
    })
    return () => { cancelled = true; task?.cancel() }
  }, [document, page, renderEligible, renderZoom, overlaidAnnotationIds, paintAttempt, schedulePaint, nativePreferred, rangeSource, pageIndex])
  useEffect(() => {
    const canvas = canvasRef.current
    return () => { if (canvas) canvas.width = canvas.height = 0; page?.cleanup() }
  }, [page])

  useEffect(() => { setMenu(undefined); setSelection(undefined); changeCropDraft(undefined); setPageTextEditor(undefined); setCitationPopup(undefined); setBoundaryEditing(false); setBoundaryDraft(undefined); setSpanningRegionsDraft(undefined); setNewSpanningRegion(undefined); setDrawingSpanningRegion(false) }, [tool])
  useEffect(() => { if (!activePage) setPageTextEditor(undefined) }, [activePage])

  const pointFor = (event: React.PointerEvent | React.MouseEvent): PdfPoint => {
    const bounds = pageRef.current!.getBoundingClientRect()
    return { x: (event.clientX - bounds.left) / zoom, y: (event.clientY - bounds.top) / zoom }
  }
  const canSelectText = !boundaryEditing && !['crop', 'explain_image', 'add_text', 'note', 'insert'].includes(tool)

  const handlePointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0) return
    pageRef.current?.focus({ preventScroll: true })
    setMenu(undefined)
    setCitationPopup(undefined)
    const point = pointFor(event)
    if (canSelectText) {
      const caret = textCaretAtPoint(words, point, undefined, pageVisuals.flatMap(v=>v.cells||[]))
      const position = caret ? { wordIndex: caret.wordIndex, offset: caret.offset } : undefined
      if (!position) {
        onCrossSelectionStart(pageIndex, undefined, event.shiftKey)
        setSelection(undefined)
        return
      }
      const next: PageDrag = { start: point, current: point, moved: false, anchor: position }
      dragRef.current = next
      onCrossSelectionStart(pageIndex, position, event.shiftKey)
      setSelection(undefined)
    } else if (tool === 'crop' || tool === 'explain_image' || tool === 'add_text') {
      const next: PageDrag = { start: point, current: point, moved: false }
      dragRef.current = next; setDrag(next)
    }
    else if (tool === 'note' || tool === 'insert') {
      const target = tool === 'insert' ? insertionPoint(words, point) : point
      onAction({ pageIndex, tool, point: target })
    }
    // Note and insert open a dialog immediately. Capturing that pointer can
    // leave the PDF page owning later clicks if the dialog interrupts pointerup.
    if (pageToolUsesPointerCapture(tool)) {
      const reference = event.target instanceof Element && event.target.closest('.visual-reference-mark')
      const pointerOwner = reference || event.currentTarget
      pointerOwner.setPointerCapture(event.pointerId)
    }
  }
  const handlePointerMove = (event: React.PointerEvent) => {
    const point = pointFor(event)
    if (tool === 'insert') setHoverInsert(insertionPoint(words, point))
    const activeDrag = dragRef.current
    if (!activeDrag) return
    if (canSelectText) {
      const distance = Math.hypot(point.x - activeDrag.start.x, point.y - activeDrag.start.y) * zoom
      const focus = !activeDrag.moved && distance >= 1 && distance < 4 ? textCaretAtPoint(words, point, undefined, pageVisuals.flatMap(v=>v.cells||[])) : undefined
      const moved = activeDrag.moved || distance >= 4 || Boolean(focus && activeDrag.anchor && (focus.wordIndex !== activeDrag.anchor.wordIndex || focus.offset !== activeDrag.anchor.offset))
      const next = { ...activeDrag, current: point, moved }
      dragRef.current = next
      if (moved) onCrossSelectionMove(pageIndex, event.clientX, event.clientY)
    } else {
      const next = { ...activeDrag, current: point, moved: true }
      dragRef.current = next; setDrag(next)
    }
  }
  const handlePointerUp = (event: React.PointerEvent) => {
    const completed = dragRef.current
    if (!completed) return
    dragRef.current = undefined
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    setDrag(undefined)
    if (canSelectText) {
      if (!completed.moved) {
        const caret = textCaretAtPoint(words, completed.current, undefined, pageVisuals.flatMap(v=>v.cells||[]))
        onCrossSelectionEnd(pageIndex, event.clientX, event.clientY, true)
        setSelection(undefined); onSelectionChange(undefined, caret)
        return
      }
      onCrossSelectionEnd(pageIndex, event.clientX, event.clientY)
    } else {
      const rect = normalizeRect(completed.start, completed.current)
      if (rect.width > 4 && rect.height > 4) {
        if (tool === 'crop') changeCropDraft(rect)
        else onAction({ pageIndex, tool, rect })
      }
    }
  }
  const handlePointerCancel = (event: React.PointerEvent) => {
    if (!pagePointerLossCancelsDrag(event.type, event.buttons)) return
    if (!dragRef.current) return
    dragRef.current = undefined
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    setDrag(undefined)
    onCrossSelectionEnd(pageIndex, event.clientX, event.clientY, true)
  }
  const handleContext = (event: React.MouseEvent) => {
    event.preventDefault()
    if (boundaryEditing) return
    const point = pointFor(event)
    setMenu({ x: event.clientX, y: event.clientY, point })
  }
  const handleDoubleClick = (event: React.MouseEvent) => {
    if (!canSelectText) return
    event.preventDefault(); event.stopPropagation()
    const caret = textCaretAtPoint(words, pointFor(event), undefined, pageVisuals.flatMap(v => v.cells || []))
    if (!caret) return
    const anchor = { wordIndex: caret.wordIndex, offset: 0 }
    const focus = { wordIndex: caret.wordIndex, offset: Array.from(words[caret.wordIndex].text).length }
    const selected = textSelectionBetween(words, anchor, focus)
    onSelectionChange(selected, anchor, focus)
  }
  const openAnnotationMenu = (annotation: AnnotationRecord, clientX: number, clientY: number) => {
    setSelection(undefined); onSelectionChange(undefined)
    setCitationPopup(undefined)
    setMenu({ x: clientX, y: clientY, point: { x: annotation.rects[0]?.x || 0, y: annotation.rects[0]?.y || 0 }, annotation })
  }
  const runMenu = (selectedTool: Tool) => {
    if (!menu) return
    if (['highlight', 'replace', 'delete_text', 'underline'].includes(selectedTool) && selection) {
      onAction({ pageIndex, tool: selectedTool, selection }); setSelection(undefined); onSelectionChange(undefined)
    } else onAction({ pageIndex, tool: selectedTool, point: selectedTool === 'insert' ? insertionPoint(words, menu.point) : menu.point })
    setMenu(undefined)
  }
  const editMenuAnnotation = () => { if (menu?.annotation) onAnnotationEdit(menu.annotation); setMenu(undefined) }
  const deleteMenuAnnotation = () => { if (menu?.annotation) onAnnotationDelete(menu.annotation); setMenu(undefined) }
  const colorMenuAnnotation = (color: string) => {
    if (!menu?.annotation) return
    onAnnotationColor(menu.annotation, color)
    setMenu((current) => current?.annotation ? { ...current, annotation: { ...current.annotation, color } } : current)
  }

  const copyMenuSelection = () => { if (activeSelection?.text) onCopyText(activeSelection.text); setMenu(undefined) }
  const translateMenuSelection = () => { if (actionSelection?.text) onTranslateSelection?.(actionSelection, translationContextForSelection(words, actionSelection)); setMenu(undefined); setSelection(undefined); onSelectionChange(undefined) }
  const visibleBoundaries = boundaryDraft || layoutOverride?.columnBoundaries || automaticBoundaries
  const visibleSpanningRegions = spanningRegionsDraft || layoutOverride?.spanningRegions || []
  const commitLayoutOverride = (value?: PageLayoutOverride) => {
    setBoundaryDraft(undefined); setSpanningRegionsDraft(undefined); setLayoutOverride(value); savePageLayoutOverride(documentKey, pageIndex, value)
    setSelection(undefined); onSelectionChange(undefined)
  }
  const commitColumnBoundaries = (values: number[]) => commitLayoutOverride({ ...layoutOverride, columnBoundaries: values })
  const commitSpanningRegions = (values: Array<[number, number]>) => {
    const next = { ...layoutOverride }
    if (values.length) next.spanningRegions = [...values].sort((left, right) => left[0] - right[0])
    else delete next.spanningRegions
    commitLayoutOverride(next.columnBoundaries !== undefined || next.spanningRegions?.length ? next : undefined)
  }
  const addBoundary = (value?: number) => {
    const current = [...visibleBoundaries]
    const stops = [0.02, ...current, 0.98]
    const gap = stops.slice(1).map((right, index) => ({ left: stops[index], right })).sort((left, right) => right.right - right.left - (left.right - left.left))[0]
    const next = value ?? (gap.left + gap.right) / 2
    if (!Number.isFinite(next) || current.some((boundary) => Math.abs(boundary - next) < 0.02)) return
    commitColumnBoundaries([...current, Math.max(0.02, Math.min(0.98, next))].sort((left, right) => left - right))
  }
  const removeBoundary = (index: number) => commitColumnBoundaries(visibleBoundaries.filter((_boundary, boundaryIndex) => boundaryIndex !== index))
  const moveBoundary = (index: number, value: number) => {
    const next = [...visibleBoundaries]
    next[index] = Math.max(next[index - 1] === undefined ? 0.02 : next[index - 1] + 0.02, Math.min(next[index + 1] === undefined ? 0.98 : next[index + 1] - 0.02, value))
    commitColumnBoundaries(next)
  }
  const beginBoundaryDrag = (index: number, event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault(); event.stopPropagation()
    boundaryDragRef.current = { index, values: [...visibleBoundaries] }; setBoundaryDraft([...visibleBoundaries])
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const dragBoundary = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = boundaryDragRef.current
    if (!active || !pageRef.current) return
    event.preventDefault(); event.stopPropagation()
    const bounds = pageRef.current.getBoundingClientRect()
    const previous = active.values[active.index - 1] ?? 0
    const following = active.values[active.index + 1] ?? 1
    active.values[active.index] = Math.max(previous + 0.02, Math.min(following - 0.02, (event.clientX - bounds.left) / bounds.width))
    setBoundaryDraft([...active.values])
  }
  const finishBoundaryDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = boundaryDragRef.current
    if (!active) return
    event.preventDefault(); event.stopPropagation(); boundaryDragRef.current = undefined
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    commitColumnBoundaries(active.values)
  }
  const beginLayoutEditorPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    event.stopPropagation()
    if (event.button !== 0 || event.target !== event.currentTarget || !pageRef.current) return
    const bounds = pageRef.current.getBoundingClientRect()
    if (!drawingSpanningRegion) { addBoundary((event.clientX - bounds.left) / bounds.width); return }
    const start = Math.max(0.01, Math.min(0.99, (event.clientY - bounds.top) / bounds.height))
    spanningDrawRef.current = { start, current: start }; setNewSpanningRegion([start, start])
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const drawSpanningRegion = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = spanningDrawRef.current
    if (!active || !pageRef.current) return
    event.preventDefault(); event.stopPropagation()
    const bounds = pageRef.current.getBoundingClientRect()
    active.current = Math.max(0.01, Math.min(0.99, (event.clientY - bounds.top) / bounds.height))
    setNewSpanningRegion([Math.min(active.start, active.current), Math.max(active.start, active.current)])
  }
  const finishSpanningRegion = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = spanningDrawRef.current
    if (!active) return
    event.preventDefault(); event.stopPropagation(); spanningDrawRef.current = undefined
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    const region: [number, number] = [Math.min(active.start, active.current), Math.max(active.start, active.current)]
    setNewSpanningRegion(undefined); setDrawingSpanningRegion(false)
    if (region[1] - region[0] >= 0.01) commitSpanningRegions([...visibleSpanningRegions, region])
  }
  const removeSpanningRegion = (index: number) => commitSpanningRegions(visibleSpanningRegions.filter((_region, regionIndex) => regionIndex !== index))
  const moveSpanningEdge = (index: number, edge: 0 | 1, value: number) => {
    const next = visibleSpanningRegions.map((region) => [...region] as [number, number])
    next[index][edge] = edge === 0 ? Math.max(0.01, Math.min(next[index][1] - 0.01, value)) : Math.min(0.99, Math.max(next[index][0] + 0.01, value))
    commitSpanningRegions(next)
  }
  const beginSpanningEdgeDrag = (index: number, edge: 0 | 1, event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault(); event.stopPropagation()
    spanningEdgeDragRef.current = { index, edge, values: visibleSpanningRegions.map((region) => [...region] as [number, number]) }
    setSpanningRegionsDraft(visibleSpanningRegions.map((region) => [...region] as [number, number]))
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const dragSpanningEdge = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = spanningEdgeDragRef.current
    if (!active || !pageRef.current) return
    event.preventDefault(); event.stopPropagation()
    const bounds = pageRef.current.getBoundingClientRect()
    const value = (event.clientY - bounds.top) / bounds.height
    const region = active.values[active.index]
    region[active.edge] = active.edge === 0 ? Math.max(0.01, Math.min(region[1] - 0.01, value)) : Math.min(0.99, Math.max(region[0] + 0.01, value))
    setSpanningRegionsDraft(active.values.map((item) => [...item] as [number, number]))
  }
  const finishSpanningEdgeDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const active = spanningEdgeDragRef.current
    if (!active) return
    event.preventDefault(); event.stopPropagation(); spanningEdgeDragRef.current = undefined
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
    commitSpanningRegions(active.values)
  }
  const chooseQuickAnnotation = (selectedTool: Tool) => {
    if (!actionSelection) return
    if (['highlight', 'replace', 'delete_text', 'underline'].includes(selectedTool)) onAction({ pageIndex, tool: selectedTool, selection: actionSelection })
    else {
      const last = actionSelection.rects.at(-1)
      const point = last ? (selectedTool === 'insert' ? { x: last.x + last.width, y: last.y + last.height / 2 } : { x: last.x + last.width / 2, y: last.y + last.height / 2 }) : { x: size.width / 2, y: size.height / 2 }
      onAction({ pageIndex, tool: selectedTool, point: selectedTool === 'insert' ? insertionPoint(words, point) : point })
    }
    setSelection(undefined); onSelectionChange(undefined)
  }
  const openPageTextEditor = (region: EditableTextRegion, point: PdfPoint) => {
    const colors = sampleCanvasRegionColors(canvasRef.current, region.rect, size)
    setSelection(undefined); onSelectionChange(undefined); setMenu(undefined)
    setPageTextEditor({ region, foreground: region.savedBlock ? region.style.color : colors.foreground, background: colors.background, caretOffset: pageTextCaretOffsetAt(region, point) })
  }
  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (boundaryEditing && event.key === 'Escape') { event.preventDefault(); setBoundaryEditing(false); setBoundaryDraft(undefined); setSpanningRegionsDraft(undefined); setNewSpanningRegion(undefined); setDrawingSpanningRegion(false); return }
    if (!canSelectText || event.target !== event.currentTarget || isImeCompositionKey(event.nativeEvent)) return
    if (event.key === 'Escape') {
      event.preventDefault(); setSelection(undefined); onSelectionChange(undefined, caretPosition)
      return
    }
    onTextKeyDown(event)
  }

  const citationMatches = useMemo(() => renderEligible ? textLinkMatches(words, citationHits) : [], [words, citationHits, renderEligible])
  const visualMatches = useMemo(() => renderEligible && (tool === 'none' || tool === 'text_select') && !boundaryEditing ? visualReferenceMatches(words, visualReferenceIndex, pageIndex) : [], [words, visualReferenceIndex, pageIndex, renderEligible, tool, boundaryEditing])
  const visualPointer = useRef<PdfPoint>(undefined)
  const preciseFocus = textFocus && textFocus.text ? textSelectionForQuery(words, textFocus.text, textFocus) : undefined
  const outlinePath = useMemo(() => renderEligible && searchOutlines?.length ? searchBoxes(searchOutlines.flatMap(match => match.rects === activeSearchMatch?.rects ? [] : match.rects ?? [])) : '', [renderEligible, searchOutlines, activeSearchMatch])
  const displayAnnotations = annotations.map(annotation => {
    if (annotation.kind !== 'insert' || annotation.insertionAligned) return annotation
    const bounds = rectUnion(annotation.rects), anchor = { x: bounds.x + bounds.width / 2, y: bounds.y }
    const point = insertionPointAt(words, anchor)
    return { ...annotation, rects: [insertionMarkerRect({ ...point, x: anchor.x })] }
  })
  const insertPreview = hoverInsert && insertionMarkerRect(hoverInsert)
  const contextAnnotation = menu?.annotation && (annotations.find(annotation => annotation.id === menu.annotation!.id) || menu.annotation)
  const quickToolbarVisible = annotationMode && showSelectionToolbar && Boolean(activeSelection?.text) && !menu
  return <div className="pdf-sheet" style={{ width: size.width * zoom }}>{inlineMode && <PageAnnotationSummary annotations={annotations} />}<div className={`pdf-page tool-${tool}`} ref={pageRef} data-page={pageIndex} data-page-width={size.width} data-page-height={size.height} tabIndex={-1} style={{ width: size.width * zoom, height: size.height * zoom, backgroundImage: pageBackdrop ? 'url(' + pageBackdrop + ')' : undefined, backgroundSize: '100% 100%', zIndex: menu || boundaryEditing || pageTextEditor ? 100 : quickToolbarVisible ? 80 : inlineMode && inlineAnnotationId && annotations.some(annotation => annotation.id === inlineAnnotationId) ? 40 : imageDraft || cropDraft ? 30 : undefined }}
    onKeyDown={handleKeyDown}
    onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerCancel} onLostPointerCapture={handlePointerCancel} onPointerLeave={() => setHoverInsert(undefined)} onDoubleClick={handleDoubleClick} onContextMenu={handleContext}>
    <canvas ref={canvasRef} />
    {(outlinePath || activeSearchMatch?.rects?.length) && <svg className="pdf-search-overlay" viewBox={`0 0 ${size.width} ${size.height}`} aria-hidden="true">
      {outlinePath && <path className="pdf-search-outline" d={outlinePath} vectorEffect="non-scaling-stroke" />}
      {activeSearchMatch?.rects?.length && <path className="pdf-search-active" d={searchBoxes(activeSearchMatch.rects)} vectorEffect="non-scaling-stroke" />}
    </svg>}
    {activeSearchMatch?.rects?.length ? <SearchSelectionBadge match={activeSearchMatch} zoom={zoom} reveal={onRevealSearchRegion} /> : null}
    {page && renderEligible && !nativePreferred && <PdfFormFields document={document} page={page} zoom={zoom} enabled={canSelectText} editable={editableTextObjects} onReady={setFormFieldIds} onError={onError}
      onDraft={(id, value) => { void onAction({ pageIndex, tool: 'edit_text', formFieldDraft: { id, value } }) }}
      onEdit={edit => Promise.resolve(onAction({ pageIndex, tool: 'edit_text', formFieldEdit: edit }))} />}
    {renderFailed ? <div className="pdf-page-loading pdf-page-error" role="status"><span>{ui('pdf.pageRenderFailed')}</span><button type="button" onPointerDown={event => event.stopPropagation()} onClick={() => setPaintAttempt(value => value + 1)}>{ui('pdf.retryPage')}</button></div>
      : !rendered && <div className="pdf-page-loading" role="status" aria-live="polite"><i aria-hidden="true" /><span>{ui('ui.loadingPage')}</span></div>}
    {pageLinks.map((link) => <button type="button" key={link.id} className="pdf-embedded-link" style={{ left: link.rect.x * zoom, top: link.rect.y * zoom, width: Math.max(6, link.rect.width * zoom), height: Math.max(6, link.rect.height * zoom) }} aria-label={link.url ? ui('pdfLink.openExternal') : t('pdfLink.goToPage', { page: (link.pageIndex || 0) + 1 })} onPointerDown={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onLink(link) }} />)}
    <div className="text-map" aria-hidden>{words.map((word) => <span key={word.order} style={{ left: word.rect.x * zoom, top: word.rect.y * zoom, width: word.rect.width * zoom, height: word.rect.height * zoom }}>{word.text}</span>)}</div>
    {boundaryEditing && <div className={`column-boundary-editor${drawingSpanningRegion ? ' drawing-spanning-region' : ''}`} onPointerDown={beginLayoutEditorPointer} onPointerMove={drawSpanningRegion} onPointerUp={finishSpanningRegion} onPointerCancel={finishSpanningRegion} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation() }}>
      <div className="column-boundary-toolbar" onPointerDown={(event) => event.stopPropagation()}>
        <div><strong>{ui(layoutOverride === undefined ? 'ui.automaticBoundaries' : 'ui.customBoundariesSaved')}</strong><span>{ui('ui.columnBoundaryEditorHint')}</span></div>
        <button type="button" onClick={() => addBoundary()}>{ui('ui.addColumnBoundary')}</button>
        <button type="button" className={drawingSpanningRegion ? 'active mark-spanning-region' : 'mark-spanning-region'} aria-pressed={drawingSpanningRegion} onClick={() => { setDrawingSpanningRegion((value) => !value); setNewSpanningRegion(undefined) }}>{ui('ui.markCrossColumnRegion')}</button>
        <button type="button" className="restore-automatic-boundaries" disabled={layoutOverride === undefined && boundaryDraft === undefined && spanningRegionsDraft === undefined} onClick={() => commitLayoutOverride(undefined)}>{ui('ui.restoreAutomaticBoundaries')}</button>
        <button type="button" className="primary" onClick={() => { setBoundaryEditing(false); setBoundaryDraft(undefined); setSpanningRegionsDraft(undefined); setNewSpanningRegion(undefined); setDrawingSpanningRegion(false) }}>{ui('ui.done')}</button>
      </div>
      {visibleBoundaries.map((boundary, index) => <div key={index} className="column-boundary-guide" role="separator" aria-orientation="vertical" aria-valuemin={2} aria-valuemax={98} aria-valuenow={Math.round(boundary * 100)} tabIndex={0} style={{ left: `${boundary * 100}%` }} onPointerDown={(event) => beginBoundaryDrag(index, event)} onPointerMove={dragBoundary} onPointerUp={finishBoundaryDrag} onPointerCancel={finishBoundaryDrag} onKeyDown={(event) => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); moveBoundary(index, boundary + (event.key === 'ArrowLeft' ? -0.005 : 0.005)) } else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeBoundary(index) } }}>
        <button type="button" aria-label={`${ui('ui.removeColumnBoundary')} ${index + 1}`} title={ui('ui.removeColumnBoundary')} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); removeBoundary(index) }}>×</button>
      </div>)}
      {visibleSpanningRegions.map((region, index) => <div key={index} className="cross-column-region" style={{ top: `${region[0] * 100}%`, height: `${(region[1] - region[0]) * 100}%` }}>
        {([0, 1] as const).map((edge) => <div key={edge} className={`cross-column-region-edge ${edge ? 'bottom' : 'top'}`} role="separator" aria-orientation="horizontal" aria-valuemin={1} aria-valuemax={99} aria-valuenow={Math.round(region[edge] * 100)} aria-label={`${ui('ui.crossColumnRegion')} ${index + 1}`} tabIndex={0} onPointerDown={(event) => beginSpanningEdgeDrag(index, edge, event)} onPointerMove={dragSpanningEdge} onPointerUp={finishSpanningEdgeDrag} onPointerCancel={finishSpanningEdgeDrag} onKeyDown={(event) => { if (event.key === 'ArrowUp' || event.key === 'ArrowDown') { event.preventDefault(); moveSpanningEdge(index, edge, region[edge] + (event.key === 'ArrowUp' ? -0.005 : 0.005)) } else if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); removeSpanningRegion(index) } }} />)}
        <span>{ui('ui.crossColumnRegion')}</span><button type="button" aria-label={`${ui('ui.removeCrossColumnRegion')} ${index + 1}`} title={ui('ui.removeCrossColumnRegion')} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); removeSpanningRegion(index) }}>×</button>
      </div>)}
      {newSpanningRegion && <div className="cross-column-region draft" style={{ top: `${newSpanningRegion[0] * 100}%`, height: `${(newSpanningRegion[1] - newSpanningRegion[0]) * 100}%` }}><span>{ui('ui.crossColumnRegion')}</span></div>}
    </div>}
    {citationMatches.flatMap((match) => match.rects.map((rect, index) => { const labels = [...new Set(match.hits.map((hit) => hit.citation))].join(', '); return <button type="button" key={`${match.key}-${index}`} className={`citation-link-mark${citationPopup?.key === match.key ? ' active' : ''}`} style={{ left: rect.x * zoom, top: rect.y * zoom, width: Math.max(5, rect.width * zoom), height: Math.max(8, rect.height * zoom) }} aria-label={`${ui(match.hits[0]?.kind === 'abbreviation' ? 'reading.viewDefinition' : 'ui.viewCitation')}${labels}`} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); setCopiedCitation(false); setCitationPopup({ key: match.key, hits: match.hits, rect }) }} /> }))}
    {visualMatches.flatMap(match => match.rects.map((rect, index) => <button type="button" key={`visual-ref-${match.key}-${index}`} className="visual-reference-mark"
      style={{ left: rect.x * zoom, top: rect.y * zoom, width: rect.width * zoom, height: rect.height * zoom }}
      aria-label={t('reading.openVisualReference', { label: match.target.label })} aria-haspopup="dialog" tabIndex={index === 0 ? 0 : -1}
      onPointerDown={event => { visualPointer.current = { x: event.clientX, y: event.clientY } }}
      onClick={event => {
        if (event.detail && visualPointer.current && Math.hypot(event.clientX - visualPointer.current.x, event.clientY - visualPointer.current.y) > 3) return
        setCitationPopup(undefined)
        onVisualReference(match.target, event.currentTarget)
      }} />))}
    {tool === 'edit_text' && activePage && editableRegions.map((region) => <button type="button" key={region.id} className={`page-text-region${pageTextEditor?.region.id === region.id ? ' active' : ''}`} data-font-size={region.style.size} data-saved-block={region.savedBlock ? region.id : undefined} aria-label={`${ui("ui.editText2")}${region.text.slice(0, 40)}`} title={ui("ui.clickToEditThisText")} style={{ left: region.rect.x * zoom, top: region.rect.y * zoom, width: region.rect.width * zoom, height: region.rect.height * zoom }} onPointerDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); openPageTextEditor(region, pointFor(event)) }} onContextMenu={(event) => { event.preventDefault(); event.stopPropagation(); openPageTextEditor(region, pointFor(event)) }} />)}
    {tool === 'edit_text' && activePage && pageTextEditor && <PageTextEditor canvas={canvasRef.current} key={pageTextEditor.region.id} region={pageTextEditor.region} zoom={zoom} pageSize={size} initialColor={pageTextEditor.foreground} backgroundColor={pageTextEditor.background} initialCaret={pageTextEditor.caretOffset} onCancel={() => setPageTextEditor(undefined)} onSave={async (text, style, targetRect, onFailure) => { const saved = await onAction({ pageIndex, tool: 'edit_text', pageTextEdit: { region: pageTextEditor.region, text, style, targetRect, backgroundColor: pageTextEditor.background, preserveSourceAppearance: pageTextPreservesStyle(pageTextEditor.region, style, pageTextEditor.foreground), onFailure } }); if (saved !== false) setPageTextEditor(undefined) }} />}
    {activeSelection?.rects.map((rect, index) => <div key={index} className="text-selection" style={{ left: rect.x * zoom, top: rect.y * zoom, width: rect.width * zoom, height: rect.height * zoom }} />)}
    {textFocus?.text && textFocus.token > 0 && textFocus.text && preciseFocus?.rects.map((rect, index) => <div key={`precise-focus-${textFocus.token}-${index}`} className="annotation-focus-ring insight-focus-ring" style={{ left: rect.x * zoom - 2, top: rect.y * zoom - 2, width: Math.max(6, rect.width * zoom + 4), height: Math.max(6, rect.height * zoom + 4) }} />)}
    {showVisualRegions && pageVisuals.map((visual, index) => <div key={`visual-${index}`} className={`page-visual-region ${visual.kind}`} data-visual-label={visual.label} style={{ left: visual.rect.x * zoom, top: visual.rect.y * zoom, width: visual.rect.width * zoom, height: visual.rect.height * zoom }}><span style={visual.rect.y * zoom < 28 ? {top:2,transform:'none'} : undefined}>{translateUiText(visual.label)}</span></div>)}
    {visualFocus?.rects?.map((rect, index) => <div key={`visual-focus-${visualFocus.token}-${index}`} className="annotation-focus-ring insight-focus-ring" style={{ left: rect.x * zoom - 2, top: rect.y * zoom - 2, width: Math.max(6, rect.width * zoom + 4), height: Math.max(6, rect.height * zoom + 4) }} />)}
    {visualFocus && !visualFocus.rects?.length && <div key={`visual-page-focus-${visualFocus.token}`} className="annotation-focus-ring insight-focus-ring insight-page-focus-ring" style={{ left: 10, top: 10, width: Math.max(6, size.width * zoom - 20), height: Math.max(6, size.height * zoom - 20) }} />}
    {citationPopup && <aside className="citation-popover" style={{ left: Math.max(8, Math.min(size.width * zoom - 306, (citationPopup.rect.x + citationPopup.rect.width) * zoom + 9)), top: Math.max(8, Math.min(size.height * zoom - 170, citationPopup.rect.y * zoom - 8)) }} onPointerDown={(event) => event.stopPropagation()}>
      <header><div><small>{ui(citationPopup.hits[0]?.kind === 'abbreviation' ? 'reading.definition' : "ui.linkCitations")}</small><b>{[...new Set(citationPopup.hits.map((hit) => hit.citation))].map((value) => citationPopup.hits[0]?.kind === 'abbreviation' ? value : `[${value}]`).join(' ')}</b></div><button type="button" aria-label={ui(citationPopup.hits[0]?.kind === 'abbreviation' ? "ui.close" : "ui.closeCitationDetails")} title={ui("ui.close")} onClick={() => setCitationPopup(undefined)}>×</button></header>
      <div className="citation-content">
        <div className="citation-reference-list">{citationPopup.hits.map((hit, index) => <p key={`${hit.citation}-${index}`}>{hit.reference}</p>)}</div>
        <button type="button" className="citation-copy" onClick={() => { onCopyText(citationPopup.hits.map((hit) => hit.reference).join('\n')); setCopiedCitation(true) }}><span aria-hidden="true">▣</span><span className="button-label">{copiedCitation ? ui(citationPopup.hits[0]?.kind === 'abbreviation' ? "reading.definitionCopied" : "ui.referenceCopied") : citationPopup.hits[0]?.kind === 'abbreviation' ? ui("reading.copyDefinition") : citationPopup.hits.length > 1 ? ui("ui.copyAllReferences") : ui("ui.copyReference")}</span></button>
      </div>
    </aside>}
    {textCaret && !activeSelection && !crossSelecting && <div className="text-caret" style={{ left: textCaret.x * zoom, top: textCaret.y * zoom, height: Math.max(8, textCaret.height * zoom) }} />}
    {drag && !canSelectText && <div className="area-selection" style={{ left: Math.min(drag.start.x, drag.current.x) * zoom, top: Math.min(drag.start.y, drag.current.y) * zoom, width: Math.abs(drag.current.x - drag.start.x) * zoom, height: Math.abs(drag.current.y - drag.start.y) * zoom }} />}
    {tool === 'crop' && cropDraft && <CropDraftOverlay busy={cropBusy} marginMm={cropMarginMm} onMarginChange={saveCropMargin} onSmartCrop={() => void smartCrop()} rect={cropDraft} zoom={zoom} bounds={size} onChange={changeCropDraft} onCancel={() => changeCropDraft(undefined)} onConfirm={() => { onAction({ pageIndex, tool: 'crop', rect: cropDraft }); changeCropDraft(undefined) }} />}
    {imageObjects.filter((image) => image.id !== imageDraft?.id).map((image) => <SavedImageOverlay key={image.id} image={image} zoom={zoom} behindText={tool === 'edit_text' && activePage && editableRegions.some(region => rectsOverlap(region.rect, image.rect))} editable={editableTextObjects && tool !== 'crop' && tool !== 'edit_text'} onEdit={onImageEdit} />)}
    {imageDraft && <ImageDraftOverlay draft={imageDraft} zoom={zoom} bounds={size} busy={imageDraftBusy} onChange={onImageDraftChange} onConfirm={onImageDraftConfirm} onCancel={onImageDraftCancel} onDelete={onImageDraftDelete} pageCount={document.numPages} onPage={onImageDraftPage} />}
    {tool === 'insert' && insertPreview && <div className="insert-preview" style={{ left: insertPreview.x * zoom, top: insertPreview.y * zoom, width: insertPreview.width * zoom, height: insertPreview.height * zoom }}><InsertionMarker width={insertPreview.width} height={insertPreview.height}/></div>}
    {quickToolbarVisible && activeSelection && <SelectionAnnotationToolbar selection={activeSelection} zoom={zoom} pageSize={size} onChoose={chooseQuickAnnotation} />}
    {inlineMode && !menu && displayAnnotations.filter(annotation => annotation.id === inlineAnnotationId).map(annotation => <InlineAnnotation key={annotation.id} annotation={annotation} zoom={zoom} markdown={annotationMarkdown} onReply={onAnnotationReply} onEdit={onAnnotationEdit} onClose={onInlineClose} />)}
    {displayAnnotations.map((annotation) => { const focused = annotation.id === focusedAnnotationId; return <AnnotationOverlay key={annotation.id} annotation={annotation} zoom={zoom} focused={focused} focusToken={annotationFocusToken} suppressHint={Boolean(menu) || inlineMode && annotation.id === inlineAnnotationId} onMove={onAnnotationMove} onSelect={onAnnotationSelect} onEdit={onAnnotationEdit} onContext={openAnnotationMenu} /> })}
    <div className="watermark-layer" aria-hidden="true">{textObjects.filter((textObject) => textObject.watermark).map((textObject) => <TextObjectOverlay key={textObject.id} textObject={textObject} zoom={zoom} pageSize={size} editable={false} onMove={onTextObjectMove} onResize={onTextObjectResize} onEdit={onTextObjectEdit} onDelete={onTextObjectDelete} />)}</div>
    {textObjects.filter((textObject) => !textObject.watermark && !textObject.pageTextBlock).map((textObject) => <TextObjectOverlay key={textObject.id} textObject={textObject} zoom={zoom} pageSize={size} editable={!textObject.locked && editableTextObjects && tool !== 'crop'} onMove={onTextObjectMove} onResize={onTextObjectResize} onEdit={onTextObjectEdit} onDelete={onTextObjectDelete} />)}
  </div>
    {menu && <ContextMenu x={menu.x} y={menu.y} onClose={() => setMenu(undefined)}>
      {contextAnnotation ? <>
        <section className="annotation-context-content" tabIndex={0} onKeyDown={(event) => event.stopPropagation()}>
          <header dir="auto">{contextAnnotation.author}{contextAnnotation.aiGenerated && <AiAnnotationBadge />}</header>
          <div className="annotation-context-body" dir="auto"><AnnotationContent text={contextAnnotation.content || ui('ui.noContent')} marks={contextAnnotation.marks} markdown={annotationMarkdown} /></div>
          {contextAnnotation.reason && <section><b>{ui('ui.reason')}</b><div dir="auto"><AnnotationContent text={contextAnnotation.reason} markdown={annotationMarkdown} /></div></section>}
          {contextAnnotation.reply?.status === 'custom' && <section><b>{ui('ui.currentReply')}</b><div dir="auto"><AnnotationContent text={contextAnnotation.reply.content} marks={contextAnnotation.reply.marks} markdown={annotationMarkdown} /></div></section>}
        </section>
        <AnnotationStatusControls annotation={contextAnnotation} onReply={onAnnotationReply} />
        <button onClick={editMenuAnnotation}><AnnotationIcon kind={contextAnnotation.kind} size={18} /><span>{ui("ui.editAnnotation2")}</span></button>
        <div className="annotation-context-controls"><AnnotationColorPicker compact color={contextAnnotation.color} onChange={colorMenuAnnotation} /></div>
        <i /><button className="danger-item" onClick={deleteMenuAnnotation}><span className="menu-delete-icon">×</span><span>{ui("ui.deleteThisAnnotation")}</span></button>
      </> : <>
        {selection?.text && <button className="copy-item" onClick={copyMenuSelection}><span className="menu-copy-icon" aria-hidden="true">▣</span><span>{ui("ui.copy")}</span><kbd>{shortcutLabel('copy', window.desktop.platform)}</kbd></button>}
        {translationEnabled && actionSelection?.text && <button className="translate-item" onClick={translateMenuSelection}><AnnotationIcon kind="ai_translate" size={18} /><span>{ui("ui.translateSelectedText")}</span></button>}
        {annotationMode && actionSelection?.text && <button type="button" className="polish-item" onClick={() => { setMenu(undefined); openSelectionPolish() }}><AnnotationIcon kind="ai_polish" size={18} /><span>{ui("ui.aiPolish")}</span><kbd>{shortcutLabel('aiPolish', window.desktop.platform)}</kbd></button>}
        {selection?.text && <i />}<button className="column-boundary-item" onClick={() => { setMenu(undefined); setBoundaryEditing(true) }}><span className="menu-column-boundary-icon" aria-hidden="true">╎</span><span>{ui('ui.correctColumnBoundaries')}</span></button>
        {annotationMode && <><i />{selection?.text && <><button onClick={() => runMenu('highlight')}><AnnotationIcon kind="highlight" size={18} /><span>{ui("ui.highlightText")}</span></button><button onClick={() => runMenu('replace')}><AnnotationIcon kind="replace" size={18} /><span>{ui("ui.replaceText")}</span></button>
          <button onClick={() => runMenu('delete_text')}><AnnotationIcon kind="delete_text" size={18} /><span>{ui("ui.deleteText")}</span></button><button onClick={() => runMenu('underline')}><AnnotationIcon kind="underline" size={18} /><span>{ui("ui.underlineText")}</span></button></>}
          {selection?.text && <i />}<button onClick={() => runMenu('note')}><AnnotationIcon kind="note" size={18} /><span>{ui("ui.note")}</span></button><button onClick={() => runMenu('insert')}><AnnotationIcon kind="insert" size={18} /><span>{ui("ui.insertText")}</span></button></>}
      </>}
    </ContextMenu>}
  </div>
}

export const PdfViewer = forwardRef<ViewerHandle, ViewerProps>(function PdfViewer(props, ref) {
  const annotationView = useAnnotationView()
  const [inlineAnnotationId, setInlineAnnotationId] = useState<string>()
  useEffect(() => { setInlineAnnotationId(undefined) }, [annotationView.mode])
  useEffect(() => {
    if (!inlineAnnotationId || annotationView.mode !== 'document') return
    const dismiss = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.inline-annotation, .annotation-hit, .annotation-dialog-backdrop')) setInlineAnnotationId(undefined)
    }
    window.addEventListener('pointerdown', dismiss, true)
    return () => window.removeEventListener('pointerdown', dismiss, true)
  }, [inlineAnnotationId, annotationView.mode])
  const { data, rangeSource, password, onRangePassword, mode, activeTool, annotations, focusedAnnotationId, annotationFocusToken, textObjects, imageObjects, imageDraft, imageDraftBusy, editableTextObjects, annotationMode, zoom, fitWidthRequest, fitPageRequest, currentPage, initialReadingPosition, onZoomChange, onPageChange, onReadingPositionChange, onDocumentReady, onDocumentBookmarks, onAction, onSelectionChange, onCopyText, translationEnabled, onTranslateSelection, onAnnotationMove, onAnnotationSelect, onAnnotationReply, onAnnotationEdit, onAnnotationColor, onAnnotationDelete, onTextObjectMove, onTextObjectResize, onTextObjectEdit, onTextObjectDelete, onImageEdit, onImageDraftChange, onImageDraftConfirm, onImageDraftCancel, onImageDraftDelete, onError, onInsight } = props
  const viewportRef = useRef<HTMLDivElement>(null)
  const [document, setDocument] = useState<PDFDocumentProxy>()
  const [documentLoadFailed, setDocumentLoadFailed] = useState(false)
  const rangePasswordHandler = useRef(onRangePassword)
  rangePasswordHandler.current = onRangePassword
  const rangePaintTail = useRef(Promise.resolve())
  const scheduleRangePaint = useCallback((paint: () => Promise<void>) => {
    const next = rangePaintTail.current.then(paint)
    rangePaintTail.current = next.catch(() => undefined)
    return next
  }, [])
  const [sizes, setSizes] = useState<Record<number, { width: number; height: number }>>({})
  const resizeStateRef = useRef({ currentPage, sizes, zoom })
  resizeStateRef.current = { currentPage, sizes, zoom }
  const initialSidebarFitRef = useRef<string | undefined>(undefined)
  const [renderZoom, setRenderZoom] = useState(zoom)
  const [searchOpen, setSearchOpen] = useState(false), [searchToken, setSearchToken] = useState(0), [searchInitialQuery, setSearchInitialQuery] = useState('')
  const [searchOutlines, setSearchOutlines] = useState(new Map<number, SearchMatch[]>())
  const [activeSearchMatch, setActiveSearchMatch] = useState<SearchMatch>()
  const searchPanelRef = useRef<SearchPanelHandle>(null)
  const revealSearchRegion = useCallback((area: PdfRect) => searchPanelRef.current?.avoidRegion(area), [])
  const closeSearch = () => { setSearchOpen(false); setSearchOutlines(new Map()); setActiveSearchMatch(undefined) }
  const updateSearchOutlines = (matches: SearchMatch[]) => {
    const byPage = new Map<number, SearchMatch[]>()
    for (const match of matches) {
      const page = byPage.get(match.pageIndex)
      if (page) page.push(match)
      else byPage.set(match.pageIndex, [match])
    }
    setSearchOutlines(byPage)
  }
  const [navigationRequest, setNavigationRequest] = useState(0)
  const [textFocus, setTextFocus] = useState<{ pageIndex: number; text: string; occurrence: number; caseSensitive: boolean; ignoreWhitespace: boolean; token: number }>()
  const [showVisualRegions, setShowVisualRegions] = useState(false)
  const [visualFocus, setVisualFocus] = useState<{ pageIndex: number; rects?: PdfRect[]; token: number }>()
  const [abbreviations, setAbbreviations] = useState<CitationLink[]>([])
  const [returnPosition, setReturnPosition] = useState<{ page: number; offset: number; horizontalOffset: number }>()
  const [visualReferenceIndex, setVisualReferenceIndex] = useState<VisualReferenceIndex>(() => new Map())
  const [visualPreview, setVisualPreview] = useState<{ target: VisualReferenceTarget; trigger: HTMLButtonElement }>()
  const closeVisualPreview = useCallback(() => setVisualPreview(undefined), [])
  const [citationHits, setCitationHits] = useState<CitationLink[]>([])
  const citationsByPage = useMemo(() => {
    const pages = new Map<number, CitationLink[]>()
    for (const hit of [...citationHits, ...abbreviations]) {
      const hits = pages.get(hit.pageIndex)
      if (hits) hits.push(hit)
      else pages.set(hit.pageIndex, [hit])
    }
    return pages
  }, [citationHits, abbreviations])
  const [pageSelections, setPageSelections] = useState<PageTextSelection[]>([])
  const [caretRange, setCaretRange] = useState<PdfCaretRange>()
  const [dragPageSelections, setDragPageSelections] = useState<PageTextSelection[]>([])
  const dragSelectionRef = useRef<{ values: PageTextSelection[]; range: PdfCaretRange } | undefined>(undefined)
  const [crossSelecting, setCrossSelecting] = useState(false)
  const crossSelection = useMemo(() => mergePageTextSelections(crossSelecting ? dragPageSelections : pageSelections), [crossSelecting, dragPageSelections, pageSelections])
  const selectionAnchorRef = useRef<PageTextPosition | undefined>(undefined)
  // The canvas belongs to the loaded bytes. Keep hiding their original marks
  // even after deletion, and never repaint for IDs created only in the overlay.
  const nativeAnnotationIds = useMemo(() => {
    const pages = new Map<number, Set<string>>()
    for (const { pageIndex, pdfAnnotationId } of annotations) {
      let ids = pages.get(pageIndex)
      if (!ids) pages.set(pageIndex, ids = new Set())
      ids.add(pdfAnnotationId ?? 'direct')
    }
    return pages
  }, [data])
  const [selectionCancelToken, setSelectionCancelToken] = useState(0)
  const wordMapsRef = useRef(new Map<number, WordBox[]>())
  const visualMapsRef = useRef(new Map<number, PageVisual[]>())
  const wordMapsDocumentRef = useRef<PDFDocumentProxy | undefined>(undefined)
  const insightFocusSequenceRef = useRef(0)
  const pendingNavigationRef = useRef<{ pageIndex: number; position?: number; horizontalOffset?: number; focusRect?: PdfRect; centerPage?: boolean; focusApplied?: boolean } | undefined>(undefined)
  const navigationTimerRef = useRef<number | undefined>(undefined)
  const restoredDocumentRef = useRef<string | undefined>(undefined)
  const restoringPositionRef = useRef(true)
  const wheelZoomRef = useRef(zoom)
  const handledFitWidthRequestRef = useRef(0)
  const handledFitPageRequestRef = useRef(0)
  const wheelFrameRef = useRef<number | undefined>(undefined)
  const singlePageWheelResetRef = useRef<number | undefined>(undefined)
  const singlePageWheelLatchedRef = useRef(false)
  const singlePageWheelDeltaRef = useRef(0)
  const singlePageWheelLastInteriorRef = useRef(0)
  const singlePageTargetScrollRef = useRef<{ pageIndex: number; edge: 'start' | 'end' } | undefined>(undefined)
  const previousModeRef = useRef(mode)
  const wheelAnchorRef = useRef<ZoomAnchor | undefined>(undefined)
  const zoomPointerRef = useRef<{ clientX: number; clientY: number } | undefined>(undefined)
  const handleSize = useCallback((index: number, size: { width: number; height: number }) => {
    setSizes((current) => {
      const previous = current[index]
      if (previous?.width === size.width && previous.height === size.height) return current
      return { ...current, [index]: size }
    })
  }, [])
  const updateSelection = useCallback((values: PageTextSelection[], range?: PdfCaretRange) => {
    const merged = mergePageTextSelections(values)
    setCaretRange(range)
    selectionAnchorRef.current = range?.anchor
    setPageSelections(values)
    if (!values.length) setSelectionCancelToken((token) => token + 1)
    onSelectionChange(values[0]?.pageIndex || 0, merged)
  }, [onSelectionChange])
  const onTextMap = useCallback((pageIndex: number, words: WordBox[], visuals: PageVisual[]) => {
    if (document && wordMapsDocumentRef.current === document) {
      wordMapsRef.current.set(pageIndex, words)
      visualMapsRef.current.set(pageIndex, visuals)
      if (rangeSource && wordMapsRef.current.size > 16) {
        const oldest = wordMapsRef.current.keys().next().value!
        wordMapsRef.current.delete(oldest); visualMapsRef.current.delete(oldest)
      }
    }
  }, [document, rangeSource])
  useEffect(() => {
    setCaretRange(undefined)
    selectionAnchorRef.current = undefined
  }, [activeTool, document])
  const beginCrossSelection = useCallback((pageIndex: number, position?: TextPosition, extend = false) => {
    dragSelectionRef.current = undefined
    setDragPageSelections([])
    if (!extend) updateSelection([])
    if (!position) {
      selectionAnchorRef.current = undefined
      setCrossSelecting(false)
      return
    }
    selectionAnchorRef.current ??= { pageIndex, position }
    setCrossSelecting(true)
  }, [updateSelection])
  const selectionBetweenPositions = useCallback((anchor: PageTextPosition, targetPageIndex: number, focus?: TextPosition) => {
    const targetWords = wordMapsRef.current.get(targetPageIndex)
    if (!targetWords) return undefined
    const anchorWords = wordMapsRef.current.get(anchor.pageIndex)
    const cell=anchorWords?.[anchor.position.wordIndex]?.tableCell
    if(anchor.pageIndex!==targetPageIndex && cell!==undefined && anchorWords) {
      const bounds=anchorWords[anchor.position.wordIndex].tableCellRect!,forward=anchor.pageIndex<targetPageIndex,rtl=anchorWords[anchor.position.wordIndex].rtl
      const edge=textCaretAtPoint(anchorWords,{x:forward!==Boolean(rtl)?bounds.x+bounds.width:bounds.x,y:forward?bounds.y+bounds.height:bounds.y},anchor.position)
      if (!edge) return undefined
      const selected = textSelectionBetween(anchorWords, anchor.position, edge)
      return {
        values: selected ? [bindTextSelectionToPage(anchor.pageIndex, selected)] : [],
        range: { anchor, focus: { pageIndex: anchor.pageIndex, position: edge } },
      }
    }
    if (!focus) return undefined
    const region = anchorWords?.[anchor.position.wordIndex]?.visualRegion
    if (anchor.pageIndex !== targetPageIndex && region !== undefined && anchorWords) {
      const regionIndices = anchorWords.map((word,index) => ({word,index})).filter(({word}) => word.visualRegion === region).map(({index}) => index)
      const forward = anchor.pageIndex < targetPageIndex, edge = forward ? regionIndices.at(-1)! : regionIndices[0]
      const position = { wordIndex: edge, offset: forward ? Array.from(anchorWords[edge].text).length : 0 }
      const selected = textSelectionBetween(anchorWords, anchor.position, position)
      return {
        values: selected ? [bindTextSelectionToPage(anchor.pageIndex, selected)] : [],
        range: { anchor, focus: { pageIndex: anchor.pageIndex, position } },
      }
    }
    const targetRegion = targetWords[focus.wordIndex].visualRegion
    if (anchor.pageIndex !== targetPageIndex && (targetRegion === -1 || targetRegion === -2)) {
      const body = (word: WordBox) => word.visualRegion === undefined && word.tableCell === undefined
      const fromTop = targetRegion === -1
      const offset = (fromTop ? targetWords : [...targetWords].reverse()).findIndex(body)
      if (offset >= 0) {
        const wordIndex = fromTop ? offset : targetWords.length-1-offset
        focus = {wordIndex,offset:fromTop ? 0 : Array.from(targetWords[wordIndex].text).length}
      }
    }
    const first = Math.min(anchor.pageIndex, targetPageIndex), last = Math.max(anchor.pageIndex, targetPageIndex)
    const forward = anchor.pageIndex <= targetPageIndex
    const values: PageTextSelection[] = []
    for (let pageIndex = first; pageIndex <= last; pageIndex += 1) {
      const words = wordMapsRef.current.get(pageIndex)
      if (!words?.length) continue
      const pageStart = { wordIndex: 0, offset: 0 }
      const pageEnd = { wordIndex: words.length - 1, offset: Array.from(words.at(-1)!.text).length }
      const start = forward ? pageIndex === anchor.pageIndex ? anchor.position : pageStart : pageIndex === targetPageIndex ? focus : pageStart
      const end = forward ? pageIndex === targetPageIndex ? focus : pageEnd : pageIndex === anchor.pageIndex ? anchor.position : pageEnd
      const selected = anchor.pageIndex === targetPageIndex ? textSelectionBetween(words, start, end) : bodySelectionBetween(words,start,end)
      if (selected) values.push(bindTextSelectionToPage(pageIndex, selected))
    }
    return { values, range: { anchor, focus: { pageIndex: targetPageIndex, position: focus } } }
  }, [])
  const calculateCrossSelection = useCallback((clientX: number, clientY: number) => {
    const anchor = selectionAnchorRef.current
    const target = window.document.elementsFromPoint(clientX, clientY).find((element): element is HTMLElement => element instanceof HTMLElement && element.classList.contains('pdf-page'))
    if (!anchor || !target) return undefined
    const pageIndex = Number(target.dataset.page)
    const words = wordMapsRef.current.get(pageIndex)
    if (!words) return undefined
    const bounds = target.getBoundingClientRect()
    const point = { x: (clientX - bounds.left) / zoom, y: (clientY - bounds.top) / zoom }
    return selectionBetweenPositions(anchor, pageIndex, textCaretAtPoint(words, point, anchor.pageIndex === pageIndex ? anchor.position : undefined))
  }, [selectionBetweenPositions, zoom])
  const moveCrossSelection = useCallback((_originPageIndex: number, clientX: number, clientY: number) => {
    const selected = calculateCrossSelection(clientX, clientY)
    if (!selected) return
    dragSelectionRef.current = selected
    setDragPageSelections(selected.values)
  }, [calculateCrossSelection])
  const endCrossSelection = useCallback((_originPageIndex: number, clientX: number, clientY: number, cancel = false) => {
    const selected = cancel ? undefined : calculateCrossSelection(clientX, clientY) ?? dragSelectionRef.current
    dragSelectionRef.current = undefined
    setCrossSelecting(false)
    setDragPageSelections([])
    if (selected) updateSelection(selected.values, selected.range)
  }, [calculateCrossSelection, updateSelection])

  const handleTextKeyDown = (event: React.KeyboardEvent) => {
    if (!caretRange || crossSelecting || event.altKey || event.ctrlKey || event.metaKey) return
    const horizontal = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
    if (!horizontal && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    event.stopPropagation()
    const { anchor, focus, preferredX } = caretRange
    const words = wordMapsRef.current.get(focus.pageIndex)
    const caret = words && caretForTextPosition(words, focus.position)
    if (!words || !caret) return
    const backward = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
    const logicalBackward = horizontal && words[caret.wordIndex].rtl ? !backward : backward
    const direction = logicalBackward ? -1 : 1
    const columnX = horizontal ? undefined : preferredX ?? caret.x
    let next: PageTextPosition
    if (horizontal && !event.shiftKey && pageSelections.length) {
      const order = anchor.pageIndex - focus.pageIndex || anchor.position.wordIndex - focus.position.wordIndex || anchor.position.offset - focus.position.offset
      next = logicalBackward === (order <= 0) ? anchor : focus
    } else {
      const position = columnX === undefined
        ? moveTextPosition(words, focus.position, direction)
        : moveTextPositionByLine(words, focus.position, direction, columnX)
      next = { pageIndex: focus.pageIndex, position }
    }
    if (event.shiftKey) {
      const selected = selectionBetweenPositions(anchor, next.pageIndex, next.position)
      if (selected) updateSelection(selected.values, { ...selected.range, preferredX: columnX })
    } else {
      updateSelection([], { anchor: next, focus: next, preferredX: columnX })
    }
    if ((event.currentTarget as HTMLElement).dataset.page !== String(next.pageIndex)) {
      viewportRef.current?.querySelector<HTMLElement>(`.pdf-page[data-page="${next.pageIndex}"]`)?.focus({ preventScroll: true })
    }
  }

  useLayoutEffect(() => {
    if (wheelFrameRef.current === undefined && wheelAnchorRef.current === undefined) wheelZoomRef.current = zoom
  }, [zoom])

  useEffect(() => {
    const timer = window.setTimeout(() => setRenderZoom(zoom), 140)
    return () => window.clearTimeout(timer)
  }, [zoom])

  useEffect(() => () => {
    if (wheelFrameRef.current !== undefined) cancelAnimationFrame(wheelFrameRef.current)
    if (singlePageWheelResetRef.current !== undefined) window.clearTimeout(singlePageWheelResetRef.current)
    if (navigationTimerRef.current !== undefined) window.clearTimeout(navigationTimerRef.current)
  }, [])

  useLayoutEffect(() => {
    const target = singlePageTargetScrollRef.current
    const viewport = viewportRef.current
    if (mode !== 'single' || !viewport || target?.pageIndex !== currentPage) return
    const apply = () => { viewport.scrollTop = target.edge === 'start' ? 0 : Math.max(0, viewport.scrollHeight - viewport.clientHeight) }
    const frame = requestAnimationFrame(apply)
    const timer = window.setTimeout(() => { apply(); if (singlePageTargetScrollRef.current === target) singlePageTargetScrollRef.current = undefined }, 100)
    return () => { cancelAnimationFrame(frame); window.clearTimeout(timer) }
  }, [currentPage, mode, sizes])

  useLayoutEffect(() => {
    const previous = previousModeRef.current
    previousModeRef.current = mode
    if (previous === mode || mode !== 'single' || singlePageTargetScrollRef.current) return
    const viewport = viewportRef.current
    if (viewport) viewport.scrollTop = 0
    singlePageWheelDeltaRef.current = 0
    singlePageWheelLatchedRef.current = false
    singlePageWheelLastInteriorRef.current = 0
  }, [mode])

  useEffect(() => {
    setShowVisualRegions(false); setTextFocus(undefined); setVisualFocus(undefined); setCitationHits([]); setAbbreviations([]); setReturnPosition(undefined)
    setActiveSearchMatch(undefined); setSearchOutlines(new Map())
    pendingNavigationRef.current = undefined
    if (navigationTimerRef.current !== undefined) window.clearTimeout(navigationTimerRef.current)
    restoredDocumentRef.current = undefined
    restoringPositionRef.current = true
    wordMapsDocumentRef.current = undefined
    wordMapsRef.current.clear()
    visualMapsRef.current.clear()
    setDocumentLoadFailed(false)
    if (!data?.length && !rangeSource) { setDocument(undefined); return }
    // Fully unmount old pages while a replacement byte stream is loading.
    // This prevents PDF.js from retaining a previously painted canvas when a
    // user confirms a new image on the same page.
    setDocument(undefined); setSizes({})
    let active = true
    const fail = (error: unknown) => {
      if (!active) return
      active = false
      setDocumentLoadFailed(true)
      if (rangeSource) { setDocument(undefined); onDocumentReady(0) }
      onError(error instanceof Error ? error : new Error(String(error)))
    }
    const task = rangeSource ? getRangeDocument(rangeSource, window.desktop.readPdfRange, fail, password)
      : getDocument({ data: data!.slice(), fontExtraProperties: true, canvasMaxAreaInBytes: PDFJS_CANVAS_MAX_AREA_IN_BYTES, useWasm: false, password })
    if (rangeSource && rangePasswordHandler.current) task.onPassword = (submit: (password: string) => void, reason: number) => {
      void rangePasswordHandler.current?.(rangeSource, pdfPasswordFailure({ name: 'PasswordException', code: reason }) || 'required').then(value => {
        if (!active) return
        if (value !== undefined) submit(value)
        else { active = false; void task.destroy().catch(() => undefined) }
      }).catch(fail)
    }
    task.promise.then((value) => {
      if (!active) return
      wordMapsDocumentRef.current = value; wordMapsRef.current.clear(); setDocument(value); setSizes({})
      onDocumentReady(value.numPages, value)
    }).catch(fail)
    return () => { active = false; task.destroy().catch(() => undefined) }
  }, [data, rangeSource, password, onDocumentReady, onError])

  useEffect(() => {
    if (!document || !onDocumentBookmarks) return
    let active = true
    document.getOutline().then((outline) => pdfJsBookmarks(document, outline || [])).then((items) => { if (active) onDocumentBookmarks(items) }).catch(() => { if (active) onDocumentBookmarks([]) })
    return () => { active = false }
  }, [document, onDocumentBookmarks])

  useLayoutEffect(() => {
    if (!document) return
    const documentKey = document.fingerprints[0] || String(document.numPages)
    if (restoredDocumentRef.current === documentKey) return
    const pageIndex = Math.max(0, Math.min(document.numPages - 1, initialReadingPosition?.page ?? currentPage))
    if (mode === 'single' && currentPage !== pageIndex) { onPageChange(pageIndex); return }
    if (!sizes[pageIndex]) return
    const viewport = viewportRef.current
    const target = viewport?.querySelector<HTMLElement>(`[data-page="${pageIndex}"]`)
    if (!viewport || !target) return
    const restore = () => {
      if (mode !== 'single') {
        const viewportBounds = viewport.getBoundingClientRect(), pageBounds = target.getBoundingClientRect()
        viewport.scrollTop = scrollTopForReadingPosition(viewport.scrollTop, viewportBounds.top, pageBounds.top, pageBounds.height, initialReadingPosition?.offset)
      }
      centerPageHorizontally(viewport, target)
      restoredDocumentRef.current = documentKey
      restoringPositionRef.current = false
      onPageChange(pageIndex)
      onReadingPositionChange({ page: pageIndex, zoom, offset: mode === 'single' ? 0 : initialReadingPosition?.offset || 0 })
    }
    let settleTimer: number | undefined
    const frame = requestAnimationFrame(() => {
      restore()
      settleTimer = window.setTimeout(restore, 80)
    })
    return () => {
      cancelAnimationFrame(frame)
      if (settleTimer !== undefined) window.clearTimeout(settleTimer)
    }
  }, [currentPage, document, initialReadingPosition, mode, onPageChange, onReadingPositionChange, sizes, zoom])

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const page = viewport?.querySelector<HTMLElement>(`[data-page="${currentPage}"]`)
    if (document && viewport && page && sizes[currentPage]) centerPageHorizontally(viewport, page)
  }, [document, mode])

  const fitOverflowingPage = useCallback(() => {
    const viewport = viewportRef.current
    const { currentPage, sizes, zoom } = resizeStateRef.current
    const size = sizes[currentPage]
    const page = viewport?.querySelector<HTMLElement>(`[data-page="${currentPage}"]`)
    if (!viewport || viewport.closest('.workspace')?.querySelector('.sidebar-resizing') || !viewport.clientWidth || !page || !size || size.width * zoom <= viewport.clientWidth - 56 + 1) return false
    const nextZoom = Math.max(0.25, Math.min(4, (viewport.clientWidth - 56) / size.width))
    if (nextZoom >= zoom) return false
    // Auto-fit uses the same draft/selection focus as explicit toolbar zoom.
    wheelAnchorRef.current = captureZoomAnchor(viewport, zoom, currentPage)
    onZoomChange(nextZoom)
    return true
  }, [onZoomChange])

  useEffect(() => {
    if (!document || !sizes[currentPage]) return
    const key = document.fingerprints[0] || String(document.numPages)
    if (initialSidebarFitRef.current === key) return
    initialSidebarFitRef.current = key
    // Outlines can appear before the first page reports its size.
    if (viewportRef.current?.closest('.workspace')?.querySelector('.bookmark-panel:not(.collapsed), .annotation-panel:not(.collapsed)')) fitOverflowingPage()
  }, [currentPage, document, fitOverflowingPage, sizes])

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    // Scrollbars change clientWidth during zoom without changing the actual
    // viewport allocation. Only a window/sidebar resize should trigger fit.
    let width = viewport.getBoundingClientRect().width, deferred = false
    const update = () => {
      if (viewport.closest('.workspace')?.querySelector('.sidebar-resizing')) { deferred = true; return }
      const nextWidth = viewport.getBoundingClientRect().width
      if (nextWidth === width && !deferred) return
      const shrinking = nextWidth < width || width === 0
      width = nextWidth; deferred = false
      if (shrinking && fitOverflowingPage()) return
      const page = viewport.querySelector<HTMLElement>(`[data-page="${resizeStateRef.current.currentPage}"]`)
      if (page) centerPageHorizontally(viewport, page)
    }
    const observer = new ResizeObserver(update)
    observer.observe(viewport)
    window.addEventListener(SIDEBAR_RESIZE_END, update)
    return () => { observer.disconnect(); window.removeEventListener(SIDEBAR_RESIZE_END, update) }
  }, [document, fitOverflowingPage])

  const fitWidth = useCallback(() => {
    const size = sizes[currentPage] || sizes[0]
    const viewport = viewportRef.current
    if (size && viewport?.clientWidth) onZoomChange(Math.max(0.25, Math.min(4, (viewport.clientWidth - 56) / size.width)))
  }, [currentPage, onZoomChange, sizes])
  const fitPage = useCallback(() => {
    const size = sizes[currentPage] || sizes[0]
    const viewport = viewportRef.current
    if (size && viewport?.clientWidth && viewport.clientHeight) {
      const widthScale = (viewport.clientWidth - 56) / size.width
      const heightScale = (viewport.clientHeight - 72) / size.height
      onZoomChange(Math.max(0.25, Math.min(4, widthScale, heightScale)))
    }
  }, [currentPage, onZoomChange, sizes])
  useEffect(() => {
    if (!fitWidthRequest || handledFitWidthRequestRef.current === fitWidthRequest || !document || !(sizes[currentPage] || sizes[0]) || !viewportRef.current) return
    handledFitWidthRequestRef.current = fitWidthRequest
    fitWidth()
  }, [currentPage, document, fitWidth, fitWidthRequest, sizes])
  useEffect(() => {
    if (!fitPageRequest || handledFitPageRequestRef.current === fitPageRequest || !document || !(sizes[currentPage] || sizes[0]) || !viewportRef.current) return
    handledFitPageRequestRef.current = fitPageRequest
    fitPage()
  }, [currentPage, document, fitPage, fitPageRequest, sizes])
  const goToPage = (pageIndex: number, position?: number, focusRect?: PdfRect, centerPage = false, horizontalOffset?: number) => {
    if (!document) return
    ++insightFocusSequenceRef.current
    setTextFocus(undefined); setVisualFocus(undefined)
    const nextPage = Math.max(0, Math.min(document.numPages - 1, pageIndex))
    pendingNavigationRef.current = { pageIndex: nextPage, position, horizontalOffset, focusRect, centerPage }
    if (navigationTimerRef.current !== undefined) window.clearTimeout(navigationTimerRef.current)
    navigationTimerRef.current = window.setTimeout(() => { pendingNavigationRef.current = undefined }, 5000)
    restoringPositionRef.current = false
    restoredDocumentRef.current = document.fingerprints[0] || String(document.numPages)
    setNavigationRequest((request) => request + 1)
    onPageChange(nextPage)
  }
  useLayoutEffect(() => {
    const pending = pendingNavigationRef.current
    const viewport = viewportRef.current
    const target = pending && viewport?.querySelector<HTMLElement>(`[data-page="${pending.pageIndex}"]`)
    if (!pending || !viewport || !target || currentPage !== pending.pageIndex || !sizes[pending.pageIndex]) return
    const { width, height } = sizes[pending.pageIndex]
    const focus = pending.focusRect ?? (pending.centerPage ? { x: width / 2, y: height / 2, width: 0, height: 0 } : undefined)
    if (focus) {
      if (!pending.focusApplied) revealFocusRect(viewport, target, focus, zoom)
      pending.focusApplied = true
    } else {
      const viewportBounds = viewport.getBoundingClientRect(), targetBounds = target.getBoundingClientRect()
      viewport.scrollTop = scrollTopForReadingPosition(viewport.scrollTop, viewportBounds.top, targetBounds.top, targetBounds.height, pending.position)
      if (pending.horizontalOffset === undefined) centerPageHorizontally(viewport, target)
      else viewport.scrollLeft += targetBounds.left + targetBounds.width * pending.horizontalOffset - viewportBounds.left
    }
    const bounds = target.getBoundingClientRect()
    onReadingPositionChange({ page: currentPage, zoom,
      offset: mode === 'single' ? 0 : readingOffsetForPage(viewport.getBoundingClientRect().top, bounds.top, bounds.height) })
    if (navigationTimerRef.current !== undefined) window.clearTimeout(navigationTimerRef.current)
    navigationTimerRef.current = window.setTimeout(() => { if (pendingNavigationRef.current === pending) pendingNavigationRef.current = undefined }, 700)
  }, [currentPage, document, mode, navigationRequest, onReadingPositionChange, sizes, zoom])
  const rememberJumpOrigin = (page: HTMLElement | null | undefined) => {
    const viewport = viewportRef.current
    if (!viewport || !page) return
    const area = viewport.getBoundingClientRect(), paper = page.getBoundingClientRect()
    if (!paper.width) return
    setReturnPosition({
      page: Number(page.dataset.page),
      offset: readingOffsetForPage(area.top, paper.top, paper.height),
      horizontalOffset: (area.left - paper.left) / paper.width
    })
  }
  const openPdfLink = (target: PdfLinkTarget) => {
    if (target.url) { void window.desktop.openExternalLink(target.url).catch(() => onError(new Error(ui('pdfLink.openFailed')))); return }
    if (target.pageIndex !== undefined) {
      rememberJumpOrigin(viewportRef.current?.querySelector<HTMLElement>(`.pdf-page[data-page="${currentPage}"]`))
      if (target.position !== undefined || target.horizontalPosition !== undefined) focusBookmark({ ...target, title: '' })
      else goToPage(target.pageIndex)
    }
  }
  const focusAnnotation = (id: string, pageIndex: number) => {
    const rects = annotations.find(annotation => annotation.id === id)?.rects
    const rect = rects?.length ? rectUnion(rects) : undefined
    goToPage(pageIndex, undefined, rect)
  }
  const focusText = (pageIndex: number, text: string, occurrence = 0, caseSensitive = false, ignoreWhitespace = false) => {
    const token = ++insightFocusSequenceRef.current
    const source = document
    void wordsForPage(pageIndex).catch(() => []).then(words => {
      if (token !== insightFocusSequenceRef.current || source !== wordMapsDocumentRef.current) return
      const target = { pageIndex, text, occurrence, caseSensitive, ignoreWhitespace, token }
      const rects = textSelectionForQuery(words, text, target)?.rects
      const rect = rects?.length ? rectUnion(rects) : undefined
      goToPage(pageIndex, undefined, rect)
      setTextFocus(target)
    }).catch(() => undefined)
  }
  const searchViewportAreas = () => {
    const areas = new Map<number, PdfRect>(), viewport = viewportRef.current
    if (!viewport) return areas
    const view = viewport.getBoundingClientRect()
    for (const page of viewport.querySelectorAll<HTMLElement>('.pdf-page[data-page]')) {
      const bounds = page.getBoundingClientRect()
      const area = { x: (view.left + viewport.clientLeft - bounds.left) / zoom, y: (view.top + viewport.clientTop - bounds.top) / zoom, width: viewport.clientWidth / zoom, height: viewport.clientHeight / zoom }
      if (searchRectVisible({ x: 0, y: 0, width: bounds.width / zoom, height: bounds.height / zoom }, area)) areas.set(Number(page.dataset.page), area)
    }
    return areas
  }
  const focusSearchMatch = (match?: SearchMatch) => {
    setActiveSearchMatch(match && { ...match })
    if (!match?.rects?.length) return
    const area = searchViewportAreas().get(match.pageIndex)
    if (!area || !match.rects.some(rect => searchRectVisible(rect, area))) goToPage(match.pageIndex, undefined, match.rects[0])
  }
  const focusBookmark = ({ pageIndex, position, horizontalPosition, title }: Pick<PdfBookmark, 'pageIndex' | 'position' | 'horizontalPosition' | 'title'>) => {
    if (!document || pageIndex === undefined) return
    const token = ++insightFocusSequenceRef.current
    const source = document
    void Promise.all([wordsForPage(pageIndex).catch(() => []), document.getPage(pageIndex + 1)]).then(([words, page]) => {
      if (token !== insightFocusSequenceRef.current || source !== wordMapsDocumentRef.current) return
      const { width, height } = page.getViewport({ scale: 1 })
      const x = horizontalPosition === undefined ? undefined : width * horizontalPosition
      const rects = bookmarkFocusRects(words, height, position, title, x !== undefined && x > 0 && x < width ? x : undefined)
      const fallback = position !== undefined || x !== undefined
        ? { x: Math.max(0, Math.min(width - 16, x ?? 12)), y: Math.max(0, Math.min(height - 16, (position ?? 0) * height)), width: 16, height: 16 }
        : undefined
      const highlights = rects.length ? rects : fallback ? [fallback] : undefined
      goToPage(pageIndex, position, highlights?.length ? rectUnion(highlights) : undefined, true)
      setVisualFocus({ pageIndex, rects: highlights, token })
    }).catch(() => undefined)
  }
  const focusVisual = (pageIndex: number, rects?: PdfRect[]) => {
    const token = ++insightFocusSequenceRef.current
    goToPage(pageIndex, undefined, rects?.length ? rectUnion(rects) : undefined, true)
    setVisualFocus({ pageIndex, rects, token })
  }
  const wordsForPage = useCallback(async (pageIndex: number): Promise<WordBox[]> => {
    if (!document || pageIndex < 0 || pageIndex >= document.numPages) return []
    const cached = wordMapsRef.current.get(pageIndex)
    if (cached !== undefined) return cached
    const page = await document.getPage(pageIndex + 1)
    const viewport = page.getViewport({ scale: 1 })
    const content = await page.getTextContent()
    const items = content.items.filter((item): item is TextItem => 'str' in item)
    const operators = await page.getOperatorList(), graphics = pageGraphics(operators, viewport.transform as Matrix, OPS)
    const [fontDetails, peers] = await Promise.all([fontDetailsForPage(page,items), rangeSource ? [] : nearbyMarginSamples(document,pageIndex)])
    const layoutWords = textItemsToWordBoxes(selectionTextItems(items, operators, OPS), content.styles, viewport.transform as Matrix, fontDetails, scaledLayoutOverride(loadPageLayoutOverride(pdfDocumentKey(document), pageIndex), viewport.width, viewport.height), graphics,
      words => classifyPageMargins(words,viewport,graphics,peers,pageIndex === 0))
    const visuals = detectPageVisuals(layoutWords, graphics, viewport)
    const words = isolateVisualWords(layoutWords, visuals)
    onTextMap(pageIndex, words, visuals)
    return words
  }, [document, onTextMap, rangeSource])
  const insertionLayouts = async () => {
    if (!document) return []
    const source = document, layouts: Array<{ id: string; rect: PdfRect }> = []
    for (const annotation of annotations.filter(annotation => annotation.kind === 'insert' && annotation.insertionAligned === false)) {
      const words = await wordsForPage(annotation.pageIndex), bounds = rectUnion(annotation.rects)
      const point = { x: bounds.x + bounds.width / 2, y: bounds.y }
      layouts.push({ id: annotation.id, rect: insertionMarkerRect({ ...insertionPointAt(words, point), x: point.x }) })
    }
    if (source !== wordMapsDocumentRef.current) throw new Error(ui('ui.theActiveDocumentChangedOpenTheToolAgain'))
    return layouts
  }
  const readAnalysisPage = useCallback(async <T,>(pageIndex: number, read: (page: PDFPageProxy) => Promise<T>) => {
    let page: PDFPageProxy | undefined
    try {
      page = await document?.getPage(pageIndex + 1)
      if (page) return await read(page)
    }
    catch (error) {
      if (!rangeSource) throw error
      return undefined
    } finally { if (rangeSource) page?.cleanup() }
  }, [document, rangeSource])
  const pageSnapshots = useCallback(async (includeImages = false, active: () => boolean = () => true, onSkip?: () => void): Promise<PageTextSnapshot[]> => {
    if (!document) return []
    const pages: PageTextSnapshot[] = []
    for (let pageIndex = 0; pageIndex < document.numPages && active(); pageIndex += 1) {
      const snapshot = await readAnalysisPage(pageIndex, async page => {
        const content = await page.getTextContent()
        const text = normalizeTextSpacing(content.items.filter((item): item is TextItem => 'str' in item).map(item => item.str.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' '))
        if (includeImages) await wordsForPage(pageIndex)
        return { pageIndex, text, visuals: includeImages ? visualMapsRef.current.get(pageIndex) : undefined }
      })
      if (snapshot) pages.push(snapshot)
      else onSkip?.()
    }
    return pages
  }, [document, readAnalysisPage, wordsForPage])
  const readingTools = props.readingTools || READING_TOOLS_OFF
  const [readingBusy, setReadingBusy] = useState<ReadingTool[]>([])
  const [grammarProgress,setGrammarProgress] = useState<{done:number;total:number}>()
  const grammarRun = useRef(0)
  useEffect(()=>{grammarRun.current++;setGrammarProgress(undefined);return()=>{grammarRun.current++}},[document])
  const handledReadingRequest = useRef(0)
  const readingCallbacks = useRef({ onInsight, onError })
  readingCallbacks.current = { onInsight, onError }
  useEffect(() => {
    let active = true
    const request = props.readingRequest
    const enabled = (['visual','citation','abbreviation'] as ReadingTool[]).filter(kind => readingTools[kind])
    setCitationHits([]); setAbbreviations([]); setVisualReferenceIndex(new Map()); setVisualPreview(undefined); setShowVisualRegions(readingTools.visual)
    if (!document || !enabled.length) { setReadingBusy([]); return }
    setReadingBusy(enabled)
    const run = async () => {
      // Let the waiting notice paint before document analysis starts.
      await new Promise(resolve => requestAnimationFrame(() => window.setTimeout(resolve,0)))
      if (!active) return
      try {
        let skipped = 0
        const pages = await pageSnapshots(readingTools.visual, () => active, () => skipped++)
        if (!active || wordMapsDocumentRef.current !== document) return
        for (const kind of enabled) {
          if (kind === 'visual') setVisualReferenceIndex(indexVisualReferences(pages))
          const hits = kind === 'visual' ? visualHits(pages) : kind === 'citation' ? citationLinks(pages) : abbreviationLinks(pages)
          if (kind === 'citation') setCitationHits(hits as CitationLink[])
          if (kind === 'abbreviation') setAbbreviations(hits as CitationLink[])
          if (request?.kind === kind && request.token > handledReadingRequest.current) {
            handledReadingRequest.current = request.token
            readingCallbacks.current.onInsight(kind,kind === 'abbreviation' ? (hits as CitationLink[]).filter((hit,index,all) => all.findIndex(other => other.citation===hit.citation && other.reference===hit.reference)===index) : hits, skipped ? t('pdf.largeAnalysisSkipped', { count: skipped }) : undefined)
          }
        }
      } catch { if (active) readingCallbacks.current.onError(new Error(ui('reading.failed'))) }
      finally { if (active) setReadingBusy([]) }
    }
    void run()
    return () => { active = false }
  }, [document, readingTools.visual, readingTools.citation, readingTools.abbreviation, props.readingRequest?.token, pageSnapshots])
  const showVisuals = async () => {
    const snapshots = await pageSnapshots(true)
    if (wordMapsDocumentRef.current !== document) return
    setShowVisualRegions(true)
    setVisualReferenceIndex(indexVisualReferences(snapshots))
    onInsight('visual', visualHits(snapshots))
  }
  const linkCitations = async () => {
    const hits = citationLinks(await pageSnapshots())
    setCitationHits(hits)
    onInsight('citation', hits)
  }
  const clearCitations = () => setCitationHits([])
  const checkGrammar = async () => {
    if(!document)return
    const run=++grammarRun.current
    setGrammarProgress({done:0,total:0})
    try {
      await new Promise(resolve=>requestAnimationFrame(()=>window.setTimeout(resolve,0)))
      const passages=[]
      const issues: GrammarIssue[] = []
      let skipped = 0, supportedPages = 0, foundKorean = false
      if (rangeSource) {
        for (let index = 0; index < document.numPages && run === grammarRun.current; index++) {
          const words = await readAnalysisPage(index, () => wordsForPage(index))
          if (run !== grammarRun.current) return
          if (!words) { skipped++; continue }
          const page = grammarPassages(index, words)
          foundKorean ||= page.some(passage => passage.language === 'ko')
          const supported = page.filter(passage => passage.language !== 'ko')
          if (supported.length && ++supportedPages === 1) await ensureFeatureResources({ kind: 'grammar' })
          setGrammarProgress({ done: index, total: document.numPages })
          for (const passage of supported) {
            if (run !== grammarRun.current) return
            const response = await window.desktop.checkGrammar({ text: passage.text, language: passage.language })
            for (const match of response.matches) {
              const issue = grammarIssue(passage, match, ui('grammar.suggestion'))
              if (issue) issues.push(issue)
            }
          }
        }
        if (run === grammarRun.current) readingCallbacks.current.onInsight('grammar', issues, skipped
          ? t('pdf.largeAnalysisSkipped', { count: skipped })
          : ui(!supportedPages ? foundKorean ? 'grammar.koreanUnavailable' : 'grammar.noProse'
            : foundKorean ? 'grammar.koreanSkipped' : issues.length ? 'grammar.localResults' : 'grammar.noIssues'))
        return
      }
      for(let pageIndex=0;pageIndex<document.numPages;pageIndex++){
        if(run!==grammarRun.current)return
        passages.push(...grammarPassages(pageIndex,await wordsForPage(pageIndex)))
      }
      const supported=passages.filter(p=>p.language!=='ko')
      if(supported.length)await ensureFeatureResources({kind:'grammar'})
      if(run!==grammarRun.current)return
      for(let i=0;i<supported.length;i++){
        if(run!==grammarRun.current)return
        setGrammarProgress({done:i,total:supported.length})
        const passage=supported[i],response=await window.desktop.checkGrammar({text:passage.text,language:passage.language})
        if(run!==grammarRun.current)return
        for(const match of response.matches){const issue=grammarIssue(passage,match,ui('grammar.suggestion'));if(issue)issues.push(issue)}
      }
      if(run===grammarRun.current)readingCallbacks.current.onInsight('grammar',issues,!supported.length?ui(passages.some(p=>p.language==='ko')?'grammar.koreanUnavailable':'grammar.noProse'):passages.some(p=>p.language==='ko')?ui('grammar.koreanSkipped'):issues.length?ui('grammar.localResults'):ui('grammar.noIssues'))
    } catch(error){if(run===grammarRun.current&&!String(error).includes('resources.canceled'))readingCallbacks.current.onError(new Error(error instanceof Error && /(?:grammar|resources)\.[A-Za-z]+/.test(error.message)?error.message.match(/(?:grammar|resources)\.[A-Za-z]+/)![0]:'grammar.checkFailed'))}
    finally{if(run===grammarRun.current)setGrammarProgress(undefined)}
  }

  const documentText = async () => (await autoAnnotationPages()).map((page) => `--- Page ${page.pageIndex + 1} ---\n${reviewPageText(page.words)}`).join('\n\n')
  const autoAnnotationPages = useCallback(async (pageIndices?: number[]): Promise<AutomaticAnnotationSourcePage[]> => {
    if (!document) return []
    const pages: AutomaticAnnotationSourcePage[] = []
    for (const pageIndex of pageIndices || Array.from({ length: document.numPages }, (_, index) => index)) {
      if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= document.numPages) continue
      const words = await readAnalysisPage(pageIndex, () => wordsForPage(pageIndex))
      if (words) pages.push({ pageIndex, words })
    }
    return pages
  }, [document, readAnalysisPage, wordsForPage])
  const automaticAnnotationContext = useCallback(async (request: AutomaticAnnotationContextRequest, level: number): Promise<AutomaticAnnotationContextResult> => {
    if (!document || !request.anchors.length) return { issue: 'no-text' }
    const anchors = new Map<number, PdfRect[]>()
    request.anchors.forEach((anchor) => anchors.set(anchor.pageIndex, [...(anchors.get(anchor.pageIndex) || []), ...anchor.rects]))
    const passages: Array<{ pageIndex: number; text: string }> = []
    let issue: AutomaticAnnotationContextResult['issue']
    for (const [pageIndex, rects] of [...anchors].sort((left, right) => left[0] - right[0])) {
      if (pageIndex < 0 || pageIndex >= document.numPages) continue
      const words = await wordsForPage(pageIndex)
      const selected = automaticPageContext(words, rects, request.kind, level)
      if (selected.text) passages.push({ pageIndex, text: selected.text })
      else issue ||= selected.issue
    }
    if (!passages.length) return { issue: issue || 'no-text' }
    return { context: { text: passages.map((passage) => passage.text).join('\n\n'), pageIndexes: passages.map((passage) => passage.pageIndex) } }
  }, [document, wordsForPage])
  const annotationSourceContext = useCallback(async (request: AutomaticAnnotationContextRequest): Promise<AnnotationSourcePassage[]> => {
    const anchors = new Map<number, PdfRect[]>()
    request.anchors.forEach(anchor => anchors.set(anchor.pageIndex, [...(anchors.get(anchor.pageIndex) || []), ...anchor.rects]))
    const passages: AnnotationSourcePassage[] = []
    for (const [pageIndex, rects] of [...anchors].sort((a, b) => a[0] - b[0])) {
      passages.push(annotationSourceForPage(await wordsForPage(pageIndex), rects, request.kind, pageIndex))
    }
    return passages
  }, [wordsForPage])
  const recognizeBookmarks = useCallback(async (options: BookmarkRecognitionOptions): Promise<RecognizedBookmark[]> => {
    if (!document) return []
    const lines = []
    for (let pageIndex = 0; pageIndex < document.numPages; pageIndex += 1) {
      const found = await readAnalysisPage(pageIndex, async page => {
        const viewport = page.getViewport({ scale: 1 })
        return bookmarkLinesFromWords(pageIndex, await wordsForPage(pageIndex), viewport.width, viewport.height)
      })
      if (found) lines.push(...found)
    }
    return recognizeBookmarkCandidates(lines, options)
  }, [document, readAnalysisPage, wordsForPage])
  useImperativeHandle(ref, () => ({
    captureFigure: async (pageIndex, rect) => {
      if (!document) throw new Error('ui.targetPageUnavailable')
      return (await renderFigureRegion(await document.getPage(pageIndex + 1), rect)).toDataURL('image/png')
    }, lookupAbbreviations: async () => {
      if (abbreviations.length) { setAbbreviations([]); return }
      const hits = abbreviationLinks(await pageSnapshots())
      setAbbreviations(hits)
      onInsight('abbreviation', hits.filter((hit, index) => hits.findIndex(other => other.citation === hit.citation && other.reference === hit.reference) === index))
    }, insertionLayouts, fitWidth, fitPage, goToPage, focusBookmark, clearSelection: () => updateSelection([]), focusAnnotation, focusText, focusVisual, documentText, autoAnnotationPages, automaticAnnotationContext, annotationSourceContext, recognizeBookmarks, openSearch: (initialQuery = '') => { setSearchInitialQuery(initialQuery); setSearchOpen(true); setSearchToken(token => token + 1) }, closeSearch, showVisuals, hideVisuals: () => { setShowVisualRegions(false); setVisualReferenceIndex(new Map()); closeVisualPreview(); setVisualFocus(undefined) }, linkCitations, clearCitations, checkGrammar }))

  useEffect(() => { if (mode === 'single') return; const viewport = viewportRef.current; if (!viewport) return
    let frame: number | undefined
    const update = () => { if (frame !== undefined) return; frame = requestAnimationFrame(() => {
      frame = undefined
      const top = viewport.getBoundingClientRect().top
      if (restoringPositionRef.current || pendingNavigationRef.current || viewport.closest('.workspace')?.querySelector('.sidebar-resizing')) return
      let best = currentPage, bestPage: HTMLElement | undefined, distance = Number.POSITIVE_INFINITY
      viewport.querySelectorAll<HTMLElement>('.pdf-page').forEach((page) => { const bounds = page.getBoundingClientRect(); const value = Math.max(bounds.top - top - 18, top + 18 - bounds.bottom, 0); if (value < distance) { distance = value; best = Number(page.dataset.page); bestPage = page } })
      if (best !== currentPage) onPageChange(best)
      if (bestPage) {
        const bounds = bestPage.getBoundingClientRect()
        onReadingPositionChange({ page: best, zoom, offset: readingOffsetForPage(top, bounds.top, bounds.height) })
      }
    }) }
    viewport.addEventListener('scroll', update, { passive: true }); return () => { viewport.removeEventListener('scroll', update); if (frame !== undefined) cancelAnimationFrame(frame) }
  }, [mode, currentPage, onPageChange, onReadingPositionChange, zoom])

  useEffect(() => {
    if (!document || restoringPositionRef.current) return
    if (mode === 'single') onReadingPositionChange({ page: currentPage, zoom, offset: 0 })
  }, [currentPage, document, mode, onReadingPositionChange, zoom])

  useEffect(() => {
    if (!document || mode === 'single' || restoringPositionRef.current) return
    const timer = window.setTimeout(() => viewportRef.current?.dispatchEvent(new Event('scroll')), 120)
    return () => window.clearTimeout(timer)
  }, [document, mode, zoom])

  const virtualized = Boolean(document && mode !== 'single' && (rangeSource || document.numPages > 80))
  const pages = useMemo(() => document ? (mode === 'single' ? [Math.min(currentPage, document.numPages - 1)] : virtualized ? [] : Array.from({ length: document.numPages }, (_, index) => index)) : [], [document, mode, currentPage, virtualized])
  const visiblePages = useMemo(() => {
    if (!virtualized || !document) return pages
    const start = Math.max(0, currentPage - (rangeSource ? 3 : 7))
    const end = Math.min(document.numPages, currentPage + (rangeSource ? 5 : 9))
    const visible = Array.from({ length: Math.max(0, end - start) }, (_, index) => start + index)
    // Keep the captured drag source mounted without rendering every intervening page.
    if (imageDraft && !visible.includes(imageDraft.pageIndex)) visible.push(imageDraft.pageIndex)
    return visible.sort((left, right) => left - right)
  }, [currentPage, document, pages, virtualized, imageDraft?.pageIndex, rangeSource])
  const handleWheel = (event: WheelEvent) => {
    if (mode === 'single' && !event.ctrlKey) {
      const viewport = viewportRef.current
      if (!viewport || !document) return
      if (singlePageWheelLatchedRef.current) { event.preventDefault(); return }
      const decision = singlePageWheelDecision(event.deltaY, event.deltaMode, viewport.scrollTop, viewport.clientHeight, viewport.scrollHeight, singlePageWheelDeltaRef.current)
      singlePageWheelDeltaRef.current = decision.accumulated
      if (decision.kind === 'scroll') {
        singlePageWheelLastInteriorRef.current = performance.now()
        if (singlePageWheelResetRef.current !== undefined) window.clearTimeout(singlePageWheelResetRef.current)
        singlePageWheelResetRef.current = undefined
        return
      }
      event.preventDefault()
      const now = performance.now()
      // Momentum from the gesture that just scrolled the remaining few pixels
      // must stop at the page edge.  Require a short idle gap before a fresh
      // boundary gesture may navigate, otherwise a small viewport can still
      // scroll and flip in one physical wheel motion.
      if (now - singlePageWheelLastInteriorRef.current < 180) {
        singlePageWheelLastInteriorRef.current = now
        singlePageWheelDeltaRef.current = 0
        return
      }
      if (singlePageWheelResetRef.current !== undefined) window.clearTimeout(singlePageWheelResetRef.current)
      singlePageWheelResetRef.current = window.setTimeout(() => { singlePageWheelLatchedRef.current = false; singlePageWheelDeltaRef.current = 0; singlePageWheelResetRef.current = undefined }, 260)
      if (decision.kind !== 'page' || !decision.direction) return
      singlePageWheelLatchedRef.current = true
      singlePageWheelDeltaRef.current = 0
      const nextPage = Math.max(0, Math.min(document.numPages - 1, currentPage + decision.direction))
      if (nextPage !== currentPage) {
        singlePageWheelLastInteriorRef.current = 0
        singlePageTargetScrollRef.current = { pageIndex: nextPage, edge: decision.direction > 0 ? 'start' : 'end' }
        onPageChange(nextPage)
      }
      return
    }
    if (!event.ctrlKey) return
    event.preventDefault()
    const viewport = viewportRef.current
    if (!viewport) return
    const nextZoom = wheelZoom(wheelZoomRef.current, event.deltaY)
    if (nextZoom === wheelZoomRef.current) return
    zoomPointerRef.current = { clientX: event.clientX, clientY: event.clientY }
    wheelAnchorRef.current ||= captureZoomAnchor(viewport, zoom, currentPage, zoomPointerRef.current)
    wheelZoomRef.current = nextZoom
    if (wheelFrameRef.current !== undefined) return
    wheelFrameRef.current = requestAnimationFrame(() => {
      wheelFrameRef.current = undefined
      if (wheelZoomRef.current === resizeStateRef.current.zoom) { wheelAnchorRef.current = undefined; return }
      onZoomChange(wheelZoomRef.current)
    })
  }
  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return
    viewport.addEventListener('wheel', handleWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', handleWheel)
  }, [currentPage, document, mode, onZoomChange, zoom])
  const changeImagePage = async (pageIndex: number) => {
    if (!document || !imageDraft || imageDraftBusy || !Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= document.numPages) return
    const viewport = (await document.getPage(pageIndex + 1)).getViewport({ scale: 1 })
    onImageDraftChange({ ...imageDraft, pageIndex, rect: moveImageRect(imageDraft.rect, { x: 0, y: 0 }, imageDraft.rotation, viewport) })
    goToPage(pageIndex)
  }
  const [noticeBounds, setNoticeBounds] = useState<CSSProperties>({ visibility: 'hidden' })
  useLayoutEffect(() => {
    const viewer = viewportRef.current
    if (!viewer) return
    const place = () => {
      const area = viewer.parentElement!.getBoundingClientRect(), bounds = viewer.getBoundingClientRect()
      setNoticeBounds({ left: bounds.left - area.left + 12, top: bounds.top - area.top + 8, width: viewer.clientWidth - 24 })
    }
    place()
    const observer = new ResizeObserver(place); observer.observe(viewer); observer.observe(viewer.parentElement!)
    window.addEventListener('resize', place)
    return () => { observer.disconnect(); window.removeEventListener('resize', place) }
  }, [])
  return <div className="viewer" ref={viewportRef} onPointerMove={(event) => { zoomPointerRef.current = { clientX: event.clientX, clientY: event.clientY } }}>
      {rangeSource && !document && !documentLoadFailed && <div className="pdf-document-loading" role="status">{ui('pdf.largeOpening')}</div>}
      {rangeSource && documentLoadFailed && <div className="pdf-document-loading" role="status">{ui('pdf.largeReadFailed')}</div>}
      {viewportRef.current && createPortal(<div className="viewer-notices" style={noticeBounds}>{props.notice}{grammarProgress && <div className="reading-progress" role="status" aria-live="polite"><i aria-hidden="true"/>{grammarProgress.total?t('grammar.checking',{done:grammarProgress.done,total:grammarProgress.total}):ui('grammar.preparing')}</div>}{readingBusy.length > 0 && <div className="reading-progress" role="status" aria-live="polite"><i aria-hidden="true"/>{t('reading.preparing', { tools: readingBusy.map(kind => ui(kind === 'visual' ? 'reading.linkVisualReferences' : kind === 'citation' ? 'ui.linkCitations' : 'ui.abbreviationLookup')).join(' · ') })}</div>}{returnPosition && <button type="button" className="pdf-link-return" onClick={() => { goToPage(returnPosition.page, returnPosition.offset, undefined, false, returnPosition.horizontalOffset); setReturnPosition(undefined) }}>↶ {ui('ui.returnBeforeJump')}</button>}<ScrollPageHint zoom={zoom} viewport={viewportRef} documentKey={document?.fingerprints[0]} pageIndex={currentPage} pageCount={document?.numPages || 0} navigating={pendingNavigationRef} restoring={restoringPositionRef} /></div>, viewportRef.current.parentElement!)}
      {visualPreview && document && viewportRef.current?.parentElement && createPortal(
        <VisualReferencePreview key={`${visualPreview.target.pageIndex}-${visualPreview.target.label}`} document={document} viewer={viewportRef.current}
          target={visualPreview.target} trigger={visualPreview.trigger} zoom={zoom} onClose={closeVisualPreview} onZoom={handleWheel}
          onJump={() => {
            rememberJumpOrigin(visualPreview.trigger.closest<HTMLElement>('.pdf-page'))
            closeVisualPreview()
            focusVisual(visualPreview.target.pageIndex, [visualPreview.target.rect])
          }} />,
        viewportRef.current.parentElement)}
      <ZoomScrollAnchor zoom={zoom} currentPage={currentPage} viewport={viewportRef} anchor={wheelAnchorRef} pointer={zoomPointerRef} sizes={sizes} pages={virtualized ? visiblePages : undefined}>
      <div className={`page-stack ${mode}`}>{document && virtualized && visiblePages[0] > 0 && <div className="pdf-page-virtual-spacer" style={{ height: virtualPageSpacerHeight(0, visiblePages[0], sizes, zoom) }} aria-hidden />}{document && (virtualized ? visiblePages : pages).map((pageIndex, index) => <Fragment key={`${document.loadingTask.docId}-${pageIndex}`}>
      {virtualized && index > 0 && pageIndex > visiblePages[index - 1] + 1 && <div className="pdf-page-virtual-spacer" style={{ height: virtualPageSpacerHeight(visiblePages[index - 1] + 1, pageIndex, sizes, zoom) }} aria-hidden />}
      <PdfPage key={`${document.loadingTask.docId}-${pageIndex}`} document={document} pageIndex={pageIndex} initialSize={sizes[pageIndex]} rangeSource={rangeSource} pageBackdrop={props.pageBackdrop} schedulePaint={rangeSource ? scheduleRangePaint : undefined} zoom={zoom} renderZoom={renderZoom} tool={activeTool}
      annotations={annotations.filter((annotation) => annotation.pageIndex === pageIndex)} nativeAnnotationIds={nativeAnnotationIds.get(pageIndex)} focusedAnnotationId={focusedAnnotationId} annotationFocusToken={annotationFocusToken} onAction={onAction}
      onSelectionChange={(selection, anchor, focus = anchor) => updateSelection(
        selection ? [bindTextSelectionToPage(pageIndex, selection)] : [],
        anchor && focus ? { anchor: { pageIndex, position: anchor }, focus: { pageIndex, position: focus } } : undefined,
      )}
      caretPosition={caretRange?.focus.pageIndex === pageIndex ? caretRange.focus.position : undefined} onTextKeyDown={handleTextKeyDown}
      onTextMap={onTextMap} onCrossSelectionStart={beginCrossSelection} onCrossSelectionMove={moveCrossSelection} onCrossSelectionEnd={endCrossSelection} externalSelection={pageSelections.find((selection) => selection.pageIndex === pageIndex)} crossSelection={crossSelection} crossSelecting={crossSelecting} showSelectionToolbar={crossSelection?.segments?.[0]?.pageIndex === pageIndex} selectionCancelToken={selectionCancelToken} onCopyText={onCopyText} translationEnabled={translationEnabled} onTranslateSelection={onTranslateSelection}
      textObjects={textObjects.filter((textObject) => textObject.pageIndex === pageIndex)} imageObjects={imageObjects.filter((image) => image.pageIndex === pageIndex)} imageDraft={imageDraft?.pageIndex === pageIndex ? imageDraft : undefined} imageDraftBusy={imageDraftBusy} editableTextObjects={editableTextObjects} activePage={pageIndex === currentPage} annotationMode={annotationMode}
      onAnnotationMove={onAnnotationMove} onAnnotationSelect={(annotation, options) => { setInlineAnnotationId(annotation.id); onAnnotationSelect(annotation, options) }} onAnnotationReply={onAnnotationReply} inlineAnnotationId={inlineAnnotationId} inlineMode={annotationView.mode === 'document'} annotationMarkdown={annotationView.markdown} onInlineClose={() => setInlineAnnotationId(undefined)} onAnnotationEdit={onAnnotationEdit} onAnnotationColor={onAnnotationColor} onAnnotationDelete={onAnnotationDelete} onTextObjectMove={onTextObjectMove} onTextObjectResize={onTextObjectResize} onTextObjectEdit={onTextObjectEdit} onTextObjectDelete={onTextObjectDelete} onImageEdit={onImageEdit} onImageDraftChange={onImageDraftChange} onImageDraftPage={(index) => void changeImagePage(index)} onImageDraftConfirm={onImageDraftConfirm} onImageDraftCancel={onImageDraftCancel} onImageDraftDelete={onImageDraftDelete} onSize={handleSize} onError={onError} onLink={openPdfLink} visualReferenceIndex={visualReferenceIndex} onVisualReference={(target, trigger) => setVisualPreview({ target, trigger })} citationHits={citationsByPage.get(pageIndex) || EMPTY_CITATIONS} textFocus={textFocus?.pageIndex === pageIndex ? textFocus : undefined} searchOutlines={searchOutlines.get(pageIndex)} activeSearchMatch={activeSearchMatch?.pageIndex === pageIndex ? activeSearchMatch : undefined} onRevealSearchRegion={revealSearchRegion} showVisualRegions={showVisualRegions} visualFocus={visualFocus?.pageIndex === pageIndex ? visualFocus : undefined} /></Fragment>)}{document && virtualized && visiblePages.at(-1)! < document.numPages - 1 && <div className="pdf-page-virtual-spacer" style={{ height: virtualPageSpacerHeight(visiblePages.at(-1)! + 1, document.numPages, sizes, zoom) }} aria-hidden />}</div>
      </ZoomScrollAnchor>
    {document && searchOpen && <SearchPanel ref={searchPanelRef} key={document.loadingTask.docId} document={document} focusToken={searchToken} initialQuery={searchInitialQuery} onClose={closeSearch} onFocusTarget={focusSearchMatch} chooseInitialResult={matches => firstSearchResult(matches, searchViewportAreas(), currentPage)} onOutlinesChange={updateSearchOutlines} />}
  </div>
})
