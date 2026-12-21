import { RatioInput } from './RatioInput'
import { PickerChevron } from './PickerChevron'
import { AnnotationEditSplit } from './AnnotationEditSplit'
import { normalizeLabSelection } from '../lib/clipboard-text'
import { addTextStyle, loadAddTextStyle, saveAddTextStyle } from '../lib/text-preferences'
import { ReleaseNotes } from './ReleaseNotes'
import { useFloatingWindow } from '../lib/floating-window'
import { ContextMenu } from './ContextMenu'
import { ScrollWindow } from './ScrollWindow'
import type { AnnotationSuggestionEditor } from './AnnotationLab'
import { useAnnotationView, saveAnnotationView } from '../lib/annotation-preferences'
import { AnnotationContent } from './AnnotationContent'
import { AiMarkdown } from './AiMarkdown'
import { LabExportButton } from './LabExportButton'
import { AnnotationRichEditor } from './AnnotationRichText'
import type { AnnotationSourcePassage } from '../lib/annotation-source'
import type { TextMark } from '../lib/annotation-rich-text'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { AnnotationKind, AnnotationReply, PageNumberSettings, TextStyle, WatermarkSettings } from '../types'
import { fontCssFamily, fontOptionsFor, normalizeFontFamily } from '../lib/text-fonts'
import { nativePagePreferred, paintNativePdfPage } from '../lib/range-page-render'
import type { BlankPages, PdfRangeSource, PdfImportFile, PrinterDescriptor, PrintMargins, PrintPdfOptions, PrintScaleMode, RecentPdf, UpdateCheckResult } from '../../../shared/contracts'
import { allPageIndices, compactPageSelection, parsePageSelection, storyboardSplitPositions } from '../lib/page-selection'
import { DEFAULT_ANNOTATION_COLOR } from '../lib/annotation-style'
import { AnnotationColorPicker, AnnotationReplyPicker } from './AnnotationControls'
import { AnnotationMode, getDocument, PDFJS_CANVAS_MAX_AREA_IN_BYTES, type PDFDocumentProxy, type PDFPageProxy } from '../lib/pdfjs'
import { renderPrintPage } from '../lib/print-page-render'
import { createImposedPrintSides, DEFAULT_PRINT_MARGIN_MM, DEFAULT_PRINT_PDF_OPTIONS, printCellsForSheet, printPaperSize, planPrintLayout, printSheetOrientation, validPrintMargins, type PrintSide, type ResolvedPrintOrientation } from '../lib/print-layout'
import { t, translateUiText, ui, useInterfaceLanguage } from '../lib/i18n'
import { DEFAULT_PAGE_NUMBER_SETTINGS, formatPageNumber, validatePageNumberTemplate } from '../lib/page-numbers'
import { DEFAULT_WATERMARK_SETTINGS, validateWatermarkSettings, watermarkTiles } from '../lib/watermarks'

function LockIcon() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></svg>
}

function localizedFontLabel(label: string): string {
  return label.endsWith('（原文字体）') ? `${label.slice(0, -6)} (${ui("ui.originalFont")})` : translateUiText(label)
}

function printScaleLabel(value: number): string { return `${value}%` }

export interface AnnotationDialogState { kind: AnnotationKind; initial?: string; marks?: TextMark[]; annotationId?: string; initialColor?: string; reply?: AnnotationReply; optional?: boolean; edit?: boolean; source?: AnnotationSourcePassage[]; sourceLoading?: boolean }
export interface AnnotationDialogResult { content: string; color: string; reply?: AnnotationReply; marks?: TextMark[] }

function useDeferredFocus<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true })
  }, [])
  return ref
}

export function AnnotationDialog({ state, onCancel, onSubmit, aiSuggestionsEnabled, onSuggest, onSuggestionEnd }: { state: AnnotationDialogState; onCancel(): void; onSubmit(value: AnnotationDialogResult): void; aiSuggestionsEnabled?: boolean; onSuggest?(value: AnnotationDialogResult, editor: AnnotationSuggestionEditor): void; onSuggestionEnd?(): void }) {
  const annotationView = useAnnotationView()
  const [value, setValue] = useState(state.initial || '')
  const [marks, setMarks] = useState<TextMark[]>(state.marks || [])
  const [color, setColor] = useState(state.initialColor || DEFAULT_ANNOTATION_COLOR[state.kind])
  const [reply, setReply] = useState<AnnotationReply | undefined>(state.reply)
  const [suggesting, setSuggesting] = useState(false)
  const suggestionHost = useRef<HTMLDivElement>(null)
  const replySection = useRef<HTMLDetailsElement>(null)
  const floating = useFloatingWindow(true, false, { storageKey: 'pdfuck.annotation-window.v1' })
  const returnToEditor = () => { setSuggesting(false); onSuggestionEnd?.() }
  useEffect(() => () => onSuggestionEnd?.(), [onSuggestionEnd])
  useLayoutEffect(() => {
    const dialog = floating.ref.current
    dialog?.querySelector<HTMLElement>(suggesting ? '.annotation-suggestion-back' : '.rich-editor-content')?.focus({ preventScroll: true })
    const body = dialog?.querySelector('.window-scroll-body')
    if (body) body.scrollTop = 0
  }, [suggesting])
  const backgroundPointer = useRef(false)
  const labels: Record<AnnotationKind, string> = { highlight: ui("ui.highlightDescription"), note: ui("ui.annotationContent"), replace: ui("ui.replaceWith"), insert: ui("ui.insertText"), delete: ui("ui.deletionMark"), underline: ui("ui.underlineDescription"), ai_polish: ui("ui.aiPolish") }
  const draft = () => ({ content: value, marks, color, reply })
  const submit = () => onSubmit(draft())
  const suggest = () => {
    if (!suggestionHost.current || !onSuggest) return
    setSuggesting(true)
    onSuggest(draft(), { element: suggestionHost.current, close: returnToEditor, apply(content) {
      setReply({ status: 'custom', content, aiGenerated: true })
      if (replySection.current) replySection.current.open = true
      returnToEditor()
    } })
  }
  const actions = !suggesting && <div className="modal-actions annotation-dialog-actions"><button type="button" onClick={onCancel}>{ui("ui.cancel")}</button><button type="button" className="primary" disabled={!state.optional && !value.trim()} onClick={() => submit()}>{ui("ui.confirm")}</button></div>
  return <div className={`modal-backdrop annotation-dialog-backdrop${suggesting ? ' annotation-suggestion-mode' : ''}`} onPointerDown={(event) => { backgroundPointer.current = event.button === 0 && event.target === event.currentTarget }} onPointerCancel={() => { backgroundPointer.current = false }} onClick={(event) => { if (!suggesting && backgroundPointer.current && event.target === event.currentTarget) onCancel(); backgroundPointer.current = false }} onKeyDownCapture={(event) => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); if (suggesting) returnToEditor(); else onCancel() } }}><ScrollWindow ref={floating.ref} className="modal annotation-dialog" role="dialog" aria-modal={!suggesting} aria-labelledby="annotation-dialog-title" style={floating.style} footer={actions}><div className="annotation-dialog-heading" {...floating.dragHandlers}><h2 id="annotation-dialog-title">{suggesting ? ui("ui.annotationSuggestions") : state.edit ? ui("ui.editAnnotation") : labels[state.kind]}</h2>{suggesting && <button type="button" className="annotation-suggestion-back" onClick={returnToEditor}>{ui("ui.backToAnnotationEditor")}</button>}<button type="button" className="annotation-dialog-close" aria-label={ui("ui.close")} title={ui("ui.close")} onClick={onCancel}>×</button></div>
    <section className="annotation-source" aria-labelledby="annotation-source-title" aria-busy={state.sourceLoading || false}>
      <div className="annotation-source-heading"><b id="annotation-source-title">{ui('ui.annotationSource')}</b></div>
      <div className="annotation-source-passages" tabIndex={0}>
        {state.sourceLoading ? <p className="annotation-source-empty">{ui('ui.annotationSourceLoading')}</p>
          : state.source?.length ? state.source.map(passage => <div className="annotation-source-passage" key={passage.pageIndex}>
            <small>{ui('ui.page')} {passage.pageIndex + 1}{passage.nearby && <> · {ui('ui.annotationNearbyText')}</>}</small>
            {passage.pieces.length ? <p dir="auto">{passage.pieces.map((piece, index) => piece.selected ? <mark key={index}>{normalizeLabSelection(piece.text.replace(/^\n+|\n+$/g,' '),true)}</mark> : <span key={index}>{normalizeLabSelection(piece.text.replace(/^\n+|\n+$/g,' '),true)}</span>)}</p>
              : <p className="annotation-source-empty">{ui('ui.annotationSourceEmpty')}</p>}
          </div>) : <p className="annotation-source-empty">{ui('ui.annotationSourceEmpty')}</p>}
      </div>
    </section>
    <div className="annotation-editor-fields" hidden={suggesting}><AnnotationEditSplit enabled={annotationView.markdown} preview={<AnnotationContent text={value} marks={marks} markdown />}><AnnotationRichEditor autoFocus headingAction={<label className="annotation-markdown-toggle"><input type="checkbox" checked={annotationView.markdown} onChange={event => saveAnnotationView({ markdown: event.target.checked })} /><span>{ui('ui.renderAnnotationMarkdown')}</span></label>} tools={<AnnotationColorPicker compact color={color} onChange={setColor} />} label={ui("ui.annotationContent")} text={value} marks={marks} onChange={(content, next) => { setValue(content); setMarks(next) }} onSubmit={() => { if (state.optional || value.trim()) submit() }} /></AnnotationEditSplit>
    {state.edit && <details ref={replySection} className="annotation-reply-section"><summary>{ui("ui.reply")}</summary><AnnotationReplyPicker reply={reply} onChange={setReply} /></details>}
    {state.edit && aiSuggestionsEnabled && <button type="button" className="annotation-ai-suggestion" onClick={suggest}>{ui("ui.generateAiRevisionAdvice")}</button>}
    </div><div className="annotation-suggestion-stage" hidden={!suggesting}><p className="annotation-suggestion-draft-hint">{ui("ui.annotationSuggestionDraftHint")}</p><div ref={suggestionHost} /></div></ScrollWindow></div>
}

export interface TextDialogValue { text: string; style: TextStyle }

export function TextDialog({ initial, edit = false, onCancel, onSubmit }: { initial?: TextDialogValue; edit?: boolean; onCancel(): void; onSubmit(value: TextDialogValue): void }) {
  const [text, setText] = useState(initial?.text || '')
  const [style, setStyle] = useState<TextStyle>(() => initial?.style || loadAddTextStyle())
  const textareaRef = useDeferredFocus<HTMLTextAreaElement>()
  return <div className="modal-backdrop"><ScrollWindow className="modal text-dialog" onDismiss={onCancel} aria-labelledby="text-editor-title"><h2 id="text-editor-title">{edit ? ui("ui.editText") : ui("ui.addText")}</h2><p>{ui("ui.setTheTextAndItsDisplayFormatDragItOn")}</p><textarea ref={textareaRef} value={text} onChange={(event) => setText(event.target.value)} onKeyDown={(event) => event.stopPropagation()} />
    <div className="format-grid"><label>{ui("ui.font")}<select value={normalizeFontFamily(style.font)} onChange={(event) => setStyle({ ...style, font: event.target.value })}>{fontOptionsFor(style.font).map((option) => <option key={option.value} value={option.value}>{localizedFontLabel(option.label)}</option>)}</select></label>
      <label>{ui("ui.fontSize")}<input type="number" min="6" max="144" value={style.size} onChange={(event) => setStyle({ ...style, size: Number(event.target.value) })} /></label>
      <label>{ui("ui.color")}<input type="color" value={style.color} onChange={(event) => setStyle({ ...style, color: event.target.value })} /></label>
      <label>{ui("ui.alignment")}<select value={style.align} onChange={(event) => setStyle({ ...style, align: event.target.value as TextStyle['align'] })}><option value="left">{ui("ui.left")}</option><option value="center">{ui("ui.center")}</option><option value="right">{ui("ui.right")}</option></select></label>
      <label>{ui("ui.lineSpacing")}<select value={style.lineHeight || 1.25} onChange={(event) => setStyle({ ...style, lineHeight: Number(event.target.value) as TextStyle['lineHeight'] })}><option value="1">{ui("ui.compact")}</option><option value="1.25">{ui("ui.body")}</option><option value="1.5">{ui("ui.relaxed")}</option><option value="2">{ui("ui.double")}</option></select></label></div>
    <div className="format-toggles"><button type="button" className={style.bold ? 'active' : ''} onClick={() => setStyle({ ...style, bold: !style.bold })}><b>B</b> <span className="button-label">{ui("ui.bold")}</span></button><button type="button" className={style.italic ? 'active' : ''} onClick={() => setStyle({ ...style, italic: !style.italic })}><i>I</i> <span className="button-label">{ui("ui.italic")}</span></button></div>
    <div className="modal-actions"><button type="button" onClick={onCancel}>{ui("ui.cancel")}</button><button type="button" className="primary" disabled={!text.trim()} onClick={() => { const submitted = edit ? style : addTextStyle(style); if (!edit) saveAddTextStyle(submitted); onSubmit({ text, style: submitted }) }}>{edit ? ui("ui.saveChanges") : ui("ui.add")}</button></div></ScrollWindow></div>
}

