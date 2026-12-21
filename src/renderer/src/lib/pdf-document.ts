import { documentInfo, recordSave, revision, updateDocumentInfo, type FontChanges } from './document-info'
import { insertionMarkerRect, insertionMarkerShape } from './insertion-marker'
import { pageTextBlocks } from './page-text-blocks'
import { planAiAnnotationWrites, type ExistingAiAnnotation } from './ai-annotation-merge'
import type { OcrLayer } from '../../../shared/ocr'
import { multiplyMatrix } from './page-coordinates'
import { normalizeMarks, readMarks, richTextHtml, type TextMark } from './annotation-rich-text'
import {
  PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFNumber, PDFObject, PDFRawStream, PDFRef, PDFString,
  StandardFonts, degrees, type PDFFont, type PDFPage
} from 'pdf-lib'
import type { AddAnnotationRequest, AnnotationKind, AnnotationRecord, AnnotationReply, AnnotationReplyStatus, EditableTextRegion, ImageObjectRecord, PageNumberRecord, PageNumberSettings, PdfBookmark, PdfPoint, PdfRect, TextObjectRecord, TextStyle, WatermarkRecord, WatermarkSettings } from '../types'
import { clampRectDelta, rectUnion } from './geometry'
import {
  displayRectToPdfBounds, displayRectsToPdfQuads, inverseMatrix, pageViewportMatrix, pdfBoundsToDisplayRect, pdfQuadsToDisplayRects,
  type PageGeometry
} from './page-coordinates'
import { fontCategory, normalizeFontFamily } from './text-fonts'
import { DEFAULT_ANNOTATION_COLOR, normalizeHexColor } from './annotation-style'
import { rotatedImageBounds } from './image-geometry'
import { DEFAULT_PAGE_NUMBER_SETTINGS, formatPageNumber, pageNumberRect, validatePageNumberTemplate } from './page-numbers'
import { DEFAULT_WATERMARK_SETTINGS, normalizeWatermarkSettings, validateWatermarkSettings, watermarkTiles } from './watermarks'
import type { BlankPages, PdfImportFile } from '../../../shared/contracts'
import { validPageArrangement } from '../../../shared/page-arrangement'
import { normalizeAnnotationAuthor } from './annotation-author'
import { appendPdfBookmarks, deletePdfBookmark, readPdfBookmarks, remapPdfBookmarks, renamePdfBookmark, replacePdfBookmarks } from './pdf-bookmarks'
import { translateMessage, type TranslationKey } from '../../../shared/i18n-catalogue'
import { writePageText } from './page-text-write'
import type { FormFieldEdit } from './pdf-form-fields'
import type { PageTextRenderRequest, PageTextRenderResult } from '../../../shared/contracts'
import { version } from '../../../../package.json'

const KIND_LABEL: Record<AnnotationKind, TranslationKey> = {
  highlight: "ui.highlightText", note: "ui.note", replace: "ui.replaceText", insert: "ui.insertText", delete: "ui.deleteText", underline: "ui.underlineText", ai_polish: "ui.aiPolish"
}

const MAX_HISTORY_ENTRIES = 40
const MAX_HISTORY_BYTES = 256 * 1024 * 1024

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index += 1) if (left[index] !== right[index]) return false
  return true
}

function hexColor(value: string): [number, number, number] {
  const hex = value.replace('#', '').padEnd(6, '0')
  return [Number.parseInt(hex.slice(0, 2), 16) / 255, Number.parseInt(hex.slice(2, 4), 16) / 255, Number.parseInt(hex.slice(4, 6), 16) / 255]
}

function rgbArrayToHex(values: number[], fallback: string): string {
  if (values.length < 3) return fallback
  return `#${values.slice(0, 3).map((value) => Math.round(Math.max(0, Math.min(1, value)) * 255).toString(16).padStart(2, '0')).join('')}`
}

function pdfString(value: string): PDFHexString { return PDFHexString.fromText(value) }

function decodeObject(document: PDFDocument, object?: PDFObject): string {
  if (!object) return ''
  const resolved = object instanceof PDFRef ? document.context.lookup(object) : object
  if (resolved instanceof PDFString || resolved instanceof PDFHexString) return resolved.decodeText()
  if (resolved instanceof PDFName) return resolved.asString().replace(/^\//, '')
  return ''
}

const ANNOTATION_MARKS = PDFName.of('PDFuckMarks')
const RICH_CONTENTS = PDFName.of('RC')
const LEGACY_RICH_BODY = '<body xmlns="http://www.w3.org/1999/xhtml"><p>'

function writeAnnotationRichContents(dict: PDFDict, content: string, marks: TextMark[]): void {
  if (!marks.length || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uD800-\uDFFF\uFFFE\uFFFF]/u.test(content)) {
    dict.delete(RICH_CONTENTS)
    return
  }
  const insideSurrogatePair = (offset: number) => /[\uDC00-\uDFFF]/.test(content.charAt(offset))
  const spans = marks.map(mark => ({
    ...mark, start: insideSurrogatePair(mark.start) ? mark.start - 1 : mark.start,
    end: insideSurrogatePair(mark.end) ? mark.end + 1 : mark.end
  }))
  const body = richTextHtml(content, spans).replace(/[^\x20-\x7E]/gu, char => `&#x${char.codePointAt(0)!.toString(16)};`)
  const xml = `<?xml version="1.0"?><body xmlns="http://www.w3.org/1999/xhtml" xmlns:xfa="http://www.xfa.org/schema/xfa-data/1.0/" xfa:contentType="text/html" xfa:APIVersion="PDFuck:${version}" xfa:spec="2.4"><p>${body}</p></body>`
  // Some readers pass RC bytes straight to XML parsers without decoding a PDF UTF-16 string first.
  dict.set(RICH_CONTENTS, PDFHexString.of(Array.from(xml, char => char.charCodeAt(0).toString(16)).join('')))
}

function writeAnnotationText(dict: PDFDict, content: string, marks?: TextMark[]): void {
  dict.set(PDFName.Contents, pdfString(content))
  const normalized = normalizeMarks(content, marks)
  if (normalized.length) dict.set(ANNOTATION_MARKS, pdfString(JSON.stringify(normalized)))
  else dict.delete(ANNOTATION_MARKS)
  writeAnnotationRichContents(dict, content, normalized)
}

function legacyAnnotationText(document: PDFDocument, dict: PDFDict): boolean {
  return dict.has(ANNOTATION_MARKS) && dict.has(PDFName.of('PDFuckColor')) && dict.has(PDFName.Contents)
    && decodeObject(document, dict.get(RICH_CONTENTS)).startsWith(LEGACY_RICH_BODY)
}

interface PreparedPdfSave {
  data: Uint8Array
  repairedDocument?: PDFDocument
}

function numberArray(document: PDFDocument, object?: PDFObject): number[] {
  if (!object) return []
  const resolved = object instanceof PDFRef ? document.context.lookup(object) : object
  if (!(resolved instanceof PDFArray)) return []
  return resolved.asArray().map((entry) => {
    const value = entry instanceof PDFRef ? document.context.lookup(entry) : entry
    return value instanceof PDFNumber ? value.asNumber() : 0
  })
}

function numberValue(document: PDFDocument, object: PDFObject | undefined, fallback: number): number {
  if (!object) return fallback
  const resolved = object instanceof PDFRef ? document.context.lookup(object) : object
  return resolved instanceof PDFNumber ? resolved.asNumber() : fallback
}

function pageTextSourceKey(pageIndex: number, rects: PdfRect[]): string {
  const normalized = rects
    .map((rect) => [rect.x, rect.y, rect.width, rect.height].map((value) => Math.round(value * 100) / 100))
    .sort((left, right) => left[1] - right[1] || left[0] - right[0] || left[2] - right[2] || left[3] - right[3])
  return `${pageIndex}:${JSON.stringify(normalized)}`
}

function decodePageTextRects(document: PDFDocument, object?: PDFObject): PdfRect[] {
  try {
    const value = JSON.parse(decodeObject(document, object))
    if (!Array.isArray(value)) return []
    return value.flatMap((entry) => {
      if (!Array.isArray(entry) || entry.length !== 4 || entry.some((number) => !Number.isFinite(number))) return []
      const [x, y, width, height] = entry as number[]
      return width > 0 && height > 0 ? [{ x, y, width, height }] : []
    })
  } catch { return [] }
}

function encodePageTextRects(rects: PdfRect[]): string {
  return JSON.stringify(rects.map(({ x, y, width, height }) => [x, y, width, height]))
}

function embeddedBytes(document: PDFDocument, object?: PDFObject): Uint8Array | undefined {
  if (!object) return undefined
  const stream = object instanceof PDFRef ? document.context.lookup(object) : object
  return stream instanceof PDFRawStream ? Uint8Array.from(stream.getContents()) : undefined
}

function pageGeometry(page: PDFPage): PageGeometry {
  const crop = page.getCropBox()
  return { ...crop, rotation: page.getRotation().angle }
}

function subtypeFor(kind: AnnotationKind): string {
  if (kind === 'ai_polish') return 'Highlight'
  if (kind === 'note') return 'Text'
  if (kind === 'insert') return 'Caret'
  if (kind === 'underline') return 'Underline'
  if (kind === 'highlight') return 'Highlight'
  return 'StrikeOut'
}

function kindFor(dict: PDFDict, document: PDFDocument): AnnotationKind | null {
  const subtype = decodeObject(document, dict.get(PDFName.of('Subtype')))
  const subject = decodeObject(document, dict.get(PDFName.of('Subj'))).toLowerCase()
  if (subject.includes('ai_polish') || subject.includes('智能润色')) return 'ai_polish'
  if (subtype === 'Highlight') return 'highlight'
  if (subtype === 'Text') return 'note'
  if (subtype === 'Caret') return 'insert'
  if (subtype === 'Underline') return 'underline'
  if (subtype === 'StrikeOut') return subject.includes('replace') || subject.includes('替换') ? 'replace' : 'delete'
  return null
}

function touchAnnotation(dict: PDFDict, now = PDFString.fromDate(new Date())) {
  const created = PDFName.of('CreationDate'), modified = PDFName.of('M')
  if (!dict.has(created)) dict.set(created, dict.get(modified) || now)
  dict.set(modified, now)
}

interface AnnotationEntry { dict: PDFDict; ref?: PDFRef; index: number; page: PDFPage; pageIndex: number }
function pdfAnnotationId(entry: AnnotationEntry): string | undefined {
  return entry.ref ? `${entry.ref.objectNumber}R${entry.ref.generationNumber || ''}` : undefined
}
interface PreparedAnnotation extends AddAnnotationRequest { page: PDFPage; geometry: PageGeometry; normalized: PdfRect[] }

/** Remove only this application's OCR stream, leaving all original page content intact. */
function removeOcrLayer(page: PDFPage): void {
  const marker = page.node.lookupMaybe(PDFName.of('PDFuckOCR'), PDFDict)
  if (!marker) return
  const stream = marker.get(PDFName.of('Stream'))
  const contents = page.node.Contents()
  if (contents instanceof PDFArray) {
    // Clone before editing: imported pages can share their content arrays.
    const next = contents.clone()
    for (let index = next.size() - 1; index >= 0; index--) if (next.get(index) === stream) next.remove(index)
    page.node.set(PDFName.Contents, next)
  }
  page.node.delete(PDFName.of('PDFuckOCR'))
}

const ANNOTATION_KINDS = new Set<AnnotationKind>(['highlight', 'note', 'replace', 'insert', 'delete', 'underline', 'ai_polish'])

interface HistoryEntry { bytes: Uint8Array<ArrayBufferLike>; annotationsOnly: boolean }

