import { StandardFonts, clip, endPath, rectangle, degrees, drawObject, rotateDegrees, PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFObject, PDFStream, PDFRef, type PDFPage, popGraphicsState, pushGraphicsState, rgb, scale, translate } from 'pdf-lib'
import { applyMatrix, inverseMatrix, pageViewportMatrix, pdfBoundsToDisplayRect, type Matrix } from './page-coordinates'
import { DEFAULT_ANNOTATION_COLOR } from './annotation-style'
import type { PdfPoint } from '../types'
import type { PrintPdfOptions, PrintPaperPreset } from '../../../shared/contracts'

const PAPER_SIZES: Record<PrintPaperPreset, [number, number]> = {
  A3: [841.89, 1190.55],
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  Letter: [612, 792],
  Legal: [612, 1008],
  Tabloid: [792, 1224]
}

/** Initial UI settings deliberately preserve the source page without an added frame. */
export const DEFAULT_PRINT_PDF_OPTIONS: PrintPdfOptions = {
  pageSize: 'A4', orientation: 'auto', duplex: 'simplex', copies: 1, quality: 300, multiPage: false, rows: 2, columns: 2, scale: 100, frame: false, grayscale: false, reverseOrder: false, printAnnotations: false
}

export type ResolvedPrintOrientation = Exclude<PrintPdfOptions['orientation'], 'auto'>

export interface PrintCellLayout {
  pageIndex: number
  x: number
  y: number
  width: number
  height: number
  area: { x: number; y: number; width: number; height: number }
}

export const POINTS_PER_MM = 72 / 25.4
export const DEFAULT_PRINT_MARGIN_MM = 24 / POINTS_PER_MM
type PrintSize = { width: number; height: number }
export type PrintTile = { column: number; row: number }
export interface PrintSide { pages: number[]; tile?: PrintTile }

export function printPaperSize(options: Pick<PrintPdfOptions, 'pageSize' | 'orientation' | 'customPaper'>, orientation?: ResolvedPrintOrientation): [number, number] {
  const custom = options.customPaper
  const [width, height] = options.pageSize === 'custom'
    ? [Math.min(custom?.width || 210, custom?.height || 297) * POINTS_PER_MM, Math.max(custom?.width || 210, custom?.height || 297) * POINTS_PER_MM]
    : PAPER_SIZES[options.pageSize]
  const resolved = orientation || (options.orientation === 'landscape' ? 'landscape' : 'portrait')
  return resolved === 'landscape' ? [height, width] : [width, height]
}

export interface ImposedPrintJob {
  data: Uint8Array
  /** Visible orientation of every physical sheet, before auto jobs are normalized for the driver. */
  orientations: ResolvedPrintOrientation[]
}

export function printSheetCount(pageCount: number, options: Pick<PrintPdfOptions, 'multiPage' | 'rows' | 'columns'>): number {
  const perSheet = options.multiPage ? Math.max(1, options.rows * options.columns) : 1
  return Math.ceil(Math.max(0, pageCount) / perSheet)
}

function cellsForOrientation(pageSizes: Array<{ width: number; height: number }>, sheetIndex: number, options: PrintPdfOptions, orientation: ResolvedPrintOrientation): PrintCellLayout[] {
  const [paperWidth, paperHeight] = printPaperSize(options, orientation)
  const rows = options.multiPage ? Math.max(1, options.rows) : 1
  const columns = options.multiPage ? Math.max(1, options.columns) : 1
  const perSheet = rows * columns
  const margin = options.margins ?? { top: DEFAULT_PRINT_MARGIN_MM, right: DEFAULT_PRINT_MARGIN_MM, bottom: DEFAULT_PRINT_MARGIN_MM, left: DEFAULT_PRINT_MARGIN_MM }
  const innerWidth = paperWidth - (margin.left + margin.right) * POINTS_PER_MM
  const innerHeight = paperHeight - (margin.top + margin.bottom) * POINTS_PER_MM
  const gap = options.multiPage ? Math.min(12, innerWidth / (columns * 3), innerHeight / (rows * 3)) : 0
  const cellWidth = Math.max(1, (innerWidth - gap * (columns - 1)) / columns)
  const cellHeight = Math.max(1, (innerHeight - gap * (rows - 1)) / rows)
  const anchor = options.anchor ?? 4
  const requestedScale = Math.max(0.25, Math.min(2, options.scale / 100))
  return pageSizes.slice(sheetIndex * perSheet, (sheetIndex + 1) * perSheet).map((size, index) => {
    const row = Math.floor(index / columns)
    const column = index % columns
    const fitWidth = cellWidth / Math.max(1, size.width), fitHeight = cellHeight / Math.max(1, size.height)
    const fit = options.scaleMode === 'width' ? fitWidth : options.scaleMode === 'height' ? fitHeight
      : Math.min(fitWidth, fitHeight) * (options.scaleMode === 'fill' ? 1 : requestedScale)
    const width = size.width * fit, height = size.height * fit
    const cellX = margin.left * POINTS_PER_MM + column * (cellWidth + gap)
    const cellY = paperHeight - margin.top * POINTS_PER_MM - (row + 1) * cellHeight - row * gap
    return { pageIndex: sheetIndex * perSheet + index,
      x: cellX + (cellWidth - width) * (anchor % 3 / 2), y: cellY + (cellHeight - height) * (1 - Math.floor(anchor / 3) / 2),
      width, height, area: { x: cellX, y: cellY, width: cellWidth, height: cellHeight } }
  })
}