export function PageNumberDialog({ initial, existingCount, pageCount, onCancel, onSubmit, onDelete }: { initial?: PageNumberSettings; existingCount: number; pageCount: number; onCancel(): void; onSubmit(value: PageNumberSettings): void; onDelete(): void }) {
  const [settings, setSettings] = useState<PageNumberSettings>(initial || DEFAULT_PAGE_NUMBER_SETTINGS)
  const totalMatch = settings.template.match(/^\{page\}(.*)\{total\}$/)
  const preset = settings.template === '{page}' ? 'page' : totalMatch ? 'total' : 'custom'
  const separator = totalMatch?.[1] ?? ' / '
  const error = validatePageNumberTemplate(settings.template)
  const update = <K extends keyof PageNumberSettings,>(key: K, value: PageNumberSettings[K]) => setSettings((current) => ({ ...current, [key]: value }))
  return <div className="modal-backdrop page-number-backdrop"><ScrollWindow className="modal page-number-dialog" onDismiss={onCancel} role="dialog" aria-modal="true" aria-labelledby="page-number-title">
    <header className="page-number-heading"><span aria-hidden="true">#</span><div><h2 id="page-number-title">{ui("ui.addPageNumbers")}</h2><p>{ui("ui.relativeMarginsAdaptAutomaticallyToPortraitLandscapeAndMixedPage")}</p></div></header>
    {existingCount > 0 && <div className="page-number-existing"><b>{ui("ui.existingPageNumbersFound")}</b><span>{t('pageNumbers.existing', { count: existingCount })}</span></div>}
    <section className="page-number-section"><h3>{ui("ui.pageNumberContent")}</h3><div className="segmented page-number-presets"><button type="button" className={preset === 'page' ? 'active' : ''} onClick={() => update('template', '{page}')}>{ui("ui.pageOnly")}</button><button type="button" className={preset === 'total' ? 'active' : ''} onClick={() => update('template', `{page}${separator}{total}`)}>{ui("ui.pageTotal")}</button><button type="button" className={preset === 'custom' ? 'active' : ''} onClick={() => { if (preset !== 'custom') update('template', ui("ui.pagePageOfTotal")) }}>{ui("ui.customTemplate")}</button></div>
      {preset === 'total' && <label className="page-number-separator">{ui("ui.pageTotalSeparator")}<input value={separator} maxLength={12} onChange={(event) => update('template', `{page}${event.target.value}{total}`)} /></label>}
      <label className={`page-number-template${error ? ' invalid' : ''}`}>{ui("ui.template")}<input value={settings.template} maxLength={120} spellCheck={false} onChange={(event) => update('template', event.target.value)} /><small>{error ? translateUiText(error) : ui("ui.tokensPageCurrentPageTotalTotalPages")}</small></label>
    </section>
    <section className="page-number-section"><h3>{ui("ui.fontStyle")}</h3><div className="page-number-format"><label>{ui("ui.font")}<select value={normalizeFontFamily(settings.font)} onChange={(event) => update('font', event.target.value)}>{fontOptionsFor(settings.font).map((option) => <option key={option.value} value={option.value}>{localizedFontLabel(option.label)}</option>)}</select></label><label>{ui("ui.fontSize")}<input type="number" min="6" max="72" value={settings.size} onChange={(event) => update('size', Math.max(6, Math.min(72, Number(event.target.value) || 6)))} /></label><label>{ui("ui.color")}<input type="color" value={settings.color} onChange={(event) => update('color', event.target.value)} /></label><div className="format-toggles"><button type="button" className={settings.bold ? 'active' : ''} onClick={() => update('bold', !settings.bold)}><b>B</b> <span className="button-label">{ui("ui.bold")}</span></button><button type="button" className={settings.italic ? 'active' : ''} onClick={() => update('italic', !settings.italic)}><i>I</i> <span className="button-label">{ui("ui.italic")}</span></button></div></div></section>
    <section className="page-number-section page-number-position"><h3>{ui("ui.position")}</h3><label><span>{ui("ui.horizontalAlignment")}</span><div className="segmented"><button type="button" className={settings.horizontal === 'left' ? 'active' : ''} onClick={() => update('horizontal', 'left')}>{ui("ui.left3")}</button><button type="button" className={settings.horizontal === 'center' ? 'active' : ''} onClick={() => update('horizontal', 'center')}>{ui("ui.center")}</button><button type="button" className={settings.horizontal === 'right' ? 'active' : ''} onClick={() => update('horizontal', 'right')}>{ui("ui.right3")}</button></div></label><label><span>{ui("ui.verticalPosition")}</span><div className="segmented"><button type="button" className={settings.vertical === 'top' ? 'active' : ''} onClick={() => update('vertical', 'top')}>{ui("ui.pageTop")}</button><button type="button" className={settings.vertical === 'bottom' ? 'active' : ''} onClick={() => update('vertical', 'bottom')}>{ui("ui.pageBottom")}</button></div></label><div className="page-number-offsets"><label>{ui("ui.distanceFromEdge")}<span><RatioInput min={0} max={30} value={settings.edgeOffsetPercent} onCommit={value=>update('edgeOffsetPercent',value)} /><i>%</i></span></label><label>{ui("ui.sideSafeMargin")}<span><RatioInput min={0} max={30} value={settings.sideMarginPercent} onCommit={value=>update('sideMarginPercent',value)} /><i>%</i></span></label></div></section>
    <div className="page-number-preview"><small>{ui("ui.livePreview")}</small><div style={{ color: settings.color, fontFamily: fontCssFamily(settings.font), fontSize: `${Math.max(10, Math.min(24, settings.size))}px`, fontWeight: settings.bold ? 700 : 400, fontStyle: settings.italic ? 'italic' : 'normal', textAlign: settings.horizontal }}>{formatPageNumber(settings.template, Math.min(3, pageCount), pageCount)}</div></div>
    <div className="modal-actions page-number-actions">{existingCount > 0 && <button type="button" className="danger" onClick={onDelete}>{ui("ui.removeExistingPageNumbers")}</button>}<span /><button type="button" onClick={onCancel}>{ui("ui.cancel")}</button><button type="button" className="primary" disabled={Boolean(error)} onClick={() => onSubmit(settings)}>{existingCount > 0 ? ui("ui.updatePageNumbers") : ui("ui.addPageNumbers2")}</button></div>
  </ScrollWindow></div>
}

export function SaveAsRequiredDialog({ target, onCancel, onSaveAs }: { target: string; onCancel(): void; onSaveAs(): void }) {
  const fileName = target.split(/[\\/]/).at(-1) || ui("ui.currentPdf")
  return <div className="modal-backdrop save-as-required-backdrop"><ScrollWindow resizable={false} className="modal save-as-required-dialog" onDismiss={onCancel} role="dialog" aria-modal="true" aria-labelledby="save-as-required-title"><header className="save-as-required-heading"><div className="save-as-required-symbol" aria-hidden="true">!</div><div className="save-as-required-copy"><h2 id="save-as-required-title">{ui("ui.thisFileCannotBeSavedHere")}</h2><p><b>{fileName}</b> {ui("ui.theFileMayBeReadOnlyInUseByAnother")}</p></div></header><div className="save-as-required-note"><b>{ui("ui.yourChangesRemainInThisWindow")}</b><span>{ui("ui.saveToAnotherLocationTheOriginalFileWillNotBe")}</span></div><div className="modal-actions"><button type="button" onClick={onCancel}>{ui("ui.donTSaveYet")}</button><button type="button" className="primary" onClick={onSaveAs}>{ui("ui.chooseAnotherLocation")}</button></div></ScrollWindow></div>
}

export interface PdfPasswordDialogState {
  fileName: string
  reason: 'required' | 'incorrect' | 'saved-password-failed'
  allowRemember?: boolean
}

export interface PdfPasswordDialogResult {
  password: string
  remember: boolean
}

export function PdfPasswordDialog({ state, onCancel, onSubmit }: { state: PdfPasswordDialogState; onCancel(): void; onSubmit(value: PdfPasswordDialogResult): void }) {
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [visible, setVisible] = useState(false)
  const inputRef = useDeferredFocus<HTMLInputElement>()
  const invalid = state.reason !== 'required'
  const message = state.reason === 'saved-password-failed' ? ui("ui.theLocallySavedPasswordIsNoLongerValidEnterThe") : state.reason === 'incorrect' ? ui("ui.incorrectPasswordPleaseTryAgain") : ui("ui.thisDocumentIsPasswordProtectedVerifyItToContinue")
  const submit = () => {
    if (!password.length) return
    const value = { password, remember }
    setPassword('')
    onSubmit(value)
  }
  return <div className="modal-backdrop password-backdrop"><ScrollWindow resizable={false} className="modal password-dialog" onDismiss={onCancel} role="dialog" aria-modal="true" aria-labelledby="pdf-password-title">
    <div className="password-heading"><span className="password-lock" aria-hidden="true"><LockIcon /></span><div><small>{ui("ui.protectedPdf")}</small><h2 id="pdf-password-title">{ui("ui.enterPassword")}</h2></div></div>
    <div className="password-file"><span>PDF</span><div><b>{state.fileName}</b><small>{ui("ui.theEncryptedDocumentWillOpenReadOnly")}</small></div></div>
    <p className={invalid ? 'password-message invalid' : 'password-message'}>{message}</p>
    <label className="password-field"><span>{ui("ui.password")}</span><div><input ref={inputRef} type={visible ? 'text' : 'password'} value={password} autoComplete="off" spellCheck={false} onChange={(event) => setPassword(event.target.value)} onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter') submit() }} /><button type="button" onClick={() => setVisible((value) => !value)}>{visible ? ui("ui.hide") : ui("ui.show")}</button></div></label>
    {state.allowRemember !== false && <label className="remember-password"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span><b>{ui("ui.savePasswordOnThisDevice")}</b><small>{ui("ui.encryptedWithSystemSecureStorageAndTriedAutomaticallyNextTime")}</small></span></label>}
    <div className="modal-actions"><button type="button" onClick={onCancel}>{ui("ui.cancel")}</button><button type="button" className="primary" disabled={!password.length} onClick={submit}>{ui("ui.unlockOpen")}</button></div>
  </ScrollWindow></div>
}

export function SecureStorageNoticeDialog({ onCancel, onContinue }: { onCancel(): void; onContinue(): void }) {
  return <div className="modal-backdrop secure-storage-backdrop"><ScrollWindow resizable={false} className="modal secure-storage-dialog" onDismiss={onCancel} role="dialog" aria-modal="true" aria-labelledby="secure-storage-title">
    <div className="secure-storage-heading"><span className="secure-storage-icon" aria-hidden="true"><LockIcon /></span><div><small>{ui("ui.encryptedPdf")}</small><h2 id="secure-storage-title">{ui("ui.useLocalSecureStorage")}</h2></div></div>
    <p>{ui("ui.thisDocumentIsPasswordProtectedContinuingLetsPdfuckTryThe")}</p>
    <div className="secure-storage-note"><b>{ui("ui.youMaySeeASystemSecurityPrompt")}</b><span>{ui("ui.thisIsANormalMacosKeychainOrWindowsCredentialPrompt")}</span></div>
    <div className="modal-actions"><button type="button" onClick={onCancel}>{ui("ui.skipAndEnterManually")}</button><button type="button" className="primary" onClick={onContinue}>{ui("ui.continue")}</button></div>
  </ScrollWindow></div>
}

export function PageDeleteDialog({ pageCount, currentPage, onCancel, onSubmit }: { pageCount: number; currentPage: number; onCancel(): void; onSubmit(pages: number[]): void }) {
  const [selected, setSelected] = useState<Set<number>>(() => new Set([currentPage]))
  const replace = (pages: number[]) => setSelected(new Set(pages))
  const toggle = (page: number) => setSelected((current) => { const next = new Set(current); next.has(page) ? next.delete(page) : next.add(page); return next })
  const allSelected = selected.size === pageCount
  return <div className="modal-backdrop"><ScrollWindow className="modal page-delete-dialog" onDismiss={onCancel} aria-labelledby="page-delete-dialog-title"><h2 id="page-delete-dialog-title">{ui("ui.deletePages")}</h2><p>{ui("ui.choosePagesToDeleteAtLeastOnePageMustRemain")}</p>
    <div className="page-delete-shortcuts"><button onClick={() => replace([currentPage])}>{ui("ui.currentPage")}</button><button onClick={() => replace(Array.from({ length: pageCount }, (_, index) => index).filter((index) => index % 2 === 0))}>{ui("ui.oddPages")}</button><button onClick={() => replace(Array.from({ length: pageCount }, (_, index) => index).filter((index) => index % 2 === 1))}>{ui("ui.evenPages")}</button><button onClick={() => replace([])}>{ui("ui.clear2")}</button></div>
    <div className="page-delete-grid">{Array.from({ length: pageCount }, (_, page) => <button key={page} className={selected.has(page) ? 'selected' : ''} onClick={() => toggle(page)} aria-pressed={selected.has(page)}><span>{page + 1}</span><small>{selected.has(page) ? ui("ui.remove") : ui("ui.keep")}</small></button>)}</div>
    <div className={`page-delete-summary${allSelected ? ' invalid' : ''}`}>{allSelected ? ui("ui.youCannotDeleteEveryPageLeaveAtLeastOnePage") : t('page.deleteSummary', { remove: selected.size, keep: pageCount - selected.size })}</div>
    <div className="modal-actions"><button onClick={onCancel}>{ui("ui.cancel")}</button><button className="danger" disabled={!selected.size || allSelected} onClick={() => onSubmit([...selected].sort((a, b) => a - b))}>{ui("ui.deleteSelectedPages")}</button></div></ScrollWindow></div>
}

const PAGE_MANAGER_WINDOW_SIZE = 20

type PageManagerIconName = 'close' | 'grip' | 'previous' | 'next' | 'trash' | 'restore' | 'reset' | 'pages' | 'rotate-left' | 'rotate-right' | 'flip'

function PageManagerIcon({ name }: { name: PageManagerIconName }) {
  if (name === 'grip') return <svg viewBox="0 0 20 20" aria-hidden="true"><circle key="a" cx="6" cy="5" r="1.45" /><circle key="b" cx="14" cy="5" r="1.45" /><circle key="c" cx="6" cy="10" r="1.45" /><circle key="d" cx="14" cy="10" r="1.45" /><circle key="e" cx="6" cy="15" r="1.45" /><circle key="f" cx="14" cy="15" r="1.45" /></svg>
  if (name === 'trash') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 6.2h11M8 3.7h4M6.2 6.2l.6 10.1h6.4l.6-10.1M8.4 9v4.8M11.6 9v4.8" /></svg>
  if (name === 'restore') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 9.2a6.2 6.2 0 1 0 1.6-3.8L3.8 7.1M3.8 3.9v3.2H7" /></svg>
  if (name === 'reset') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.3 8a6 6 0 1 1 .7 5.4M4.3 8V4.7M4.3 8h3.3" /></svg>
  if (name === 'pages') return <svg viewBox="0 0 20 20" aria-hidden="true"><rect key="page" x="5.2" y="3.2" width="9.8" height="12.8" rx="1.4" /><path key="back" d="M3 6v9.2A1.8 1.8 0 0 0 4.8 17H12" /></svg>
  if (name === 'rotate-left') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5.1 7.3A6 6 0 1 1 4.5 12M5.1 7.3V3.9M5.1 7.3h3.4" /></svg>
  if (name === 'rotate-right') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M14.9 7.3a6 6 0 1 0 .6 4.7M14.9 7.3V3.9M14.9 7.3h-3.4" /></svg>
  if (name === 'flip') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.4 8.2A6 6 0 0 1 15 5.6M15.6 11.8A6 6 0 0 1 5 14.4M15 5.6V2.8M15 5.6h-2.8M5 14.4v2.8M5 14.4h2.8" /></svg>
  if (name === 'close') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
  if (name === 'previous') return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m12.5 4.8-5.2 5.2 5.2 5.2" /></svg>
  return <svg viewBox="0 0 20 20" aria-hidden="true"><path d="m7.5 4.8 5.2 5.2-5.2 5.2" /></svg>
}

type PageManagerDropPlacement = 'before' | 'after'
type PageManagerDragVisual = { page: number; targetPage?: number; placement?: PageManagerDropPlacement; x: number; y: number }
export type PageManagerRotations = Record<number, number>

function normalizedPageRotation(value: number): number { return ((Math.round(value / 90) * 90) % 360 + 360) % 360 }