export class PdfDocumentModel {
  private document!: PDFDocument
  private currentBytes: Uint8Array<ArrayBufferLike> = new Uint8Array()
  private savedBytes: Uint8Array<ArrayBufferLike> = new Uint8Array()
  private undoStack: HistoryEntry[] = []
  private redoStack: HistoryEntry[] = []
  private savedRevision = 0
  private customModified?: Uint8Array<ArrayBufferLike>
  private externallyDirty = false
  private pageTextEditQueues = new Map<string, Promise<void>>()
  filePath?: string
  fileName = '未命名.pdf'
  dirty = false

  static async load(data: Uint8Array, path?: string, name?: string): Promise<PdfDocumentModel> {
    const model = new PdfDocumentModel()
    model.document = await PDFDocument.load(data, { updateMetadata: false })
    model.currentBytes = new Uint8Array(data)
    model.savedBytes = model.currentBytes
    model.savedRevision = revision(model.document)
    model.filePath = path
    model.fileName = name || path?.split(/[\\/]/).pop() || '未命名.pdf'
    return model
  }

  /** Start an untitled document for workflows, such as file merging, that add pages immediately. */
  static async create(name = '未命名.pdf'): Promise<PdfDocumentModel> {
    const document = await PDFDocument.create()
    return PdfDocumentModel.load(await document.save({ useObjectStreams: false, addDefaultPage: false }), undefined, name)
  }