/** Chooses the orientation that gives the pages on this physical sheet the largest readable area. */
export function printSheetOrientation(pageSizes: Array<{ width: number; height: number }>, sheetIndex: number, options: PrintPdfOptions): ResolvedPrintOrientation {
  if (options.orientation !== 'auto') return options.orientation
  const cells = (orientation: ResolvedPrintOrientation) => cellsForOrientation(pageSizes, sheetIndex, options, orientation)
  const score = (orientation: ResolvedPrintOrientation) => cells(orientation).reduce((area, cell) => area + cell.width * cell.height, 0)
  if (options.scaleMode === 'width' || options.scaleMode === 'height') {
    const cropped = (orientation: ResolvedPrintOrientation) => cells(orientation).reduce((total, cell) =>
      total + 1 - Math.min(1, cell.area.width / cell.width) * Math.min(1, cell.area.height / cell.height), 0)
    const delta = cropped('landscape') - cropped('portrait')
    if (Math.abs(delta) > 1e-6) return delta < 0 ? 'landscape' : 'portrait'
  }
  return score('landscape') > score('portrait') ? 'landscape' : 'portrait'
}

export function printSheetOrientations(pageSizes: Array<{ width: number; height: number }>, options: PrintPdfOptions): ResolvedPrintOrientation[] {
  return Array.from({ length: printSheetCount(pageSizes.length, options) }, (_, sheetIndex) => printSheetOrientation(pageSizes, sheetIndex, options))
}

const tilesIn = (length: number, available: number) => Math.max(1, Math.ceil((length - 1e-6) / available))

export function printCellsForSheet(pageSizes: PrintSize[], sheetIndex: number, options: PrintPdfOptions, orientation = printSheetOrientation(pageSizes, sheetIndex, options), tile?: PrintTile): PrintCellLayout[] {
  const cells = cellsForOrientation(pageSizes, sheetIndex, options, orientation)
  if (!tile) return cells
  return cells.filter(cell => tile.column < tilesIn(cell.width, cell.area.width) && tile.row < tilesIn(cell.height, cell.area.height))
    .map(cell => ({ ...cell,
      x: cell.width > cell.area.width ? cell.area.x - tile.column * cell.area.width : cell.x,
      y: cell.height > cell.area.height ? cell.area.y + cell.area.height - cell.height + tile.row * cell.area.height : cell.y }))
}

export function validPrintMargins(options: PrintPdfOptions) {
  if (!options.margins) return true
  return (['portrait', 'landscape'] as const).filter(direction => options.orientation === 'auto' || direction === options.orientation)
    .every(direction => {
      const [width, height] = printPaperSize(options, direction)
      const { left, right, top, bottom } = options.margins!
      return [left, right, top, bottom].every(value => Number.isFinite(value) && value >= 0) &&
        (left + right) * POINTS_PER_MM < width - 1 && (top + bottom) * POINTS_PER_MM < height - 1
    })
}