/** A storyboard workspace: final card order is the PDF order, selected cards are removed. */
export function PageManagerDialog({ data, sourceDocument, rangeSource, pageCount, currentPage, readOnly = false, onNavigate, onCancel, onSubmit }: {
  data?: Uint8Array; sourceDocument?: PDFDocumentProxy; rangeSource?: PdfRangeSource; pageCount: number; currentPage: number; readOnly?: boolean
  onNavigate?(page: number): void; onCancel(): void; onSubmit(pageOrder: number[], rotations: PageManagerRotations, blanks: BlankPages, splitAt: number[]): void | Promise<void>
}) {
  const language = useInterfaceLanguage()
  const initialOrder = useMemo(() => Array.from({ length: pageCount }, (_, index) => index), [pageCount])
  const [order, setOrder] = useState(initialOrder)
  const [removed, setRemoved] = useState<Set<number>>(() => new Set<number>())
  const [rotations, setRotations] = useState<PageManagerRotations>({})
  const [blanks, setBlanks] = useState<BlankPages>({})
  const [splitBefore, setSplitBefore] = useState(new Set<number>())
  const [gap, setGap] = useState<{ x: number; y: number; index: number }>()
  const [applying, setApplying] = useState(false)
  const [zoom, setZoom] = useState(100)
  const [windowIndex, setWindowIndex] = useState(() => Math.floor(currentPage / PAGE_MANAGER_WINDOW_SIZE))
  const [jumpValue, setJumpValue] = useState('')
  const [removalRange, setRemovalRange] = useState('')
  const [moveValue, setMoveValue] = useState('')
  const [focusedPage, setFocusedPage] = useState(currentPage)
  const [dragVisual, setDragVisual] = useState<PageManagerDragVisual>()
  const galleryRef = useRef<HTMLDivElement>(null)
  const revealPage = useRef<number>(undefined)
  const pointerDrag = useRef<{ pointerId: number; page: number; x: number; y: number; active: boolean; targetPage?: number; placement?: PageManagerDropPlacement } | undefined>(undefined)
  const windowCount = Math.max(1, Math.ceil(order.length / PAGE_MANAGER_WINDOW_SIZE))
  const visibleStart = Math.min(windowIndex, windowCount - 1) * PAGE_MANAGER_WINDOW_SIZE
  const visibleOrder = order.slice(visibleStart, visibleStart + PAGE_MANAGER_WINDOW_SIZE)
  const { thumbnails, sizes, failed, retry } = usePrintThumbnails(data, visibleOrder.filter(page => page < pageCount), 360, 460, sourceDocument, rangeSource ? 1 : 2, rangeSource)
  const kept = order.filter((page) => !removed.has(page))
  const splitAt = storyboardSplitPositions(order, removed, splitBefore)
  const reordered = order.some((page, index) => page !== initialOrder[index])
  const orientationChanged = Object.values(rotations).some((rotation) => normalizedPageRotation(rotation) !== 0)
  const hasChanges = reordered || removed.size > 0 || orientationChanged || splitBefore.size > 0
  const focusedPosition = Math.max(0, order.indexOf(focusedPage))
  const sizeFor = (page: number) => {
    const size = blanks[page] ?? sizes[page]
    return size && normalizedPageRotation(rotations[page] || 0) % 180 ? { width: size.height, height: size.width } : size
  }
  const focusedSize = sizeFor(focusedPage)
  const pageLabel = (page: number) => page >= pageCount ? t('page.managerBlankPage') : t('page.managerOriginalShort', { page: page + 1 })
  const blankPreview = (page: number) => {
    const size = sizeFor(page)
    return size && <span className="page-manager-blank-paper" style={{ '--blank-ratio': size.width / size.height } as React.CSSProperties} aria-hidden="true" />
  }
  const requestedMovePosition = Number(moveValue) - 1
  const validMovePosition = Number.isInteger(requestedMovePosition) && requestedMovePosition >= 0 && requestedMovePosition < order.length && requestedMovePosition !== focusedPosition
  const parsedRemovalRange = parsePageSelection(removalRange, pageCount)
  const validRemovalRange = parsedRemovalRange.pages.length > 0 && parsedRemovalRange.invalid.length === 0

  useEffect(() => { setWindowIndex((current) => Math.min(current, windowCount - 1)) }, [windowCount])
  useEffect(() => { if (galleryRef.current) galleryRef.current.scrollTop = 0 }, [windowIndex])
  useEffect(() => {
    if (revealPage.current === undefined) return
    const card = galleryRef.current?.querySelector(`[data-page-manager-page="${revealPage.current}"]`)
    card?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    revealPage.current = undefined
  }, [order, windowIndex, zoom])
  useEffect(() => {
    const cancelDrag = () => { pointerDrag.current = undefined; setDragVisual(undefined) }
    window.addEventListener('blur', cancelDrag)
    return () => window.removeEventListener('blur', cancelDrag)
  }, [])

  const focusPage = (page: number) => { setFocusedPage(page); setMoveValue('') }
  const insertBlank = (placement: PageManagerDropPlacement, page = focusedPage) => {
    const size = sizeFor(page)
    if (!size || removed.has(page)) return
    const id = pageCount + Object.keys(blanks).length
    const position = order.indexOf(page) + (placement === 'after' ? 1 : 0)
    setBlanks(current => ({ ...current, [id]: size }))
    setOrder(current => [...current.slice(0, position), id, ...current.slice(position)])
    setWindowIndex(Math.floor(position / PAGE_MANAGER_WINDOW_SIZE))
    revealPage.current = id
    focusPage(id)
  }
  const showGapMenu = (event: React.MouseEvent<HTMLDivElement>) => {
    if (readOnly || applying) return
    const candidates = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[data-page-manager-page]'))
    const rtl = language === 'ar'
    let best: { index: number; distance: number } | undefined
    for (const [offset, card] of candidates.entries()) {
      const bounds = card.getBoundingClientRect()
      if (event.clientY < bounds.top - 4 || event.clientY > bounds.bottom + 4) continue
      const leading = rtl ? bounds.right : bounds.left
      const trailing = rtl ? bounds.left : bounds.right
      for (const [index, edge] of [[visibleStart + offset, leading], [visibleStart + offset + 1, trailing]]) {
        const distance = Math.abs(event.clientX - edge)
        if (!best || distance < best.distance) best = { distance, index }
      }
    }
    if (!best) return
    event.preventDefault()
    setGap({ x: event.clientX, y: event.clientY, index: best.index })
  }
  const toggleSplit = (page: number) => {
    setSplitBefore(current => {
      const next = new Set(current)
      if (next.has(page)) next.delete(page)
      else next.add(page)
      return next
    })
    setGap(undefined)
  }
  const apply = async () => {
    setApplying(true)
    try {
      await onSubmit(kept, Object.fromEntries(kept.filter(page => rotations[page]).map(page => [page, rotations[page]])),
        Object.fromEntries(kept.filter(page => blanks[page]).map(page => [page, blanks[page]])), splitAt)
    } finally { setApplying(false) }
  }

  const goToWindow = (nextWindow: number) => {
    const normalized = Math.max(0, Math.min(windowCount - 1, nextWindow))
    setWindowIndex(normalized)
    focusPage(order[normalized * PAGE_MANAGER_WINDOW_SIZE] ?? order[0] ?? 0)
  }
  const reorderPage = (page: number, targetPage: number, placement: PageManagerDropPlacement) => setOrder((current) => {
    if (page === targetPage) return current
    const from = current.indexOf(page)
    if (from < 0 || !current.includes(targetPage)) return current
    const next = current.filter((value) => value !== page)
    const target = next.indexOf(targetPage)
    next.splice(target + (placement === 'after' ? 1 : 0), 0, page)
    return next
  })
  const movePageBy = (page: number, direction: -1 | 1) => {
    const from = order.indexOf(page), target = from + direction
    if (from < 0 || target < 0 || target >= order.length) return
    const targetPage = order[target]
    reorderPage(page, targetPage, direction < 0 ? 'before' : 'after')
    setWindowIndex(Math.floor(target / PAGE_MANAGER_WINDOW_SIZE))
    focusPage(page)
  }
  const moveFocusedToPosition = () => {
    if (!validMovePosition) return
    setOrder((current) => {
      const next = current.filter((page) => page !== focusedPage)
      next.splice(requestedMovePosition, 0, focusedPage)
      return next
    })
    setWindowIndex(Math.floor(requestedMovePosition / PAGE_MANAGER_WINDOW_SIZE))
    setMoveValue('')
  }
  const toggleRemoved = (page: number) => {
    setRemoved((current) => { const next = new Set(current); next.has(page) ? next.delete(page) : next.add(page); return next })
    focusPage(page)
  }
  const rotatePage = (page: number, delta: -90 | 90 | 180) => setRotations((current) => {
    const rotation = normalizedPageRotation((current[page] || 0) + delta)
    const next = { ...current }
    if (rotation) next[page] = rotation
    else delete next[page]
    return next
  })
  const markCurrent = () => {
    setRemoved((current) => new Set(current).add(currentPage))
    const position = order.indexOf(currentPage)
    if (position >= 0) setWindowIndex(Math.floor(position / PAGE_MANAGER_WINDOW_SIZE))
    focusPage(currentPage)
  }
  const markRemovalRange = () => {
    if (!validRemovalRange) return
    setRemoved((current) => new Set([...current, ...parsedRemovalRange.pages]))
    const page = parsedRemovalRange.pages[0]
    setWindowIndex(Math.floor(order.indexOf(page) / PAGE_MANAGER_WINDOW_SIZE))
    focusPage(page)
    setRemovalRange('')
  }
  const resetChanges = () => {
    setOrder(initialOrder)
    setSplitBefore(new Set())
    setRemoved(new Set())
    setRotations({})
    setBlanks({})
    setWindowIndex(Math.floor(currentPage / PAGE_MANAGER_WINDOW_SIZE))
    focusPage(currentPage)
  }
  const jumpToOriginalPage = () => {
    const originalPage = Number(jumpValue) - 1
    if (!Number.isInteger(originalPage) || originalPage < 0 || originalPage >= pageCount) return
    const position = order.indexOf(originalPage)
    if (position < 0) return
    setWindowIndex(Math.floor(position / PAGE_MANAGER_WINDOW_SIZE))
    focusPage(originalPage)
    setJumpValue('')
  }
  const detectDrop = (clientX: number, clientY: number) => {
    const target = window.document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-page-manager-page]')
    const targetPage = Number(target?.dataset.pageManagerPage)
    if (!target || !Number.isInteger(targetPage)) return undefined
    const rect = target.getBoundingClientRect()
    const columns = galleryRef.current ? window.getComputedStyle(galleryRef.current).gridTemplateColumns.split(' ').filter(Boolean).length : 1
    const placement: PageManagerDropPlacement = columns <= 1
      ? clientY < rect.top + rect.height / 2 ? 'before' : 'after'
      : (clientX < rect.left + rect.width / 2) !== (language === 'ar') ? 'before' : 'after'
    return { targetPage, placement }
  }
  const beginPointerDrag = (event: React.PointerEvent<HTMLButtonElement>, page: number) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    pointerDrag.current = { pointerId: event.pointerId, page, x: event.clientX, y: event.clientY, active: false }
    event.currentTarget.setPointerCapture(event.pointerId)
    focusPage(page)
  }
  const continuePointerDrag = (event: React.PointerEvent<HTMLButtonElement>) => {
    const drag = pointerDrag.current
    if (!drag || drag.pointerId !== event.pointerId) return
    event.preventDefault()
    event.stopPropagation()
    if (!drag.active && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 6) return
    drag.active = true
    const gallery = galleryRef.current
    if (gallery) {
      const bounds = gallery.getBoundingClientRect()
      if (event.clientY < bounds.top + 54) gallery.scrollTop -= 26
      else if (event.clientY > bounds.bottom - 54) gallery.scrollTop += 26
    }
    const drop = detectDrop(event.clientX, event.clientY)
    drag.targetPage = drop?.targetPage === drag.page ? undefined : drop?.targetPage
    drag.placement = drag.targetPage === undefined ? undefined : drop?.placement
    setDragVisual({ page: drag.page, targetPage: drag.targetPage, placement: drag.placement, x: event.clientX, y: event.clientY })
  }
  const finishPointerDrag = (event: React.PointerEvent<HTMLButtonElement>, commit = true) => {
    const drag = pointerDrag.current
    if (!drag || drag.pointerId !== event.pointerId) return
    event.preventDefault()
    event.stopPropagation()
    pointerDrag.current = undefined
    setDragVisual(undefined)
    if (commit && drag.active && drag.targetPage !== undefined && drag.placement) reorderPage(drag.page, drag.targetPage, drag.placement)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  const handleDragKey = (event: React.KeyboardEvent<HTMLButtonElement>, page: number) => {
    if (!['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown'].includes(event.key)) return
    event.preventDefault()
    event.stopPropagation()
    movePageBy(page, event.key === 'ArrowUp' || event.key === (language === 'ar' ? 'ArrowRight' : 'ArrowLeft') ? -1 : 1)
  }

  return <div className="modal-backdrop page-manager-backdrop"><ScrollWindow className={`modal page-manager-dialog${readOnly ? ' read-only' : ''}`} role="dialog" aria-modal="true" aria-labelledby="page-manager-title">
    <header className="page-manager-heading">
      <div className="page-manager-title-mark"><PageManagerIcon name="pages" /></div>
      <div className="page-manager-heading-copy"><h2 id="page-manager-title">{t(readOnly ? 'page.managerStoryboard' : 'page.managerTitle')}</h2><p>{t(readOnly ? 'pdf.largeReadOnlyHint' : 'page.managerDescription')}</p></div>
      <div className="page-manager-stats" aria-label={t('page.managerStatus')}><span><small>{t('page.managerTotal')}</small><b>{pageCount}</b></span>{!readOnly && <><span><small>{t('page.managerRemoveCount')}</small><b>{removed.size}</b></span><span className="primary"><small>{t('page.managerRemaining')}</small><b>{kept.length}</b></span></>}</div>
      <button type="button" className="page-manager-close" title={t('page.managerClose')} aria-label={t('page.managerClose')} onClick={onCancel}><PageManagerIcon name="close" /></button>
    </header>

    <div className="page-manager-commandbar">
      {!readOnly && <div className="page-manager-batch-actions">
        <button type="button" onClick={markCurrent}><PageManagerIcon name="trash" /><span>{t('page.managerMarkCurrent')}</span></button>
        <button type="button" disabled={!removed.size} onClick={() => setRemoved(new Set())}><PageManagerIcon name="restore" /><span>{t('page.managerClearRemoval')}</span></button>
        <button type="button" disabled={!hasChanges} onClick={resetChanges}><PageManagerIcon name="reset" /><span>{t('page.managerReset')}</span></button>
      </div>}
      <div className="page-manager-pager">
        <button type="button" disabled={windowIndex <= 0} title={t('page.managerPreviousGroup')} aria-label={t('page.managerPreviousGroup')} onClick={() => goToWindow(windowIndex - 1)}><PageManagerIcon name="previous" /></button>
        <div><b>{t('page.managerRange', { start: visibleStart + 1, end: Math.min(order.length, visibleStart + PAGE_MANAGER_WINDOW_SIZE), count: order.length })}</b><span>{t('page.managerGroup', { current: windowIndex + 1, count: windowCount })}</span></div>
        <button type="button" disabled={windowIndex >= windowCount - 1} title={t('page.managerNextGroup')} aria-label={t('page.managerNextGroup')} onClick={() => goToWindow(windowIndex + 1)}><PageManagerIcon name="next" /></button>
      </div>
      <label className="page-manager-jump"><span>{t('page.managerJump')}</span><input value={jumpValue} inputMode="numeric" pattern="[0-9]*" placeholder={t('page.managerJumpPlaceholder')} aria-label={t('page.managerJumpPlaceholder')} onChange={(event) => setJumpValue(event.target.value.replace(/\D/g, ''))} onKeyDown={(event) => { if (event.key === 'Enter') jumpToOriginalPage() }} /><button type="button" disabled={!jumpValue} onClick={jumpToOriginalPage}>{t('page.managerJumpAction')}</button></label>
    </div>

    <div className="page-manager-workspace">
      <section className="page-manager-storyboard" aria-labelledby={readOnly ? 'page-manager-title' : 'page-manager-storyboard-title'}>
        <div className="page-manager-section-heading"><div>{!readOnly && <h3 id="page-manager-storyboard-title">{t('page.managerStoryboard')}</h3>}<p>{t('page.managerOnDemandHint', { count: PAGE_MANAGER_WINDOW_SIZE })}</p></div>
          <label className="page-manager-zoom"><span>{t('page.managerZoom')}</span><select value={zoom} onChange={event => {
            if (visibleOrder.includes(focusedPage)) revealPage.current = focusedPage
            setZoom(Number(event.target.value))
          }}>{[50, 75, 100, 125, 150, 200].map(value => <option key={value} value={value}>{new Intl.NumberFormat(language, { style: 'percent' }).format(value / 100)}</option>)}</select></label>
        </div>
        {!readOnly && <div className={`page-manager-bulk-remove${parsedRemovalRange.invalid.length ? ' invalid' : ''}`}>
          <label><span>{t('page.managerBatchRange')}</span><input value={removalRange} placeholder={ui('ui.forExample135810')} aria-label={t('page.managerBatchRange')} onChange={(event) => setRemovalRange(event.target.value)} onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter') markRemovalRange() }} /></label>
          <button type="button" disabled={!validRemovalRange} onClick={markRemovalRange}><PageManagerIcon name="trash" /><span>{t('page.managerMarkRange')}</span></button>
          <small>{parsedRemovalRange.invalid.length ? t('page.rangeInvalid', { value: parsedRemovalRange.invalid.join('、') }) : t('page.managerBatchRangeHint')}</small>
        </div>}
        <div ref={galleryRef} className="page-manager-grid" onContextMenu={showGapMenu} aria-label={t('page.managerStoryboard')} style={{ '--manager-zoom': zoom / 100 } as React.CSSProperties}>
          {visibleOrder.map((page, visibleIndex) => {
            const index = visibleStart + visibleIndex
            const isRemoved = removed.has(page)
            const rotation = normalizedPageRotation(rotations[page] || 0)
            const dropClass = dragVisual?.targetPage === page && dragVisual.placement ? ` drop-${dragVisual.placement}` : ''
            return <article key={page} data-page-manager-page={page} className={`page-manager-card${isRemoved ? ' removed' : ''}${focusedPage === page ? ' focused' : ''}${dragVisual?.page === page ? ' dragging' : ''}${dropClass}`} onClick={() => focusPage(page)}>
              {!readOnly && splitBefore.has(page) && <button type="button" className="page-manager-split-marker" title={t('page.removeSplit')} aria-label={t('page.removeSplit')} onClick={event => { event.stopPropagation(); toggleSplit(page) }} />}
              {!readOnly && <div className="page-manager-card-top">
                <button type="button" className="page-manager-drag-handle" title={t('page.managerDragHandle')} aria-label={t('page.managerDragHandle', { position: index + 1 })} onClick={() => focusPage(page)} onKeyDown={(event) => handleDragKey(event, page)} onPointerDown={(event) => beginPointerDrag(event, page)} onPointerMove={continuePointerDrag} onPointerUp={(event) => finishPointerDrag(event)} onPointerCancel={(event) => finishPointerDrag(event, false)} onLostPointerCapture={() => { if (pointerDrag.current?.page === page) { pointerDrag.current = undefined; setDragVisual(undefined) } }}><PageManagerIcon name="grip" /><span>{t('page.managerPosition', { position: index + 1 })}</span></button>
                <button type="button" className="page-manager-remove-toggle" aria-pressed={isRemoved} title={isRemoved ? t('page.managerRestorePage') : t('page.managerRemovePage')} aria-label={isRemoved ? t('page.managerRestorePage') : t('page.managerRemovePage')} onClick={(event) => { event.stopPropagation(); toggleRemoved(page) }}>{isRemoved ? <PageManagerIcon name="restore" /> : <PageManagerIcon name="trash" />}</button>
              </div>}
              <button type="button" className="page-manager-thumbnail" onClick={(event) => { event.stopPropagation(); focusPage(page); if (failed.has(page)) retry() }} aria-label={blanks[page] ? pageLabel(page) : t(failed.has(page) ? 'pdf.retryPage' : 'page.preview', { page: page + 1 })}>
                {blanks[page] ? blankPreview(page) : thumbnails[page] ? <img className={rotation % 180 ? 'quarter-turn' : undefined} style={{ transform: `rotate(${rotation}deg)`, '--preview-ratio': sizes[page]?.width / sizes[page]?.height || 1 } as React.CSSProperties} draggable={false} src={thumbnails[page]} alt="" />
                  : <span className="page-manager-thumbnail-loading">{!failed.has(page) && <i />}<small>{t(failed.has(page) ? 'pdf.retryPage' : 'page.managerGeneratingPreview')}</small></span>}
                <span className="page-manager-original-badge">{pageLabel(page)}</span>
                {page === currentPage && <span className="page-manager-current-badge">{t('page.managerCurrentBadge')}</span>}
                {rotation !== 0 && <span className="page-manager-rotation-badge">{t('page.managerRotation', { degrees: rotation })}</span>}
                {isRemoved && <span className="page-manager-removed-badge"><PageManagerIcon name="trash" />{t('page.managerMarkedForRemoval')}</span>}
              </button>
            </article>
          })}
        </div>
      </section>

      <aside className="page-manager-inspector" aria-label={t('page.managerInspector')}>
        <header><div><small>{t('page.managerInspector')}</small><h3>{t('page.managerFocusedPage', { position: focusedPosition + 1 })}</h3></div>{focusedPage === currentPage && <span>{t('page.managerCurrentBadge')}</span>}</header>
        {!readOnly && <section className="page-manager-insert" aria-label={t('page.managerBlankPage')}>
          <button type="button" disabled={!focusedSize || removed.has(focusedPage)} onClick={() => insertBlank('before')}>{t('page.managerInsertBefore')}</button>
          <button type="button" disabled={!focusedSize || removed.has(focusedPage)} onClick={() => insertBlank('after')}>{t('page.managerInsertAfter')}</button>
        </section>}
        <div className={`page-manager-inspector-preview${removed.has(focusedPage) ? ' removed' : ''}`}>
          {blanks[focusedPage] ? blankPreview(focusedPage) : thumbnails[focusedPage] ? <img className={normalizedPageRotation(rotations[focusedPage] || 0) % 180 ? 'quarter-turn' : undefined} style={{ transform: `rotate(${normalizedPageRotation(rotations[focusedPage] || 0)}deg)` }} draggable={false} src={thumbnails[focusedPage]} alt={t('page.preview', { page: focusedPage + 1 })} />
            : failed.has(focusedPage) ? <button type="button" onClick={retry}>{t('pdf.retryPage')}</button>
            : <span className="page-manager-thumbnail-loading"><i /><small>{t('page.managerGeneratingPreview')}</small></span>}
          {removed.has(focusedPage) && <b>{t('page.managerMarkedForRemoval')}</b>}
        </div>
        <dl><div><dt>{t('page.managerFinalPosition')}</dt><dd>{focusedPosition + 1}</dd></div>{!blanks[focusedPage] && <div><dt>{t('page.managerOriginalPage')}</dt><dd>{focusedPage + 1}</dd></div>}</dl>
        {!readOnly && <><section className="page-manager-orientation"><header><span>{t('page.managerOrientation')}</span><b>{t('page.managerRotation', { degrees: normalizedPageRotation(rotations[focusedPage] || 0) })}</b></header><div><button type="button" disabled={removed.has(focusedPage)} title={t('page.managerRotateLeft')} aria-label={t('page.managerRotateLeft')} onClick={() => rotatePage(focusedPage, -90)}><PageManagerIcon name="rotate-left" /><span>{t('page.managerRotateLeft')}</span></button><button type="button" disabled={removed.has(focusedPage)} title={t('page.managerFlip')} aria-label={t('page.managerFlip')} onClick={() => rotatePage(focusedPage, 180)}><PageManagerIcon name="flip" /><span>{t('page.managerFlip')}</span></button><button type="button" disabled={removed.has(focusedPage)} title={t('page.managerRotateRight')} aria-label={t('page.managerRotateRight')} onClick={() => rotatePage(focusedPage, 90)}><PageManagerIcon name="rotate-right" /><span>{t('page.managerRotateRight')}</span></button></div></section>
        <div className="page-manager-move-control"><label htmlFor="page-manager-position">{t('page.managerMoveTo')}</label><div><input id="page-manager-position" value={moveValue} inputMode="numeric" pattern="[0-9]*" placeholder={String(focusedPosition + 1)} onChange={(event) => setMoveValue(event.target.value.replace(/\D/g, ''))} onKeyDown={(event) => { if (event.key === 'Enter') moveFocusedToPosition() }} /><button type="button" disabled={!validMovePosition} onClick={moveFocusedToPosition}>{t('page.managerMoveAction')}</button></div><small>{t('page.managerMoveHint', { count: pageCount })}</small></div>
        <button type="button" className={`page-manager-inspector-remove${removed.has(focusedPage) ? ' restore' : ''}`} onClick={() => toggleRemoved(focusedPage)}>{removed.has(focusedPage) ? <PageManagerIcon name="restore" /> : <PageManagerIcon name="trash" />}<span>{removed.has(focusedPage) ? t('page.managerRestorePage') : t('page.managerRemovePage')}</span></button>
        <p className="page-manager-keyboard-hint">{t('page.managerKeyboardHint')}</p></>}
      </aside>
    </div>

    {gap && <ContextMenu x={gap.x} y={gap.y} onClose={() => setGap(undefined)}>
      <button type="button" disabled={![order[gap.index], order[gap.index - 1]].some(page => !removed.has(page) && sizeFor(page))} onClick={() => {
        const following = order[gap.index]
        if (!removed.has(following) && sizeFor(following)) insertBlank('before', following)
        else insertBlank('after', order[gap.index - 1])
        setGap(undefined)
      }}>{t('page.insertBlank')}</button>
      <button type="button" disabled={gap.index === 0 || gap.index === order.length} onClick={() => toggleSplit(order[gap.index])}>{t(splitBefore.has(order[gap.index]) ? 'page.removeSplit' : 'page.markSplit')}</button>
    </ContextMenu>}
    {dragVisual && <div className="page-manager-drag-preview" style={{ left: dragVisual.x, top: dragVisual.y }}><PageManagerIcon name="grip" /><span>{blanks[dragVisual.page] ? pageLabel(dragVisual.page) : t('page.managerDraggingPage', { page: dragVisual.page + 1 })}</span></div>}
    <footer className="page-manager-footer">
      {!readOnly && <div className={`page-manager-summary${kept.length ? hasChanges ? ' changed' : '' : ' invalid'}`}><span aria-hidden="true" /><div><b>{!kept.length ? t('page.managerInvalid') : hasChanges ? t('page.managerSummaryChanged', { keep: kept.length, remove: removed.size }) : t('page.managerSummaryClean')}</b><small>{!kept.length ? t('page.managerInvalidHint') : splitAt.length ? t('page.splitCount', { count: splitAt.length + 1 }) : hasChanges ? t('page.managerReordered') : t('page.managerReady')}</small></div></div>}
      <div className="page-manager-footer-actions"><button type="button" onClick={onCancel}>{t(readOnly ? 'ui.close' : 'page.managerCancel')}</button>
        {readOnly ? <button type="button" className="primary" onClick={() => onNavigate?.(focusedPage)}>{t('pdf.openStoryboardPage')}</button>
          : <button type="button" className="primary" disabled={!kept.length || applying} onClick={() => void apply()}>{t('page.managerApply')}</button>}</div>
    </footer>
  </ScrollWindow></div>
}

