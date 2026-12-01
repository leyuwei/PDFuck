import type { PdfRangeSource } from '../../../shared/contracts'
import { applyMatrix, type Matrix } from './page-coordinates'
import { annotationOperationsFilter } from './pdf-annotation-render'
import { AnnotationMode, OPS, type PDFPageProxy } from './pdfjs'
import { nativePagePreferred, paintNativePdfPage } from './range-page-render'

interface PrintAnnotation {
  id: string
  subtype?: string
  annotationFlags?: number
  titleObj?: { str?: string }
  hasAppearance?: boolean
  rect?: number[]
  color?: Uint8ClampedArray
}

export function classifyRasterPrintAnnotations(annotations: PrintAnnotation[], printAnnotations: boolean) {
  const hidden: string[] = []
  const markers: PrintAnnotation[] = []
  for (const entry of annotations) {
    const flags = entry.annotationFlags ?? 0
    const documentContent = entry.subtype === 'Widget' ||
      (entry.titleObj?.str === 'PDFuck' && ['FreeText', 'Stamp'].includes(entry.subtype ?? ''))
    const review = printAnnotations && !(flags & 32 && !(flags & 4)) && !['Popup', 'Link'].includes(entry.subtype ?? '')
    if ((flags & 3) || (!documentContent && !review)) hidden.push(entry.id)
    else if (!entry.hasAppearance && (entry.subtype === 'Text' || entry.subtype === 'Caret')) {
      hidden.push(entry.id)
      markers.push(entry)
    }
  }
  return { hidden, markers }
}

/** Apply the same visibility choice when a large PDF has to be rendered from its range source. */
export async function renderPrintPage(page: PDFPageProxy, canvas: HTMLCanvasElement, viewport: ReturnType<PDFPageProxy['getViewport']>,
  printAnnotations: boolean, range?: { source: PdfRangeSource; pageCount: number }): Promise<void> {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('pdf.pageRenderFailed')
  const annotations: PrintAnnotation[] = await page.getAnnotations({ intent: 'any' })
  const renderNative = () => paintNativePdfPage(range!.source, page.pageNumber - 1, canvas)
  // Native rendering is safe here only when it will not reintroduce filtered-out marks.
  if (!annotations.length && range && nativePagePreferred(range.source, range.pageCount)) return renderNative()

  const { hidden, markers } = classifyRasterPrintAnnotations(annotations, printAnnotations)
  const intent = 'any'
  const annotationMode = hidden.length === annotations.length ? AnnotationMode.DISABLE : AnnotationMode.ENABLE
  const operationsFilter = annotationMode === AnnotationMode.ENABLE && hidden.length
    ? annotationOperationsFilter(await page.getOperatorList({ intent, annotationMode }), hidden, OPS) : undefined
  try {
    await page.render({ canvas, canvasContext: context, viewport, intent, annotationMode, operationsFilter, background: '#fff' }).promise
  } catch (error) {
    if (!range || annotations.length || window.desktop.platform !== 'win32') throw error
    await renderNative()
  }

  for (const marker of markers) {
    if (marker.rect?.length !== 4 || !marker.rect.every(Number.isFinite)) continue
    const [left, bottom, right, top] = marker.rect
    const transform = viewport.transform as Matrix
    const a = applyMatrix(transform, { x: left, y: bottom }), b = applyMatrix(transform, { x: right, y: top })
    const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y), w = Math.abs(b.x - a.x), h = Math.abs(b.y - a.y)
    context.fillStyle = marker.color?.length === 3 ? `rgb(${Array.from(marker.color).join(',')})` : '#946120'
    context.beginPath()
    if (marker.subtype === 'Caret') {
      context.moveTo(x, y + h)
      context.lineTo(x + w / 2, y)
      context.lineTo(x + w, y + h)
    } else {
      context.rect(x, y, w, h * .75)
      context.moveTo(x + w * .18, y + h * .7)
      context.lineTo(x + w * .18, y + h)
      context.lineTo(x + w * .58, y + h * .7)
    }
    context.fill()
  }
}