  static async fromRasterPages(pages: Uint8Array[], dpi: number, name: string): Promise<PdfDocumentModel> {
    if (!pages.length || !Number.isFinite(dpi) || dpi <= 0) throw new Error('ui.editableCopyFailed')
    const document = await PDFDocument.create()
    for (const bytes of pages) {
      const image = await document.embedPng(bytes)
      const width = image.width * 72 / dpi, height = image.height * 72 / dpi
      document.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height })
    }
    const model = await PdfDocumentModel.load(await document.save({ useObjectStreams: false }), undefined, name)
    model.markUnsaved()
    return model
  }

  get bytes(): Uint8Array { return Uint8Array.from(this.currentBytes) }
  async editFormField(edit: FormFieldEdit, write: (bytes: Uint8Array, edit: FormFieldEdit) => Promise<Uint8Array>): Promise<void> {
    const previous = this.bytes
    const next = await write(previous, edit)
    if (sameBytes(next, this.currentBytes)) return
    const candidate = await PDFDocument.load(next, { updateMetadata: false })
    if (candidate.getPageCount() !== this.pageCount) throw new Error('form.invalidField')
    this.recordHistory()
    this.document = candidate; this.currentBytes = Uint8Array.from(next)
    this.dirty = this.externallyDirty || !sameBytes(next, this.savedBytes)
  }
  get pageCount(): number { return this.document.getPageCount() }
  get canUndo(): boolean { return this.undoStack.length > 0 }
  get canRedo(): boolean { return this.redoStack.length > 0 }
  bookmarks(): PdfBookmark[] { return readPdfBookmarks(this.document) }

  async replaceBookmarks(bookmarks: PdfBookmark[]): Promise<void> {
    replacePdfBookmarks(this.document, bookmarks)
    await this.commit()
  }

  async appendBookmarks(bookmarks: PdfBookmark[]): Promise<void> {
    appendPdfBookmarks(this.document, bookmarks)
    await this.commit()
  }

  async renameBookmark(id: string, title: string): Promise<void> {
    if (!renamePdfBookmark(this.document, id, title)) throw new Error('找不到这条书签，它可能已经被删除。')
    await this.commit()
  }

  async deleteBookmark(id: string): Promise<void> {
    if (!deletePdfBookmark(this.document, id)) throw new Error('找不到这条书签，它可能已经被删除。')
    await this.commit()
  }

  async deleteAllBookmarks(): Promise<void> {
    if (!this.bookmarks().length) return
    replacePdfBookmarks(this.document, [])
    await this.commit()
  }
  async pageSubset(pageIndices: number[], keepBookmarks = false): Promise<Uint8Array> {
    const pages = [...new Set(pageIndices)]
    if (!pages.length) throw new Error('请至少选择一个页面。')
    if (pages.some((page) => page < 0 || page >= this.pageCount)) throw new Error('选择的页码超出了文档范围。')
    const subset = await PDFDocument.create()
    const copies = await subset.copyPages(this.document, pages)
    copies.forEach((page) => subset.addPage(page))
    if (keepBookmarks) replacePdfBookmarks(subset, remapPdfBookmarks(this.bookmarks(), pages))
    this.repairLegacyAnnotationText(subset)
    return Uint8Array.from(await subset.save({ useObjectStreams: false, addDefaultPage: false }))
  }
  getPageSize(pageIndex: number): { width: number; height: number } {
    const page = this.document.getPage(pageIndex)
    const crop = page.getCropBox()
    return page.getRotation().angle % 180 === 0 ? { width: crop.width, height: crop.height } : { width: crop.height, height: crop.width }
  }

  async ocrSource(pageIndices: number[]): Promise<Uint8Array> {
    const source = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
    for (const index of pageIndices) {
      if (!Number.isInteger(index) || index < 0 || index >= this.pageCount) throw new Error('ocr.invalidRequest')
      removeOcrLayer(source.getPage(index))
    }
    return Uint8Array.from(await source.save({ useObjectStreams: false }))
  }

  async applyOcrLayers(layers: OcrLayer[], signal?: AbortSignal): Promise<void> {
    if (!layers.length) return
    const candidate = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
    const seen = new Set<number>()
    for (const { pageIndex, pdf } of layers) {
      if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= this.pageCount || seen.has(pageIndex)) throw new Error('ocr.invalidRequest')
      seen.add(pageIndex)
      const page = candidate.getPage(pageIndex), geometry = pageGeometry(page)
      const textPdf = await PDFDocument.load(pdf, { updateMetadata: false })
      if (textPdf.getPageCount() !== 1) throw new Error('ocr.invalidResult')
      const [embedded] = await candidate.embedPages([textPdf.getPage(0)])
      await embedded.embed()
      const rotated = geometry.rotation % 180 !== 0
      const width = rotated ? geometry.height : geometry.width, height = rotated ? geometry.width : geometry.height
      const matrix = multiplyMatrix(inverseMatrix(pageViewportMatrix(geometry)), [width / embedded.width, 0, 0, -height / embedded.height, 0, height])
      if (matrix.some(value => !Number.isFinite(value))) throw new Error('ocr.invalidResult')
      removeOcrLayer(page)
      // A private resource dictionary prevents changes leaking across pages with inherited resources.
      const resources = page.node.Resources()?.clone() || candidate.context.obj({})
      const objects = resources.lookupMaybe(PDFName.XObject, PDFDict)?.clone() || candidate.context.obj({})
      resources.set(PDFName.XObject, objects); page.node.set(PDFName.Resources, resources)
      const name = page.node.newXObject('PDFuckOCR', embedded.ref)
      const stream = candidate.context.register(candidate.context.flateStream(`q\n${matrix.join(' ')} cm\n${name.toString()} Do\nQ\n`))
      page.node.addContentStream(stream)
      page.node.set(PDFName.of('PDFuckOCR'), candidate.context.obj({ Stream: stream }))
    }
    // Serialize before touching the live model; a failed page cannot leave a partial result.
    const next = Uint8Array.from(await candidate.save({ useObjectStreams: false, addDefaultPage: false }))
    signal?.throwIfAborted()
    this.recordHistory()
    this.document = candidate; this.currentBytes = next
    this.dirty = this.externallyDirty || !sameBytes(next, this.savedBytes)
  }

  private trimHistory(stack: HistoryEntry[]): void {
    while (stack.length > MAX_HISTORY_ENTRIES) stack.shift()
    let total = stack.reduce((sum, { bytes }) => sum + bytes.byteLength, 0)
    while (stack.length > 1 && total > MAX_HISTORY_BYTES) total -= stack.shift()!.bytes.byteLength
  }

  private recordHistory(annotationsOnly = false) {
    this.undoStack.push({ bytes: this.currentBytes, annotationsOnly })
    this.trimHistory(this.undoStack)
    this.redoStack = []
  }

  private async commit(annotationsOnly = false): Promise<void> {
    // Internal byte snapshots are replaced as a unit; bytes exposed to other
    // callers are copied by the getter.
    const previous = this.currentBytes
    const next = await this.document.save({ useObjectStreams: false, addDefaultPage: false })
    if (!sameBytes(previous, next)) this.recordHistory(annotationsOnly)
    this.currentBytes = next
    this.dirty = this.externallyDirty || !sameBytes(this.currentBytes, this.savedBytes)
  }

  private async restoreHistory(bytes: Uint8Array<ArrayBufferLike>): Promise<void> {
    this.document = await PDFDocument.load(bytes, { updateMetadata: false })
    this.currentBytes = bytes
    this.dirty = this.externallyDirty || !sameBytes(this.currentBytes, this.savedBytes)
  }

  private async stepHistory(from: HistoryEntry[], to: HistoryEntry[]) {
    const entry = from.at(-1)
    if (!entry) return
    const bytes = this.currentBytes
    await this.restoreHistory(entry.bytes)
    from.pop()
    to.push({ bytes, annotationsOnly: entry.annotationsOnly })
    this.trimHistory(to)
    return { annotationsOnly: entry.annotationsOnly }
  }

  undo() { return this.stepHistory(this.undoStack, this.redoStack) }
  redo() { return this.stepHistory(this.redoStack, this.undoStack) }

  hasLegacyAnnotationRichText(): boolean {
    return this.annotationEntries().some(({dict}) => legacyAnnotationText(this.document, dict))
  }

  documentInfo() { return { ...documentInfo(this.document), bytes: this.currentBytes.byteLength } }

  async updateDocumentInfo(changes: Record<string,string>, fonts?: FontChanges) {
    const previous = this.currentBytes
    try {
      await updateDocumentInfo(this.document, changes, fonts)
      await this.commit()
      if (changes.ModDate) this.customModified = this.currentBytes
    } catch (error) {
      await this.restoreHistory(previous)
      throw error
    }
  }

  async prepareSave(editor?: string): Promise<PreparedPdfSave> {
    const repair = this.hasLegacyAnnotationRichText()
    if (!repair && !(editor && this.dirty)) return { data: this.bytes }
    const repairedDocument = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
    if (repair) this.repairLegacyAnnotationText(repairedDocument)
    if (editor) recordSave(repairedDocument, editor, this.savedRevision, this.currentBytes === this.customModified)
    return { data: await repairedDocument.save({ useObjectStreams: false, addDefaultPage: false }), repairedDocument }
  }

  markSaved(path: string | undefined, prepared?: PreparedPdfSave): void {
    if (prepared?.repairedDocument) {
      this.document = prepared.repairedDocument
      this.savedRevision = revision(this.document)
      this.currentBytes = Uint8Array.from(prepared.data)
    }
    if (path) {
      this.filePath = path
      this.fileName = path.split(/[\\/]/).pop() || this.fileName
    }
    this.savedBytes = this.currentBytes
    this.customModified = undefined
    this.externallyDirty = false
    this.dirty = false
  }

  /**
   * A document moved to another window has already been serialized. Keep its
   * unsaved indicator until the next explicit save without manufacturing an
   * artificial undo entry in the destination window.
   */
  markUnsaved(): void {
    this.externallyDirty = true
    this.dirty = true
  }

  async cropPage(pageIndex: number, rect: PdfRect): Promise<void> {
    const page = this.document.getPage(pageIndex)
    const [left, bottom, right, top] = displayRectToPdfBounds(rect, pageGeometry(page))
    page.setCropBox(left, bottom, Math.max(1, right - left), Math.max(1, top - bottom))
    await this.commit()
  }

  async deletePage(pageIndex: number): Promise<void> {
    if (this.pageCount <= 1) throw new Error('不能删除文档中的最后一页。')
    await this.deletePages([pageIndex])
  }

  async deletePages(pageIndices: number[]): Promise<void> {
    const pages = [...new Set(pageIndices)].sort((a, b) => b - a)
    if (!pages.length) throw new Error('请至少选择一个要删除的页面。')
    if (pages.some((page) => page < 0 || page >= this.pageCount)) throw new Error('选择的页码超出了文档范围。')
    if (pages.length >= this.pageCount) throw new Error('不能删除文档中的全部页面。')
    const bookmarks = this.bookmarks()
    const removed = new Set(pages)
    const remainingPageOrder = this.document.getPageIndices().filter((page) => !removed.has(page))
    pages.forEach((page) => this.document.removePage(page))
    if (bookmarks.length) {
      // Refresh pdf-lib's cached page wrappers before resolving the new outline
      // destinations; otherwise a removed page reference can be written back.
      this.document = await PDFDocument.load(await this.document.save({ useObjectStreams: false }), { updateMetadata: false })
      replacePdfBookmarks(this.document, remapPdfBookmarks(bookmarks, remainingPageOrder))
    }
    await this.commit()
    // pdf-lib caches page wrappers; reload after structural edits so later page indices
    // always refer to the actual remaining pages.
    this.document = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
  }

  /** Insert PDFs or raster image files at a single document position, preserving source order. */
  async importFiles(files: PdfImportFile[], insertionIndex = this.pageCount): Promise<void> {
    if (!files.length) throw new Error('请至少选择一个要导入的文件。')
    if (!Number.isInteger(insertionIndex) || insertionIndex < 0 || insertionIndex > this.pageCount) throw new Error('插入位置无效。')
    let nextIndex = insertionIndex
    for (const file of files) {
      if (file.format === 'pdf') {
        const source = await PDFDocument.load(file.data, { updateMetadata: false })
        const pages = await this.document.copyPages(source, source.getPageIndices())
        pages.forEach((page) => { this.document.insertPage(nextIndex, page); nextIndex += 1 })
      } else {
        const image = file.format === 'png' ? await this.document.embedPng(file.data) : await this.document.embedJpg(file.data)
        const page = this.document.insertPage(nextIndex, [image.width, image.height])
        page.drawImage(image, { x: 0, y: 0, width: image.width, height: image.height })
        nextIndex += 1
      }
    }
    await this.commit()
    this.document = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
  }

  private imageEntries(): AnnotationEntry[] {
    return this.annotationEntries().filter((entry) => decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckImage'))) === 'true')
  }

  private imageData(dict: PDFDict): Uint8Array {
    const object = dict.get(PDFName.of('PDFuckImageData'))
    const stream = object instanceof PDFRef ? this.document.context.lookup(object) : object
    if (!(stream instanceof PDFRawStream)) throw new Error('图片的可编辑数据已损坏。')
    return Uint8Array.from(stream.getContents())
  }

  private imageRecord(entry: AnnotationEntry): ImageObjectRecord {
    const dict = entry.dict
    const format = decodeObject(this.document, dict.get(PDFName.of('PDFuckImageFormat'))).toLowerCase() === 'jpg' ? 'jpg' : 'png'
    const rect: PdfRect = {
      x: numberValue(this.document, dict.get(PDFName.of('PDFuckImageX')), 0),
      y: numberValue(this.document, dict.get(PDFName.of('PDFuckImageY')), 0),
      width: numberValue(this.document, dict.get(PDFName.of('PDFuckImageWidth')), 1),
      height: numberValue(this.document, dict.get(PDFName.of('PDFuckImageHeight')), 1)
    }
    const id = decodeObject(this.document, dict.get(PDFName.of('NM'))) || `${entry.pageIndex}:${entry.ref?.toString() || entry.index}`
    const aspectRatio = numberValue(this.document, dict.get(PDFName.of('PDFuckImageAspectRatio')), rect.width / Math.max(1, rect.height))
    return {
      id, pdfAnnotationId: pdfAnnotationId(entry),
      pageIndex: entry.pageIndex,
      name: decodeObject(this.document, dict.get(PDFName.of('PDFuckImageName'))) || 'image',
      data: this.imageData(dict),
      format,
      rect,
      aspectRatio: Number.isFinite(aspectRatio) && aspectRatio > 0 ? aspectRatio : rect.width / Math.max(1, rect.height),
      lockAspectRatio: decodeObject(this.document, dict.get(PDFName.of('PDFuckImageLock'))) !== 'false',
      rotation: numberValue(this.document, dict.get(PDFName.of('PDFuckImageRotation')), 0)
    }
  }

  images(): ImageObjectRecord[] {
    return this.imageEntries().flatMap((entry) => {
      try { return [this.imageRecord(entry)] } catch { return [] }
    })
  }

  private findImage(id: string): AnnotationEntry {
    const entry = this.imageEntries().find((candidate) => {
      const current = decodeObject(this.document, candidate.dict.get(PDFName.of('NM'))) || `${candidate.pageIndex}:${candidate.ref?.toString() || candidate.index}`
      return current === id
    })
    if (!entry) throw new Error('找不到这张图片，它可能已经被删除。')
    return entry
  }

  private validImageRect(rect: PdfRect): void {
    if (!Number.isFinite(rect.x) || !Number.isFinite(rect.y) || !Number.isFinite(rect.width) || !Number.isFinite(rect.height) || rect.width <= 0 || rect.height <= 0) throw new Error('图片位置或尺寸无效。')
  }

  private async imageAppearance(page: PDFPage, data: Uint8Array, format: 'png' | 'jpg', rect: PdfRect, rotation: number): Promise<{ bounds: number[]; appearance: PDFRef }> {
    const image = format === 'png' ? await this.document.embedPng(data) : await this.document.embedJpg(data)
    const geometry = pageGeometry(page)
    const inverse = inverseMatrix(pageViewportMatrix(geometry))
    const screenAngle = ((rotation % 360) + 360) % 360 * Math.PI / 180
    const cosine = Math.cos(screenAngle), sine = Math.sin(screenAngle)
    const pdfXAxis = { x: inverse[0] * cosine + inverse[2] * sine, y: inverse[1] * cosine + inverse[3] * sine }
    const angle = Math.atan2(pdfXAxis.y, pdfXAxis.x)
    const a = Math.cos(angle) * rect.width, b = Math.sin(angle) * rect.width
    const c = -Math.sin(angle) * rect.height, d = Math.cos(angle) * rect.height
    const xs = [0, a, c, a + c], ys = [0, b, d, b + d]
    const localWidth = Math.max(...xs) - Math.min(...xs), localHeight = Math.max(...ys) - Math.min(...ys)
    const displayBounds = rotatedImageBounds(rect, rotation)
    const bounds = displayRectToPdfBounds(displayBounds, geometry)
    const appearance = this.document.context.flateStream(`q ${a} ${b} ${c} ${d} ${-Math.min(...xs)} ${-Math.min(...ys)} cm /Im0 Do Q`, {
      Type: 'XObject', Subtype: 'Form', FormType: 1, BBox: [0, 0, Math.max(1, localWidth), Math.max(1, localHeight)], Resources: { XObject: { Im0: image.ref } }
    })
    return { bounds, appearance: this.document.context.register(appearance) }
  }

  private async writeImageAnnotation(dict: PDFDict, page: PDFPage, data: Uint8Array, format: 'png' | 'jpg', name: string, rect: PdfRect, rotation: number, aspectRatio: number, lockAspectRatio: boolean): Promise<void> {
    const preview = await this.imageAppearance(page, data, format, rect, rotation)
    dict.set(PDFName.of('Type'), PDFName.of('Annot'))
    dict.set(PDFName.of('Subtype'), PDFName.of('Stamp'))
    dict.set(PDFName.of('Rect'), this.document.context.obj(preview.bounds))
    dict.set(PDFName.of('Contents'), pdfString(name))
    dict.set(PDFName.of('T'), pdfString('PDFuck'))
    dict.set(PDFName.of('M'), PDFString.fromDate(new Date()))
    dict.set(PDFName.of('F'), PDFNumber.of(4))
    dict.set(PDFName.of('AP'), this.document.context.obj({ N: preview.appearance }))
    dict.set(PDFName.of('PDFuckImage'), PDFName.of('true'))
    dict.set(PDFName.of('PDFuckImageFormat'), PDFName.of(format))
    dict.set(PDFName.of('PDFuckImageName'), pdfString(name))
    dict.set(PDFName.of('PDFuckImageX'), PDFNumber.of(rect.x))
    dict.set(PDFName.of('PDFuckImageY'), PDFNumber.of(rect.y))
    dict.set(PDFName.of('PDFuckImageWidth'), PDFNumber.of(rect.width))
    dict.set(PDFName.of('PDFuckImageHeight'), PDFNumber.of(rect.height))
    dict.set(PDFName.of('PDFuckImageRotation'), PDFNumber.of(rotation))
    dict.set(PDFName.of('PDFuckImageAspectRatio'), PDFNumber.of(aspectRatio))
    dict.set(PDFName.of('PDFuckImageLock'), PDFName.of(lockAspectRatio ? 'true' : 'false'))
  }

  /** Add a portable Stamp annotation with source bytes and geometry metadata. */
  async addImage(pageIndex: number, data: Uint8Array, format: 'png' | 'jpg', rect: PdfRect, rotation = 0, name = 'image', aspectRatio = rect.width / Math.max(1, rect.height), lockAspectRatio = true): Promise<string> {
    if (!data.length) throw new Error('导入的图片没有可用内容。')
    if (pageIndex < 0 || pageIndex >= this.pageCount) throw new Error('要添加图片的页面不存在。')
    this.validImageRect(rect)
    const page = this.document.getPage(pageIndex)
    const dictionary = this.document.context.obj({})
    const id = `pdfuck-image-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    dictionary.set(PDFName.of('NM'), pdfString(id))
    dictionary.set(PDFName.of('PDFuckImageData'), this.document.context.register(this.document.context.stream(Uint8Array.from(data), { Type: 'EmbeddedFile' })))
    await this.writeImageAnnotation(dictionary, page, data, format, name, rect, rotation, aspectRatio, lockAspectRatio)
    page.node.addAnnot(this.document.context.register(dictionary))
    await this.commit()
    this.document = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
    return id
  }

  async updateImage(id: string, rect: PdfRect, rotation: number, aspectRatio: number, lockAspectRatio: boolean, pageIndex?: number): Promise<void> {
    this.validImageRect(rect)
    const entry = this.findImage(id), record = this.imageRecord(entry)
    const targetIndex = pageIndex ?? entry.pageIndex
    if (!Number.isInteger(targetIndex) || targetIndex < 0 || targetIndex >= this.pageCount) throw new Error('ui.targetPageUnavailable')
    const target = this.document.getPage(targetIndex)
    await this.writeImageAnnotation(entry.dict, target, record.data, record.format, record.name, rect, rotation, aspectRatio, lockAspectRatio)
    if (targetIndex !== entry.pageIndex) {
      const reference = entry.page.node.Annots()!.get(entry.index)
      entry.page.node.Annots()!.remove(entry.index)
      target.node.addAnnot(reference as PDFRef)
      entry.dict.set(PDFName.of('P'), target.ref)
    }
    await this.commit()
    this.document = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
  }

  async deleteImage(id: string): Promise<void> {
    const entry = this.findImage(id)
    entry.page.node.Annots()?.remove(entry.index)
    await this.commit()
    this.document = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
  }

  /** Rebuild the page tree in the caller's explicit order. */
  async reorderPages(pageIndices: number[]): Promise<void> {
    if (pageIndices.length !== this.pageCount) throw new Error('页面排序无效。')
    await this.arrangePages(pageIndices)
  }

  /** Keep and arrange the supplied original page indices in a single undoable edit. */
  async arrangePages(pageIndices: number[], rotations: Record<number, number> = {}, blanks: BlankPages = {}): Promise<void> {
    const originalCount = this.pageCount
    const rotationEntries = Object.entries(rotations).map(([page, rotation]) => [Number(page), rotation] as const)
    if (!validPageArrangement(pageIndices, originalCount, blanks)) throw new Error('页面排序无效。')
    if (rotationEntries.some(([page, rotation]) => !validPageArrangement([page], originalCount, blanks) || !Number.isFinite(rotation) || rotation % 90 !== 0)) throw new Error('页面旋转设置无效。')
    const rotationFor = (page: number) => ((rotations[page] || 0) % 360 + 360) % 360
    const hasRotations = pageIndices.some((page) => rotationFor(page) !== 0)
    if (!hasRotations && pageIndices.length === this.pageCount && pageIndices.every((page, index) => page === index)) return
    const bookmarks = this.bookmarks()
    const reordered = await PDFDocument.create()
    const pages = await reordered.copyPages(this.document, pageIndices.filter(page => page < originalCount))
    let copied = 0
    for (const id of pageIndices) {
      const page = id < originalCount ? reordered.addPage(pages[copied++]) : reordered.addPage([blanks[id].width, blanks[id].height])
      const rotation = rotationFor(id)
      if (rotation) page.setRotation(degrees((page.getRotation().angle + rotation) % 360))
    }
    if (bookmarks.length) replacePdfBookmarks(reordered, remapPdfBookmarks(bookmarks, pageIndices))
    this.document = reordered
    await this.commit()
    this.document = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
  }

  private async standardFont(style: TextStyle): Promise<PDFFont> {
    const category = fontCategory(style.font)
    let font = StandardFonts.Helvetica
    if (category === 'serif') font = StandardFonts.TimesRoman
    if (category === 'mono') font = StandardFonts.Courier
    if (category === 'sans' && style.bold && style.italic) font = StandardFonts.HelveticaBoldOblique
    else if (category === 'sans' && style.bold) font = StandardFonts.HelveticaBold
    else if (category === 'sans' && style.italic) font = StandardFonts.HelveticaOblique
    else if (category === 'serif' && style.bold && style.italic) font = StandardFonts.TimesRomanBoldItalic
    else if (category === 'serif' && style.bold) font = StandardFonts.TimesRomanBold
    else if (category === 'serif' && style.italic) font = StandardFonts.TimesRomanItalic
    else if (category === 'mono' && style.bold && style.italic) font = StandardFonts.CourierBoldOblique
    else if (category === 'mono' && style.bold) font = StandardFonts.CourierBold
    else if (category === 'mono' && style.italic) font = StandardFonts.CourierOblique
    return this.document.embedFont(font)
  }

  private async textAppearance(rect: PdfRect, text: string, style: TextStyle, rasterPng?: Uint8Array, mask?: { rects: PdfRect[]; color: string }): Promise<PDFRef> {
    const width = Math.max(1, rect.width), height = Math.max(1, rect.height)
    const [red, green, blue] = hexColor(style.color)
    let contents = ''
    let resources = this.document.context.obj({})
    if (mask?.rects.length) {
      const [maskRed, maskGreen, maskBlue] = hexColor(mask.color)
      const rectangles = mask.rects.flatMap((source) => {
        const left = Math.max(0, source.x - rect.x - .35)
        const right = Math.min(width, source.x + source.width - rect.x + .35)
        const top = Math.max(0, source.y - rect.y - .5)
        const bottom = Math.min(height, source.y + source.height - rect.y + .5)
        if (right <= left || bottom <= top) return []
        return [`${left} ${height - bottom} ${right - left} ${bottom - top} re f`]
      })
      if (rectangles.length) contents = `q ${maskRed} ${maskGreen} ${maskBlue} rg ${rectangles.join('\n')} Q\n`
    }
    if (rasterPng) {
      const image = await this.document.embedPng(rasterPng)
      resources = this.document.context.obj({ XObject: { Im0: image.ref } })
      contents += `q ${width} 0 0 ${height} 0 0 cm /Im0 Do Q`
    } else {
      const font = await this.standardFont(style)
      resources = this.document.context.obj({ Font: { F0: font.ref } })
      const letterSpacing = style.letterSpacing || 0, horizontalScale = style.horizontalScale || 100
      const paragraphBefore = Math.max(0, style.paragraphBefore || 0), paragraphAfter = Math.max(0, style.paragraphAfter || 0)
      const measuredWidth = (value: string) => (font.widthOfTextAtSize(value, style.size) + Math.max(0, Array.from(value).length - 1) * letterSpacing) * horizontalScale / 100
      const lines: Array<{ value: string; top: number }> = []
      let top = 0
      for (const paragraph of text.replace(/\r/g, '').split('\n')) {
        top += paragraphBefore
        const words = paragraph.split(/(\s+)/)
        let line = ''
        const paragraphLines: string[] = []
        for (const word of words) {
          const candidate = line + word
          if (line && measuredWidth(candidate) > width) { paragraphLines.push(line.trimEnd()); line = word.trimStart() }
          else line = candidate
        }
        paragraphLines.push(line)
        for (const value of paragraphLines) { lines.push({ value, top }); top += style.size * (style.lineHeight || 1.25) }
        top += paragraphAfter
      }
      const operators = lines.filter((line) => line.top + style.size <= height).map(({ value, top: lineTop }) => {
        const lineWidth = measuredWidth(value)
        const offset = style.align === 'center' ? (width - lineWidth) / 2 : style.align === 'right' ? width - lineWidth : 0
        const y = Math.max(0, height - style.size - lineTop)
        return `BT /F0 ${style.size} Tf ${red} ${green} ${blue} rg ${letterSpacing} Tc ${horizontalScale} Tz 1 0 0 1 ${Math.max(0, offset)} ${y} Tm ${font.encodeText(value)} Tj ET`
      })
      contents += `q ${operators.join('\n')} Q`
    }
    const stream = this.document.context.flateStream(contents, { Type: 'XObject', Subtype: 'Form', FormType: 1, BBox: [0, 0, width, height], Resources: resources })
    return this.document.context.register(stream)
  }

  async addText(pageIndex: number, rect: PdfRect, text: string, style: TextStyle, rasterPng?: Uint8Array, replacement?: { sourceKey: string; sourceRects: PdfRect[]; backgroundColor: string }): Promise<string> {
    const page = this.document.getPage(pageIndex)
    const id = `pdfuck-text-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const appearance = await this.textAppearance(rect, text, style, rasterPng, replacement ? { rects: replacement.sourceRects, color: replacement.backgroundColor } : undefined)
    const [red, green, blue] = hexColor(style.color)
    const dictionary = this.document.context.obj({})
    dictionary.set(PDFName.of('Type'), PDFName.of('Annot'))
    dictionary.set(PDFName.of('Subtype'), PDFName.of('FreeText'))
    dictionary.set(PDFName.of('Rect'), this.document.context.obj(displayRectToPdfBounds(rect, pageGeometry(page))))
    dictionary.set(PDFName.of('Contents'), pdfString(text))
    dictionary.set(PDFName.of('NM'), pdfString(id))
    dictionary.set(PDFName.of('T'), pdfString('PDFuck'))
    dictionary.set(PDFName.of('M'), PDFString.fromDate(new Date()))
    dictionary.set(PDFName.of('F'), PDFNumber.of(4))
    dictionary.set(PDFName.of('Border'), this.document.context.obj([0, 0, 0]))
    dictionary.set(PDFName.of('AP'), this.document.context.obj({ N: appearance }))
    dictionary.set(PDFName.of('DA'), PDFString.of(`/Helv ${style.size} Tf ${red} ${green} ${blue} rg`))
    dictionary.set(PDFName.of('Q'), PDFNumber.of(style.align === 'center' ? 1 : style.align === 'right' ? 2 : 0))
    dictionary.set(PDFName.of('PDFuckText'), PDFName.of('true'))
    dictionary.set(PDFName.of('PDFuckFont'), pdfString(normalizeFontFamily(style.font)))
    dictionary.set(PDFName.of('PDFuckSize'), PDFNumber.of(style.size))
    dictionary.set(PDFName.of('PDFuckColor'), PDFString.of(style.color))
    dictionary.set(PDFName.of('PDFuckBold'), PDFName.of(style.bold ? 'true' : 'false'))
    dictionary.set(PDFName.of('PDFuckItalic'), PDFName.of(style.italic ? 'true' : 'false'))
    dictionary.set(PDFName.of('PDFuckAlign'), PDFName.of(style.align))
    dictionary.set(PDFName.of('PDFuckLineHeight'), PDFNumber.of(style.lineHeight || 1.25))
    dictionary.set(PDFName.of('PDFuckParagraphBefore'), PDFNumber.of(style.paragraphBefore || 0))
    dictionary.set(PDFName.of('PDFuckParagraphAfter'), PDFNumber.of(style.paragraphAfter || 0))
    dictionary.set(PDFName.of('PDFuckLetterSpacing'), PDFNumber.of(style.letterSpacing || 0))
    dictionary.set(PDFName.of('PDFuckHorizontalScale'), PDFNumber.of(style.horizontalScale || 100))
    if (rasterPng) dictionary.set(PDFName.of('PDFuckTextRasterData'), this.document.context.register(this.document.context.stream(Uint8Array.from(rasterPng), { Type: 'EmbeddedFile' })))
    if (replacement) {
      dictionary.set(PDFName.of('PDFuckPageTextSource'), pdfString(replacement.sourceKey))
      dictionary.set(PDFName.of('PDFuckPageTextRects'), pdfString(encodePageTextRects(replacement.sourceRects)))
      dictionary.set(PDFName.of('PDFuckPageTextBackground'), PDFString.of(replacement.backgroundColor))
    }
    page.node.addAnnot(this.document.context.register(dictionary))
    await this.commit()
    return id
  }

  private pageNumberEntries(): AnnotationEntry[] {
    return this.annotationEntries().filter((entry) => decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckPageNumber'))) === 'true')
  }

  pageNumbers(): PageNumberRecord[] {
    return this.pageNumberEntries().map((entry) => {
      const dict = entry.dict
      const horizontal = decodeObject(this.document, dict.get(PDFName.of('PDFuckPageNumberHorizontal')))
      const vertical = decodeObject(this.document, dict.get(PDFName.of('PDFuckPageNumberVertical')))
      const settings: PageNumberSettings = {
        template: decodeObject(this.document, dict.get(PDFName.of('PDFuckPageNumberTemplate'))) || DEFAULT_PAGE_NUMBER_SETTINGS.template,
        font: normalizeFontFamily(decodeObject(this.document, dict.get(PDFName.of('PDFuckFont'))) || DEFAULT_PAGE_NUMBER_SETTINGS.font),
        size: numberValue(this.document, dict.get(PDFName.of('PDFuckSize')), DEFAULT_PAGE_NUMBER_SETTINGS.size),
        color: decodeObject(this.document, dict.get(PDFName.of('PDFuckColor'))) || DEFAULT_PAGE_NUMBER_SETTINGS.color,
        bold: decodeObject(this.document, dict.get(PDFName.of('PDFuckBold'))) === 'true',
        italic: decodeObject(this.document, dict.get(PDFName.of('PDFuckItalic'))) === 'true',
        horizontal: horizontal === 'left' || horizontal === 'right' ? horizontal : 'center',
        vertical: vertical === 'top' ? 'top' : 'bottom',
        edgeOffsetPercent: numberValue(this.document, dict.get(PDFName.of('PDFuckPageNumberEdgeOffset')), DEFAULT_PAGE_NUMBER_SETTINGS.edgeOffsetPercent),
        sideMarginPercent: numberValue(this.document, dict.get(PDFName.of('PDFuckPageNumberSideMargin')), DEFAULT_PAGE_NUMBER_SETTINGS.sideMarginPercent)
      }
      return {
        id: decodeObject(this.document, dict.get(PDFName.of('NM'))) || `${entry.pageIndex}:${entry.index}`,
        pdfAnnotationId: pdfAnnotationId(entry),
        pageIndex: entry.pageIndex,
        text: decodeObject(this.document, dict.get(PDFName.of('Contents'))),
        rect: pdfBoundsToDisplayRect(numberArray(this.document, dict.get(PDFName.of('Rect'))), pageGeometry(entry.page)),
        settings
      }
    })
  }

  private removePageNumberEntries(): number {
    const entries = this.pageNumberEntries()
    const byPage = new Map<PDFPage, number[]>()
    entries.forEach((entry) => byPage.set(entry.page, [...(byPage.get(entry.page) || []), entry.index]))
    byPage.forEach((indexes, page) => indexes.sort((left, right) => right - left).forEach((index) => page.node.Annots()?.remove(index)))
    return entries.length
  }

  /** Replace the document's PDFuck page-number set as one undoable operation. */
  async addPageNumbers(settings: PageNumberSettings, rasterize?: (text: string, rect: PdfRect, style: TextStyle) => Promise<Uint8Array | undefined>): Promise<void> {
    const validationError = validatePageNumberTemplate(settings.template)
    if (validationError) throw new Error(validationError)
    if (!this.pageCount) throw new Error('文档没有可添加页码的页面。')
    const normalized: PageNumberSettings = {
      ...settings,
      size: Math.max(6, Math.min(72, settings.size)),
      edgeOffsetPercent: Math.max(0, Math.min(30, settings.edgeOffsetPercent)),
      sideMarginPercent: Math.max(0, Math.min(30, settings.sideMarginPercent))
    }
    const total = this.pageCount
    try {
      this.removePageNumberEntries()
      for (let pageIndex = 0; pageIndex < total; pageIndex += 1) {
        const page = this.document.getPage(pageIndex)
        const rect = pageNumberRect(this.getPageSize(pageIndex), normalized)
        const text = formatPageNumber(normalized.template, pageIndex + 1, total)
        const style: TextStyle = { font: normalized.font, size: normalized.size, color: normalized.color, bold: normalized.bold, italic: normalized.italic, align: normalized.horizontal, lineHeight: 1.25 }
        const rasterPng = rasterize ? await rasterize(text, rect, style) : undefined
        const appearance = await this.textAppearance(rect, text, style, rasterPng)
        const [red, green, blue] = hexColor(style.color)
        const dictionary = this.document.context.obj({})
        const id = `pdfuck-page-number-${Date.now()}-${pageIndex}-${Math.random().toString(36).slice(2, 7)}`
        dictionary.set(PDFName.of('Type'), PDFName.of('Annot'))
        dictionary.set(PDFName.of('Subtype'), PDFName.of('FreeText'))
        dictionary.set(PDFName.of('Rect'), this.document.context.obj(displayRectToPdfBounds(rect, pageGeometry(page))))
        dictionary.set(PDFName.of('Contents'), pdfString(text))
        dictionary.set(PDFName.of('NM'), pdfString(id))
        dictionary.set(PDFName.of('T'), pdfString('PDFuck'))
        dictionary.set(PDFName.of('Subj'), pdfString('PDFuck Page Number'))
        dictionary.set(PDFName.of('M'), PDFString.fromDate(new Date()))
        dictionary.set(PDFName.of('F'), PDFNumber.of(4))
        dictionary.set(PDFName.of('Border'), this.document.context.obj([0, 0, 0]))
        dictionary.set(PDFName.of('AP'), this.document.context.obj({ N: appearance }))
        dictionary.set(PDFName.of('DA'), PDFString.of(`/Helv ${style.size} Tf ${red} ${green} ${blue} rg`))
        dictionary.set(PDFName.of('Q'), PDFNumber.of(style.align === 'center' ? 1 : style.align === 'right' ? 2 : 0))
        dictionary.set(PDFName.of('PDFuckPageNumber'), PDFName.of('true'))
        dictionary.set(PDFName.of('PDFuckPageNumberTemplate'), pdfString(normalized.template))
        dictionary.set(PDFName.of('PDFuckPageNumberHorizontal'), PDFName.of(normalized.horizontal))
        dictionary.set(PDFName.of('PDFuckPageNumberVertical'), PDFName.of(normalized.vertical))
        dictionary.set(PDFName.of('PDFuckPageNumberEdgeOffset'), PDFNumber.of(normalized.edgeOffsetPercent))
        dictionary.set(PDFName.of('PDFuckPageNumberSideMargin'), PDFNumber.of(normalized.sideMarginPercent))
        dictionary.set(PDFName.of('PDFuckFont'), pdfString(normalizeFontFamily(style.font)))
        dictionary.set(PDFName.of('PDFuckSize'), PDFNumber.of(style.size))
        dictionary.set(PDFName.of('PDFuckColor'), PDFString.of(style.color))
        dictionary.set(PDFName.of('PDFuckBold'), PDFName.of(style.bold ? 'true' : 'false'))
        dictionary.set(PDFName.of('PDFuckItalic'), PDFName.of(style.italic ? 'true' : 'false'))
        page.node.addAnnot(this.document.context.register(dictionary))
      }
      await this.commit()
    } catch (error) {
      this.document = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
      throw error
    }
  }

  async deletePageNumbers(): Promise<number> {
    const removed = this.removePageNumberEntries()
    if (removed) await this.commit()
    return removed
  }

  private watermarkEntries(): AnnotationEntry[] {
    return this.annotationEntries().filter((entry) => decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckWatermark'))) === 'true')
  }

  watermarks(): WatermarkRecord[] {
    const entries = this.watermarkEntries()
    const pages = entries.map((entry) => entry.pageIndex).sort((a, b) => a - b)
    return entries.map((entry) => {
      const dict = entry.dict
      return {
        id: decodeObject(this.document, dict.get(PDFName.of('NM'))) || `${entry.pageIndex}:${entry.index}`,
        pdfAnnotationId: pdfAnnotationId(entry),
        pageIndex: entry.pageIndex,
        settings: {
          pages,
          text: decodeObject(this.document, dict.get(PDFName.of('Contents'))) || DEFAULT_WATERMARK_SETTINGS.text,
          font: normalizeFontFamily(decodeObject(this.document, dict.get(PDFName.of('PDFuckFont'))) || DEFAULT_WATERMARK_SETTINGS.font),
          size: numberValue(this.document, dict.get(PDFName.of('PDFuckSize')), DEFAULT_WATERMARK_SETTINGS.size),
          rotation: numberValue(this.document, dict.get(PDFName.of('PDFuckWatermarkRotation')), DEFAULT_WATERMARK_SETTINGS.rotation),
          color: decodeObject(this.document, dict.get(PDFName.of('PDFuckColor'))) || DEFAULT_WATERMARK_SETTINGS.color,
          opacity: numberValue(this.document, dict.get(PDFName.of('PDFuckWatermarkOpacity')), DEFAULT_WATERMARK_SETTINGS.opacity),
          density: numberValue(this.document, dict.get(PDFName.of('PDFuckWatermarkDensity')), DEFAULT_WATERMARK_SETTINGS.density)
        }
      }
    })
  }

  private removeWatermarkEntries(): number {
    const entries = this.watermarkEntries()
    const byPage = new Map<PDFPage, number[]>()
    entries.forEach((entry) => byPage.set(entry.page, [...(byPage.get(entry.page) || []), entry.index]))
    byPage.forEach((indexes, page) => indexes.sort((left, right) => right - left).forEach((index) => page.node.Annots()?.remove(index)))
    return entries.length
  }

  /** Replace PDFuck's tagged watermark set as one undoable operation. */
  async addWatermarks(settings: WatermarkSettings, raster: { data: Uint8Array; width: number; height: number }): Promise<void> {
    const validationError = validateWatermarkSettings(settings, this.pageCount)
    if (validationError) throw new Error(validationError)
    const normalized = normalizeWatermarkSettings(settings, this.pageCount)
    try {
      this.removeWatermarkEntries()
      const image = await this.document.embedPng(raster.data)
      for (const pageIndex of normalized.pages) {
        const page = this.document.getPage(pageIndex)
        const size = this.getPageSize(pageIndex)
        const placements = watermarkTiles(size, normalized).map((tile) => {
          const centerX = tile.x + tile.width / 2, centerY = tile.y + tile.height / 2
          return `q ${raster.width} 0 0 ${raster.height} ${centerX - raster.width / 2} ${size.height - centerY - raster.height / 2} cm /Im0 Do Q`
        })
        const appearance = this.document.context.register(this.document.context.flateStream(placements.join('\n'), {
          Type: 'XObject', Subtype: 'Form', FormType: 1, BBox: [0, 0, size.width, size.height],
          Resources: { XObject: { Im0: image.ref } }
        }))
        const dictionary = this.document.context.obj({})
        const id = `pdfuck-watermark-${Date.now()}-${pageIndex}-${Math.random().toString(36).slice(2, 7)}`
        dictionary.set(PDFName.of('Type'), PDFName.of('Annot'))
        dictionary.set(PDFName.of('Subtype'), PDFName.of('FreeText'))
        dictionary.set(PDFName.of('Rect'), this.document.context.obj(displayRectToPdfBounds({ x: 0, y: 0, ...size }, pageGeometry(page))))
        dictionary.set(PDFName.of('Contents'), pdfString(normalized.text))
        dictionary.set(PDFName.of('NM'), pdfString(id))
        dictionary.set(PDFName.of('T'), pdfString('PDFuck'))
        dictionary.set(PDFName.of('Subj'), pdfString('PDFuck Watermark'))
        dictionary.set(PDFName.of('M'), PDFString.fromDate(new Date()))
        dictionary.set(PDFName.of('F'), PDFNumber.of(4))
        dictionary.set(PDFName.of('Border'), this.document.context.obj([0, 0, 0]))
        dictionary.set(PDFName.of('AP'), this.document.context.obj({ N: appearance }))
        dictionary.set(PDFName.of('PDFuckWatermark'), PDFName.of('true'))
        dictionary.set(PDFName.of('PDFuckWatermarkRotation'), PDFNumber.of(normalized.rotation))
        dictionary.set(PDFName.of('PDFuckWatermarkOpacity'), PDFNumber.of(normalized.opacity))
        dictionary.set(PDFName.of('PDFuckWatermarkDensity'), PDFNumber.of(normalized.density))
        dictionary.set(PDFName.of('PDFuckFont'), pdfString(normalizeFontFamily(normalized.font)))
        dictionary.set(PDFName.of('PDFuckSize'), PDFNumber.of(normalized.size))
        dictionary.set(PDFName.of('PDFuckColor'), PDFString.of(normalizeHexColor(normalized.color, DEFAULT_WATERMARK_SETTINGS.color)))
        page.node.addAnnot(this.document.context.register(dictionary))
      }
      await this.commit()
    } catch (error) {
      this.document = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
      throw error
    }
  }

  async deleteWatermarks(): Promise<number> {
    const removed = this.removeWatermarkEntries()
    if (removed) await this.commit()
    return removed
  }

  async editPageText(pageIndex: number, region: EditableTextRegion, text: string, style = region.style, preserve = true, render?: (request: PageTextRenderRequest) => Promise<PageTextRenderResult>, targetRect?: PdfRect): Promise<void> {
    if (!Number.isInteger(pageIndex) || pageIndex < 0 || pageIndex >= this.pageCount) throw new Error('ui.nativeTextStale')
    try {
      // The viewer reads saved bytes. Reload the same snapshot so subsequent
      // edits see raw streams rather than pdf-lib's in-memory operator streams.
      this.document = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
      const page = this.document.getPage(pageIndex)
      const result = await writePageText(this.document, page, pageViewportMatrix(pageGeometry(page)), region, text, style, preserve, render, targetRect)
      if (result.changed) await this.commit()
    } catch (error) {
      this.document = await PDFDocument.load(this.currentBytes, { updateMetadata: false })
      throw error
    }
  }

  editedPageTextBlocks(): TextObjectRecord[] {
    return this.document.getPages().flatMap((page, pageIndex) => pageTextBlocks(page, pageGeometry(page)).map(({ record }) => ({ ...record, pageIndex })))
  }

  async replacePageText(pageIndex: number, rects: PdfRect[], text: string, style: TextStyle, rasterPng?: Uint8Array, replacementRect?: PdfRect, backgroundColor = '#ffffff'): Promise<string> {
    if (!rects.length) throw new Error('找不到要编辑的页面文字区域。')
    if (pageIndex < 0 || pageIndex >= this.pageCount) throw new Error('要编辑的页面不存在。')
    const sourceKey = pageTextSourceKey(pageIndex, rects)
    const previous = this.pageTextEditQueues.get(sourceKey) || Promise.resolve()
    const operation = previous.catch(() => undefined).then(async () => {
      const page = this.document.getPage(pageIndex)
      const rect = replacementRect || rectUnion(rects)
      const matches = this.annotationEntries().filter((entry) => entry.pageIndex === pageIndex && decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckPageTextSource'))) === sourceKey)
      if (!matches.length) return this.addText(pageIndex, rect, text, style, rasterPng, { sourceKey, sourceRects: rects, backgroundColor })

      const retained = matches[0]
      matches.slice(1).sort((left, right) => right.index - left.index).forEach((entry) => entry.page.node.Annots()?.remove(entry.index))
      const appearance = await this.textAppearance(rect, text, style, rasterPng, { rects, color: backgroundColor })
      const [red, green, blue] = hexColor(style.color)
      retained.dict.set(PDFName.of('Rect'), this.document.context.obj(displayRectToPdfBounds(rect, pageGeometry(page))))
      retained.dict.set(PDFName.of('Contents'), pdfString(text))
      retained.dict.set(PDFName.of('M'), PDFString.fromDate(new Date()))
      retained.dict.set(PDFName.of('AP'), this.document.context.obj({ N: appearance }))
      retained.dict.set(PDFName.of('DA'), PDFString.of(`/Helv ${style.size} Tf ${red} ${green} ${blue} rg`))
      retained.dict.set(PDFName.of('Q'), PDFNumber.of(style.align === 'center' ? 1 : style.align === 'right' ? 2 : 0))
      retained.dict.set(PDFName.of('PDFuckFont'), pdfString(normalizeFontFamily(style.font)))
      retained.dict.set(PDFName.of('PDFuckSize'), PDFNumber.of(style.size))
      retained.dict.set(PDFName.of('PDFuckColor'), PDFString.of(style.color))
      retained.dict.set(PDFName.of('PDFuckBold'), PDFName.of(style.bold ? 'true' : 'false'))
      retained.dict.set(PDFName.of('PDFuckItalic'), PDFName.of(style.italic ? 'true' : 'false'))
      retained.dict.set(PDFName.of('PDFuckAlign'), PDFName.of(style.align))
      retained.dict.set(PDFName.of('PDFuckLineHeight'), PDFNumber.of(style.lineHeight || 1.25))
      retained.dict.set(PDFName.of('PDFuckParagraphBefore'), PDFNumber.of(style.paragraphBefore || 0))
      retained.dict.set(PDFName.of('PDFuckParagraphAfter'), PDFNumber.of(style.paragraphAfter || 0))
      retained.dict.set(PDFName.of('PDFuckLetterSpacing'), PDFNumber.of(style.letterSpacing || 0))
      retained.dict.set(PDFName.of('PDFuckHorizontalScale'), PDFNumber.of(style.horizontalScale || 100))
      if (rasterPng) retained.dict.set(PDFName.of('PDFuckTextRasterData'), this.document.context.register(this.document.context.stream(Uint8Array.from(rasterPng), { Type: 'EmbeddedFile' })))
      else retained.dict.delete(PDFName.of('PDFuckTextRasterData'))
      retained.dict.set(PDFName.of('PDFuckPageTextRects'), pdfString(encodePageTextRects(rects)))
      retained.dict.set(PDFName.of('PDFuckPageTextBackground'), PDFString.of(backgroundColor))
      await this.commit()
      return decodeObject(this.document, retained.dict.get(PDFName.of('NM')))
    })
    const settled = operation.then(() => undefined, () => undefined)
    this.pageTextEditQueues.set(sourceKey, settled)
    try { return await operation } finally { if (this.pageTextEditQueues.get(sourceKey) === settled) this.pageTextEditQueues.delete(sourceKey) }
  }

  private annotationEntries(document = this.document): AnnotationEntry[] {
    const entries: AnnotationEntry[] = []
    document.getPages().forEach((page, pageIndex) => {
      const annots = page.node.Annots()
      annots?.asArray().forEach((object, index) => {
        const resolved = object instanceof PDFRef ? document.context.lookup(object) : object
        if (resolved instanceof PDFDict) entries.push({ dict: resolved, ref: object instanceof PDFRef ? object : undefined, index, page, pageIndex })
      })
    })
    return entries
  }

  private repairLegacyAnnotationText(document: PDFDocument): void {
    for (const {dict} of this.annotationEntries(document)) {
      if (!legacyAnnotationText(document, dict)) continue
      const content = decodeObject(document, dict.get(PDFName.Contents))
      writeAnnotationRichContents(dict, content, readMarks(content, decodeObject(document, dict.get(ANNOTATION_MARKS))))
    }
  }

  annotations(): AnnotationRecord[] {
    return this.annotationEntries().flatMap((entry) => {
      const kind = kindFor(entry.dict, this.document)
      if (!kind) return []
      const id = decodeObject(this.document, entry.dict.get(PDFName.of('NM'))) || `${entry.pageIndex}:${entry.ref?.toString() || entry.index}`
      const groupId = decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckGroup'))) || undefined
      const quads = numberArray(this.document, entry.dict.get(PDFName.of('QuadPoints')))
      const rect = numberArray(this.document, entry.dict.get(PDFName.of('Rect')))
      const geometry = pageGeometry(entry.page)
      const storedColor = decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckColor')))
      const color = normalizeHexColor(storedColor, rgbArrayToHex(numberArray(this.document, entry.dict.get(PDFName.of('C'))), DEFAULT_ANNOTATION_COLOR[kind]))
      const reason = decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckReason'))) || undefined
      const replyStatus = decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckReplyStatus'))) as AnnotationReplyStatus
      const replyContent = decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckReply')))
      const replyMarks = readMarks(replyContent, decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckReplyMarks'))))
      const reply = ['handled', 'thinking', 'declined', 'custom'].includes(replyStatus) && replyContent ? { status: replyStatus, content: replyContent, ...(decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckReplyAI'))) === 'true' ? { aiGenerated: true } : {}), ...(replyMarks.length ? { marks: replyMarks } : {}) } : undefined
      return [{
        id, pdfAnnotationId: pdfAnnotationId(entry), groupId, pageIndex: entry.pageIndex, kind,
        ...(kind === 'insert' ? { insertionAligned: decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckInsertionAligned'))) === 'true' || !id.startsWith('pdfuck-') || !storedColor } : {}),
        ...((decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckAI'))) === 'true' || decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckReplyAI'))) === 'true' || kind === 'ai_polish') ? { aiGenerated: true } : {}),
        author: decodeObject(this.document, entry.dict.get(PDFName.of('T'))) || 'PDFuck',
        content: decodeObject(this.document, entry.dict.get(PDFName.of('Contents'))),
        marks: readMarks(decodeObject(this.document, entry.dict.get(PDFName.of('Contents'))), decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckMarks')))),
        ...(reason ? { reason } : {}),
        color,
        reply,
        rects: quads.length ? pdfQuadsToDisplayRects(quads, geometry) : [pdfBoundsToDisplayRect(rect, geometry)],
        createdAt: decodeObject(this.document, entry.dict.get(PDFName.of('CreationDate'))) || decodeObject(this.document, entry.dict.get(PDFName.of('M')))
      }]
    })
  }

  textObjects(): TextObjectRecord[] {
    return this.annotationEntries().flatMap((entry) => {
      if (decodeObject(this.document, entry.dict.get(PDFName.of('Subtype'))) !== 'FreeText') return []
      if (decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckText'))) !== 'true') return []
      const id = decodeObject(this.document, entry.dict.get(PDFName.of('NM'))) || `${entry.pageIndex}:${entry.ref?.toString() || entry.index}`
      const font = decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckFont')))
      const align = decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckAlign')))
      const sourceRects = decodePageTextRects(this.document, entry.dict.get(PDFName.of('PDFuckPageTextRects')))
      return [{
        id, pdfAnnotationId: pdfAnnotationId(entry),
        pageIndex: entry.pageIndex,
        rect: pdfBoundsToDisplayRect(numberArray(this.document, entry.dict.get(PDFName.of('Rect'))), pageGeometry(entry.page)),
        text: decodeObject(this.document, entry.dict.get(PDFName.of('Contents'))),
        appearanceData: embeddedBytes(this.document, entry.dict.get(PDFName.of('PDFuckTextRasterData'))),
        sourceRects: sourceRects.length ? sourceRects : undefined,
        backgroundColor: sourceRects.length ? decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckPageTextBackground'))) || '#ffffff' : undefined,
        fixedToSource: sourceRects.length ? true : undefined,
        style: {
          font: normalizeFontFamily(font),
          size: numberValue(this.document, entry.dict.get(PDFName.of('PDFuckSize')), 16),
          color: decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckColor'))) || '#182033',
          bold: decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckBold'))) === 'true',
          italic: decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckItalic'))) === 'true',
          align: align === 'center' || align === 'right' ? align : 'left',
          lineHeight: numberValue(this.document, entry.dict.get(PDFName.of('PDFuckLineHeight')), 1.25) as TextStyle['lineHeight'],
          paragraphBefore: numberValue(this.document, entry.dict.get(PDFName.of('PDFuckParagraphBefore')), 0),
          paragraphAfter: numberValue(this.document, entry.dict.get(PDFName.of('PDFuckParagraphAfter')), 0),
          letterSpacing: numberValue(this.document, entry.dict.get(PDFName.of('PDFuckLetterSpacing')), 0),
          horizontalScale: numberValue(this.document, entry.dict.get(PDFName.of('PDFuckHorizontalScale')), 100)
        }
      }]
    })
  }

  private findTextObject(id: string): AnnotationEntry {
    const entry = this.annotationEntries().find((candidate) => decodeObject(this.document, candidate.dict.get(PDFName.of('Subtype'))) === 'FreeText' && decodeObject(this.document, candidate.dict.get(PDFName.of('PDFuckText'))) === 'true' && decodeObject(this.document, candidate.dict.get(PDFName.of('NM'))) === id)
    if (!entry) throw new Error('找不到这段文字，它可能已经被删除。')
    return entry
  }

  async updateTextObject(id: string, text: string, style: TextStyle, rasterPng?: Uint8Array): Promise<void> {
    const { dict, page } = this.findTextObject(id)
    const rect = pdfBoundsToDisplayRect(numberArray(this.document, dict.get(PDFName.of('Rect'))), pageGeometry(page))
    const sourceRects = decodePageTextRects(this.document, dict.get(PDFName.of('PDFuckPageTextRects')))
    const backgroundColor = decodeObject(this.document, dict.get(PDFName.of('PDFuckPageTextBackground'))) || '#ffffff'
    const appearance = await this.textAppearance(rect, text, style, rasterPng, sourceRects.length ? { rects: sourceRects, color: backgroundColor } : undefined)
    const [red, green, blue] = hexColor(style.color)
    dict.set(PDFName.of('Contents'), pdfString(text))
    dict.set(PDFName.of('M'), PDFString.fromDate(new Date()))
    dict.set(PDFName.of('AP'), this.document.context.obj({ N: appearance }))
    dict.set(PDFName.of('DA'), PDFString.of(`/Helv ${style.size} Tf ${red} ${green} ${blue} rg`))
    dict.set(PDFName.of('Q'), PDFNumber.of(style.align === 'center' ? 1 : style.align === 'right' ? 2 : 0))
    dict.set(PDFName.of('PDFuckFont'), pdfString(normalizeFontFamily(style.font)))
    dict.set(PDFName.of('PDFuckSize'), PDFNumber.of(style.size))
    dict.set(PDFName.of('PDFuckColor'), PDFString.of(style.color))
    dict.set(PDFName.of('PDFuckBold'), PDFName.of(style.bold ? 'true' : 'false'))
    dict.set(PDFName.of('PDFuckItalic'), PDFName.of(style.italic ? 'true' : 'false'))
    dict.set(PDFName.of('PDFuckAlign'), PDFName.of(style.align))
    dict.set(PDFName.of('PDFuckLineHeight'), PDFNumber.of(style.lineHeight || 1.25))
    dict.set(PDFName.of('PDFuckParagraphBefore'), PDFNumber.of(style.paragraphBefore || 0))
    dict.set(PDFName.of('PDFuckParagraphAfter'), PDFNumber.of(style.paragraphAfter || 0))
    dict.set(PDFName.of('PDFuckLetterSpacing'), PDFNumber.of(style.letterSpacing || 0))
    dict.set(PDFName.of('PDFuckHorizontalScale'), PDFNumber.of(style.horizontalScale || 100))
    if (rasterPng) dict.set(PDFName.of('PDFuckTextRasterData'), this.document.context.register(this.document.context.stream(Uint8Array.from(rasterPng), { Type: 'EmbeddedFile' })))
    else dict.delete(PDFName.of('PDFuckTextRasterData'))
    await this.commit()
  }

  async moveTextObject(id: string, deltaX: number, deltaY: number): Promise<void> {
    const { dict, page } = this.findTextObject(id)
    if (decodePageTextRects(this.document, dict.get(PDFName.of('PDFuckPageTextRects'))).length) return
    const geometry = pageGeometry(page)
    const rect = pdfBoundsToDisplayRect(numberArray(this.document, dict.get(PDFName.of('Rect'))), geometry)
    dict.set(PDFName.of('Rect'), this.document.context.obj(displayRectToPdfBounds({ ...rect, x: rect.x + deltaX, y: rect.y + deltaY }, geometry)))
    dict.set(PDFName.of('M'), PDFString.fromDate(new Date()))
    await this.commit()
  }

  async resizeTextObject(id: string, rect: PdfRect, rasterPng?: Uint8Array): Promise<void> {
    const { dict, page } = this.findTextObject(id)
    if (decodePageTextRects(this.document, dict.get(PDFName.of('PDFuckPageTextRects'))).length) return
    const object = this.textObjects().find((candidate) => candidate.id === id)
    if (!object) throw new Error('找不到这段文字，它可能已经被删除。')
    const appearance = await this.textAppearance(rect, object.text, object.style, rasterPng)
    dict.set(PDFName.of('Rect'), this.document.context.obj(displayRectToPdfBounds(rect, pageGeometry(page))))
    dict.set(PDFName.of('AP'), this.document.context.obj({ N: appearance }))
    dict.set(PDFName.of('M'), PDFString.fromDate(new Date()))
    if (rasterPng) dict.set(PDFName.of('PDFuckTextRasterData'), this.document.context.register(this.document.context.stream(Uint8Array.from(rasterPng), { Type: 'EmbeddedFile' })))
    else dict.delete(PDFName.of('PDFuckTextRasterData'))
    await this.commit()
  }

  async deleteTextObject(id: string): Promise<void> {
    const entry = this.findTextObject(id)
    entry.page.node.Annots()?.remove(entry.index)
    await this.commit()
  }

  private findAnnotationOptional(id: string): AnnotationEntry | undefined {
    return this.annotationEntries().find((candidate) => {
      const current = decodeObject(this.document, candidate.dict.get(PDFName.of('NM'))) || `${candidate.pageIndex}:${candidate.ref?.toString() || candidate.index}`
      return current === id
    })
  }

  private findAnnotation(id: string): AnnotationEntry {
    const entry = this.findAnnotationOptional(id)
    if (!entry) throw new Error('找不到这条批注，它可能已经被删除。')
    return entry
  }

  private prepareAnnotation(request: AddAnnotationRequest): PreparedAnnotation {
    if (!request || typeof request !== 'object' || !Number.isInteger(request.pageIndex) || request.pageIndex < 0 || request.pageIndex >= this.pageCount || !ANNOTATION_KINDS.has(request.kind) || !Array.isArray(request.rects)) throw new Error('ui.annotationRequestInvalid')
    if (request.aiRevision !== undefined && typeof request.aiRevision !== 'boolean' || request.aiGenerated !== undefined && typeof request.aiGenerated !== 'boolean') throw new Error('ui.annotationRequestInvalid')
    if ([request.content, request.color, request.groupId, request.author, request.reason].some((value) => value !== undefined && typeof value !== 'string')) throw new Error('ui.annotationRequestInvalid')
    if (request.point?.textHeight !== undefined && (!Number.isFinite(request.point.textHeight) || request.point.textHeight <= 0)) throw new Error('ui.annotationPositionInvalid')
    if (request.point && (!Number.isFinite(request.point.x) || !Number.isFinite(request.point.y))) throw new Error('ui.annotationPositionInvalid')
    if (request.rects.some((rect) => !rect || ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0)) throw new Error('ui.annotationAreaInvalid')
    const page = this.document.getPage(request.pageIndex)
    const geometry = pageGeometry(page)
    let normalized = request.rects.map((rect) => ({ ...rect }))
    if (request.kind === 'note' && request.point) {
      const width = geometry.rotation % 180 ? geometry.height : geometry.width
      const height = geometry.rotation % 180 ? geometry.width : geometry.height
      const size = Math.min(30, width, height)
      normalized = [{ x: Math.max(0, Math.min(request.point.x, width - size)), y: Math.max(0, Math.min(request.point.y, height - size)), width: size, height: size }]
    }
    if (request.kind === 'insert' && request.point) normalized = [insertionMarkerRect(request.point)]
    if (!normalized.length) throw new Error('请先选择文字或页面位置。')
    return { ...request, rects: request.rects.map((rect) => ({ ...rect })), content: request.content || '', reason: request.reason?.trim() || undefined, page, geometry, normalized }
  }

  private appendAnnotation({ page, geometry, normalized, kind, content = '', color: colorValue, groupId, author, reason, marks, aiGenerated, aiRevision, rects }: PreparedAnnotation, retainedId?: string, createdAt?: string): string {
    const id = retainedId || `pdfuck-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
    const bounds = rectUnion(normalized)
    const colorHex = normalizeHexColor(colorValue, DEFAULT_ANNOTATION_COLOR[kind])
    const color = hexColor(colorHex)
    const dictionary = this.document.context.obj({})
    dictionary.set(PDFName.of('Type'), PDFName.of('Annot'))
    dictionary.set(PDFName.of('Subtype'), PDFName.of(subtypeFor(kind)))
    dictionary.set(PDFName.of('Rect'), this.document.context.obj(displayRectToPdfBounds(bounds, geometry)))
    writeAnnotationText(dictionary, content, marks)
    dictionary.set(PDFName.of('T'), pdfString(normalizeAnnotationAuthor(author)))
    dictionary.set(PDFName.of('NM'), pdfString(id))
    if (aiGenerated) {
      dictionary.set(PDFName.of('PDFuckAI'), PDFName.of('true'))
      if (aiRevision) dictionary.set(PDFName.of('PDFuckAIRevision'), PDFName.of('true'))
      if (rects.length) dictionary.set(PDFName.of('PDFuckAISourceRects'), pdfString(encodePageTextRects(rects)))
    }
    if (groupId) dictionary.set(PDFName.of('PDFuckGroup'), pdfString(groupId))
    if (reason) dictionary.set(PDFName.of('PDFuckReason'), pdfString(reason))
    if (createdAt) dictionary.set(PDFName.of('CreationDate'), PDFString.of(createdAt))
    touchAnnotation(dictionary)
    dictionary.set(PDFName.of('C'), this.document.context.obj(color))
    dictionary.set(PDFName.of('PDFuckColor'), pdfString(colorHex))
    dictionary.set(PDFName.of('CA'), PDFNumber.of(kind === 'highlight' ? 0.35 : 1))
    dictionary.set(PDFName.of('F'), PDFNumber.of(4))
    dictionary.set(PDFName.of('Subj'), pdfString(translateMessage('zh', KIND_LABEL[kind])))
    if (!['note', 'insert'].includes(kind)) dictionary.set(PDFName.of('QuadPoints'), this.document.context.obj(displayRectsToPdfQuads(normalized, geometry)))
    if (kind === 'insert') { dictionary.set(PDFName.of('Sy'), PDFName.of('P')); dictionary.set(PDFName.of('PDFuckInsertionAligned'), PDFName.of('true')) }
    if (kind === 'note') {
      dictionary.set(PDFName.of('Name'), PDFName.of('Comment'))
      dictionary.set(PDFName.of('F'), PDFNumber.of(20)) // Print, NoRotate.
      dictionary.set(PDFName.of('PDFuckNoteMarker'), PDFName.of('true'))
    }
    if (kind === 'insert' || kind === 'note') this.setAnnotationColor(dictionary, colorHex)
    page.node.addAnnot(this.document.context.register(dictionary))
    return id
  }

  async addAnnotations(requests: AddAnnotationRequest[]): Promise<string[]> {
    if (!Array.isArray(requests)) throw new Error('ui.annotationRequestInvalid')
    if (!requests.length) return []
    const prepared = requests.map((request) => this.prepareAnnotation(request))
    const previous = Uint8Array.from(this.currentBytes)
    const undoStack = [...this.undoStack], redoStack = [...this.redoStack]
    try {
      const existing: ExistingAiAnnotation[] = []
      const records = prepared.some(request=>request.aiGenerated) ? this.annotations() : []
      const entriesById = new Map(this.annotationEntries().map(entry=>[decodeObject(this.document,entry.dict.get(PDFName.of('NM'))) || `${entry.pageIndex}:${entry.ref?.toString() || entry.index}`,entry]))
      const protectedGroups = new Set(records.filter(record => record.groupId && (record.reply || record.marks?.length || decodeObject(this.document,entriesById.get(record.id)!.dict.get(PDFName.of('PDFuckAIUserEdited'))) === 'true')).map(record=>record.groupId))
      for (const record of records) {
        const entry = entriesById.get(record.id)!
        if (decodeObject(this.document,entry.dict.get(PDFName.of('PDFuckAI'))) !== 'true' && record.kind !== 'ai_polish' || record.reply || record.marks?.length || record.groupId && protectedGroups.has(record.groupId) || decodeObject(this.document,entry.dict.get(PDFName.of('PDFuckAIUserEdited'))) === 'true') continue
        const source = decodePageTextRects(this.document,entry.dict.get(PDFName.of('PDFuckAISourceRects')))
        const isPoint = ['note','insert'].includes(record.kind)
        existing.push({id:record.id,request:{pageIndex:record.pageIndex,kind:record.kind,rects:source.length?source:isPoint?[]:record.rects,point:isPoint?{x:record.rects[0].x,y:record.rects[0].y}:undefined,content:record.content,reason:record.reason,groupId:record.groupId,author:record.author,color:record.color,aiGenerated:true,aiRevision:decodeObject(this.document,entry.dict.get(PDFName.of('PDFuckAIRevision'))) === 'true'}})
      }
      const writes = planAiAnnotationWrites(existing,prepared)
      const changed = writes.filter(write=>!write.unchanged)
      const removeIds = new Set(changed.flatMap(write=>write.removeIds))
      // Keep unchanged page segments when another segment of the same group changes.
      writes.filter(write=>write.unchanged&&write.id).forEach(write=>removeIds.delete(write.id!))
      const byPage = new Map<PDFPage,number[]>()
      for (const id of removeIds) {
        const entry = this.findAnnotation(id), indices = byPage.get(entry.page)||[]
        indices.push(entry.index);byPage.set(entry.page,indices)
      }
      byPage.forEach((indices,page)=>indices.sort((a,b)=>b-a).forEach(index=>page.node.Annots()?.remove(index)))
      const ids = writes.map(write=>write.unchanged?write.id!:this.appendAnnotation(this.prepareAnnotation(write.request),write.id,write.id ? records.find(r=>r.id===write.id)?.createdAt : undefined))
      if (changed.length) await this.commit(true)
      return ids
    } catch (error) {
      this.undoStack = undoStack; this.redoStack = redoStack
      await this.restoreHistory(previous)
      throw error
    }
  }

  async alignInsertionMarkers(layouts: Array<{ id: string; rect: PdfRect }>): Promise<boolean> {
    const legacy = new Map(this.annotations().filter(annotation => annotation.kind === 'insert' && annotation.insertionAligned === false).map(annotation => [annotation.id, annotation]))
    const updates = layouts.filter(layout => legacy.has(layout.id))
    if (!updates.length) return false
    if (updates.some(({ rect }) => !rect || ![rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) || rect.width <= 0 || rect.height <= 0)) throw new Error('ui.annotationAreaInvalid')
    const candidate = await PdfDocumentModel.load(this.bytes)
    for (const { id, rect } of updates) {
      const { dict, page } = candidate.findAnnotation(id)
      dict.set(PDFName.of('Rect'), candidate.document.context.obj(displayRectToPdfBounds(rect, pageGeometry(page))))
      dict.set(PDFName.of('PDFuckInsertionAligned'), PDFName.of('true'))
      candidate.setAnnotationColor(dict, legacy.get(id)!.color)
    }
    const next = Uint8Array.from(await candidate.document.save({ useObjectStreams: false, addDefaultPage: false }))
    this.recordHistory(true)
    this.document = candidate.document; this.currentBytes = next
    this.dirty = this.externallyDirty || !sameBytes(next, this.savedBytes)
    return true
  }

  async addAnnotation(pageIndex: number, kind: AnnotationKind, rects: PdfRect[], content = '', point?: PdfPoint, colorValue?: string, groupId?: string, author?: string, reason?: string, marks?: TextMark[], aiGenerated = false): Promise<string> {
    const [id] = await this.addAnnotations([{ pageIndex, kind, rects, content, point, color: colorValue, groupId, author, reason, marks, aiGenerated }])
    return id
  }

  async updateAnnotation(id: string, content: string): Promise<void> {
    const dict = this.findAnnotation(id).dict
    writeAnnotationText(dict, content)
    dict.set(PDFName.of('PDFuckAIUserEdited'), PDFName.of('true'))
    touchAnnotation(dict)
    await this.commit(true)
  }

  private setAnnotationColor(dict: PDFDict, color: string): void {
    const normalized = normalizeHexColor(color, '#173f7a')
    dict.set(PDFName.of('C'), this.document.context.obj(hexColor(normalized)))
    dict.set(PDFName.of('PDFuckColor'), pdfString(normalized))
    const kind = kindFor(dict, this.document)
    if (kind === 'note' && decodeObject(this.document, dict.get(PDFName.of('PDFuckNoteMarker'))) === 'true') {
      // The normal appearance is a vector Form XObject in a standard Text annotation.
      const paint = (base: number[], amount: number) => hexColor(normalized).map((value, index) => (base[index] * (1 - amount) + value * amount).toFixed(4)).join(' ')
      const contents = [
        'q 1 0 0 -1 0 24 cm 1 J 1 j 1.8 w',
        `${paint([1, 1, 1], .2)} rg ${paint(hexColor('#172033'), .45)} RG`,
        '7 4 m 17 4 l 19.2 4 21 5.8 21 8 c 21 14 l 21 16.2 19.2 18 17 18 c 11 18 l 6.5 21 l 6.5 18 l 4.5 18 3 16.2 3 14 c 3 8 l 3 5.8 4.8 4 7 4 c h B',
        '.094 .192 .435 RG 2.6 w 8.5 9.5 m 8.51 9.5 l 15.5 9.5 m 15.51 9.5 l S',
        '1 .824 .29 rg .659 .416 .031 RG .9 w 8.5 13 m 10.3 11.6 13.7 11.6 15.5 13 c 13.7 15 10.3 15 8.5 13 c h B Q'
      ].join('\n')
      const stream = this.document.context.flateStream(contents, { Type: 'XObject', Subtype: 'Form', FormType: 1, BBox: [0, 0, 24, 24], Resources: {} })
      dict.set(PDFName.of('AP'), this.document.context.obj({ N: this.document.context.register(stream) }))
    } else if (kind === 'insert') {
      const rect = numberArray(this.document, dict.get(PDFName.of('Rect')))
      const width = Math.max(1, Math.abs((rect[2] ?? 14) - (rect[0] ?? 0))), height = Math.max(1, Math.abs((rect[3] ?? 18) - (rect[1] ?? 0)))
      const [red, green, blue] = hexColor(normalized), center = width / 2
      const { triangle, stroke } = insertionMarkerShape(width, height)
      const contents = `q ${red} ${green} ${blue} RG ${red} ${green} ${blue} rg ${stroke} w 1 J ${center} ${triangle} m ${center} ${height - stroke / 2} l S 0 0 m ${center} ${triangle} l ${width} 0 l h f Q`
      const stream = this.document.context.flateStream(contents, { Type: 'XObject', Subtype: 'Form', FormType: 1, BBox: [0, 0, width, height], Resources: {} })
      dict.set(PDFName.of('AP'), this.document.context.obj({ N: this.document.context.register(stream) }))
    } else if (kind !== 'note') dict.delete(PDFName.of('AP'))
  }

  private setAnnotationReply(dict: PDFDict, reply?: AnnotationReply): void {
    if (reply?.aiGenerated && reply.content.trim()) dict.set(PDFName.of('PDFuckReplyAI'), PDFName.of('true'))
    else dict.delete(PDFName.of('PDFuckReplyAI'))
    if (reply?.content.trim()) {
      dict.set(PDFName.of('PDFuckReplyStatus'), PDFName.of(reply.status))
      dict.set(PDFName.of('PDFuckReply'), pdfString(reply.content))
      dict.set(PDFName.of('PDFuckReplyMarks'), pdfString(JSON.stringify(normalizeMarks(reply.content, reply.marks))))
    } else {
      dict.delete(PDFName.of('PDFuckReplyStatus'))
      dict.delete(PDFName.of('PDFuckReply'))
      dict.delete(PDFName.of('PDFuckReplyMarks'))
    }
  }

  async updateAnnotationColor(id: string, color: string): Promise<void> {
    const dict = this.findAnnotation(id).dict
    this.setAnnotationColor(dict, color); dict.set(PDFName.of('PDFuckAIUserEdited'), PDFName.of('true')); touchAnnotation(dict)
    await this.commit(true)
  }

  async updateAnnotationReply(id: string, reply?: AnnotationReply): Promise<void> {
    const entry = this.findAnnotation(id)
    const groupId = decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckGroup')))
    const entries = groupId
      ? this.annotationEntries().filter((candidate) => decodeObject(this.document, candidate.dict.get(PDFName.of('PDFuckGroup'))) === groupId)
      : [entry]
    const modifiedAt = PDFString.fromDate(new Date())
    for (const candidate of entries) {
      this.setAnnotationReply(candidate.dict, reply)
      touchAnnotation(candidate.dict, modifiedAt)
    }
    await this.commit(true)
  }

  async updateAnnotationProperties(id: string, content: string, color: string, reply?: AnnotationReply, marks?: TextMark[]): Promise<void> {
    const entry = this.findAnnotation(id)
    const groupId = decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckGroup')))
    const entries = groupId ? this.annotationEntries().filter((candidate) => decodeObject(this.document, candidate.dict.get(PDFName.of('PDFuckGroup'))) === groupId) : [entry]
    for (const { dict } of entries) {
      dict.set(PDFName.of('PDFuckAIUserEdited'), PDFName.of('true'))
      writeAnnotationText(dict, content, marks)
      this.setAnnotationColor(dict, color); this.setAnnotationReply(dict, reply)
      touchAnnotation(dict)
    }
    await this.commit(true)
  }

  async moveAnnotation(id: string, deltaX: number, deltaY: number): Promise<void> {
    const { dict, page } = this.findAnnotation(id)
    const geometry = pageGeometry(page)
    const rect = pdfBoundsToDisplayRect(numberArray(this.document, dict.get(PDFName.of('Rect'))), geometry)
    const quads = numberArray(this.document, dict.get(PDFName.of('QuadPoints')))
    const sourceRects = quads.length ? pdfQuadsToDisplayRects(quads, geometry) : [rect]
    const displayWidth = geometry.rotation % 180 ? geometry.height : geometry.width
    const displayHeight = geometry.rotation % 180 ? geometry.width : geometry.height
    const delta = clampRectDelta(sourceRects, { x: deltaX, y: deltaY }, displayWidth, displayHeight)
    const moved = { ...rect, x: rect.x + delta.x, y: rect.y + delta.y }
    dict.set(PDFName.of('Rect'), this.document.context.obj(displayRectToPdfBounds(moved, geometry)))
    if (quads.length) {
      const shifted = sourceRects.map((value) => ({ ...value, x: value.x + delta.x, y: value.y + delta.y }))
      dict.set(PDFName.of('QuadPoints'), this.document.context.obj(displayRectsToPdfQuads(shifted, geometry)))
    }
    dict.set(PDFName.of('PDFuckAIUserEdited'), PDFName.of('true'))
    touchAnnotation(dict)
    await this.commit(true)
  }

  async deleteAnnotation(id: string): Promise<boolean> {
    return (await this.deleteAnnotations([id])) > 0
  }

  async deleteAnnotations(ids: string[]): Promise<number> {
    const requested = new Set(ids)
    if (!requested.size) return 0
    const selectedEntries = new Set<AnnotationEntry>()
    const selectedGroups = new Set<string>()
    const groups = new Map<AnnotationEntry, string>()
    for (const entry of this.annotationEntries()) {
      if (!kindFor(entry.dict, this.document)) continue
      const id = decodeObject(this.document, entry.dict.get(PDFName.of('NM'))) || `${entry.pageIndex}:${entry.ref?.toString() || entry.index}`
      const group = decodeObject(this.document, entry.dict.get(PDFName.of('PDFuckGroup')))
      groups.set(entry, group)
      if (!requested.has(id)) continue
      if (group) selectedGroups.add(group)
      else selectedEntries.add(entry)
    }
    const count = selectedEntries.size + selectedGroups.size
    if (!count) return 0

    const entries = [...groups].filter(([entry, group]) => selectedEntries.has(entry) || selectedGroups.has(group)).reverse()
    for (const [entry] of entries) entry.page.node.Annots()?.remove(entry.index)
    try {
      await this.commit(true)
    } catch (error) {
      for (const [entry] of entries.reverse()) entry.page.node.Annots()?.insert(entry.index, entry.ref ?? entry.dict)
      throw error
    }
    return count
  }
}

export { KIND_LABEL }