export function PageSelectionDialog({ purpose: _purpose, pageCount, currentPage, onCancel, onSubmit }: { purpose: 'export'; pageCount: number; currentPage: number; onCancel(): void; onSubmit(pages: number[]): void }) {
  const allPages = allPageIndices(pageCount)
  const [selected, setSelected] = useState<Set<number>>(() => new Set(allPages))
  const [manual, setManual] = useState(() => compactPageSelection(allPages))
  const parsed = parsePageSelection(manual, pageCount)
  const invalid = parsed.invalid
  const replace = (pages: number[]) => { const normalized = [...new Set(pages)].sort((a, b) => a - b); setSelected(new Set(normalized)); setManual(compactPageSelection(normalized)) }
  const toggle = (page: number) => replace(selected.has(page) ? [...selected].filter((value) => value !== page) : [...selected, page])
  const changeManual = (value: string) => {
    setManual(value)
    const result = parsePageSelection(value, pageCount)
    if (!result.invalid.length) setSelected(new Set(result.pages))
  }
  const isAll = selected.size === pageCount
  const title = ui("ui.selectPagesToExport")
  const action = t('page.export')
  const valid = selected.size > 0 && invalid.length === 0
  return <div className="modal-backdrop"><ScrollWindow className="modal page-selection-dialog" onDismiss={onCancel} aria-labelledby="page-selection-dialog-title"
    footer={<div className="modal-actions"><button onClick={onCancel}>{ui("ui.cancel")}</button><button className="primary" disabled={!valid} onClick={() => onSubmit([...selected].sort((a, b) => a - b))}>{t('page.action', { action, count: selected.size || '' })}</button></div>}>
    <div className="page-selection-heading"><span className="page-selection-icon export" aria-hidden="true">⇩</span><div><h2 id="page-selection-dialog-title">{title}</h2><p>{ui("ui.clickPagesDirectlyOrEnterNonContiguousPageNumbersAnd")}</p></div></div>
    <label className={`page-range-input${invalid.length ? ' invalid' : ''}`}><span>{ui("ui.pageRange")}</span><div><input autoFocus value={manual} placeholder={ui("ui.forExample135810")} onChange={(event) => changeManual(event.target.value)} onBlur={() => { if (!invalid.length) setManual(compactPageSelection([...selected])) }} onKeyDown={(event) => { event.stopPropagation(); if (event.key === 'Enter' && valid) onSubmit([...selected].sort((a, b) => a - b)) }} /><small>{invalid.length ? t('page.rangeInvalid', { value: invalid.join('、') }) : ui("ui.commasSpacesAndHyphensAreSupportedPagesNeedNotBe")}</small></div></label>
    <div className="page-selection-shortcuts"><button className={isAll ? 'active' : ''} onClick={() => replace(allPages)}>{ui("ui.all")}</button><button className={selected.size === 1 && selected.has(currentPage) ? 'active' : ''} onClick={() => replace([currentPage])}>{ui("ui.currentPage")}</button><button onClick={() => replace(allPages.filter((page) => page % 2 === 0))}>{ui("ui.oddPages")}</button><button onClick={() => replace(allPages.filter((page) => page % 2 === 1))}>{ui("ui.evenPages")}</button><button onClick={() => replace(allPages.filter((page) => !selected.has(page)))}>{ui("ui.invert")}</button><button onClick={() => replace([])}>{ui("ui.clear2")}</button></div>
    <div className="page-selection-grid">{allPages.map((page) => <button key={page} className={selected.has(page) ? 'selected' : ''} onClick={() => toggle(page)} aria-pressed={selected.has(page)}><span>{page + 1}</span><small>{page === currentPage ? ui("ui.currentPage") : selected.has(page) ? ui("ui.selected2") : ui("ui.notSelected")}</small></button>)}</div>
    <div className={`page-selection-summary${!valid ? ' invalid' : ''}`}><b>{selected.size ? t('page.selected', { count: selected.size }) : ui("ui.noPagesSelected")}</b><span>{invalid.length ? ui("ui.correctThePageRangeToContinue") : selected.size ? compactPageSelection([...selected]) : t('page.selectForAction', { action })}</span></div>
  </ScrollWindow></div>
}