export function planPrintLayout(pageIndices: number[], options: PrintPdfOptions, sizeByPage: ReadonlyMap<number, PrintSize>) {
  let overflow = false, tooMany = false
  const sides = planPrintSides(pageIndices, { ...options, reverseOrder: false }).flatMap((pages): PrintSide[] => {
    const sizes = pages.map(page => sizeByPage.get(page))
    if (!sizes.every(size => size !== undefined)) return [{ pages }]
    const cells = printCellsForSheet(sizes, 0, options)
    const widths = cells.map(cell => tilesIn(cell.width, cell.area.width))
    const heights = cells.map(cell => tilesIn(cell.height, cell.area.height))
    const columns = Math.max(1, ...widths), rows = Math.max(1, ...heights)
    overflow ||= columns > 1 || rows > 1
    if (!options.smartSplit || columns * rows === 1) return [{ pages }]
    if (columns * rows > 64) { tooMany = true; return [{ pages }] }
    const tiles: PrintSide[] = []
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        if (widths.some((width, index) => width > column && heights[index] > row)) tiles.push({ pages, tile: { column, row } })
      }
    }
    return tiles
  })
  return { sides: orderPrintSides(sides, options, { pages: [] }), overflow, tooMany }
}

const PDFUCK_PRINT_KEYS = ['PDFuckImage', 'PDFuckText', 'PDFuckPageNumber', 'PDFuckWatermark'].map(PDFName.of)

function resolved(document: PDFDocument, object?: PDFObject): PDFObject | undefined {
  return object instanceof PDFRef ? document.context.lookup(object) : object
}

function numberArray(document: PDFDocument, object?: PDFObject): number[] {
  const array = resolved(document, object)
  if (!(array instanceof PDFArray)) return []
  return array.asArray().map((item) => {
    const value = resolved(document, item)
    return value instanceof PDFNumber ? value.asNumber() : 0
  })
}

const markupColors: Record<string, string> = {
  Highlight: DEFAULT_ANNOTATION_COLOR.highlight, StrikeOut: DEFAULT_ANNOTATION_COLOR.delete,
  Underline: DEFAULT_ANNOTATION_COLOR.underline, Caret: DEFAULT_ANNOTATION_COLOR.insert,
  Text: DEFAULT_ANNOTATION_COLOR.note, Squiggly: DEFAULT_ANNOTATION_COLOR.underline
}