function usePrintThumbnails(data: Uint8Array | undefined, pageIndices: number[], maxWidth = 220, maxHeight = 280, sourceDocument?: PDFDocumentProxy, concurrency = 2, rangeSource?: PdfRangeSource) {
  const [ownedDocument, setOwnedDocument] = useState<PDFDocumentProxy>()
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({})
  const [sizes, setSizes] = useState<Record<number, { width: number; height: number }>>({})
  const [failed, setFailed] = useState<Set<number>>(new Set())
  const [attempt, setAttempt] = useState(0)
  const [reload, setReload] = useState(0)
  const [loadFailed, setLoadFailed] = useState(false)
  const cache = useRef<Record<number, string>>({})
  const pageKey = pageIndices.join(',')
  const wantsThumbnails = pageIndices.length > 0
  useEffect(() => {
    let active = true
    const release = () => {
      for (const url of Object.values(cache.current)) URL.revokeObjectURL(url)
      cache.current = {}
    }
    release()
    setThumbnails({})
    setSizes({})
    setFailed(new Set())
    setLoadFailed(false)
    setOwnedDocument(undefined)
    if (sourceDocument || !data || !wantsThumbnails) return release
    const task = getDocument({ data: data.slice(), useWasm: false, canvasMaxAreaInBytes: PDFJS_CANVAS_MAX_AREA_IN_BYTES })
    task.promise.then(value => { if (active) setOwnedDocument(value) }).catch(() => { if (active) setLoadFailed(true) })
    return () => { active = false; release(); void task.destroy().catch(() => undefined) }
  }, [data, sourceDocument, wantsThumbnails, reload])
  const document = sourceDocument || ownedDocument
  useEffect(() => {
    if (!document) return
    let cancelled = false
    const wanted = new Set(pageIndices)
    for (const [page, url] of Object.entries(cache.current)) if (!wanted.has(Number(page))) {
      URL.revokeObjectURL(url)
      delete cache.current[Number(page)]
    }
    setThumbnails({ ...cache.current })
    setFailed(new Set())
    const tasks = new Set<ReturnType<PDFPageProxy['render']>>()
    const render = async () => {
      let cursor = 0
      const worker = async () => {
        while (!cancelled) {
          const pageIndex = pageIndices[cursor++]
          if (pageIndex === undefined) return
          if (cache.current[pageIndex]) continue
          let page: PDFPageProxy | undefined
          let canvas: HTMLCanvasElement | undefined
          try {
            page = await document.getPage(pageIndex + 1)
            if (cancelled) return
            const base = page.getViewport({ scale: 1 })
            setSizes((current) => ({ ...current, [pageIndex]: { width: base.width, height: base.height } }))
            const scale = Math.min(maxWidth / base.width, maxHeight / base.height)
            const target = canvas = window.document.createElement('canvas')
            const pdfPage = page
            const paint = async (scale: number): Promise<Blob> => {
              const viewport = pdfPage.getViewport({ scale })
              target.width = Math.max(1, Math.round(viewport.width)); target.height = Math.max(1, Math.round(viewport.height))
              const context = target.getContext('2d', { alpha: false })
              if (!context) throw new Error('pdf.pageRenderFailed')
              let task: ReturnType<PDFPageProxy['render']> | undefined
              try {
                if (rangeSource && nativePagePreferred(rangeSource, document.numPages)) await paintNativePdfPage(rangeSource, pageIndex, target)
                else {
                  task = pdfPage.render({ canvas: target, canvasContext: context, viewport, annotationMode: AnnotationMode.ENABLE })
                  tasks.add(task)
                  try { await task.promise } catch (error) {
                    if (!rangeSource || cancelled || window.desktop.platform !== 'win32') throw error
                    await paintNativePdfPage(rangeSource, pageIndex, target)
                  }
                }
                const image = await new Promise<Blob | null>(resolve => target.toBlob(resolve))
                if (!image) throw new Error('pdf.pageRenderFailed')
                return image
              } finally { if (task) tasks.delete(task) }
            }
            let image: Blob
            try { image = await paint(scale) }
            catch {
              if (cancelled) return
              image = await paint(scale / 2)
            }
            if (cancelled) return
            cache.current[pageIndex] = URL.createObjectURL(image)
            setThumbnails({ ...cache.current })
          } catch {
            if (!cancelled) setFailed((current) => new Set(current).add(pageIndex))
          } finally {
            if (canvas) canvas.width = canvas.height = 0
            page?.cleanup()
          }
        }
      }
      await Promise.all(Array.from({ length: Math.min(concurrency, pageIndices.length) }, worker))
    }
    void render().catch(() => undefined)
    return () => { cancelled = true; for (const task of tasks) task.cancel() }
  }, [document, pageKey, maxHeight, maxWidth, attempt, concurrency, rangeSource])
  return { thumbnails, sizes, failed: loadFailed ? new Set(pageIndices) : failed,
    retry: () => { if (loadFailed) setReload(value => value + 1); else setAttempt(value => value + 1) } }
}

interface ImposedPrintPreview {
  image?: string
  orientation?: ResolvedPrintOrientation
  loading: boolean
  failed: boolean
  pixelWidth: number
  pixelHeight: number
}

function printPreviewCanvas(width: number, height: number) {
  const canvas = window.document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width))
  canvas.height = Math.max(1, Math.round(height))
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw new Error('Canvas is unavailable')
  return { canvas, context }
}

function usePrintPageSizes(data: Uint8Array | undefined, source: PDFDocumentProxy | undefined, pages: number[], enabled: boolean) {
  const [state, setState] = useState<{ key: string; data?: Uint8Array; source?: PDFDocumentProxy; sizes: Map<number, { width: number; height: number }>; failed?: boolean }>()
  const key = enabled ? pages.join(',') : ''
  useEffect(() => {
    if (!key) return
    let active = true
    const loading = source || !data ? undefined : getDocument({ data: data.slice() })
    const load = async () => {
      const document = source ?? await loading?.promise
      if (!document) throw new Error('pdf.pageRenderFailed')
      const requested = key.split(',').map(Number)
      const sizes = new Map<number, { width: number; height: number }>()
      let next = 0
      await Promise.all(Array.from({ length: Math.min(4, requested.length) }, async () => {
        while (active && next < requested.length) {
          const index = requested[next++]
          const page = await document.getPage(index + 1)
          const { width, height } = page.getViewport({ scale: 1 })
          sizes.set(index, { width, height })
        }
      }))
      if (active) setState({ key, data, source, sizes })
    }
    void load().catch(() => { if (active) setState({ key, data, source, sizes: new Map(), failed: true }) })
    return () => { active = false; void loading?.destroy().catch(() => undefined) }
  }, [key, data, source])
  return key && key === state?.key && data === state.data && source === state.source ? state : undefined
}

function useImposedPrintPreview(data: Uint8Array | undefined, side: PrintSide, options: PrintPdfOptions, sourceDocument?: PDFDocumentProxy, rangeSource?: PdfRangeSource): ImposedPrintPreview {
  const { pages: pageIndices, tile } = side
  const [preview, setPreview] = useState<ImposedPrintPreview>({ loading: pageIndices.length > 0, failed: false, pixelWidth: 0, pixelHeight: 0 })
  const pageKey = pageIndices.join(',')
  const tileKey = tile ? [tile.column, tile.row].join(',') : ''
  const optionsKey = JSON.stringify(options)
  useEffect(() => {
    let active = true
    let task: ReturnType<typeof getDocument> | undefined
    const withDocument = async <T,>(bytes: Uint8Array, render: (document: PDFDocumentProxy) => Promise<T>) => {
      if (!active) throw new Error('Preview cancelled')
      const loading = getDocument({ data: bytes.slice() })
      task = loading
      try { return await render(await loading.promise) }
      finally {
        if (task === loading) {
          task = undefined
          await loading.destroy().catch(() => undefined)
        }
      }
    }
    const renderImposed = async () => {
      const bytes = rangeSource ? await window.desktop.readLargePdfPages(rangeSource.id, pageIndices) : data
      if (!bytes) throw new Error('pdf.largeOperationFailed')
      const indices = rangeSource ? pageIndices.map((_, index) => index) : pageIndices
      const job = await createImposedPrintSides(bytes, [{ pages: indices, tile }], options)
      const orientation = job.orientations[0] || 'portrait'
      return withDocument(job.data, async (document) => {
        const page = await document.getPage(1)
        const base = page.getViewport({ scale: 1 })
        const viewport = page.getViewport({ scale: 1600 / Math.max(1, base.width, base.height) })
        const { canvas, context } = printPreviewCanvas(viewport.width, viewport.height)
        await page.render({ canvas, canvasContext: context, viewport, annotationMode: AnnotationMode.ENABLE }).promise
        if (options.orientation !== 'auto' || orientation !== 'landscape') return { canvas, orientation }
        const rotated = printPreviewCanvas(canvas.height, canvas.width)
        rotated.context.translate(rotated.canvas.width, 0)
        rotated.context.rotate(Math.PI / 2)
        rotated.context.drawImage(canvas, 0, 0)
        return { canvas: rotated.canvas, orientation }
      })
    }
    // The reader tolerates streams that the vector page embedder cannot copy.
    const paintSource = async (document: PDFDocumentProxy) => {
      const pages = await Promise.all(pageIndices.map(index => document.getPage(index + 1)))
      const sizes = pages.map(page => page.getViewport({ scale: 1 }))
      const orientation = printSheetOrientation(sizes, 0, options)
      const [width, height] = printPaperSize(options, orientation)
      const scale = 1600 / Math.max(width, height)
      const { canvas, context } = printPreviewCanvas(width * scale, height * scale)
      context.fillStyle = '#fff'
      context.fillRect(0, 0, canvas.width, canvas.height)
      for (const cell of printCellsForSheet(sizes, 0, options, orientation, tile)) {
        const page = pages[cell.pageIndex]
        const sourceSize = sizes[cell.pageIndex]
        const viewport = page.getViewport({ scale: Math.min(cell.width * scale / sourceSize.width, 4096 / Math.max(sourceSize.width, sourceSize.height)) })
        const raster = printPreviewCanvas(viewport.width, viewport.height)
        await renderPrintPage(page, raster.canvas, viewport, options.printAnnotations === true,
          rangeSource ? { source: rangeSource, pageCount: document.numPages } : undefined)
        const x = cell.x * scale, y = (height - cell.y - cell.height) * scale
        const { area } = cell
        context.save()
        context.beginPath()
        context.rect(area.x * scale, (height - area.y - area.height) * scale, area.width * scale, area.height * scale)
        context.clip()
        context.drawImage(raster.canvas, x, y, cell.width * scale, cell.height * scale)
        if (options.frame) {
          context.strokeStyle = '#a3aeba'
          context.lineWidth = .65 * scale
          context.strokeRect(x, y, cell.width * scale, cell.height * scale)
        }
        context.restore()
        raster.canvas.width = 0
      }
      return { canvas, orientation }
    }
    const renderSource = () => sourceDocument ? paintSource(sourceDocument) : withDocument(data!, paintSource)
    const timer = window.setTimeout(() => {
      if (!pageIndices.length) { setPreview({ loading: false, failed: false, pixelWidth: 0, pixelHeight: 0 }); return }
      setPreview({ loading: true, failed: false, pixelWidth: 0, pixelHeight: 0 })
      void (async () => {
        const { canvas, orientation } = await renderImposed().catch(renderSource)
        if (active) setPreview({ image: canvas.toDataURL('image/png'), orientation, loading: false, failed: false, pixelWidth: canvas.width, pixelHeight: canvas.height })
      })().catch(() => { if (active) setPreview({ loading: false, failed: true, pixelWidth: 0, pixelHeight: 0 }) })
    }, 90)
    return () => {
      active = false
      window.clearTimeout(timer)
      void task?.destroy().catch(() => undefined)
      task = undefined
    }
  }, [data, optionsKey, pageKey, tileKey, sourceDocument, rangeSource])
  return preview
}

const marginEdges = ['top', 'right', 'bottom', 'left'] as const
const anchorLabels = ['topLeft', 'top', 'topRight', 'left', 'center', 'right', 'bottomLeft', 'bottom', 'bottomRight'] as const

export function PrintDialog({ data, sourceDocument, rangeSource, pageCount, currentPage, printers, printersLoading, printerError, onRefreshPrinters, onOpenPrinterSettings, onCancel, onSubmit }: { data?: Uint8Array; sourceDocument?: PDFDocumentProxy; rangeSource?: PdfRangeSource; pageCount: number; currentPage: number; printers: PrinterDescriptor[]; printersLoading: boolean; printerError?: string; onRefreshPrinters(): void; onOpenPrinterSettings?(printerName: string): Promise<void>; onCancel(): void; onSubmit(pages: number[], options: PrintPdfOptions, printerName: string, sides: PrintSide[]): void }) {
  const floating = useFloatingWindow(true, false, { storageKey: 'pdfuck.print-window.v1', minWidth: 550, minHeight: 300 })
  const allPages = allPageIndices(pageCount)
  const [selected, setSelected] = useState<Set<number>>(() => new Set(allPages))
  const [manual, setManual] = useState(() => compactPageSelection(allPages))
  const [sheetIndex, setSheetIndex] = useState(0)
  const [pageSize, setPageSize] = useState<PrintPdfOptions['pageSize']>(DEFAULT_PRINT_PDF_OPTIONS.pageSize)
  const [customWidth, setCustomWidth] = useState('210')
  const [customHeight, setCustomHeight] = useState('297')
  const [marginPreset, setMarginPreset] = useState('default')
  const [marginValues, setMarginValues] = useState<Record<keyof PrintMargins, string>>({ top: '8.5', right: '8.5', bottom: '8.5', left: '8.5' })
  const [scaleMode, setScaleMode] = useState<PrintScaleMode>('fit')
  const [anchor, setAnchor] = useState(4)
  const anchorTrigger = useRef<HTMLButtonElement>(null)
  const [smartSplit, setSmartSplit] = useState(false)
  const [orientation, setOrientation] = useState<PrintPdfOptions['orientation']>(DEFAULT_PRINT_PDF_OPTIONS.orientation)
  const [duplex, setDuplex] = useState<PrintPdfOptions['duplex']>(DEFAULT_PRINT_PDF_OPTIONS.duplex)
  const [copies, setCopies] = useState(DEFAULT_PRINT_PDF_OPTIONS.copies)
  const [quality, setQuality] = useState<PrintPdfOptions['quality']>(DEFAULT_PRINT_PDF_OPTIONS.quality)
  const [multiPage, setMultiPage] = useState(DEFAULT_PRINT_PDF_OPTIONS.multiPage)
  const [rows, setRows] = useState(DEFAULT_PRINT_PDF_OPTIONS.rows)
  const [columns, setColumns] = useState(DEFAULT_PRINT_PDF_OPTIONS.columns)
  const [scale, setScale] = useState(DEFAULT_PRINT_PDF_OPTIONS.scale)
  // A border changes the actual PDF output, so leave it off unless requested.
  const [frame, setFrame] = useState(DEFAULT_PRINT_PDF_OPTIONS.frame)
  const [printerName, setPrinterName] = useState('')
  const [grayscale, setGrayscale] = useState(DEFAULT_PRINT_PDF_OPTIONS.grayscale ?? false)
  const [printAnnotations, setPrintAnnotations] = useState(DEFAULT_PRINT_PDF_OPTIONS.printAnnotations ?? false)
  const [reverseOrder, setReverseOrder] = useState(DEFAULT_PRINT_PDF_OPTIONS.reverseOrder ?? false)
  const [printerSettingsBusy, setPrinterSettingsBusy] = useState(false)
  const [printerSettingsError, setPrinterSettingsError] = useState<string>()
  const parsed = parsePageSelection(manual, pageCount)
  const invalid = parsed.invalid
  const ascendingPages = useMemo(() => [...selected].sort((a, b) => a - b), [selected])
  const pages = ascendingPages
  const selectedPrinter = printers.find((printer) => printer.name === printerName)
  const replace = (nextPages: number[]) => {
    const normalized = [...new Set(nextPages)].sort((a, b) => a - b)
    setSelected(new Set(normalized)); setManual(compactPageSelection(normalized)); setSheetIndex(0)
  }
  const changeManual = (value: string) => {
    setManual(value)
    const result = parsePageSelection(value, pageCount)
    if (!result.invalid.length) { setSelected(new Set(result.pages)); setSheetIndex(0) }
  }
  const customValid = pageSize !== 'custom' || [Number(customWidth), Number(customHeight)].every(value => value >= 25 && value <= 1200)
  const options = useMemo<PrintPdfOptions>(() => {
    const margin = marginPreset === 'none' ? 0 : marginPreset === 'narrow' ? 5 : marginPreset === 'wide' ? 15 : DEFAULT_PRINT_MARGIN_MM
    const margins = Object.fromEntries(marginEdges.map(edge => [edge, marginPreset === 'custom' ? Number(marginValues[edge]) : margin])) as unknown as PrintMargins
    return { pageSize, customPaper: pageSize === 'custom' && customValid ? { width: Number(customWidth), height: Number(customHeight) } : undefined,
      margins, orientation, duplex, copies, quality, multiPage, rows, columns, scale, scaleMode, anchor, smartSplit, frame, grayscale, reverseOrder, printAnnotations }
  }, [pageSize, customValid, customWidth, customHeight, marginPreset, marginValues, orientation, duplex, copies, quality, multiPage, rows, columns, scale, scaleMode, anchor, smartSplit, frame, grayscale, reverseOrder, printAnnotations])
  const marginsValid = validPrintMargins(options) && (marginPreset !== 'custom' || marginEdges.every(edge => marginValues[edge] !== ''))
  const needsSizes = customValid && marginsValid && (scaleMode === 'width' || scaleMode === 'height' || scaleMode === 'fit' && scale > 100)
  const sizeState = usePrintPageSizes(data, sourceDocument, pages, needsSizes)
  const previewOptions = marginsValid ? options : { ...options, margins: undefined }
  const { sides, overflow, tooMany } = useMemo(() => planPrintLayout(pages, previewOptions, sizeState?.sizes ?? new Map()), [pages, previewOptions, sizeState])
  const pendingLayout = needsSizes && pages.length > 0 && !sizeState
  const valid = pages.length > 0 && !invalid.length && Boolean(selectedPrinter) && !printersLoading && customValid && marginsValid && !pendingLayout && !tooMany && !(needsSizes && sizeState?.failed)
  const paperLabel = pageSize === 'custom' ? `${customWidth} × ${customHeight} mm` : pageSize
  const selectScale = (value: number) => { setScaleMode('fit'); setScale(value); setSheetIndex(0) }
  const sideCount = sides.length
  const sheetCount = duplex === 'simplex' ? sideCount : Math.ceil(sideCount / 2)
  const paperUse = copies > 1
    ? t('print.layoutCopies', { copies, sheets: sheetCount * copies })
    : t('print.layout', { pages: pages.length, sheets: sheetCount })
  const previousPreview = ui(duplex === 'simplex' ? 'ui.previousSheet' : 'ui.previousPrintSide')
  const nextPreview = ui(duplex === 'simplex' ? 'ui.nextSheet' : 'ui.nextPrintSide')
  const blankBack = sides[sheetIndex]?.pages.length === 0
  const previewSide = sides[blankBack ? sides[sheetIndex - 1]?.pages.length ? sheetIndex - 1 : sheetIndex + 1 : sheetIndex] ?? { pages: [] }
  const preview = useImposedPrintPreview(data, previewSide, previewOptions, sourceDocument, rangeSource)
  const resolvedOrientation = preview.orientation || (orientation === 'landscape' ? 'landscape' : 'portrait')
  const [paperWidth, paperHeight] = printPaperSize(previewOptions, resolvedOrientation)
  useEffect(() => { setSheetIndex((current) => Math.min(current, Math.max(0, sideCount - 1))) }, [sideCount])
  useEffect(() => { if (selectedPrinter?.supportsDuplex === false && duplex !== 'simplex') setDuplex('simplex') }, [duplex, selectedPrinter])
  useEffect(() => {
    if (printers.some((printer) => printer.name === printerName)) return
    let remembered = ''
    try { remembered = window.localStorage.getItem('pdfuck.print-printer') || '' } catch { /* Storage can be disabled by policy. */ }
    const next = printers.find((printer) => printer.name === remembered) || printers.find((printer) => printer.isDefault) || printers[0]
    setPrinterName(next?.name || '')
  }, [printerName, printers])
  const changePrinter = (name: string) => {
    setPrinterName(name); setPrinterSettingsError(undefined)
    try { window.localStorage.setItem('pdfuck.print-printer', name) } catch { /* Keep printing available without preferences. */ }
  }
  const openPrinterSettings = async () => {
    if (!selectedPrinter || !onOpenPrinterSettings || printerSettingsBusy) return
    setPrinterSettingsBusy(true); setPrinterSettingsError(undefined)
    try { await onOpenPrinterSettings(selectedPrinter.name) }
    catch (error) { setPrinterSettingsError(error instanceof Error ? error.message : ui("ui.couldNotOpenPrinterSettings")) }
    finally { setPrinterSettingsBusy(false) }
  }
  const selectManualDuplexPass = (odd: boolean) => {
    setDuplex('simplex'); setMultiPage(false); setCopies(1)
    replace(allPages.filter((page) => page % 2 === (odd ? 0 : 1)))
  }
  const setPreset = (nextRows: number, nextColumns: number) => { setRows(nextRows); setColumns(nextColumns); setSheetIndex(0) }
  const oddPages = allPages.filter(page => page % 2 === 0)
  const evenPages = allPages.filter(page => page % 2 === 1)
  const pageShortcuts = [
    { label: ui('ui.all'), pages: allPages }, { label: ui('ui.currentPage'), pages: [currentPage] },
    { label: ui('ui.oddPages'), pages: oddPages }, { label: ui('ui.evenPages'), pages: evenPages }
  ]
  return <div className="modal-backdrop print-modal-backdrop"><div ref={floating.ref} style={{ ...floating.style, position: 'fixed', maxHeight: 'var(--floating-max-height, calc(100vh - 116px))' }} className="modal print-options-dialog" role="dialog" aria-modal="true" aria-labelledby="print-dialog-title"><div className="print-dialog-heading" {...floating.dragHandlers}><div className="print-heading-copy"><span className="print-heading-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7z" /></svg></span><div><h2 id="print-dialog-title">{ui("ui.printSettingsPreview")}</h2><p>{t('print.overview', { pages: pages.length, sheets: sheetCount })}</p></div></div><button type="button" aria-label={ui("ui.closePrintSettings")} title={ui("ui.close")} onClick={onCancel}>×</button></div>
    <div className="print-dialog-body"><aside className="print-controls">
      <section className="print-control-section print-printer-section"><header><b>{ui("ui.printer")}</b><button type="button" className="print-printer-refresh" disabled={printersLoading} aria-label={ui("ui.refreshPrinters")} title={ui("ui.refreshPrinters")} onClick={onRefreshPrinters}><span aria-hidden="true">↻</span></button></header>
        <div className={`print-printer-picker${printerError || (!printersLoading && !printers.length) ? ' unavailable' : ''}`}><span className="print-printer-symbol" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M7 8V3h10v5M7 17H5a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M7 14h10v7H7z" /></svg></span><div>{printersLoading ? <span className="print-printer-state">{ui("ui.findingPrinters")}</span> : printers.length ? <><select className="print-printer-select" aria-label={ui("ui.printer")} value={printerName} onChange={(event) => changePrinter(event.target.value)}>{printers.map((printer) => <option key={printer.name} value={printer.name} data-duplex={String(printer.supportsDuplex)}>{printer.displayName}{printer.isDefault ? ` · ${ui("ui.default")}` : ''}</option>)}</select>{selectedPrinter?.description && <small>{selectedPrinter.description}</small>}</> : <span className="print-printer-state">{ui("ui.noAvailablePrintersFound")}</span>}</div></div>
        <div className="print-job-settings"><label><span>{ui("ui.copies")}</span><input className="print-copies-input" aria-label={ui("ui.copies")} type="number" min="1" max="99" value={copies} onChange={(event) => setCopies(Math.max(1, Math.min(99, Number(event.target.value) || 1)))} /></label><label><span>{ui("ui.printQuality")}</span><select className="print-quality-select" aria-label={ui("ui.printQuality")} value={quality} onChange={(event) => setQuality(Number(event.target.value) as PrintPdfOptions['quality'])}><option value="150">{ui("ui.draft150Dpi")}</option><option value="300">{ui("ui.standard300Dpi")}</option><option value="600">{ui("ui.high600Dpi")}</option></select></label></div>
        {onOpenPrinterSettings && <button type="button" className="print-printer-settings" disabled={!selectedPrinter || printerSettingsBusy} onClick={() => void openPrinterSettings()}><span aria-hidden="true">⚙</span><span className="button-label">{printerSettingsBusy ? ui("ui.openingPrinterSettings") : ui("ui.openPrinterSettings")}</span></button>}
        {printerError || printerSettingsError ? <small className="print-printer-message error">{printerError || printerSettingsError}</small> : <small className="print-printer-message">{ui("ui.printerDriverOptionsHint")}</small>}
      </section>
      <section className="print-control-section print-pages-section"><header><b>{ui("ui.selectPagesToPrint")}</b><span>{t('page.selected', { count: pages.length })}</span></header>
        <label className={`print-range-field${invalid.length ? ' invalid' : ''}`}><span>{ui("ui.pageRange")}</span><input value={manual} placeholder={ui("ui.forExample135810")} onChange={(event) => changeManual(event.target.value)} onBlur={() => { if (!invalid.length) setManual(compactPageSelection(ascendingPages)) }} /><small>{invalid.length ? t('page.rangeInvalid', { value: invalid.join('、') }) : ui("ui.commasSpacesAndHyphensAreSupportedPagesNeedNotBe")}</small></label>
        <div className="print-orientation print-page-shortcuts" role="group" aria-label={ui('ui.selectPagesToPrint')}>
          {pageShortcuts.map(shortcut => {
            const active = shortcut.pages.length > 0 && shortcut.pages.length === pages.length && shortcut.pages.every(page => selected.has(page))
            return <button key={shortcut.label} type="button" aria-pressed={active} className={active ? 'active' : ''} onClick={() => replace(shortcut.pages)}><span className="button-label">{shortcut.label}</span></button>
          })}
        </div>
        <div className="print-page-strip" aria-label={ui("ui.selectPagesToPrint")}>{allPages.map((page) => <button type="button" key={page} className={selected.has(page) ? 'selected' : ''} aria-pressed={selected.has(page)} title={t('page.preview', { page: page + 1 })} onClick={() => replace(selected.has(page) ? pages.filter((value) => value !== page) : [...pages, page])}>{page + 1}</button>)}</div>
      </section>
      <section className="print-control-section"><header><b>{ui("ui.paperSettings")}</b><span>{paperLabel} · {orientation === 'auto' ? ui("ui.autoFit") : orientation === 'landscape' ? ui("ui.landscape") : ui("ui.portrait")}</span></header>
        <label className="print-field"><span>{ui("ui.paperSize")}</span><select aria-label={ui("ui.paperSize")} value={pageSize} onChange={(event) => { setPageSize(event.target.value as PrintPdfOptions['pageSize']); setSheetIndex(0) }}><option>A4</option><option>A3</option><option>A5</option><option>Letter</option><option>Legal</option><option>Tabloid</option><option value="custom">{t('print.customPaper')}</option></select></label>
        {pageSize === 'custom' && <div className="print-options-grid print-paper-dimensions">
          <label>{t('print.widthMm')}<input type="number" min="25" max="1200" step="any" value={customWidth} onChange={event => { setCustomWidth(event.target.value); setSheetIndex(0) }} /></label>
          <label>{t('print.heightMm')}<input type="number" min="25" max="1200" step="any" value={customHeight} onChange={event => { setCustomHeight(event.target.value); setSheetIndex(0) }} /></label>
        </div>}
        <div className="print-field print-orientation-field"><span>{ui("ui.orientation")}</span><div className="print-orientation" role="group" aria-label={ui("ui.orientation")}><button type="button" className={orientation === 'auto' ? 'active' : ''} onClick={() => { setOrientation('auto'); setSheetIndex(0) }}><i className="paper-shape auto" aria-hidden="true" /><span className="button-label">{ui("ui.auto")}</span></button><button type="button" className={orientation === 'portrait' ? 'active' : ''} onClick={() => { setOrientation('portrait'); setSheetIndex(0) }}><i className="paper-shape portrait" aria-hidden="true" /><span className="button-label">{ui("ui.portrait")}</span></button><button type="button" className={orientation === 'landscape' ? 'active' : ''} onClick={() => { setOrientation('landscape'); setSheetIndex(0) }}><i className="paper-shape landscape" aria-hidden="true" /><span className="button-label">{ui("ui.landscape")}</span></button></div>{orientation === 'auto' && <small className="print-orientation-hint">{ui("ui.eachSheetChoosesItsOrientationFromThePagesItContains")}</small>}</div>
        <label className={`print-field print-duplex-field${selectedPrinter?.supportsDuplex === false ? ' unsupported' : ''}`}><span>{ui("ui.printMode")}</span><select className="print-duplex-select" value={duplex} onChange={(event) => { setDuplex(event.target.value as PrintPdfOptions['duplex']); setSheetIndex(0) }}><option value="simplex">{ui("ui.singleSided2")}</option><option value="longEdge" disabled={selectedPrinter?.supportsDuplex === false}>{ui("ui.doubleSidedLongEdge")}</option><option value="shortEdge" disabled={selectedPrinter?.supportsDuplex === false}>{ui("ui.doubleSidedShortEdge")}</option></select><small>{selectedPrinter?.supportsDuplex === false ? ui("ui.thisPrinterDoesNotReportDuplexCapability") : selectedPrinter?.supportsDuplex === null ? ui("ui.duplexCapabilityIsUnknownTheSelectedModeWillStillBe") : ui("ui.longEdgeIsForBookBindingShortEdgeIsFor")}</small></label>
        <div className="print-paper-options">
          <label><input className="print-grayscale" type="checkbox" checked={grayscale} onChange={event => setGrayscale(event.target.checked)} /><span>{ui("ui.printGrayscale")}</span></label>
          <label><input className="print-reverse-order" type="checkbox" checked={reverseOrder} onChange={event => { setReverseOrder(event.target.checked); setSheetIndex(0) }} /><span>{ui("ui.reversePrintOrder")}</span></label>
          <label><input className="print-annotations" type="checkbox" checked={printAnnotations} onChange={event => setPrintAnnotations(event.target.checked)} /><span>{ui("ui.printAnnotationMarks")}</span></label>
        </div>
        {selectedPrinter && selectedPrinter.supportsDuplex !== true && <details className="print-manual-duplex" open={selectedPrinter.supportsDuplex === false}><summary>{selectedPrinter.supportsDuplex === false ? ui("ui.manualDuplex") : ui("ui.manualDuplexQuestion")}</summary><p>{ui("ui.manualDuplexGuide")}</p><small>{ui("ui.manualDuplexReverseHint")}</small><div className="print-manual-duplex-actions"><button type="button" onClick={() => selectManualDuplexPass(true)}>{ui("ui.manualDuplexOddStep")}</button><button type="button" onClick={() => selectManualDuplexPass(false)}>{ui("ui.manualDuplexEvenStep")}</button></div></details>}
      </section>
      <section className="print-control-section layout-section"><header><b>{ui("ui.pageLayout")}</b><span>{multiPage ? t('print.perSheet', { count: rows * columns }) : t('print.onePerSheet')}</span></header>
        <button type="button" role="switch" aria-checked={multiPage} className="print-multipage-toggle" onClick={() => { setMultiPage((value) => !value); setSheetIndex(0) }}><span><b>{ui("ui.printMultiplePagesPerSheet")}</b><small>{ui("ui.pdfuckWillGenerateTheLayoutShownInThePreview")}</small></span><i aria-hidden="true" /></button>
        {multiPage && <><div className="print-layout-presets" aria-label={ui("ui.pagesPerSheet")}><button type="button" className={rows === 1 && columns === 2 ? 'active' : ''} onClick={() => setPreset(1, 2)}>{t('page.count', { count: 2 })}</button><button type="button" className={rows === 2 && columns === 2 ? 'active' : ''} onClick={() => setPreset(2, 2)}>{t('page.count', { count: 4 })}</button><button type="button" className={rows === 2 && columns === 3 ? 'active' : ''} onClick={() => setPreset(2, 3)}>{t('page.count', { count: 6 })}</button><button type="button" className={rows === 3 && columns === 3 ? 'active' : ''} onClick={() => setPreset(3, 3)}>{t('page.count', { count: 9 })}</button></div><div className="print-options-grid advanced"><label>{ui("ui.rows")}<input type="number" min="1" max="6" value={rows} onChange={(event) => { setRows(Math.max(1, Math.min(6, Number(event.target.value) || 1))); setSheetIndex(0) }} /></label><label>{ui("ui.columns")}<input type="number" min="1" max="6" value={columns} onChange={(event) => { setColumns(Math.max(1, Math.min(6, Number(event.target.value) || 1))); setSheetIndex(0) }} /></label></div><label className="print-frame-toggle"><input type="checkbox" checked={frame} onChange={(event) => setFrame(event.target.checked)} /><span><b>{ui("ui.showPageBorders")}</b><small>{ui("ui.keepLightGraySeparatorsWhenPrinting")}</small></span></label></>}
        <div className="print-scale-control"><header><span>{ui("ui.printScale")}</span><label><RatioInput className="print-scale-number" aria-label={ui("ui.printScale")} min={25} max={200} value={scale} onCommit={selectScale} /><small>%</small></label></header><input className="print-scale-slider" aria-label={ui("ui.printScaleSlider")} type="range" min="25" max="200" step="5" value={scale} onChange={(event) => selectScale(Number(event.target.value))} /><div><button type="button" className={scaleMode === 'fit' && scale === 75 ? 'active' : ''} onClick={() => selectScale(75)}>{printScaleLabel(75)}</button><button type="button" className={scaleMode === 'fit' && scale === 100 ? 'active' : ''} onClick={() => selectScale(100)}>{printScaleLabel(100)}</button><button type="button" className={scaleMode === 'fit' && scale === 125 ? 'active' : ''} onClick={() => selectScale(125)}>{printScaleLabel(125)}</button></div><div className="print-scale-modes">
          {(['width', 'height', 'fill'] as const).map(mode => <button key={mode} type="button" className={scaleMode === mode ? 'active' : ''} aria-pressed={scaleMode === mode} onClick={() => { setScaleMode(mode); setSheetIndex(0) }}>{t(`print.scale.${mode}`)}</button>)}
        </div>
        <section className="print-anchor-control"><span id="print-anchor-label">{t('print.anchor')}</span>
          <button type="button" ref={anchorTrigger} className="print-anchor-trigger" popoverTarget="print-anchor-popover"
            aria-labelledby="print-anchor-label print-anchor-current"><span id="print-anchor-current">{t(`print.anchor.${anchorLabels[anchor]}`)}</span><PickerChevron /></button>
          <div id="print-anchor-popover" popover="auto" className="print-anchor-grid" dir="ltr" role="group" aria-labelledby="print-anchor-label">
            {anchorLabels.map((label, index) => <button key={label} type="button" aria-pressed={anchor === index} aria-label={t(`print.anchor.${label}`)} onClick={event => {
              setAnchor(index)
              event.currentTarget.parentElement?.hidePopover()
              anchorTrigger.current?.focus()
            }}><i aria-hidden="true" /></button>)}
          </div>
        </section></div>
        <label className="print-field"><span>{t('print.margins')}</span><select aria-label={t('print.margins')} value={marginPreset} onChange={event => { setMarginPreset(event.target.value); setSheetIndex(0) }}>
          {(['default', 'none', 'narrow', 'wide', 'custom'] as const).map(preset => <option key={preset} value={preset}>{t(`print.margin.${preset}`)}</option>)}
        </select></label>
        {marginPreset === 'custom' && <div className="print-options-grid advanced print-custom-margins">
          {marginEdges.map(edge => <label key={edge}>{t(`print.anchor.${edge}`)} (mm)<input type="number" min="0" step="any" value={marginValues[edge]} onChange={event => {
            setMarginValues(current => ({ ...current, [edge]: event.target.value })); setSheetIndex(0)
          }} /></label>)}
        </div>}
        {(overflow || smartSplit) && <label className="print-overflow">
          <input type="checkbox" checked={smartSplit} onChange={event => { setSmartSplit(event.target.checked); setSheetIndex(0) }} />
          {t('print.smartSplit')}
        </label>}
      </section>
    </aside><section className="print-preview"><header><div><b>{ui("ui.paperPreview")}</b><small>{orientation === 'auto' ? ui("ui.orientationIsAdaptedToTheCurrentSheetContents") : ui("ui.outputMatchesThePaperProportionsBelow")}</small></div><nav><button type="button" disabled={sheetIndex <= 0} aria-label={previousPreview} title={previousPreview} onClick={() => setSheetIndex((value) => Math.max(0, value - 1))}>‹</button><span dir="ltr">{sideCount ? sheetIndex + 1 : 0} / {sideCount}</span><button type="button" disabled={sheetIndex >= sideCount - 1} aria-label={nextPreview} title={nextPreview} onClick={() => setSheetIndex((value) => Math.min(sideCount - 1, value + 1))}>›</button></nav></header>
      <div className="print-paper-stage"><div className={`print-paper${resolvedOrientation === 'landscape' ? ' landscape' : ''}`} style={{ aspectRatio: `${paperWidth} / ${paperHeight}` }}>{blankBack ? <span className="print-preview-loading">{ui("ui.printBlankBack")}</span> : preview.image ? <img className={`print-job-preview${grayscale ? ' grayscale' : ''}`} src={preview.image} alt={ui("ui.finalPrintJobPreview")} data-pixel-width={preview.pixelWidth} data-pixel-height={preview.pixelHeight} /> : <span className={`print-preview-loading${preview.failed ? ' failed' : ''}`}>{preview.failed ? ui("ui.previewUnavailable") : ui("ui.generatingHighResolutionPreview")}</span>}</div></div>
      <footer><span>{multiPage ? `${rows} × ${columns} ${ui("ui.layout")}` : t('print.onePerSheet')} · {scaleMode === 'fit' ? printScaleLabel(scale) : t(`print.scale.${scaleMode}`)}</span><b>{t('print.summary', { size: paperLabel, orientation: resolvedOrientation === 'landscape' ? ui("ui.landscape") : ui("ui.portrait"), duplex: duplex === 'simplex' ? ui("ui.singleSided") : ui("ui.doubleSided") })}</b></footer>
    </section></div>
    <div className="modal-actions print-dialog-actions"><span className={!valid ? 'invalid' : ''}>{!customValid ? t('print.paperInvalid') : !marginsValid ? t('print.marginInvalid') : tooMany ? t('print.tileLimit') : pendingLayout ? t('print.measuring') : needsSizes && sizeState?.failed ? ui('ui.previewUnavailable') : invalid.length ? ui("ui.correctThePageRangeToContinue") : !pages.length ? ui("ui.noPagesSelected") : printersLoading ? ui("ui.findingPrinters") : !selectedPrinter ? ui("ui.selectAnAvailablePrinter") : paperUse}</span><button onClick={onCancel}>{ui("ui.cancel")}</button><button className="primary" disabled={!valid} onClick={() => onSubmit(pages, options, printerName, sides)}>{ui("ui.sendToPrinter")}</button></div>
  </div></div>
}