function paintMissingPrintAppearance(page: PDFPage, annotation: PDFDict, subtype: string): boolean {
  const document = page.doc
  const rect = numberArray(document, annotation.get(PDFName.of('Rect')))
  if (rect.length !== 4 || !rect.every(Number.isFinite)) return false
  const rawColor = numberArray(document, annotation.get(PDFName.of('C'))).map(value => Math.min(1, Math.max(0, value)))
  const fallback = markupColors[subtype] ?? '#173f7a'
  const [red, green, blue] = rawColor.length === 3 ? rawColor
    : rawColor.length === 1 ? [rawColor[0], rawColor[0], rawColor[0]]
      : [1, 3, 5].map(index => parseInt(fallback.slice(index, index + 2), 16) / 255)
  const color = rgb(red, green, blue)
  const alpha = resolved(document, annotation.get(PDFName.of('CA')))
  const opacity = alpha instanceof PDFNumber ? Math.min(1, Math.max(0, alpha.asNumber())) : subtype === 'Highlight' ? .35 : 1
  const geometry = { ...page.getCropBox(), rotation: page.getRotation().angle }
  const viewport = pageViewportMatrix(geometry)
  const toPdf = inverseMatrix(viewport)
  const line = (start: PdfPoint, end: PdfPoint, thickness: number) => page.drawLine({
    start: applyMatrix(toPdf, start), end: applyMatrix(toPdf, end), color, thickness, opacity
  })
  const fill = (points: PdfPoint[], alpha = opacity) => {
    const pdf = points.map(point => applyMatrix(toPdf, point))
    page.drawSvgPath(pdf.map((point, index) => (index ? 'L' : 'M') + point.x + ' ' + -point.y).join(' ') + ' Z', { color, opacity: alpha })
  }
  const bounds = pdfBoundsToDisplayRect(rect, geometry)
  const { x, y, width, height } = bounds
  if (subtype === 'Text' || subtype === 'Caret') {
    if (width <= 0 || height <= 0) return false
    if (subtype === 'Caret') fill([{ x, y: y + height }, { x: x + width / 2, y }, { x: x + width, y: y + height }])
    else {
      fill([{ x, y }, { x: x + width, y }, { x: x + width, y: y + height * .75 },
        { x: x + width * .52, y: y + height * .75 }, { x: x + width * .28, y: y + height }, { x: x + width * .28, y: y + height * .75 }, { x, y: y + height * .75 }], opacity * .65)
      line({ x: x + width * .19, y: y + height * .28 }, { x: x + width * .81, y: y + height * .28 }, Math.min(2, height * .08))
      line({ x: x + width * .19, y: y + height * .5 }, { x: x + width * .65, y: y + height * .5 }, Math.min(2, height * .08))
    }
    return true
  }

  if (['Highlight', 'Underline', 'StrikeOut', 'Squiggly'].includes(subtype)) {
    const quads = numberArray(document, annotation.get(PDFName.of('QuadPoints')))
    const regions: PdfPoint[][] = []
    for (let start = 0; start + 7 < quads.length; start += 8) {
      const points = []
      for (let i = start; i < start + 8; i += 2) points.push(applyMatrix(viewport, { x: quads[i], y: quads[i + 1] }))
      regions.push(points)
    }
    if (!regions.length && width > 0 && height > 0) regions.push([{ x, y }, { x: x + width, y }, { x, y: y + height }, { x: x + width, y: y + height }])
    for (const points of regions) {
      points.sort((a, b) => a.y - b.y)
      const [topLeft, topRight] = points.slice(0, 2).sort((a, b) => a.x - b.x)
      const [bottomLeft, bottomRight] = points.slice(2).sort((a, b) => a.x - b.x)
      const blend = (start: PdfPoint, end: PdfPoint, t: number): PdfPoint => ({ x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t })
      const level = subtype === 'StrikeOut' ? .53 : .94
      const left = blend(topLeft, bottomLeft, level), right = blend(topRight, bottomRight, level)
      const thickness = Math.max(.7, Math.min(2.5, Math.hypot(topLeft.x - bottomLeft.x, topLeft.y - bottomLeft.y) * .1))
      if (subtype === 'Highlight') fill([topLeft, topRight, bottomRight, bottomLeft])
      else if (subtype === 'Squiggly') {
        const count = Math.min(2048, Math.max(2, Math.ceil(Math.hypot(right.x - left.x, right.y - left.y) / 3)))
        let previous = left
        for (let i = 1; i <= count; i++) {
          const point = blend(left, right, i / count)
          if (i % 2) point.y -= thickness
          line(previous, point, thickness)
          previous = point
        }
      } else line(left, right, thickness)
    }
    return regions.length > 0
  }

  const border = resolved(document, annotation.get(PDFName.of('BS')))
  const pen = border instanceof PDFDict ? resolved(document, border.get(PDFName.of('W'))) : undefined
  const thickness = pen instanceof PDFNumber ? Math.max(.5, Math.min(24, pen.asNumber())) : 1.5
  if (subtype === 'Square' || subtype === 'Circle') {
    if (width <= 0 || height <= 0) return false
    const [left, bottom, right, top] = rect
    if (subtype === 'Square') page.drawRectangle({ x: left, y: bottom, width: right - left, height: top - bottom, borderColor: color, borderWidth: thickness, borderOpacity: opacity })
    else page.drawEllipse({ x: (left + right) / 2, y: (bottom + top) / 2, xScale: (right - left) / 2, yScale: (top - bottom) / 2, borderColor: color, borderWidth: thickness, borderOpacity: opacity })
    return true
  }
  const ink = resolved(document, annotation.get(PDFName.of('InkList')))
  const paths = subtype === 'Ink' && ink instanceof PDFArray ? ink.asArray().map(path => numberArray(document, path))
    : subtype === 'Line' ? [numberArray(document, annotation.get(PDFName.of('L')))]
      : subtype === 'Polygon' || subtype === 'PolyLine' ? [numberArray(document, annotation.get(PDFName.of('Vertices')))] : []
  for (const path of paths) {
    if (subtype === 'Polygon' && path.length >= 6) path.push(path[0], path[1])
    for (let i = 2; i + 1 < path.length; i += 2) {
      page.drawLine({ start: { x: path[i - 2], y: path[i - 1] }, end: { x: path[i], y: path[i + 1] }, color, thickness, opacity })
    }
  }
  return paths.some(path => path.length >= 4)
}