export function UpdateDialog({ update, onLater, onSkip, onDownload }: { update: UpdateCheckResult & { status: 'available' }; onLater(): void; onSkip(): void; onDownload(): void }) {
  useInterfaceLanguage()
  return <div className="modal-backdrop update-backdrop"><ScrollWindow className="modal update-dialog" onDismiss={onLater} role="dialog" aria-modal="true" aria-labelledby="update-title">
    <header className="update-heading"><div className="update-symbol" aria-hidden="true"><span>↑</span></div>
    <div className="update-copy"><h2 id="update-title">{t('update.availableTitle', { version: update.latestVersion || '' })}</h2><p>{t('update.description', { current: update.currentVersion })}</p></div></header>
    <div className="update-version"><span>{t('update.current', { version: update.currentVersion })}</span><i>→</i><span>{t('update.latest', { version: update.latestVersion || '' })}</span></div>
    <ReleaseNotes content={update.releaseNotes} version={update.latestVersion} />
    <div className="update-actions"><button type="button" onClick={onSkip}>{ui("ui.doNotRemindMeAboutThisVersion")}</button><span /><button type="button" onClick={onLater}>{ui("ui.remindMeLater")}</button><button type="button" className="primary" onClick={onDownload}>{ui(update.canDownload ? 'ui.download' : 'about.releases')}</button></div>
  </ScrollWindow></div>
}

export function Toast({ message }: { message: string }) {
  const [visible, setVisible] = useState(true)
  useEffect(() => { setVisible(true); const timer = window.setTimeout(() => setVisible(false), 4500); return () => window.clearTimeout(timer) }, [message])
  return visible && message ? <div className="toast">{message}</div> : null
}

export function OpenPdfDialog({ recent, onCancel, onOpen, onBrowse, onClear }: { recent: RecentPdf[]; onCancel(): void; onOpen(path: string): void; onBrowse(): void; onClear(): void }) {
  const language = useInterfaceLanguage()
  const recentTime = (value: string) => {
    const date = new Date(value)
    const locale = { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ru: 'ru-RU', es: 'es-ES', fr: 'fr-FR', de: 'de-DE', pt: 'pt-BR', ko: 'ko-KR', ar: 'ar-SA' }[language]
    return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(locale, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  }
  return <div className="modal-backdrop"><ScrollWindow className="modal open-pdf-dialog" onDismiss={onCancel} role="dialog" aria-modal="true" aria-labelledby="open-pdf-title"
    footer={<div className="modal-actions"><button type="button" onClick={onCancel}>{ui("ui.cancel")}</button><button type="button" className="primary" onClick={onBrowse}>{ui('md.choose')}</button></div>}>
    <h2 id="open-pdf-title">{ui('md.open')}</h2>
    <div className="open-pdf-recent-heading"><span>{ui('ui.recentFiles')}</span>{recent.length > 0 && <button type="button" onClick={onClear}>{ui('ui.clearRecentFiles')}</button>}</div>
    <div className="open-pdf-recent recent-list">{recent.length ? recent.map((item) => <button key={item.path} type="button" className="recent-item open-pdf-recent-item" title={item.path} onClick={() => onOpen(item.path)}><span className="recent-pdf-icon">{item.path.toLowerCase().endsWith(".md") ? "MD" : item.path.toLowerCase().endsWith(".txt") ? "TXT" : "PDF"}</span><span className="recent-copy"><b>{item.name}</b><small>{item.path}</small></span><time>{recentTime(item.lastOpened)}</time><i>›</i></button>) : <div className="recent-empty open-pdf-empty"><span>⌁</span><b>{ui("ui.noRecentlyOpenedPdfsYet")}</b></div>}</div>
  </ScrollWindow></div>
}

export type MergeInsertion = { position: 'start' | 'end' | 'before' | 'after'; page?: number }
export interface MergeFilesDialogResult { files: PdfImportFile[]; insertion?: MergeInsertion }

/** Choose the insertion point first; imported sources are ordered independently from the destination document. */
export function MergeFilesDialog({ files, pageCount, creating, onCancel, onSubmit }: { files: PdfImportFile[]; pageCount: number; creating: boolean; onCancel(): void; onSubmit(result: MergeFilesDialogResult): void }) {
  const [ordered, setOrdered] = useState(files)
  const [position, setPosition] = useState<MergeInsertion['position']>('end')
  const [targetPage, setTargetPage] = useState('1')
  const [draggedIndex, setDraggedIndex] = useState<number>()
  const target = Number(targetPage)
  const targetValid = Number.isInteger(target) && target >= 1 && target <= pageCount
  const valid = creating || (position === 'start' || position === 'end' || targetValid)
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= ordered.length) return
    setOrdered((current) => { const next = [...current]; const [file] = next.splice(from, 1); next.splice(to, 0, file!); return next })
  }
  const placementSummary = creating
    ? ui("ui.aNewMergedPdfWillBeCreated")
    : position === 'start' ? ui("ui.filesWillBeInsertedAtTheBeginningOfTheDocument")
      : position === 'end' ? ui("ui.filesWillBeInsertedAtTheEndOfTheDocument")
        : targetValid ? position === 'before'
          ? ui("ui.filesWillBeInsertedBeforePagePage").replace('{page}', String(target))
          : ui("ui.filesWillBeInsertedAfterPagePage").replace('{page}', String(target))
        : ui("ui.enterAValidTargetPageNumber")
  const submit = () => onSubmit({ files: ordered, insertion: creating ? undefined : { position, page: position === 'before' || position === 'after' ? target : undefined } })
  return <div className="modal-backdrop"><ScrollWindow className="modal merge-files-dialog" onDismiss={onCancel} role="dialog" aria-modal="true" aria-labelledby="merge-files-title"><div className="merge-files-heading"><span aria-hidden="true">+</span><div><h2 id="merge-files-title">{ui("ui.mergePdfFromFiles")}</h2><p>{creating ? ui("ui.arrangeImportedFilesThenCreateANewMergedPdf") : ui("ui.chooseTheInsertionPointFirstThenArrangeImportedFiles")}</p></div></div>
    {!creating && <section className="merge-placement"><div><b>{ui("ui.insertionPoint")}</b><small>{ui("ui.countPages").replace('{count}', String(pageCount))}</small></div><div className="merge-placement-options" role="radiogroup" aria-label={ui("ui.insertionPoint")}><button type="button" role="radio" aria-checked={position === 'start'} className={position === 'start' ? 'active' : ''} onClick={() => setPosition('start')}>{ui("ui.beginningOfDocument")}</button><button type="button" role="radio" aria-checked={position === 'end'} className={position === 'end' ? 'active' : ''} onClick={() => setPosition('end')}>{ui("ui.endOfDocument")}</button><button type="button" role="radio" aria-checked={position === 'before'} className={position === 'before' ? 'active' : ''} onClick={() => setPosition('before')}>{ui("ui.beforeAPage")}</button><button type="button" role="radio" aria-checked={position === 'after'} className={position === 'after' ? 'active' : ''} onClick={() => setPosition('after')}>{ui("ui.afterAPage")}</button></div>{(position === 'before' || position === 'after') && <label className={`merge-target-page${targetValid ? '' : ' invalid'}`}><span>{ui("ui.targetPage")}</span><div className="merge-target-page-field"><div className="merge-page-input"><input autoFocus aria-label={ui("ui.targetPage")} type="text" inputMode="numeric" pattern="[0-9]*" value={targetPage} onChange={(event) => setTargetPage(event.target.value.replace(/\D/g, ''))} /><i>{ui("ui.page")}</i></div><b>{position === 'before' ? ui("ui.insertBeforeThisPage") : ui("ui.insertAfterThisPage")}</b></div><small>{targetValid ? ui("ui.enterANumberFrom1ToCount").replace('{count}', String(pageCount)) : ui("ui.enterAPageNumberFrom1ToCount").replace('{count}', String(pageCount))}</small></label>}</section>}
    <section className="merge-source-order"><div className="merge-section-heading"><div><b>{ui("ui.importedFileOrder")}</b><small>{ui("ui.dragCardsOrUseTheArrowButtonsPagesWithinEach")}</small></div><span>{ui("ui.countFiles").replace('{count}', String(ordered.length))}</span></div><div className="merge-source-list">{ordered.map((file, index) => <article key={`${file.name}-${index}`} className="merge-source-item" draggable onDragStart={(event) => { setDraggedIndex(index); event.dataTransfer.effectAllowed = 'move' }} onDragEnd={() => setDraggedIndex(undefined)} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); if (draggedIndex !== undefined) move(draggedIndex, index); setDraggedIndex(undefined) }}><span className="merge-source-grip" aria-hidden="true">⠿</span><span className="merge-source-number">{index + 1}</span><div><b title={file.name}>{file.name}</b><small>{(file.sourceFormat || file.format).toUpperCase()} · {ui("ui.keepTheSourcePageOrder")}</small></div><div className="merge-source-actions"><button type="button" disabled={index === 0} aria-label={ui("ui.moveFileUp")} title={ui("ui.moveFileUp")} onClick={() => move(index, index - 1)}>↑</button><button type="button" disabled={index === ordered.length - 1} aria-label={ui("ui.moveFileDown")} title={ui("ui.moveFileDown")} onClick={() => move(index, index + 1)}>↓</button></div></article>)}</div></section>
    <div className={`merge-outcome${valid ? '' : ' invalid'}`}><b>{placementSummary}</b><span>{ui("ui.afterConfirmationFilesWillBeInsertedTogetherInTheOrder")}</span></div><div className="modal-actions"><button type="button" onClick={onCancel}>{ui("ui.cancel")}</button><button type="button" className="primary" disabled={!valid} onClick={submit}>{creating ? ui("ui.createMergedPdf") : ui("ui.confirmMerge")}</button></div></ScrollWindow></div>
}

export function TranslationDialog({ source, sourceDocument = false, target, result, busy, adding, error, recovery, onCancel, onRetry, onAdd }: { source: string; sourceDocument?: boolean; target: string; result?: string; busy: boolean; adding?: boolean; error?: string; recovery?: boolean; onCancel(): void; onRetry(): void; onAdd(): void }) {
  const floating = useFloatingWindow(true, false, {
    storageKey: 'pdfuck.lab.window.translation-result.v1',
    resizable: true,
    minWidth: 420,
    minHeight: 320
  })
  const actions = <div className="modal-actions"><button type="button" onClick={onCancel}>{ui("ui.close")}</button>{error && !busy && <button type="button" onClick={onRetry}>{ui("ui.retryTranslation")}</button>}{result && <LabExportButton title={ui('ui.textTranslation')} content={result} />}{result && <button type="button" className="primary" disabled={adding} onClick={onAdd}>{adding ? ui("ui.adding") : ui(sourceDocument ? "text.apply" : "ui.addTranslationAsHighlight")}</button>}</div>
  return <div className="modal-backdrop translation-backdrop"><ScrollWindow ref={floating.ref} style={{ ...floating.style, position: 'fixed' }} className="modal translation-dialog" role="dialog" aria-modal="true" aria-labelledby="translation-dialog-title" footer={actions}>
    <header {...floating.dragHandlers}><div><h2 id="translation-dialog-title">{ui("ui.textTranslation")}</h2><small>{ui("ui.translationTargetLanguage")}: {target}</small></div><button type="button" aria-label={ui("ui.close")} onClick={onCancel}>×</button></header>
    <section className="translation-source"><small>{ui("ui.sourceText")}</small><p>{source}</p></section>
    {busy && <div className="translation-progress" role="status"><i />{recovery ? ui("ui.translationRetryingAutomatically") : ui("ui.translatingSelection")}</div>}
    {error && <div className="translation-error" role="alert"><b>{ui("ui.translationFailed")}</b><span>{translateUiText(error)}</span></div>}
    {result && <section className="translation-result"><small>{ui("ui.translationResult")}</small><AiMarkdown content={result} /></section>}
  </ScrollWindow></div>
}

export function WatermarkDialog({ data, currentPage, initial, existingCount, pageCount, onCancel, onSubmit, onDelete }: { data: Uint8Array; currentPage: number; initial?: WatermarkSettings; existingCount: number; pageCount: number; onCancel(): void; onSubmit(value: WatermarkSettings): void; onDelete(): void }) {
  const base = initial || { ...DEFAULT_WATERMARK_SETTINGS, pages: allPageIndices(pageCount) }
  const [settings, setSettings] = useState<WatermarkSettings>(base)
  const [range, setRange] = useState(() => compactPageSelection(base.pages.length ? base.pages : allPageIndices(pageCount)))
  const parsed = useMemo(() => parsePageSelection(range, pageCount), [range, pageCount])
  const value = { ...settings, pages: parsed.pages }
  const invalidRange = parsed.invalid.length > 0 || !parsed.pages.length
  const error = invalidRange ? ui('ui.chooseAValidPageRange') : validateWatermarkSettings(value, pageCount) ? ui('ui.watermarkTextRequired') : undefined
  const { thumbnails, sizes, failed } = usePrintThumbnails(data, [currentPage], 900, 900)
  const previewPage = sizes[currentPage] || { width: 600, height: 800 }
  const previewTiles = useMemo(() => watermarkTiles(previewPage, value), [previewPage.width, previewPage.height, settings.text, settings.size, settings.rotation, settings.density])
  const floating = useFloatingWindow(true, false, { storageKey: 'pdfuck.watermark-window.v1' })
  const update = <K extends keyof WatermarkSettings,>(key: K, next: WatermarkSettings[K]) => setSettings((current) => ({ ...current, [key]: next }))
  return <div className="modal-backdrop watermark-backdrop" onKeyDownCapture={(event) => { if (event.key === 'Escape') onCancel() }}><ScrollWindow ref={floating.ref} className="modal watermark-dialog" role="dialog" aria-modal="true" aria-labelledby="watermark-title" style={floating.style}>
    <header className="watermark-heading" {...floating.dragHandlers}><span aria-hidden="true">W</span><div><h2 id="watermark-title">{ui('ui.addWatermark')}</h2></div><button type="button" aria-label={ui('ui.close')} title={ui('ui.close')} onClick={onCancel}>×</button></header>
    {existingCount > 0 && <div className="page-number-existing"><b>{ui('ui.existingWatermarksFound')}</b><span>{t('watermark.existing', { count: existingCount })}</span></div>}
    <div className="watermark-layout"><section className="watermark-fields">
      <label className={invalidRange ? 'invalid' : ''}><span>{ui('ui.pageRange')}</span><input autoFocus dir="ltr" value={range} aria-invalid={invalidRange} placeholder={ui('ui.forExample135810')} onChange={(event) => setRange(event.target.value)} /><small>{parsed.invalid.length ? t('page.rangeInvalid', { value: parsed.invalid.join(', ') }) : t('page.selected', { count: parsed.pages.length })}</small></label>
      <label><span>{ui('ui.watermarkText')}</span><input value={settings.text} maxLength={120} onChange={(event) => update('text', event.target.value)} /></label>
      <div className="watermark-format"><label><span>{ui('ui.font')}</span><select value={normalizeFontFamily(settings.font)} onChange={(event) => update('font', event.target.value)}>{fontOptionsFor(settings.font).map((option) => <option key={option.value} value={option.value}>{localizedFontLabel(option.label)}</option>)}</select></label><label><span>{ui('ui.fontSize')}</span><input type="number" min="8" max="144" value={settings.size} onChange={(event) => update('size', Math.max(8, Math.min(144, Number(event.target.value) || 8)))} /></label><label><span>{ui('ui.color')}</span><input type="color" value={settings.color} onChange={(event) => update('color', event.target.value)} /></label></div>
      <div className="watermark-format"><label><span>{ui('ui.rotationAngle')}</span><div className="input-suffix"><input type="number" min="-180" max="180" value={settings.rotation} onChange={(event) => update('rotation', Math.max(-180, Math.min(180, Number(event.target.value) || 0)))} /><i>°</i></div></label><label><span>{ui('ui.opacity')}</span><div className="input-suffix"><RatioInput min={5} max={100} decimals={0} value={settings.opacity*100} onCommit={value=>update('opacity',value/100)} /><i>%</i></div></label></div>
      <label className="watermark-density"><span>{ui('ui.watermarkDensity')}</span><input type="range" min="1" max="5" step="1" value={settings.density} onChange={(event) => update('density', Number(event.target.value))} /><small><span>{ui('ui.sparse')}</span><span>{ui('ui.balanced')}</span><span>{ui('ui.dense')}</span></small></label>
    </section><section className="watermark-preview"><h3>{ui('ui.livePreview')}</h3><div className="watermark-preview-stage"><svg className="watermark-preview-page" role="img" aria-label={ui('ui.livePreview')} width={previewPage.width} height={previewPage.height} viewBox={`0 0 ${previewPage.width} ${previewPage.height}`}><rect width="100%" height="100%" fill="#fff" />{thumbnails[currentPage] && <image href={thumbnails[currentPage]} width={previewPage.width} height={previewPage.height} />}{previewTiles.map((tile, index) => <text key={index} x={tile.x + tile.width / 2} y={tile.y + tile.height / 2} fill={settings.color} fillOpacity={settings.opacity} fontFamily={fontCssFamily(settings.font)} fontSize={settings.size} textAnchor="middle" dominantBaseline="central" transform={`rotate(${settings.rotation} ${tile.x + tile.width / 2} ${tile.y + tile.height / 2})`}>{settings.text || ui('ui.watermark')}</text>)}</svg>{!thumbnails[currentPage] && <small>{failed.has(currentPage) ? ui('ui.previewUnavailable') : ui('ui.generatingPreview')}</small>}</div></section></div>
    <div className="modal-actions page-number-actions">{existingCount > 0 && <button type="button" className="danger" onClick={onDelete}>{ui('ui.removeExistingWatermarks')}</button>}<span /><button type="button" onClick={onCancel}>{ui('ui.cancel')}</button><button type="button" className="primary" disabled={Boolean(error)} title={error} onClick={() => onSubmit(value)}>{existingCount > 0 ? ui('ui.updateWatermarks') : ui('ui.applyWatermark')}</button></div>
  </ScrollWindow></div>
}

export function ConfirmDialog({ message, title, confirmLabel, destructive = false, onCancel, onConfirm }: { message: string; title?: string; confirmLabel?: string; destructive?: boolean; onCancel(): void; onConfirm(): void }) {
  const cancelRef = useDeferredFocus<HTMLButtonElement>()
  return <div className={`modal-backdrop${destructive ? ' unsaved-close-backdrop' : ''}`}><ScrollWindow resizable={false} className={`modal${destructive ? ' unsaved-close-dialog' : ''}`} role={destructive ? 'alertdialog' : 'dialog'} onDismiss={destructive ? undefined : onCancel} aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-message"><h2 id="confirm-dialog-title">{title || (destructive ? ui("ui.unsavedChanges") : ui("ui.pleaseConfirm"))}</h2><p id="confirm-dialog-message">{message}</p><div className="modal-actions"><button ref={cancelRef} type="button" className={destructive ? 'unsaved-close-cancel' : undefined} onClick={onCancel}>{ui("ui.cancel")}</button><button type="button" className={destructive ? 'unsaved-close-confirm' : 'primary'} onClick={onConfirm}>{confirmLabel || (destructive ? ui("ui.closeAnyway") : ui("ui.confirm"))}</button></div></ScrollWindow></div>
}

export type UnsavedCloseDecision = 'cancel' | 'save' | 'discard'

/** Three-way close decision shared by tab close and native app-window close. */
export function UnsavedCloseDialog({ message, title, discardLabel, saveLabel, onDecision }: { message: string; title?: string; discardLabel?: string; saveLabel?: string; onDecision(decision: UnsavedCloseDecision): void }) {
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { cancelRef.current?.focus() }, [])
  return <div className="modal-backdrop unsaved-close-backdrop"><ScrollWindow resizable={false} className="modal unsaved-close-dialog" role="alertdialog" aria-modal="true" aria-labelledby="unsaved-close-title" aria-describedby="unsaved-close-message"><h2 id="unsaved-close-title">{title || ui("ui.unsavedChanges")}</h2><p id="unsaved-close-message">{message}</p><div className="modal-actions unsaved-close-actions"><button ref={cancelRef} type="button" className="unsaved-close-cancel" onClick={() => onDecision('cancel')}>{ui("ui.cancel")}</button><button type="button" className="unsaved-close-save primary" onClick={() => onDecision('save')}>{saveLabel || ui("ui.saveAndClose")}</button><button type="button" className="unsaved-close-confirm" onClick={() => onDecision('discard')}>{discardLabel || ui("ui.closeWithoutSaving")}</button></div></ScrollWindow></div>
}

export function ErrorDialog({ message, onClose }: { message: string; onClose(): void }) {
  const closeRef = useRef<HTMLButtonElement>(null)
  useLayoutEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    closeRef.current?.focus({ preventScroll: true })
    return () => {
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
    }
  }, [])
  return <div className="modal-backdrop error-dialog-backdrop"><ScrollWindow resizable={false} className="modal error-dialog" role="alertdialog" aria-modal="true" aria-labelledby="error-dialog-title" aria-describedby="error-dialog-message"><div className="error-dialog-heading"><span aria-hidden="true">!</span><h2 id="error-dialog-title">{ui("ui.actionFailed")}</h2></div><p id="error-dialog-message">{message}</p><div className="modal-actions"><button ref={closeRef} type="button" className="primary" onClick={onClose}>{ui("ui.confirm")}</button></div></ScrollWindow></div>
}