/** embedPage omits annotations; paint printable native forms and editable appearances into this temporary copy. */
export function flattenPdfuckAnnotationsForPrint(document: PDFDocument, printAnnotations = false): number {
  let flattened = 0
  for (const page of document.getPages()) {
    const annotations = page.node.Annots()
    if (!(annotations instanceof PDFArray)) continue
    for (const item of annotations.asArray()) {
      const annotation = resolved(document, item)
      if (!(annotation instanceof PDFDict)) continue
      const flagObject=resolved(document,annotation.get(PDFName.of('F'))),flags=flagObject instanceof PDFNumber?flagObject.asNumber():0
      if (flags & 3) continue
      const subtypeObject = resolved(document, annotation.get(PDFName.of('Subtype')))
      const subtype = subtypeObject instanceof PDFName ? subtypeObject.decodeText() : ''
      const pageContent = PDFUCK_PRINT_KEYS.some(key => annotation.has(key))
      const form = subtype === 'Widget'
      if (!pageContent && (form ? !(flags & 4) : !printAnnotations || (!(flags & 4) && (flags & 32)) || ['Popup', 'Link'].includes(subtype))) continue
      const appearanceDictionary = resolved(document, annotation.get(PDFName.of('AP')))
      let normalObject = appearanceDictionary instanceof PDFDict ? appearanceDictionary.get(PDFName.of('N')) : undefined
      let appearance = resolved(document, normalObject)
      if (appearance instanceof PDFDict) {
        const state=annotation.get(PDFName.of('AS'))
        normalObject=appearance.get(state instanceof PDFName?state:PDFName.of('Off'))
        appearance=resolved(document,normalObject)
      }
      if (!(appearance instanceof PDFStream)) {
        if (!pageContent && !form && paintMissingPrintAppearance(page, annotation, subtype)) flattened += 1
        continue
      }
      const [left, bottom, right, top] = numberArray(document, annotation.get(PDFName.of('Rect')))
      const box = numberArray(document, appearance.dict.get(PDFName.of('BBox'))), transform=numberArray(document,appearance.dict.get(PDFName.of('Matrix')))
      const matrix:Matrix=transform.length===6&&transform.every(Number.isFinite)?transform as Matrix:[1,0,0,1,0,0]
      const corners=[[box[0],box[1]],[box[0],box[3]],[box[2],box[1]],[box[2],box[3]]].map(([x,y])=>applyMatrix(matrix,{x,y}))
      const boxLeft=Math.min(...corners.map(p=>p.x)),boxBottom=Math.min(...corners.map(p=>p.y)),boxRight=Math.max(...corners.map(p=>p.x)),boxTop=Math.max(...corners.map(p=>p.y))
      const boxWidth = boxRight - boxLeft, boxHeight = boxTop - boxBottom
      if (![left, bottom, right, top, boxLeft, boxBottom, boxRight, boxTop].every(Number.isFinite) || boxWidth <= 0 || boxHeight <= 0) continue
      const reference = normalObject instanceof PDFRef ? normalObject : document.context.register(appearance)
      const name = page.node.newXObject('PDFuckPrint', reference)
      page.pushOperators(pushGraphicsState(), translate(left, bottom), scale((right - left) / boxWidth, (top - bottom) / boxHeight), translate(-boxLeft, -boxBottom), drawObject(name), popGraphicsState())
      flattened += 1
    }
  }
  return flattened
}

async function preparePrintAnnotations(source: PDFDocument, options: PrintPdfOptions): Promise<void> {
  const fields=source.getForm().getFields().filter(field=>field.acroField.getWidgets().some(widget=>!widget.dict.has(PDFName.of('AP'))))
  if(fields.length) {
    const font=await source.embedFont(StandardFonts.Helvetica)
    for(const field of fields)field.defaultUpdateAppearances(font)
  }
  flattenPdfuckAnnotationsForPrint(source, options.printAnnotations)
}

/** Group source pages into imposed sides before arranging the physical sheets. */
export function planPrintSides(pageIndices: number[], options: PrintPdfOptions): number[][] {
  const pagesPerSide = options.multiPage ? Math.max(1, options.rows * options.columns) : 1
  const sides = Array.from({ length: Math.ceil(pageIndices.length / pagesPerSide) }, (_, index) =>
    pageIndices.slice(index * pagesPerSide, (index + 1) * pagesPerSide))
  return orderPrintSides(sides, options, [])
}

function orderPrintSides<T>(sides: T[], options: PrintPdfOptions, blank: T): T[] {
  if (!options.reverseOrder || sides.length < 2) return sides
  if (options.duplex === 'simplex') return sides.reverse()

  // Reversing sheet order must keep every original front and back together.
  if (sides.length % 2) sides.push(blank)
  const reversed: T[] = []
  for (let front = sides.length - 2; front >= 0; front -= 2) reversed.push(sides[front], sides[front + 1])
  return reversed
}

async function createImposedPrintJobFromSource(source: PDFDocument, sides: PrintSide[], options: PrintPdfOptions): Promise<ImposedPrintJob> {
  const sourcePages = source.getPages()
  if (!sides.some(side => side.pages.length)) throw new Error('请至少选择一个要打印的页面。')
  if (sides.some(side => side.pages.some(index => index < 0 || index >= sourcePages.length))) throw new Error('打印页码超出了文档范围。')
  const output = await PDFDocument.create()
  const orientations: ResolvedPrintOrientation[] = []
  const embedded = new Map<number, { page: Awaited<ReturnType<PDFDocument['embedPage']>>; rotation: number }>()
  for (const side of sides) {
    const embeddedPages = []
    for (const index of side.pages) {
      if (!embedded.has(index)) {
        const page = sourcePages[index]
        if (!page.node.Contents()) page.pushOperators(pushGraphicsState(), popGraphicsState())
        const { x, y, width, height } = page.getCropBox()
        const bbox = { left: x, bottom: y, right: x + width, top: y + height }
        embedded.set(index, { page: await output.embedPage(page, bbox), rotation: (page.getRotation().angle % 360 + 360) % 360 })
      }
      embeddedPages.push(embedded.get(index)!)
    }
    const pageSizes = embeddedPages.map(({ page, rotation }) => rotation % 180 ? { width: page.height, height: page.width } : { width: page.width, height: page.height })
    const orientation = side.pages.length ? printSheetOrientation(pageSizes, 0, options)
      : orientations.at(-1) ?? (options.orientation === 'landscape' ? 'landscape' : 'portrait')
    orientations.push(orientation)
    const [paperWidth, paperHeight] = printPaperSize(options, orientation)
    // Keep automatic landscape sides on portrait media so duplex pairing uses one device orientation.
    const normalizeLandscape = options.orientation === 'auto' && orientation === 'landscape'
    const sheet = output.addPage(normalizeLandscape ? [paperHeight, paperWidth] : [paperWidth, paperHeight])
    sheet.pushOperators(pushGraphicsState())
    if (normalizeLandscape) sheet.pushOperators(translate(paperHeight, 0), rotateDegrees(90))
    for (const cell of printCellsForSheet(pageSizes, 0, options, orientation, side.tile)) {
      const { area } = cell
      sheet.pushOperators(pushGraphicsState(), rectangle(area.x, area.y, area.width, area.height), clip(), endPath())
      const { page, rotation } = embeddedPages[cell.pageIndex]
      const x = cell.x + (rotation === 180 || rotation === 270 ? cell.width : 0)
      const y = cell.y + (rotation === 90 || rotation === 180 ? cell.height : 0)
      sheet.drawPage(page, { x, y, width: rotation % 180 ? cell.height : cell.width,
        height: rotation % 180 ? cell.width : cell.height, rotate: degrees(-rotation) })
      if (options.frame) sheet.drawRectangle({ x: cell.x, y: cell.y, width: cell.width, height: cell.height,
        borderColor: rgb(0.64, 0.68, 0.73), borderWidth: 0.65 })
      sheet.pushOperators(popGraphicsState())
    }
    sheet.pushOperators(popGraphicsState())
  }
  return { data: await output.save(), orientations }
}

export async function createImposedPrintSides(data: Uint8Array, sides: Array<number[] | PrintSide>, options: PrintPdfOptions): Promise<ImposedPrintJob> {
  const source = await PDFDocument.load(data)
  await preparePrintAnnotations(source, options)
  return createImposedPrintJobFromSource(source, sides.map(side => Array.isArray(side) ? { pages: side } : side), options)
}

export function createImposedPrintJob(data: Uint8Array, pageIndices: number[], options: PrintPdfOptions): Promise<ImposedPrintJob> {
  return createImposedPrintSides(data, planPrintSides(pageIndices, options), options)
}

/** Keep only a few complete imposed sides resident while preparing one job. */
export function planPrintPreparation(pageIndices: number[], options: PrintPdfOptions): number[][][] {
  const sides = planPrintSides(pageIndices, options)
  return Array.from({ length: Math.ceil(sides.length / 4) }, (_, index) => sides.slice(index * 4, (index + 1) * 4))
}

export async function* imposePrintChunks(data: Uint8Array, chunks: Array<Array<number[] | PrintSide>>, options: PrintPdfOptions): AsyncGenerator<Uint8Array> {
  const source = await PDFDocument.load(data)
  await preparePrintAnnotations(source, options)
  for (const sides of chunks) yield (await createImposedPrintJobFromSource(source, sides.map(side => Array.isArray(side) ? { pages: side } : side), options)).data
}

export async function imposePdfForPrint(data: Uint8Array, pageIndices: number[], options: PrintPdfOptions): Promise<Uint8Array> {
  return (await createImposedPrintJob(data, pageIndices, options)).data
}
