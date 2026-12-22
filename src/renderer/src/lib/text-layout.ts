import { rectsOverlap } from './geometry'
import { captionLabel, captionMarkerPattern, captionNumberPattern } from './caption-label'
import { pageLineNumbers } from './page-line-numbers'
import type { TextItem, TextStyle as PdfJsTextStyle } from 'pdfjs-dist/types/src/display/api'
import type { EditableTextRegion, NativeTextFont, PdfPoint, PdfRect, TextStyle } from '../types'
import { multiplyMatrix, type Matrix } from './page-coordinates'
import { fontCssFamily, normalizeFontFamily } from './text-fonts'
import { normalizeTextSpacing } from '../../../shared/text-spacing'
import type { PageGraphic } from './page-visuals'
import type { MarginRegion } from './page-margins'

export interface WordBox { text: string; rect: PdfRect; selectionRect?: PdfRect; visualRegion?: number; tableCell?: number; tableCellRect?: PdfRect; order: number; boundaries?: number[]; spaceAfter?: { text: string; width: number }; rtl?: boolean; baselineY?: number; lineBreakAfter?: boolean; column?: number; columnAmbiguous?: boolean; visualBlock?: number; ruledEquation?: { top: number; bottom: number }; textRun?: number; textRunRect?: PdfRect; columnBoundaries?: number[]; bodyBand?: number; rotated?: true; dropCapLine?: PdfRect }
export interface TextPosition { wordIndex: number; offset: number }
export interface TextCaret extends TextPosition { x: number; y: number; height: number }
export interface PdfFontDetails { name?: string; loadedName?: string; bold?: boolean; italic?: boolean; native?: NativeTextFont }
export interface TextLayoutOverride { columnBoundaries?: number[]; spanningRegions?: Array<{ top: number; bottom: number }> }
export interface TextQueryOptions { occurrence?: number; caseSensitive?: boolean; ignoreWhitespace?: boolean; includeAllMatchedWords?: boolean; matchScore?(first: WordBox): number; normalizeCharacter?(char: string): string }

export function selectionWordText(word: WordBox): string { return word.text + (word.spaceAfter?.text || '') }
function characterCount(word: WordBox): number { return Math.max(1, Array.from(selectionWordText(word)).length) }

function boundaryAt(word: WordBox, offset: number): number {
  const count = characterCount(word)
  const normalized = Math.max(0, Math.min(count, offset))
  const textCount = Array.from(word.text).length
  if (normalized > textCount && word.spaceAfter) return (word.rtl ? 0 : word.rect.width) + (word.rtl ? -1 : 1) * word.spaceAfter.width * (normalized - textCount) / Array.from(word.spaceAfter.text).length
  const measured = word.boundaries?.[normalized]
  const fraction = normalized / Math.max(1, textCount)
  return Number.isFinite(measured) ? measured! : word.rect.width * (word.rtl ? 1 - fraction : fraction)
}

export function caretForTextPosition(words: WordBox[], position: TextPosition): TextCaret | undefined {
  const word = words[position.wordIndex]
  if (!word) return undefined
  const count = characterCount(word)
  const offset = Math.max(0, Math.min(count, position.offset))
  return { wordIndex: position.wordIndex, offset, x: word.rect.x + boundaryAt(word, offset), y: word.rect.y, height: word.rect.height }
}

function orderedCellWords(words: WordBox[], cell: number) {
  return words.map((word,index)=>({word,index})).filter(({word})=>word.tableCell===cell).sort((a,b)=>Math.abs(a.word.rect.y-b.word.rect.y)>Math.min(a.word.rect.height,b.word.rect.height)*.5 ? a.word.rect.y-b.word.rect.y : (a.word.rtl?-1:1)*(a.word.rect.x-b.word.rect.x))
}

function cellCaretAtPoint(words: WordBox[], point: PdfPoint, bounds: PdfRect): TextCaret | undefined {
  point={x:Math.max(bounds.x,Math.min(bounds.x+bounds.width,point.x)),y:Math.max(bounds.y,Math.min(bounds.y+bounds.height,point.y))}
  const distance=(w:WordBox)=>Math.max(w.rect.y-point.y,point.y-w.rect.y-w.rect.height,0)
  const nearest=Math.min(...words.map(distance))
  const row=words.filter(w=>distance(w)<=nearest+Math.min(1,w.rect.height*.1))
  const caret=textCaretAtPoint(row.map(w=>({...w,tableCell:undefined,tableCellRect:undefined,column:undefined})),point)
  return caret?{...caret,wordIndex:words.indexOf(row[caret.wordIndex])}:undefined
}

export function textCaretAtPoint(words: WordBox[], point: PdfPoint, anchor?: TextPosition, cells: PdfRect[] = []): TextCaret | undefined {
  if (!anchor) {
    const cell=cells.find(c=>point.x>=c.x&&point.x<=c.x+c.width&&point.y>=c.y&&point.y<=c.y+c.height)
    if(cell && !words.some(w=>w.tableCellRect===cell))return undefined
  }
  const anchorWord = anchor && words[anchor.wordIndex]
  const region = anchor ? anchorWord?.visualRegion : words.find(word => word.visualRegion !== undefined && point.x >= word.rect.x && point.x <= word.rect.x + word.rect.width && point.y >= word.rect.y && point.y <= word.rect.y + word.rect.height)?.visualRegion
  if (region !== undefined && (!anchor || anchorWord?.tableCell === undefined)) {
    const members = words.map((word, index) => ({ word, index })).filter(({ word }) => word.visualRegion === region)
    const local = members.map(({ word }) => ({ ...word, visualRegion: undefined, column: undefined, columnAmbiguous: false }))
    const caret = textCaretAtPoint(local, point)
    return caret ? { ...caret, wordIndex: members[caret.wordIndex].index } : undefined
  }
  const insideCell = anchor ? anchorWord?.tableCell : words.find(w=>w.tableCellRect && point.x>=w.tableCellRect.x && point.x<=w.tableCellRect.x+w.tableCellRect.width && point.y>=w.tableCellRect.y && point.y<=w.tableCellRect.y+w.tableCellRect.height)?.tableCell
  const candidates=insideCell === undefined ? words : words.filter(w=>w.tableCell===insideCell)
  if(candidates!==words) {
    const bounds=candidates[0]?.tableCellRect
    const caret=bounds?cellCaretAtPoint(candidates,point,bounds):undefined
    return caret ? {...caret,wordIndex:words.indexOf(candidates[caret.wordIndex])} : undefined
  }
  let nearestIndex = -1
  let nearestDistance = Number.POSITIVE_INFINITY
  let nearestColumn: number | undefined
  let nearestColumnDistance = Number.POSITIVE_INFINITY
  const bodyAnchor = anchorWord && anchorWord.visualRegion === undefined && anchorWord.tableCell === undefined
  const eligible = (word: WordBox) => !bodyAnchor || word.visualRegion === undefined && word.tableCell === undefined
  words.forEach((word) => {
    if (!eligible(word) || word.column === undefined || word.columnAmbiguous) return
    const dx = Math.max(word.rect.x - (word.rtl ? word.spaceAfter?.width || 0 : 0) - point.x, 0, point.x - word.rect.x - word.rect.width - (!word.rtl ? word.spaceAfter?.width || 0 : 0))
    const dy = Math.max(word.rect.y - point.y, 0, point.y - word.rect.y - word.rect.height)
    const distance = dx * dx + 16 * dy * dy
    if (distance < nearestColumnDistance) { nearestColumn = word.column; nearestColumnDistance = distance }
  })
  if (anchorWord && anchorWord.column !== undefined && !anchorWord.columnAmbiguous && anchorWord.visualRegion === undefined && nearestColumn !== anchorWord.column) {
    const boundaries = anchorWord.columnBoundaries || []
    const nearGutter = boundaries.some(x => Math.abs(point.x-x) <= anchorWord.rect.height*2)
    const hitsOtherColumn = words.some(w => eligible(w) && w.column === nearestColumn && point.x >= w.rect.x && point.x <= w.rect.x+w.rect.width && point.y >= w.rect.y && point.y <= w.rect.y+w.rect.height)
    // A small line-end overshoot in the gutter must not snap to indented reference text.
    if (nearGutter && !hitsOtherColumn) nearestColumn = anchorWord.column
  }
  words.forEach((word, index) => {
    if (!eligible(word) || nearestColumn !== undefined && word.column !== undefined && word.column !== nearestColumn && !word.columnAmbiguous) return
    const dx = Math.max(word.rect.x - (word.rtl ? word.spaceAfter?.width || 0 : 0) - point.x, 0, point.x - word.rect.x - word.rect.width - (!word.rtl ? word.spaceAfter?.width || 0 : 0))
    const dy = Math.max(word.rect.y - point.y, 0, point.y - word.rect.y - word.rect.height)
    // Lock ordinary text to the closest detected column, then weight vertical
    // distance so modest line-end overshoot stays on its visual row.
    const distance = dx * dx + 16 * dy * dy
    if (distance < nearestDistance) { nearestIndex = index; nearestDistance = distance }
  })
  if (nearestIndex < 0) return undefined
  const nearest = words[nearestIndex], count = characterCount(nearest)
  const localX = Math.max(nearest.rtl ? -(nearest.spaceAfter?.width || 0) : 0, Math.min(nearest.rect.width + (!nearest.rtl ? nearest.spaceAfter?.width || 0 : 0), point.x - nearest.rect.x))
  let offset = 0, distance = Number.POSITIVE_INFINITY
  for (let candidate = 0; candidate <= count; candidate += 1) {
    const candidateDistance = Math.abs(boundaryAt(nearest, candidate) - localX)
    if (candidateDistance < distance) { offset = candidate; distance = candidateDistance }
  }
  return caretForTextPosition(words, { wordIndex: nearestIndex, offset })
}

export function insertionPointAt(words: WordBox[], point: PdfPoint): PdfPoint {
  const caret = textCaretAtPoint(words, point)
  return caret ? { x: caret.x, y: words[caret.wordIndex].baselineY ?? caret.y + caret.height * .8, textHeight: caret.height } : point
}

export function moveTextPosition(words: WordBox[], position: TextPosition, direction: -1 | 1): TextPosition {
  if (!words.length) return position
  const wordIndex = Math.max(0, Math.min(words.length - 1, position.wordIndex))
  const offset = Math.max(0, Math.min(characterCount(words[wordIndex]), position.offset))
  if (words[wordIndex].tableCell!==undefined && (direction<0?offset===0:offset===characterCount(words[wordIndex]))) {
    const members=orderedCellWords(words,words[wordIndex].tableCell!),next=members[members.findIndex(m=>m.index===wordIndex)+direction]
    return next?{wordIndex:next.index,offset:direction<0?characterCount(next.word):0}:{wordIndex,offset}
  }
  if (direction < 0) {
    if (offset > 0) return { wordIndex, offset: offset - 1 }
    for(let previous=wordIndex-1;previous>=0;previous--) if(words[wordIndex].tableCell===undefined || words[previous].tableCell===words[wordIndex].tableCell) return {wordIndex:previous,offset:characterCount(words[previous])}
  } else {
    if (offset < characterCount(words[wordIndex])) return { wordIndex, offset: offset + 1 }
    const next=words.findIndex((w,i)=>i>wordIndex && (words[wordIndex].tableCell===undefined || w.tableCell===words[wordIndex].tableCell))
    if (next >= 0) return { wordIndex:next, offset:0 }
  }
  return { wordIndex, offset }
}

export function moveTextPositionByLine(words: WordBox[], position: TextPosition, direction: -1 | 1, x: number): TextPosition {
  const current = words[position.wordIndex]
  if (!current) return position
  const baseline = (word: WordBox) => word.baselineY ?? word.rect.y + word.rect.height * .8
  const currentBaseline = baseline(current)
  const distance = (word: WordBox) => (baseline(word) - currentBaseline) * direction
  const candidates = words.filter(word => {
    if (word.tableCell !== current.tableCell || word.visualRegion !== current.visualRegion || word.rotated !== current.rotated) return false
    if (current.tableCell === undefined && current.visualRegion === undefined && current.column !== undefined &&
      !current.columnAmbiguous && word.column !== undefined && !word.columnAmbiguous && current.column !== word.column) return false
    return distance(word) > Math.min(current.rect.height, word.rect.height) * .45
  })
  const nearest = candidates.reduce<WordBox | undefined>((best, word) => !best || distance(word) < distance(best) ? word : best, undefined)
  if (!nearest) return position
  const row = candidates.filter(word => Math.abs(baseline(word) - baseline(nearest)) <= Math.min(word.rect.height, nearest.rect.height) * .45)
  const caret = textCaretAtPoint(row, { x, y: nearest.rect.y + nearest.rect.height / 2 })
  return caret ? { wordIndex: words.indexOf(row[caret.wordIndex]), offset: caret.offset } : position
}

function comparePosition(a: TextPosition, b: TextPosition): number {
  return a.wordIndex === b.wordIndex ? a.offset - b.offset : a.wordIndex - b.wordIndex
}

interface TextFlowBounds { left: number; right: number; padding: number }

/** Join adjacent PDF objects on one baseline, without bridging a column gutter. */
export function textLineRect(words: WordBox[], word: WordBox, rowY: (word: WordBox) => number): PdfRect | undefined {
  if (!word.textRunRect) return undefined
  const rect = { ...word.textRunRect }
  const textLeft = words.reduce((left, candidate) => /^\d+$/.test(candidate.text) ? left : Math.min(left, candidate.rect.x), Infinity)
  const neighbors = words.filter((candidate) => candidate.column === word.column && !candidate.columnAmbiguous && candidate.visualBlock === word.visualBlock && (Math.abs(rowY(candidate) - rowY(word)) <= Math.min(candidate.rect.height, word.rect.height) * 0.18 || candidate.baselineY !== undefined && word.baselineY !== undefined && Math.abs(candidate.baselineY - word.baselineY) <= Math.min(candidate.rect.height, word.rect.height) * 0.18))
    .sort((left, right) => left.rect.x - right.rect.x)
  // Traverse in both directions so an endpoint in the middle of a fragmented
  // formula joins the prose on both sides, even when PDF objects are shuffled.
  for (const candidates of [neighbors, [...neighbors].reverse()]) {
    for (const candidate of candidates) {
      const next = candidate.textRunRect || candidate.rect
      const gap = Math.max(next.x - rect.x - rect.width, rect.x - next.x - next.width, 0)
      if (gap > word.rect.height * 1.6) continue
      // Detached numeric margin runs must not widen a prose selection into line numbers.
      if (gap > word.rect.height * .6 && next.width < word.rect.height * 2 && /^\d+$/.test(candidate.text) && next.x + next.width < textLeft - word.rect.height * .5 && candidate.textRun !== word.textRun) continue
      const right = Math.max(rect.x + rect.width, next.x + next.width)
      rect.x = Math.min(rect.x, next.x)
      rect.width = right - rect.x
    }
  }
  return rect
}

function textFlowBounds(words: WordBox[], startWord: WordBox, endWord: WordBox, rowY: (word: WordBox) => number): TextFlowBounds | undefined {
  const boundaries = startWord.columnBoundaries
  if (boundaries?.length && startWord.column === endWord.column && startWord.column !== undefined && !startWord.columnAmbiguous && !endWord.columnAmbiguous) {
    const column = startWord.column
    return { left: column ? boundaries[column - 1] : -Infinity, right: boundaries[column] ?? Infinity, padding: 0 }
  }
  const startRect = textLineRect(words, startWord, rowY)
  const endRect = textLineRect(words, endWord, rowY)
  if (!startRect || !endRect) return undefined
  if (startWord.column !== endWord.column && !startWord.columnAmbiguous && !endWord.columnAmbiguous) return undefined
  const startRight = startRect.x + startRect.width
  const endRight = endRect.x + endRect.width
  const overlap = Math.max(0, Math.min(startRight, endRight) - Math.max(startRect.x, endRect.x))
  const minimumWidth = Math.max(1, Math.min(startRect.width, endRect.width))
  const height = Math.max(startRect.height, endRect.height, startWord.rect.height, endWord.rect.height)
  const sharesEdge = Math.abs(startRect.x - endRect.x) <= height * 1.5 || Math.abs(startRight - endRight) <= height * 1.5
  // Endpoints from different newspaper columns have disjoint source runs.
  // A short final line still belongs to the paragraph above because it either
  // overlaps the first line or keeps the same left/right edge.
  if (overlap < minimumWidth * 0.35 && !sharesEdge) return undefined
  let left = Math.min(startRect.x, endRect.x)
  let right = Math.max(startRight, endRight)
  const initialWidth = Math.max(1, right - left)
  const bandTop = Math.min(startRect.y, endRect.y) - height
  const bandBottom = Math.max(startRect.y + startRect.height, endRect.y + endRect.height) + height
  const runs = new Map<number, PdfRect>()
  for (const word of words) {
    if (word.textRun === undefined || !word.textRunRect || runs.has(word.textRun)) continue
    const rect = word.textRunRect
    if (rect.y + rect.height < bandTop || rect.y > bandBottom || rect.height < height * 0.78 || rect.height > height * 1.3) continue
    runs.set(word.textRun, rect)
  }
  // Grow a short first/last line to the normal paragraph width using aligned
  // source runs. Cap each growth below two times the seed width so a full-page
  // caption cannot bridge two newspaper columns into one selection flow.
  for (let pass = 0; pass < 3; pass += 1) {
    let changed = false
    for (const rect of runs.values()) {
      const rectRight = rect.x + rect.width
      const workingWidth = Math.max(1, right - left)
      const runOverlap = Math.max(0, Math.min(right, rectRight) - Math.max(left, rect.x))
      const aligned = Math.abs(rect.x - left) <= height * 1.5 || Math.abs(rectRight - right) <= height * 1.5
      const connected = runOverlap >= Math.min(workingWidth, rect.width) * 0.55
      if ((!aligned && !connected) || rect.width > Math.max(initialWidth, workingWidth) * 1.9) continue
      const nextLeft = Math.min(left, rect.x)
      const nextRight = Math.max(right, rectRight)
      if (nextLeft !== left || nextRight !== right) { left = nextLeft; right = nextRight; changed = true }
    }
    if (!changed) break
  }
  return { left, right, padding: Math.max(0.75, height * 0.2) }
}

function wordBelongsToFlow(word: WordBox, flow: TextFlowBounds): boolean {
  const rect = word.rect
  const left = flow.left - flow.padding
  const right = flow.right + flow.padding
  const overlap = Math.max(0, Math.min(right, rect.x + rect.width) - Math.max(left, rect.x))
  if (overlap <= 0) return false
  if (rect.x >= left && rect.x + rect.width <= right) return true
  const flowWidth = Math.max(1, right - left)
  const runWidth = Math.max(1, rect.width)
  // Narrow formula fragments inside the flow are retained. A full-width
  // caption or a graph label run that merely touches one column is rejected.
  return overlap / runWidth >= 0.55 || (runWidth <= flowWidth * 1.12 && overlap / flowWidth >= 0.08)
}

export function textSelectionBetween(words: WordBox[], anchor: TextPosition, focus: TextPosition, order: 'geometry' | 'reading' = 'geometry'): { text: string; rects: PdfRect[] } | undefined {
  const cell=words[anchor.wordIndex]?.tableCell, bounds=words[anchor.wordIndex]?.tableCellRect
  if(order === 'geometry' && cell!==undefined && bounds) {
    const members=orderedCellWords(words,cell)
    const local=members.map(({word},order)=>({...word,order,tableCell:undefined,tableCellRect:undefined,column:0,columnAmbiguous:false,visualBlock:0,visualRegion:0}))
    const a={wordIndex:members.findIndex(m=>m.index===anchor.wordIndex),offset:anchor.offset}
    const b=members.findIndex(m=>m.index===focus.wordIndex)
    const focusPoint=caretForTextPosition(words,focus)||{x:bounds.x,y:bounds.y}
    const target=b<0 ? cellCaretAtPoint(local,focusPoint,bounds) : {...focus,wordIndex:b}
    if(!target)return undefined
    const selected=textSelectionBetween(local,a,target)
    if(!selected)return undefined
    selected.rects=selected.rects.flatMap(r=>{const x=Math.max(r.x,bounds.x),y=Math.max(r.y,bounds.y),right=Math.min(r.x+r.width,bounds.x+bounds.width),bottom=Math.min(r.y+r.height,bounds.y+bounds.height);return right>x&&bottom>y?[{x,y,width:right-x,height:bottom-y}]:[]})
    return selected
  }
  const region = words[anchor.wordIndex]?.visualRegion
  if (order === 'geometry' && region !== undefined && words[anchor.wordIndex]?.tableCell === undefined) {
    const members = words.map((word, index) => ({ word, index })).filter(({ word }) => word.visualRegion === region)
      .sort((a, b) => Math.abs(a.word.rect.y - b.word.rect.y) > Math.min(a.word.rect.height, b.word.rect.height) * .5 ? a.word.rect.y - b.word.rect.y : (a.word.rtl ? -1 : 1) * (a.word.rect.x - b.word.rect.x))
    // A visual region defines its own reading flow independently of the page gutters.
    const local = members.map(({ word }, order) => ({ ...word, order, visualRegion: undefined, column: 0, columnBoundaries: [], columnAmbiguous: false, visualBlock: undefined }))
    const a = { ...anchor, wordIndex: members.findIndex(member => member.index === anchor.wordIndex) }
    const focusPoint = caretForTextPosition(words, focus)
    const b = members.findIndex(member => member.index === focus.wordIndex)
    const target = b >= 0 ? { ...focus, wordIndex: b } : focusPoint && textCaretAtPoint(local, focusPoint)
    return target ? textSelectionBetween(local, a, target) : undefined
  }
  if (order === 'geometry' && words[anchor.wordIndex]?.visualRegion === undefined && words[focus.wordIndex]?.visualRegion === undefined) {
    const body = words.filter(word => word.visualRegion === undefined && word.tableCell === undefined)
    const columns = new Set(body.map(word => word.column).filter(column => column !== undefined))
    if (columns.size <= 1 && body.some(word => word.columnAmbiguous || word.visualBlock !== undefined)) {
      return textSelectionBetween(words.map(word => word.visualRegion === undefined && word.tableCell === undefined
        ? { ...word, column: 0, columnAmbiguous: false, visualBlock: undefined } : word), anchor, focus)
    }
  }
  if (!words.length || comparePosition(anchor, focus) === 0) return undefined
  const anchorWord=words[anchor.wordIndex],focusWord=words[focus.wordIndex]
  const spanningBlock=anchorWord?.visualBlock!==undefined&&anchorWord.visualBlock===focusWord?.visualBlock&&words.some(word=>word.visualBlock===anchorWord.visualBlock&&word.columnAmbiguous)
  // Crossing ordinary columns follows reading order, even when a stale caption block joins both paragraphs.
  if(order==='geometry'&&anchorWord&&focusWord&&anchorWord.column!==undefined&&focusWord.column!==undefined&&anchorWord.column!==focusWord.column
    &&!anchorWord.columnAmbiguous&&!focusWord.columnAmbiguous&&!spanningBlock&&anchorWord.visualRegion===undefined&&focusWord.visualRegion===undefined){
    if (anchorWord.bodyBand !== undefined && focusWord.bodyBand !== undefined) {
      const low = Math.min(anchorWord.bodyBand, focusWord.bodyBand)
      const high = Math.max(anchorWord.bodyBand, focusWord.bodyBand)
      const body = words.filter(word => word.bodyBand !== undefined && word.bodyBand >= low && word.bodyBand <= high)
        .sort((a, b) => a.bodyBand! - b.bodyBand!)
      return textSelectionBetween(body, {...anchor, wordIndex: body.indexOf(anchorWord)}, {...focus, wordIndex: body.indexOf(focusWord)}, 'reading')
    }
    return textSelectionBetween(words,anchor,focus,'reading')
  }
  const [start, end] = comparePosition(anchor, focus) < 0 ? [anchor, focus] : [focus, anchor]
  const anchorColumn = words[anchor.wordIndex]?.column
  const focusColumn = words[focus.wordIndex]?.column
  const constrainedColumn = anchorColumn !== undefined && anchorColumn === focusColumn ? anchorColumn : undefined
  const hasColumnEndpoints = anchorColumn !== undefined && focusColumn !== undefined
  const pieces: string[] = [], rects: PdfRect[] = [], rectColumns: Array<number | string | undefined> = [], rectBaselines: Array<number | undefined> = []
  const startWord = words[start.wordIndex], endWord = words[end.wordIndex]
  if (!startWord || !endWord) return undefined
  const lineHeight = (word: WordBox) => (word.dropCapLine || word.rect).height
  const endpointHeight = Math.max(lineHeight(startWord), lineHeight(endWord))
  // Small scripts/fraction parts belong to the nearest adjacent body row.
  // Their glyph tops may sit outside the drag band; neither band clipping nor
  // reading order should treat a denominator as the start of the following row.
  const visualY = new Map<WordBox, number>()
  for (const word of words) {
    let nearest: WordBox | undefined, distance = Number.POSITIVE_INFINITY
    if (order === 'geometry' && word.baselineY !== undefined && word.rect.height < endpointHeight * 0.82) {
      for (const candidate of words) {
        if (candidate.column !== word.column || candidate.baselineY === undefined || candidate.rect.height < endpointHeight * 0.82) continue
        const gap = Math.max(candidate.rect.x - word.rect.x - word.rect.width, word.rect.x - candidate.rect.x - candidate.rect.width, 0)
        const dy = Math.abs(candidate.rect.y + candidate.rect.height / 2 - word.rect.y - word.rect.height / 2)
        if (gap <= endpointHeight * 1.6 && dy <= endpointHeight && dy < distance) { nearest = candidate; distance = dy }
      }
    }
    visualY.set(word, word.dropCapLine?.y ?? nearest?.rect.y ?? word.rect.y)
  }
  const rowY = (word: WordBox): number => visualY.get(word)!
  const endpointYGap = Math.abs(rowY(startWord) - rowY(endWord))
  const sameColumnBand = anchorColumn !== undefined && anchorColumn === focusColumn
  const readingDirection = startWord.rtl || endWord.rtl ? -1 : 1
  const visualOrder = (left: WordBox, right: WordBox): number => {
    const height = Math.max(lineHeight(left), lineHeight(right), endpointHeight)
    const yDifference = rowY(left) - rowY(right)
    // Stacked parts at the same x read top-to-bottom, before the following prose.
    const horizontalOverlap = Math.min(left.rect.x + left.rect.width, right.rect.x + right.rect.width) - Math.max(left.rect.x, right.rect.x)
    if (Math.abs(yDifference) <= height * 0.55 && horizontalOverlap > Math.min(left.rect.width, right.rect.width) * 0.5) return left.rect.y - right.rect.y || left.rect.x - right.rect.x || left.order - right.order
    return Math.abs(yDifference) <= height * 0.55 ? readingDirection * (left.rect.x - right.rect.x) || left.order - right.order : yDifference || readingDirection * (left.rect.x - right.rect.x) || left.order - right.order
  }
  const regionId = startWord.visualRegion !== undefined && startWord.visualRegion === endWord.visualRegion ? startWord.visualRegion : undefined
  const blockId = startWord.visualBlock !== undefined && startWord.visualBlock === endWord.visualBlock ? startWord.visualBlock : undefined
  // Older callers and synthetic documents may not carry visualBlock metadata.
  // A range whose endpoints and every occupied row are gutter-crossing is still
  // unambiguously a visual block (captions, wide equations, or table labels).
  const minY = Math.min(rowY(startWord), rowY(endWord)) - endpointHeight * 0.35
  const maxY = Math.max(rowY(startWord), rowY(endWord)) + endpointHeight * 0.35
  const fallbackRows = new Map<number, WordBox[]>()
  words.forEach((word) => {
    if (word.rect.y < minY || word.rect.y > maxY) return
    const row = [...fallbackRows.keys()].find((key) => Math.abs(key - word.rect.y) <= endpointHeight * 0.55)
    if (row === undefined) fallbackRows.set(word.rect.y, [word])
    else fallbackRows.get(row)!.push(word)
  })
  const fallbackVisualBlock = blockId === undefined && startWord.columnAmbiguous && endWord.columnAmbiguous && [...fallbackRows.values()].every((row) => row.some((word) => word.columnAmbiguous))
  const useVisualBlock = regionId !== undefined || blockId !== undefined || fallbackVisualBlock
  const sameVisualRow = endpointHeight > 0 && endpointYGap <= endpointHeight * 0.55
  const sourceOrderLow = Math.min(startWord.order, endWord.order), sourceOrderHigh = Math.max(startWord.order, endWord.order)
  const sourceRangeStaysInBand = sameVisualRow && words.every((word) => word.order < sourceOrderLow || word.order > sourceOrderHigh || (word.rect.y >= minY && word.rect.y <= maxY))
  const hasStructuralEndpoint = startWord.columnAmbiguous || endWord.columnAmbiguous || startWord.visualBlock !== undefined || endWord.visualBlock !== undefined
  // A wide heading/author endpoint can belong to a different visual block from
  // its other endpoint. The word list is column-major, so an index range would
  // otherwise absorb the intervening body column. The same applies when a
  // detected column boundary splits one source row into separate runs.
  const useCrossColumnStructuralBand = blockId === undefined && anchorColumn !== undefined && focusColumn !== undefined && anchorColumn !== focusColumn && endpointHeight > 0 && (startWord.columnAmbiguous || endWord.columnAmbiguous || sameVisualRow && sourceRangeStaysInBand)
  const useStructuralBand = useVisualBlock || useCrossColumnStructuralBand
  // Explicit single-column layout already defines the reading flow. Endpoint
  // run widths must not clip longer intervening lines or mixed-font suffixes.
  const singleColumn = startWord.columnBoundaries?.length === 0 && endWord.columnBoundaries?.length === 0
    && words.every(word => word.visualRegion !== undefined || word.tableCell !== undefined || word.column === anchorColumn)
  const flowBounds = order === 'reading' || useStructuralBand || hasStructuralEndpoint || singleColumn ? undefined : textFlowBounds(words, startWord, endWord, rowY)
  const bandWords = order === 'geometry' && !flowBounds ? words.filter((word) => word.column === anchorColumn && rowY(word) >= minY && rowY(word) <= maxY) : []
  const bandLeft = bandWords.length ? Math.min(...bandWords.map((word) => word.rect.x)) : Math.min(startWord.rect.x, endWord.rect.x)
  const bandRight = bandWords.length ? Math.max(...bandWords.map((word) => word.rect.x + word.rect.width)) : Math.max(startWord.rect.x + startWord.rect.width, endWord.rect.x + endWord.rect.width)
  // Cross-page carets already delimit a reading range; geometric expansion can spill into another column.
  const visualBandIndices = order === 'reading' ? undefined : useStructuralBand
    ? words.map((word, index) => ({ word, index })).filter(({ word }) => regionId !== undefined ? word.visualRegion === regionId : blockId !== undefined
      ? word.visualBlock === blockId && (constrainedColumn===undefined||spanningBlock||word.column===constrainedColumn)
      : useCrossColumnStructuralBand
        ? word.rect.y >= minY && word.rect.y <= maxY
        : word.rect.y >= minY && word.rect.y <= maxY && [...fallbackRows.values()].some((row) => row.includes(word) && row.some((candidate) => candidate.columnAmbiguous))).sort((left, right) => visualOrder(left.word, right.word)).map(({ index }) => index)
    // Use geometry even for one row: a formula's EOL flags and tiny baseline
    // differences can serialize the row's suffix before its prefix.
    : sameColumnBand && endpointHeight > 0
      ? words.map((word, index) => ({ word, index })).filter(({ word }) => {
        // Geometry can repair a scrambled content stream, but it must not let
        // a widened flow corridor pull an adjacent column back into the
        // selection.  A tiny formula glyph may be classified with the other
        // column even though it visibly sits inside this paragraph, so retain
        // such fragments only when their centre stays inside the unexpanded
        // endpoint-run corridor.  Full prose from the other side of the gutter
        // (the adjacent-column regression fixture) remains outside that seed corridor.
        if (word.column !== anchorColumn && startWord.textRunRect && endWord.textRunRect) {
          const seedLeft = Math.min(startWord.textRunRect.x, endWord.textRunRect.x)
          const seedRight = Math.max(startWord.textRunRect.x + startWord.textRunRect.width, endWord.textRunRect.x + endWord.textRunRect.width)
          const centre = word.rect.x + word.rect.width / 2
          const seedPadding = endpointHeight * 0.35
          if (centre < seedLeft - seedPadding || centre > seedRight + seedPadding) return false
        }
        const y = rowY(word)
        return y >= minY && y <= maxY && (flowBounds ? wordBelongsToFlow(word, flowBounds) : word.rect.x + word.rect.width >= bandLeft && word.rect.x <= bandRight)
      }).sort((left, right) => visualOrder(left.word, right.word)).map(({ index }) => index)
      : undefined
  const selectionEntries = visualBandIndices?.length
    ? (() => {
      const visualStart = visualBandIndices.indexOf(start.wordIndex), visualEnd = visualBandIndices.indexOf(end.wordIndex)
      if (visualStart < 0 || visualEnd < 0) return []
      const low = Math.min(visualStart, visualEnd), high = Math.max(visualStart, visualEnd)
      const lowPosition = visualStart <= visualEnd ? start : end
      const highPosition = visualStart <= visualEnd ? end : start
      return visualBandIndices.slice(low, high + 1).map((wordIndex) => ({ wordIndex, from: wordIndex === lowPosition.wordIndex ? lowPosition.offset : 0, to: wordIndex === highPosition.wordIndex ? highPosition.offset : characterCount(words[wordIndex]) }))
    })()
    : Array.from({ length: end.wordIndex - start.wordIndex + 1 }, (_value, index) => {
      const wordIndex = start.wordIndex + index
      return { wordIndex, from: wordIndex === start.wordIndex ? start.offset : 0, to: wordIndex === end.wordIndex ? end.offset : Array.from(words[wordIndex]?.text || '').length }
    })
  let previousWord: WordBox | undefined
  for (const entry of selectionEntries) {
    const wordIndex = entry.wordIndex
    const word = words[wordIndex]
    const useVisualBand = Boolean(visualBandIndices?.length)
    if (word?.tableCell !== undefined || word?.visualRegion !== words[anchor.wordIndex]?.visualRegion) continue
    // Column-major traversal must not pull the other half of an earlier spanning equation into body text.
    const equation = word?.ruledEquation
    if (equation && !startWord.ruledEquation && !endWord.ruledEquation &&
      (equation.bottom <= Math.min(startWord.rect.y, endWord.rect.y) ||
       equation.top >= Math.max(startWord.rect.y + startWord.rect.height, endWord.rect.y + endWord.rect.height))) continue
    if (!useStructuralBand && word?.visualBlock !== undefined && word.visualBlock !== startWord.visualBlock && word.visualBlock !== endWord.visualBlock && rowY(word) < minY && (order==='geometry'||word.columnAmbiguous)) continue
    if (!word || (order === 'geometry' && ((!useVisualBand && flowBounds !== undefined && !wordBelongsToFlow(word, flowBounds)) || (!useVisualBand && flowBounds === undefined && constrainedColumn !== undefined && word.column !== constrainedColumn) || (!useVisualBand && flowBounds === undefined && hasColumnEndpoints && word.columnAmbiguous && wordIndex !== start.wordIndex && wordIndex !== end.wordIndex)))) continue
    const chars = Array.from(selectionWordText(word)), count = Math.max(1, chars.length)
    const from = wordIndex === start.wordIndex || wordIndex === end.wordIndex ? Math.max(0, Math.min(count, entry.from)) : 0
    const to = wordIndex === start.wordIndex || wordIndex === end.wordIndex ? Math.max(0, Math.min(count, entry.to)) : count
    if (to <= from) continue
    const piece = chars.slice(from, to).join('')
    if (pieces.length && !previousWord?.dropCapLine && !/\s$/u.test(pieces.at(-1)!) && !/^\s/u.test(piece)) pieces.push(' ')
    pieces.push(piece)
    previousWord = word
    // A synthetic gap is a caret stop, not another glyph in a PDF markup quad.
    // Adjacent selected words already cover their intervening space on union.
    const glyphs = Array.from(word.text).length
    const left = boundaryAt(word, from), right = boundaryAt(word, from < glyphs ? Math.min(to, glyphs) : to)
    const display = word.selectionRect || word.rect
    rects.push({ x: word.rect.x + Math.min(left, right), y: display.y, width: Math.abs(right - left), height: display.height })
    rectColumns.push(word.columnAmbiguous && word.visualBlock !== undefined ? `block:${word.visualBlock}` : word.column)
    rectBaselines.push(word.baselineY)
  }
  if (!rects.length) return undefined
  const lines: PdfRect[] = []
  const lineColumns: Array<number | string | undefined> = []
  for (const [index, rect] of rects.entries()) {
    const column = rectColumns[index]
    const previous = lines.at(-1)
    const horizontalGap = previous ? Math.max(previous.x - (rect.x + rect.width), rect.x - (previous.x + previous.width), 0) : Number.POSITIVE_INFINITY
    const previousBaseline = rectBaselines[index - 1]
    const baseline = rectBaselines[index]
    // A fraction's numerator, denominator and subscript can overlap the
    // vertical band of adjacent prose.  Their rectangles must remain
    // independent: merging only by top-coordinate moves the resulting
    // highlight below one token and over the next row. PDF text transforms
    // provide a stable baseline for ordinary same-line words; retain the
    // geometric fallback for synthetic/legacy words without that metadata.
    const sameBaseline = Boolean(previous) && (previousBaseline === undefined || baseline === undefined
      ? Math.abs(previous!.y - rect.y) < Math.max(previous!.height, rect.height) * 0.55
      : Math.abs(previousBaseline - baseline) <= Math.max(0.5, Math.min(previous!.height, rect.height) * 0.18))
    // Only join neighboring fragments on the same visual line. A full-width
    // union across a column gutter makes a selection appear to include text
    // from the other column, especially around short formula glyphs.
    if (previous && lineColumns.at(-1) === column && sameBaseline && horizontalGap <= Math.max(previous.height, rect.height) * 1.6) {
      const right = Math.max(previous.x + previous.width, rect.x + rect.width)
      const bottom = Math.max(previous.y + previous.height, rect.y + rect.height)
      previous.x = Math.min(previous.x, rect.x); previous.y = Math.min(previous.y, rect.y)
      previous.width = right - previous.x; previous.height = bottom - previous.y
    } else { lines.push({ ...rect }); lineColumns.push(column) }
  }
  return { text: normalizeTextSpacing(pieces.join('')), rects: lines }
}

export function textSelectionForQuery(words: WordBox[], query: string, options: TextQueryOptions = {}): { text: string; rects: PdfRect[] } | undefined {
  const { occurrence = 0, caseSensitive = false, ignoreWhitespace = false, includeAllMatchedWords = false, matchScore, normalizeCharacter } = options
  const indexed: Array<{ char: string; start: TextPosition; end: TextPosition }> = []
  const comparable = (char: string) => {
    const normalized = normalizeCharacter ? normalizeCharacter(char) : char
    const value = caseSensitive ? normalized : normalized.toLocaleLowerCase()
    return ignoreWhitespace ? value.replace(/\s/gu, '') : value
  }
  const append = (char: string, start: TextPosition, end: TextPosition) => {
    for (const normalizedChar of comparable(char)) indexed.push({ char: normalizedChar, start, end })
  }
  const entries = words.map((word, wordIndex) => ({ word, wordIndex }))
  const spanningBlocks = new Set(words.filter(word => word.columnAmbiguous && word.visualBlock !== undefined).map(word => word.visualBlock!))
  const emitted = new Set<number>()
  const readingOrder = entries.flatMap(entry => {
    const block = entry.word.visualBlock
    if (block === undefined || !spanningBlocks.has(block)) return [entry]
    if (emitted.has(block)) return []
    emitted.add(block)
    return entries.filter(value => value.word.visualBlock === block).sort((a, b) => {
      const dy = (a.word.baselineY ?? a.word.rect.y) - (b.word.baselineY ?? b.word.rect.y)
      return Math.abs(dy) > Math.min(a.word.rect.height, b.word.rect.height) * .18 ? dy : (a.word.rtl && b.word.rtl ? -1 : 1) * (a.word.rect.x - b.word.rect.x)
    })
  })
  const indexOrder = (order: typeof entries) => {
    indexed.length = 0
    order.forEach(({ word, wordIndex }, index) => {
      const previous = order[index - 1]
      if (previous && !previous.word.spaceAfter) append(' ', { wordIndex: previous.wordIndex, offset: Array.from(previous.word.text).length }, { wordIndex, offset: 0 })
      Array.from(selectionWordText(word)).forEach((char, offset) => append(char, { wordIndex, offset }, { wordIndex, offset: offset + 1 }))
    })
  }
  const normalizedNeedle = Array.from(query.trim().replace(/\s+/gu, ' '), comparable).join('')
  if (!normalizedNeedle || !entries.length) return undefined
  let start = -1
  // AI blocks may already have their own reading order. Preserve their exact
  // quotes first, then repair page-wide queries crossing a spanning caption.
  for (const order of [entries, readingOrder]) {
    indexOrder(order)
    const source = indexed.map(entry => entry.char).join('')
    let cursor = 0, bestScore = Infinity
    for (let index = 0; matchScore || index <= occurrence; index++) {
      const match = source.indexOf(normalizedNeedle, cursor)
      if (match < 0) break
      cursor = match + Math.max(1, normalizedNeedle.length)
      if (matchScore) {
        const score = matchScore(words[indexed[match].start.wordIndex])
        if (score < bestScore) { start = match; bestScore = score }
        if (bestScore === 0) break
      } else if (index === occurrence) start = match
    }
    if (start >= 0) break
  }
  if (start < 0) return undefined
  const first = indexed[start], last = indexed[start + normalizedNeedle.length - 1]
  if (!first || !last) return undefined
  // Exact model/search quotes already define their source range. Automatic
  // annotations may opt out of pointer-drag flow cropping so a wider line or
  // formula inside that exact range cannot silently lose matched words.
  const selectionWords = includeAllMatchedWords
    ? words.map((word) => ({ ...word, column: undefined, columnAmbiguous: false, visualBlock: undefined, visualRegion: undefined, tableCell: undefined, tableCellRect: undefined, textRun: undefined, textRunRect: undefined }))
    : words.map(word => word.tableCell === undefined ? word : {...word,tableCell:undefined,tableCellRect:undefined})
  return textSelectionBetween(selectionWords, first.start, last.end)
}

const fontAscentRatioCache = new Map<string, number>()

function measuredFontAscentRatio(fontFamily?: string): number | undefined {
  if (typeof document === 'undefined') return undefined
  const family = fontFamily?.trim() || 'sans-serif'
  const cached = fontAscentRatioCache.get(family)
  if (cached !== undefined) return cached
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return undefined
  context.font = `1000px ${family}`
  const metrics = context.measureText('')
  const ascent = metrics.fontBoundingBoxAscent
  const descent = Math.abs(metrics.fontBoundingBoxDescent)
  const ratio = ascent > 0 && ascent + descent > 0 ? ascent / (ascent + descent) : undefined
  if (ratio !== undefined && Number.isFinite(ratio) && ratio > 0 && ratio <= 1) {
    fontAscentRatioCache.set(family, ratio)
    return ratio
  }
  return undefined
}

function ascentRatio(style?: PdfJsTextStyle): number {
  // Use the PDF metrics before platform fallback fonts. Otherwise the same
  // page gets different rows and gutters in Chromium and in headless tests.
  const ascent = style?.ascent
  const descent = style?.descent ? Math.abs(style.descent) : 0
  const extent = ascent && ascent > 0 ? ascent + descent : 0
  // A symbol font may have a valid ascent and an unrelated extreme descender.
  // Preserve its actual ascent instead of scaling it down with that outlier.
  if (ascent && ascent >= .5 && ascent <= 1.2) return ascent
  if (ascent && ascent > 0 && descent > 0 && (extent < 0.5 || extent > 1.5)) return ascent / extent
  if (ascent && ascent > 0) return ascent
  if (style?.descent) return 1 + style.descent
  return measuredFontAscentRatio(style?.fontFamily) ?? 0.8
}

function itemRect(item: TextItem, style: PdfJsTextStyle | undefined, viewportTransform: Matrix): { rect: PdfRect; fontHeight: number; origin: PdfPoint } {
  const transform = multiplyMatrix(viewportTransform, item.transform as Matrix)
  const angle = Math.atan2(transform[1], transform[0])
  const fontHeight = Math.max(1, Math.hypot(transform[2], transform[3]))
  const ascent = fontHeight * ascentRatio(style)
  const left = transform[4] + ascent * Math.sin(angle)
  const top = transform[5] - ascent * Math.cos(angle)
  const horizontalScale = Math.max(0.0001, Math.hypot(viewportTransform[0], viewportTransform[1]))
  const width = Math.max(1, item.width * horizontalScale)
  const direction = { x: Math.cos(angle), y: Math.sin(angle) }
  const down = { x: -Math.sin(angle), y: Math.cos(angle) }
  const corners = [
    { x: left, y: top },
    { x: left + direction.x * width, y: top + direction.y * width },
    { x: left + down.x * fontHeight, y: top + down.y * fontHeight },
    { x: left + direction.x * width + down.x * fontHeight, y: top + direction.y * width + down.y * fontHeight }
  ]
  const xs = corners.map((point) => point.x), ys = corners.map((point) => point.y)
  return { rect: { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }, fontHeight, origin: { x: left, y: top } }
}

export function textItemsToEditableRegions(items: TextItem[], styles: Record<string, PdfJsTextStyle>, viewportTransform: Matrix, fontDetails: Record<string, PdfFontDetails> = {}, columnBoundaries: number[] = []): EditableTextRegion[] {
  const nativeFonts = Object.fromEntries(Object.entries(fontDetails).flatMap(([name, details]) => details.native ? [[name, details.native]] : []))
  interface Fragment { index: number; text: string; rect: PdfRect; style: TextStyle; baselineY: number; baselineX: number; font: string; rtl: boolean; lineBreakAfter: boolean }
  interface TextLine { fragments: Fragment[]; rect: PdfRect; style: TextStyle; baselineY: number; closed: boolean }
  interface TextBlock { lines: TextLine[]; rect: PdfRect; style: TextStyle }

  const union = (left: PdfRect, right: PdfRect): PdfRect => {
    const x = Math.min(left.x, right.x), y = Math.min(left.y, right.y)
    return { x, y, width: Math.max(left.x + left.width, right.x + right.width) - x, height: Math.max(left.y + left.height, right.y + right.height) - y }
  }
  // Resource names change across subsets and reprints of the same typeface.
  // Keep distinct physical typefaces and each fragment's source binding.
  const typefaces = new Map<string, string>()
  for (const details of Object.values(fontDetails)) for (const name of [details.loadedName, details.name]) if (name) typefaces.set(name, (details.name || name).replace(/^(?:[A-Z]{6}[+_])+/, '').replace(/-PDFuckEdi(?:t-[\da-f]+)?$/, ''))
  const compatible = (left: TextStyle, right: TextStyle): boolean => left.font === right.font && (!left.sourceFont || !right.sourceFont || left.sourceFont === right.sourceFont || typefaces.has(left.sourceFont) && typefaces.get(left.sourceFont) === typefaces.get(right.sourceFont)) && left.bold === right.bold && left.italic === right.italic && Math.abs(left.size - right.size) <= Math.max(0.75, Math.max(left.size, right.size) * 0.08)

  const fragments: Fragment[] = items.flatMap((item, index) => {
    if (!item.str.trim()) return []
    const pdfStyle = styles[item.fontName]
    const details = fontDetails[item.fontName]
    const { rect, fontHeight } = itemRect(item, pdfStyle, viewportTransform)
    const transform = multiplyMatrix(viewportTransform, item.transform as Matrix)
    const baselineY = transform[5]
    const fontDescription = `${pdfStyle?.fontFamily || ''} ${details?.name || ''}`
    return [{
      index,
      text: item.str,
      rect,
      baselineY,
      baselineX: transform[4],
      font: item.fontName,
      rtl: item.dir === 'rtl',
      lineBreakAfter: Boolean(item.hasEOL),
      style: {
        font: normalizeFontFamily(details?.name, pdfStyle?.fontFamily),
        sourceFont: details?.native?.type3 ? details.name : details?.loadedName || details?.name || pdfStyle?.fontFamily,
        size: fontHeight,
        color: '#182033',
        bold: details?.bold ?? /bold|black|heavy|semibold|demi|medi/i.test(fontDescription),
        italic: details?.italic ?? /italic|oblique/i.test(fontDescription),
        align: 'left' as const,
        lineHeight: 1.25 as const,
        paragraphBefore: 0,
        paragraphAfter: 0,
        letterSpacing: 0,
        horizontalScale: 100
      }
    }]
  }).sort((left, right) => left.baselineY - right.baselineY || left.rect.x - right.rect.x)

  // Process neighbors in reading order even when fallback fonts have slightly different baselines.
  for (let start = 0; start < fragments.length;) {
    const first = fragments[start]
    let end = start + 1
    while (end < fragments.length && fragments[end].baselineY - first.baselineY <= first.style.size * .2) end++
    const row = fragments.slice(start, end).sort((a, b) => a.rect.x - b.rect.x)
    for (const [index, fragment] of row.entries()) fragments[start + index] = fragment
    start = end
  }
  const acrossGutter = (a: PdfRect, b: PdfRect) => columnBoundaries.some(x =>
    a.x + a.width <= x && b.x >= x || b.x + b.width <= x && a.x >= x)
  const lines: TextLine[] = []
  for (const fragment of fragments) {
    const smallFragment = Array.from(fragment.text.trim()).length <= 2
    const gapFrom = (neighbor: Fragment) => Math.max(neighbor.rect.x - fragment.rect.x - fragment.rect.width, fragment.rect.x - neighbor.rect.x - neighbor.rect.width)
    const candidate = lines
      .flatMap((line) => {
        const smallestSize = Math.min(line.style.size, fragment.style.size)
        const baselineDistance = Math.abs(line.baselineY - fragment.baselineY)
        if (baselineDistance > Math.max(.9, smallestSize * .24)) return []
        const nearest = line.fragments.reduce((best, item) => Math.abs(gapFrom(item)) < Math.abs(gapFrom(best)) ? item : best)
        const gap = gapFrom(nearest)
        if (gap > smallestSize * 3 || acrossGutter(line.rect, fragment.rect)) return []
        if (gap > 0) {
          const combined = union(line.rect, fragment.rect)
          if (lines.some(other => other !== line && rectsOverlap(other.rect, combined, .5))) return []
        }
        // Adjacent scripts often alternate PDF fonts within a single word or sentence.
        const hanging = /[，。：；）】]$/u.test(nearest.text) || /^[（【]/u.test(fragment.text)
        const emphasis = nearest.style.bold !== fragment.style.bold || nearest.style.italic !== fragment.style.italic
        const inline = baselineDistance <= smallestSize * .12 && /[\p{L}\p{N}]/u.test(nearest.text) && /[\p{L}\p{N}]/u.test(fragment.text)
        const wordGap = emphasis && inline && !line.closed ? .9 : .5
        if (nearest.rtl === fragment.rtl && gap >= -smallestSize * (hanging ? .6 : .25) && gap <= smallestSize * wordGap &&
            Math.abs(nearest.style.size - fragment.style.size) <= smallestSize * .1 &&
            (inline || !line.closed && !emphasis)) {
          return [{ line, distance: Math.abs(gap) + baselineDistance }]
        }
        const compact = smallFragment || Array.from(nearest.text.trim()).length <= 2
        const detachedGlyph = compact && baselineDistance <= Math.max(.65, smallestSize * .15) &&
          Math.abs(line.style.size - fragment.style.size) <= Math.max(1, smallestSize * .15) &&
          gap >= -smallestSize * .25 && gap <= smallestSize * .38 &&
          (/^[\p{P}\p{S}]{1,2}$/u.test(fragment.text.trim()) || /^[\p{P}\p{S}]{1,2}$/u.test(nearest.text.trim()) ||
            line.style.font === fragment.style.font && fragment.style.bold === line.style.bold && fragment.style.italic === line.style.italic)
        if (detachedGlyph) return [{ line, distance: Math.abs(gap) + baselineDistance }]
        if (line.closed || !compatible(line.style, fragment.style)) return []
        const spaces = items.slice(Math.min(nearest.index, fragment.index) + 1, Math.max(nearest.index, fragment.index))
        const explicitSpace = spaces.length > 0 && spaces.every((item) => Boolean(item.str) && !item.str.trim() && !item.hasEOL)
        return gap >= -smallestSize * .45 && gap <= smallestSize * (explicitSpace ? 3 : 1.2)
          ? [{ line, distance: Math.abs(gap) + baselineDistance }] : []
      })
      .sort((left, right) => left.distance - right.distance)[0]?.line
    if (candidate) {
      candidate.fragments.push(fragment)
      candidate.rect = union(candidate.rect, fragment.rect)
    } else lines.push({ fragments: [fragment], rect: { ...fragment.rect }, style: fragment.style, baselineY: fragment.baselineY, closed: fragment.lineBreakAfter })
    if (candidate) candidate.closed = candidate.closed || fragment.lineBreakAfter
  }
  lines.forEach((line) => line.fragments.sort((left, right) => (line.fragments[0].rtl ? -1 : 1) * (left.rect.x - right.rect.x)))
  lines.sort((left, right) => left.baselineY - right.baselineY || left.rect.x - right.rect.x)

  const blocks: TextBlock[] = []
  for (const line of lines) {
    const candidate = blocks
      .map((block) => {
        const previous = block.lines.at(-1)!
        if (acrossGutter(block.rect, line.rect) || !compatible(previous.style, line.style)) return undefined
        const verticalGap = line.rect.y - previous.rect.y - previous.rect.height
        const maxGap = Math.max(previous.style.size, line.style.size)
        if (verticalGap < -Math.min(previous.rect.height, line.rect.height) * 0.2 || verticalGap > maxGap) return undefined
        const leftDistance = Math.abs(previous.rect.x - line.rect.x)
        const rightDistance = Math.abs((previous.rect.x + previous.rect.width) - (line.rect.x + line.rect.width))
        const centerDistance = Math.abs((previous.rect.x + previous.rect.width / 2) - (line.rect.x + line.rect.width / 2))
        const overlap = Math.max(0, Math.min(previous.rect.x + previous.rect.width, line.rect.x + line.rect.width) - Math.max(previous.rect.x, line.rect.x))
        const overlapRatio = overlap / Math.max(1, Math.min(previous.rect.width, line.rect.width))
        const size = Math.max(previous.style.size, line.style.size)
        if (block.lines.length === 1 && previous.rect.width < line.rect.width * .5 && leftDistance > size * 2.2) return undefined
        // A fresh indentation after a vertical gap starts a new paragraph.
        // Joining it made one edit unexpectedly typeset the rest of the page.
        if (line.rect.x > block.rect.x + size * .8) return undefined
        if (Math.min(previous.rect.width, line.rect.width) < size * 3 && Math.max(previous.rect.width, line.rect.width) > size * 6 && leftDistance > size * 2.2) return undefined
        // A paragraph normally keeps one edge aligned (including justified
        // lines). A mere partial overlap is not enough: in a two-column page
        // a short line from the neighboring column can otherwise be absorbed
        // into the current block when its baseline is slightly offset.
        const alignedEdge = leftDistance <= size * 2.2 || rightDistance <= size * 2.2
        const centeredLine = centerDistance <= size * 1.6 && overlapRatio >= 0.6
        const related = alignedEdge || centeredLine
        if (!related) return undefined
        // The bounding box of a paragraph must not swallow a label, column or superscript.
        const combined = union(block.rect, line.rect)
        if (lines.some(other => other !== line && rectsOverlap(combined, other.rect, .5) && !block.lines.includes(other))) return undefined
        return { block, score: Math.max(0, verticalGap) * 4 + Math.min(leftDistance, rightDistance, centerDistance) }
      })
      .filter((value): value is { block: TextBlock; score: number } => Boolean(value))
      .sort((left, right) => left.score - right.score)[0]?.block
    if (candidate) {
      candidate.lines.push(line)
      candidate.rect = union(candidate.rect, line.rect)
    } else blocks.push({ lines: [line], rect: { ...line.rect }, style: { ...line.style } })
  }

  return blocks
    .sort((left, right) => left.rect.y - right.rect.y || left.rect.x - right.rect.x)
    .map((block, blockIndex) => {
      const lineText = block.lines.map((line) => line.fragments.reduce((value, fragment, index, all) => {
        if (!index) return fragment.text
        const previous = all[index - 1]
        const gap = line.fragments[0].rtl ? previous.rect.x - fragment.rect.x - fragment.rect.width : fragment.rect.x - previous.rect.x - previous.rect.width
        const needsSpace = !/\s$/.test(value) && !/^\s/.test(fragment.text) && gap > fragment.style.size * 0.12
        return `${value}${needsSpace ? ' ' : ''}${fragment.text}`
      }, '').trim())
      const tops = block.lines.map((line) => line.rect.y)
      if (tops.length > 1) {
        const leading = tops.slice(1).map((top, index) => top - tops[index]).sort((left, right) => left - right)
        const ratio = leading[Math.floor(leading.length / 2)] / Math.max(1, block.style.size)
        block.style.lineHeight = ratio
        const lefts = block.lines.map((line) => line.rect.x), rights = block.lines.map((line) => line.rect.x + line.rect.width), centers = block.lines.map((line) => line.rect.x + line.rect.width / 2)
        const spread = (values: number[]) => Math.max(...values) - Math.min(...values)
        const indented = lefts[0] - lefts[1] > block.style.size * .7 && spread(lefts.slice(1)) < block.style.size * .4
        if (indented) block.style.align = 'left'
        else if (spread(centers) < block.style.size * 0.4 && spread(lefts) > block.style.size * 0.7) block.style.align = 'center'
        else if (spread(rights) < block.style.size * 0.4 && spread(lefts) > block.style.size * 0.7) block.style.align = 'right'
      } else block.style.lineHeight = 1
      const sourceRects = block.lines.flatMap((line) => line.fragments.map((fragment) => fragment.rect))
      const editableLines = block.lines.map((line, index) => ({ text: lineText[index], rect: { ...line.rect }, sources: line.fragments.map((fragment) => ({ text: fragment.text, font: fragment.font, x: fragment.baselineX, y: fragment.baselineY, rtl: fragment.rtl })) }))
      const rights = block.lines.slice(0, -1).map(line => line.rect.x + line.rect.width)
      const justified = rights.length >= 2 && Math.max(...rights) - Math.min(...rights) < block.style.size * .5
      return { id: `page-text-${blockIndex}-${block.lines[0].fragments[0].index}`, text: lineText.join('\n'), rect: block.rect, sourceRects, lines: editableLines, ...(Object.keys(nativeFonts).length ? { nativeFonts } : {}), style: block.style, justified }
    })
}

function textMeasure(fontSize: number, family: string, bold = false, italic = false): ((text: string) => number) | undefined {
  if (typeof document === 'undefined') return undefined
  const context = document.createElement('canvas').getContext('2d')
  if (!context) return undefined
  context.font = `${italic ? 'italic ' : ''}${bold ? '700 ' : ''}${fontSize}px ${family}`
  return (text) => context.measureText(text).width
}

export function fitTextAdvances(natural: number[], fullWidth: number, text: string): number[] {
  if (!natural.length || !Number.isFinite(fullWidth) || fullWidth <= 0) return natural
  const total = natural.reduce((sum, value) => sum + Math.max(0, value), 0)
  if (!Number.isFinite(total) || total <= 0) return natural.map(() => fullWidth / natural.length)
  const spaces = natural.flatMap((_, index) => /\s/u.test(Array.from(text)[index] || '') ? [index] : [])
  if (spaces.length) {
    const extra = (fullWidth - total) / spaces.length
    if (spaces.every(index => natural[index] + extra > 0)) return natural.map((value, index) => Math.max(0, value) + (spaces.includes(index) ? extra : 0))
  }
  const scale = fullWidth / total
  return natural.map((value) => Math.max(0, value) * scale)
}

export function positionedTextWords(items: TextItem[], styles: Record<string, PdfJsTextStyle>, viewportTransform: Matrix, fontDetails: Record<string, PdfFontDetails> = {}): WordBox[] {
  const words: WordBox[] = []
  const fontWidths = new Map<NativeTextFont, Map<string, number>>()
  let order = 0
  for (const [textRun, item] of items.entries()) {
    if (!item.str) continue
    const transform = multiplyMatrix(viewportTransform, item.transform as Matrix)
    const angle = Math.atan2(transform[1], transform[0])
    const { rect: textRunRect, fontHeight, origin } = itemRect(item, styles[item.fontName], viewportTransform)
    const left = origin.x
    const top = origin.y
    const horizontalScale = Math.max(0.0001, Math.hypot(viewportTransform[0], viewportTransform[1]))
    const fullWidth = Math.max(1, item.width * horizontalScale)
    const details = fontDetails[item.fontName]
    const fontDescription = `${styles[item.fontName]?.fontFamily || ''} ${details?.name || ''}`
    const family = fontCssFamily(normalizeFontFamily(details?.name, styles[item.fontName]?.fontFamily))
    const bold = details?.bold ?? /bold|black|heavy|semibold|demi|medi/i.test(fontDescription)
    const italic = details?.italic ?? /italic|oblique|ital/i.test(fontDescription)
    const measure = textMeasure(fontHeight, family, bold, italic)
    const characters = Array.from(item.str)
    const native = details?.native
    if (native && !fontWidths.has(native)) {
      const subsets = native.type3 ? Object.values(fontDetails).flatMap(value => value.native?.type3 && value.native.name === native.name ? [value.native] : []) : [native]
      const widths = new Map(subsets.flatMap(font => Object.entries(font.unicode).map(([code, text]) => [text, font.widths[Number(code)] * font.matrix] as const)))
      subsets.forEach(font => fontWidths.set(font, widths))
    }
    const widths = native && fontWidths.get(native)
    const naturalAdvances = widths ? characters.map(character => (widths.get(character) ?? (character === '\u3000' ? 1 : /\s/u.test(character) ? .25 : .5)) * fontHeight) : measure ? characters.map((_character, index) => {
      const end = measure(characters.slice(0, index + 1).join(''))
      const start = index ? measure(characters.slice(0, index).join('')) : 0
      return Math.max(0, end - start)
    }) : []
    const ligatures = widths ? [...widths.keys()].filter(text => Array.from(text).length > 1).sort((a, b) => b.length - a.length) : []
    if (widths && ligatures.length) for (let index = 0; index < characters.length; index++) {
      const ligature = ligatures.find(text => characters.slice(index, index + Array.from(text).length).join('') === text)
      if (!ligature) continue
      const length = Array.from(ligature).length, total = naturalAdvances.slice(index, index + length).reduce((sum, value) => sum + value, 0)
      for (let offset = 0; offset < length; offset++) naturalAdvances[index + offset] = (total ? naturalAdvances[index + offset] / total : 1 / length) * widths.get(ligature)! * fontHeight
      index += length - 1
    }
    // PDF horizontal scaling applies to the glyphs as well as the blanks.
    // Otherwise fitTextAdvances assigns all extra width to inter-word gaps.
    const stretch = Math.hypot(transform[0], transform[1]) / fontHeight
    const scaled = stretch > 0 && Math.abs(stretch - 1) > .001 ? naturalAdvances.map(width => width * stretch) : naturalAdvances
    const advances = scaled.length === characters.length ? fitTextAdvances(scaled, fullWidth, item.str) : characters.map(() => fullWidth / Math.max(1, characters.length))
    const prefixAdvances = [0]
    for (const advance of advances) prefixAdvances.push(prefixAdvances[prefixAdvances.length - 1] + advance)
    const matches = [...item.str.matchAll(/\S+/g)]
    for (const [matchIndex, match] of matches.entries()) {
      const start = Array.from(item.str.slice(0, match.index || 0)).length
      const wordCharacters = Array.from(match[0])
      const logicalOffset = prefixAdvances[start] || 0
      const width = Math.max(0.5, prefixAdvances[start + wordCharacters.length] - logicalOffset)
      const rtl = item.dir === 'rtl'
      const wordRtl = rtl && /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(match[0])
      const offset = rtl ? fullWidth - logicalOffset - width : logicalOffset
      const direction = { x: Math.cos(angle), y: Math.sin(angle) }
      const down = { x: -Math.sin(angle), y: Math.cos(angle) }
      const corners = [
        { x: left + direction.x * offset, y: top + direction.y * offset },
        { x: left + direction.x * (offset + width), y: top + direction.y * (offset + width) },
        { x: left + direction.x * offset + down.x * fontHeight, y: top + direction.y * offset + down.y * fontHeight },
        { x: left + direction.x * (offset + width) + down.x * fontHeight, y: top + direction.y * (offset + width) + down.y * fontHeight }
      ]
      const xs = corners.map((point) => point.x), ys = corners.map((point) => point.y)
      const rect = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
      const pdfStyle = styles[item.fontName]
      const cjk = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u.test(match[0])
      const ascent = ascentRatio(pdfStyle), rawDescent = Math.abs(pdfStyle?.descent || 0)
      const descent = Number.isFinite(rawDescent) && rawDescent <= .5 ? rawDescent : Math.max(0, 1-ascent)
      // Keep layout/caret metrics stable; highlight the full CJK em and valid PDF descenders.
      const upper = Math.max(ascent, cjk ? .9 : ascent), lower = Math.max(descent, cjk ? .22 : 1-ascent)
      const selectionRect = Math.abs(angle) < .01 ? { ...rect, y: transform[5] - upper * fontHeight, height: (upper + lower) * fontHeight } : rect
      const boundaries = [0, ...wordCharacters.map((_character, index) => (prefixAdvances[start + index + 1] || logicalOffset) - logicalOffset)]
      const word: WordBox = { text: match[0], order: order++, rect, selectionRect, boundaries: wordRtl ? boundaries.map(value => width - value) : boundaries, ...(wordRtl ? { rtl: true } : {}), ...(Math.abs(angle) >= .01 && !native?.vertical ? { rotated: true } : {}), baselineY: transform[5], lineBreakAfter: Boolean(item.hasEOL && matchIndex === matches.length - 1), textRun, textRunRect: { ...textRunRect } }
      const previous = words.at(-1)
      // Small caps often use a separate, smaller PDF text run after the initial.
      // A tight, aligned glyph gap is part of the word even if PDF.js emitted a space item.
      if (previous && matchIndex === 0 && !/^\s/u.test(item.str) && !previous.lineBreakAfter && !previous.rotated && !previous.rtl && !native?.vertical && Math.abs(angle) < .01 &&
        /^(?:(?:[IVXLCDM]+|\d+)\.)?[A-Z]$/u.test(previous.text) && /^[A-Za-z]{2,}/u.test(word.text) &&
        Math.abs(previous.baselineY! - transform[5]) <= fontHeight * .1) {
        const priorItem = items[previous.textRun!]
        const advance = rect.x - previous.rect.x, gap = advance - previous.rect.width
        const smaller = fontHeight < previous.rect.height * .94 && fontHeight >= previous.rect.height * .55
        const intervening = items.slice(previous.textRun! + 1, textRun)
        const sameSizeSplit = !intervening.length && Math.abs(fontHeight - previous.rect.height) <= fontHeight * .06
        if (previous.textRun !== textRun && !/\s$/u.test(priorItem.str) && intervening.every(part => !part.str.trim() && !part.hasEOL) &&
          (smaller || sameSizeSplit) && gap >= -fontHeight * .12 && gap <= fontHeight * (smaller ? .19 : .08)) {
          const totalWidth = advance + rect.width
          const right = previous.boundaries!.length - 1
          previous.boundaries = [...previous.boundaries!.slice(0, right), advance, ...boundaries.slice(1).map(value => advance + value)]
          previous.text += word.text
          previous.rect.width = totalWidth
          if (previous.selectionRect) previous.selectionRect.width = totalWidth
          previous.lineBreakAfter = word.lineBreakAfter
          continue
        }
      }
      words.push(word)
    }
  }
  return words
}

export function textItemsToWordBoxes(items: TextItem[], styles: Record<string, PdfJsTextStyle>, viewportTransform: Matrix, fontDetails: Record<string, PdfFontDetails> = {}, override?: TextLayoutOverride, graphics: PageGraphic[] = [], pageMargins?: (words: WordBox[]) => Map<WordBox, MarginRegion>): WordBox[] {
  const words = positionedTextWords(items, styles, viewportTransform, fontDetails)
  const horizontalWords = new Set(words.filter(word => !word.rotated && !fontDetails[items[word.textRun!].fontName]?.native?.vertical))
  const marginNumbers=pageLineNumbers(words,graphics)
  for(let index=words.length-1;index>=0;index--)if(marginNumbers.has(words[index]))words.splice(index,1)
  for (const [word, region] of pageMargins?.(words) ?? []) word.visualRegion = region
  const heights = words.map((word) => word.rect.height).sort((left, right) => left - right)
  const medianHeight = heights[Math.floor(heights.length / 2)] || 10
  const dropped = new Map<WordBox,WordBox>()
  // A dropped initial spans several baselines but reads with the top row.
  for (const cap of words) {
    if (cap.rect.height < medianHeight * 1.8 || !/^\p{L}$/u.test(cap.text) || cap.rotated || cap.visualRegion !== undefined) continue
    const beside = words.filter(w => w.visualRegion === undefined && w.rect.height < cap.rect.height*.65 &&
      w.rect.x >= cap.rect.x + cap.rect.width - medianHeight*.3 && w.rect.x <= cap.rect.x + cap.rect.width + medianHeight &&
      w.rect.y >= cap.rect.y - medianHeight*.6 && w.rect.y < cap.rect.y + cap.rect.height)
    const first = beside.sort((a,b) => a.rect.y-b.rect.y || a.rect.x-b.rect.x)[0]
    if (!first || !beside.some(w => w.rect.y - first.rect.y > first.rect.height*.8)) continue
    cap.dropCapLine = first.rect
    dropped.set(cap, first)
  }
  // PDF.js generally follows content-stream order, but mathematical
  // expressions are frequently emitted as independent text objects and can
  // appear before/after their surrounding prose in that order. Reconstruct
  // visual lines before assigning positions so dragging through a formula
  // follows what the user sees rather than the PDF object's serialization.
  interface WordLine { words: WordBox[]; rect: PdfRect; top: number; bottom: number; center: number; baselineY?: number; fontHeight: number; closed: boolean }
  const lines: WordLine[] = []
  const lineBounds = (line: WordLine): PdfRect => line.words.reduce((bounds, word) => {
    const x = Math.min(bounds.x, word.rect.x), y = Math.min(bounds.y, word.rect.y)
    return { x, y, width: Math.max(bounds.x + bounds.width, word.rect.x + word.rect.width) - x, height: Math.max(bounds.y + bounds.height, word.rect.y + word.rect.height) - y }
  }, { ...line.words[0].rect })
  const verticalCompatible = (line: WordLine, word: WordBox): boolean => {
    if (word.dropCapLine || line.words[0].dropCapLine || line.words[0].visualRegion !== word.visualRegion) return false
    if (line.baselineY !== undefined && word.baselineY !== undefined) {
      const baselineDistance = Math.abs(line.baselineY - word.baselineY)
      const smallestHeight = Math.min(line.fontHeight, word.rect.height)
      const baselineTolerance = smallestHeight * 0.95
      const smallScript = word.rect.height < line.fontHeight * 0.82
      if (smallScript && baselineDistance <= line.fontHeight * 1.5 && word.rect.x + word.rect.width >= line.rect.x && word.rect.x <= line.rect.x + line.rect.width) return true
      if (baselineDistance > Math.max(4, baselineTolerance)) return false
      return true
    }
    const top = word.rect.y, bottom = word.rect.y + word.rect.height
    const overlap = Math.min(line.bottom, bottom) - Math.max(line.top, top)
    const centerDistance = Math.abs(line.center - (top + word.rect.height / 2))
    const height = Math.max(line.bottom - line.top, word.rect.height)
    return overlap >= -height * 0.3 || centerDistance <= height * 0.72
  }
  for (const word of [...words].sort((left, right) => (left.baselineY ?? left.rect.y) - (right.baselineY ?? right.rect.y) || left.rect.x - right.rect.x || left.order - right.order)) {
    const eligibleLines = lines
      .filter((line) => (!line.closed || word.rect.height < line.fontHeight * 0.82) && verticalCompatible(line, word))
    const candidate = eligibleLines
      .sort((left, right) => {
        const distanceToLine = (line: WordLine) => Math.max(line.rect.x - word.rect.x, word.rect.x + word.rect.width - (line.rect.x + line.rect.width), 0)
        return Math.abs((left.baselineY ?? left.center) - (word.baselineY ?? word.rect.y)) - Math.abs((right.baselineY ?? right.center) - (word.baselineY ?? word.rect.y)) || distanceToLine(left) - distanceToLine(right) || Math.abs(left.center - word.rect.y - word.rect.height / 2) - Math.abs(right.center - word.rect.y - word.rect.height / 2)
      })[0]
    if (candidate) {
      candidate.words.push(word)
      candidate.rect = lineBounds(candidate)
      candidate.top = Math.min(candidate.top, word.rect.y)
      candidate.bottom = Math.max(candidate.bottom, word.rect.y + word.rect.height)
      candidate.center = (candidate.top + candidate.bottom) / 2
      candidate.closed = candidate.closed || Boolean(word.lineBreakAfter)
    } else lines.push({ words: [word], rect: { ...word.rect }, top: word.rect.y, bottom: word.rect.y + word.rect.height, center: word.rect.y + word.rect.height / 2, baselineY: word.baselineY, fontHeight: word.rect.height, closed: Boolean(word.lineBreakAfter) })
  }
  const scriptWords = lines.flatMap((line) => line.words.filter((word) => word.rect.height < line.fontHeight * 0.82))
  for (const word of scriptWords) {
    const owner = lines.find((line) => line.words.includes(word))
    if (!owner || word.baselineY === undefined) continue
    const wordBaseline = word.baselineY
    const target = lines
      .filter((line) => line !== owner && !line.words[0].dropCapLine && line.words[0].visualRegion === word.visualRegion && word.rect.x + word.rect.width >= line.rect.x && word.rect.x <= line.rect.x + line.rect.width)
      .sort((left, right) => Math.abs((left.baselineY ?? left.center) - wordBaseline) - Math.abs((right.baselineY ?? right.center) - wordBaseline))[0]
    if (target && Math.abs((target.baselineY ?? target.center) - wordBaseline) + 0.5 < Math.abs((owner.baselineY ?? owner.center) - wordBaseline)) {
      owner.words = owner.words.filter((item) => item !== word)
      owner.rect = lineBounds(owner)
      target.words.push(word)
      target.rect = lineBounds(target)
    }
  }
  for (const line of lines) {
    const neighbors = [...line.words].sort((left, right) => left.rect.x - right.rect.x)
    neighbors.forEach((word, index) => {
      const next = neighbors[index + 1]
      if (!next || word.textRun === next.textRun || !horizontalWords.has(word) || !horizontalWords.has(next)) return
      if (Math.abs(word.rect.height - next.rect.height) > word.rect.height * .05 || Math.abs(word.baselineY! - next.baselineY!) > word.rect.height * .06) return
      const edges = [...(word.boundaries || [])].sort((a, b) => a - b)
      const lastAdvance = edges.at(-1)! - edges.at(-2)!
      const overlap = word.rect.x + word.rect.width - next.rect.x
      if (!(overlap > .001 && overlap < lastAdvance * .65)) return
      // A negative TJ adjustment can place the next run inside the final
      // character's advance box (notably compressed CJK punctuation). Keep
      // earlier carets intact; the next origin is the actual trailing edge.
      const right = word.rect.x + word.rect.width
      word.rect.width -= overlap
      word.boundaries = word.boundaries?.map(edge => Math.min(edge, word.rect.width))
      if (word.textRunRect && Math.abs(word.textRunRect.x + word.textRunRect.width - right) < .01) word.textRunRect.width -= overlap
    })
    line.rect = lineBounds(line)
  }
  lines.sort((left, right) => (left.baselineY ?? left.top) - (right.baselineY ?? right.top) || Math.min(...left.words.map((word) => word.rect.x)) - Math.min(...right.words.map((word) => word.rect.x)))
  // Repeated horizontal rules bound tables/plots, whose cell gaps are not prose gutters.
  const allRules = graphics.flatMap(graphic => graphic.image ? [] : graphic.rules || [graphic.rect])
  const rules = allRules.filter(rect => rect.height <= medianHeight * .2 && rect.width >= medianHeight * 8)
  // The gutter can be narrower than 15pt in compact journal layouts. Since
  // this gap is measured across repeated visual rows, a fraction of the
  // median glyph height is enough to distinguish it from ordinary word gaps.
  const minimumGutter = Math.max(3, medianHeight * 0.45)
  interface GutterGap { left: number; right: number; row: number; laneInk: number }
  interface GutterCluster { center: number; left: number; right: number; gaps: GutterGap[]; rows: Set<number> }
  const gutterClusters: GutterCluster[] = []
  const candidateGaps: GutterGap[] = []
  const textRows: WordBox[][] = []
  const rowY = (word: WordBox) => word.baselineY ?? word.rect.y
  for (const word of [...words].sort((left, right) => rowY(left) - rowY(right) || left.rect.x - right.rect.x)) {
    const row = textRows.at(-1)
    if (row && Math.abs(rowY(row[0]) - rowY(word)) <= medianHeight * 0.65) row.push(word)
    else textRows.push([word])
  }
  const tolerance = medianHeight * .2
  const alignedRules = (a: PdfRect, b: PdfRect, gap: number) =>
    Math.abs(a.x-b.x) <= gap && Math.abs(a.x+a.width-b.x-b.width) <= gap
  const verticals = allRules.filter(rule => rule.width <= tolerance && rule.height >= medianHeight)
  const frameEdges = new Set<PdfRect>()
  const frames: Array<{ left: number; right: number; top: number; bottom: number }> = []
  for (const rule of rules) {
    if (frameEdges.has(rule)) continue
    const top = rule.y
    const sides = verticals.filter(edge => Math.abs(edge.y-top) <= tolerance)
    const left = sides.find(edge => Math.abs(edge.x-rule.x) <= tolerance)
    if (!left) continue
    const right = sides.find(edge => Math.abs(edge.x-rule.x-rule.width) <= tolerance && Math.abs(edge.height-left.height) <= tolerance)
    if (!right) continue
    const bottom = left.y+left.height
    const base = rules.find(other => Math.abs(other.y-bottom) <= tolerance && alignedRules(rule,other,tolerance))
    if (!base) continue
    for (const edge of rules) {
      if (alignedRules(rule,edge,tolerance) && (Math.abs(edge.y-top) <= tolerance || Math.abs(edge.y-bottom) <= tolerance)) frameEdges.add(edge)
    }
    const hasCells = rules.some(edge => edge.y > top+tolerance && edge.y < bottom-tolerance && alignedRules(rule,edge,tolerance))
      && verticals.some(edge => edge.x > left.x+tolerance && edge.x < right.x-tolerance && edge.y <= top+tolerance && edge.y+edge.height >= bottom-tolerance)
    const bodyRows = textRows.filter(row => {
      const ink = row.filter(word => word.rect.x >= left.x && word.rect.x+word.rect.width <= right.x && rowY(word) >= top && rowY(word) <= bottom && /\p{L}/u.test(word.text)).reduce((sum,word) => sum+word.rect.width,0)
      return ink >= rule.width * .55
    }).length
    if (hasCells || bodyRows < 3) frames.push({left:left.x,right:right.x,top,bottom})
  }
  // A frame supplies its own bounds. Its edges cannot connect to a header or footer.
  const openRules = rules.filter(rule => !frameEdges.has(rule))
  const ruledBands = openRules.flatMap(rule => {
    const ys = openRules.filter(other => alignedRules(rule,other,medianHeight))
      .map(rect => rect.y).sort((a,b) => a-b).filter((y,i,all) => !i || y-all[i-1] > tolerance)
    return ys.length >= 3 && ys[1]-ys[0] <= medianHeight * 5
      ? [{left:rule.x,right:rule.x+rule.width,top:ys[0],bottom:ys.at(-1)!}] : []
  })
  const visualRows = textRows.map(row => row.filter(word => {
    const center = word.rect.x+word.rect.width/2
    return word.visualRegion === undefined && !frames.some(frame => center >= frame.left && center <= frame.right && rowY(word) >= frame.top && rowY(word) <= frame.bottom)
  })).filter(row => row.length)
  const textLeft = words.reduce((left, word) => /^\d+$/.test(word.text) ? left : Math.min(left, word.rect.x), Infinity)
  visualRows.forEach((row, lineIndex) => {
    // Columns need not share a baseline. Look at neighboring lines together:
    // this pairs staggered columns and fills ordinary word/equation gaps with
    // coverage from nearby lines. Counting only same-baseline gaps penalized
    // formula-heavy pages, whose scripts create many extra visual rows.
    const neighbors = visualRows.filter(candidate => Math.abs(rowY(candidate[0]) - rowY(row[0])) <= medianHeight * 1.25)
    const textRight = neighbors.flat().reduce((right, word) => /^\d+$/.test(word.text) ? right : Math.max(right, word.rect.x + word.rect.width), -Infinity)
    const intervals = neighbors.flat()
      .filter(word => !(/^\d+$/.test(word.text) && word.rect.width < medianHeight * 2 && (word.rect.x + word.rect.width < textLeft - medianHeight * .5 || word.rect.x > textRight + medianHeight * .5)))
      // Source-run coverage keeps font fallback and per-glyph metrics from inventing word gutters.
      .map((word) => { const rect = word.textRunRect || word.rect; return { left: rect.x, right: rect.x + rect.width } })
      .sort((left, right) => left.left - right.left)
    const merged: Array<{ left: number; right: number }> = []
    for (const interval of intervals) {
      const previous = merged.at(-1)
      if (previous && interval.left <= previous.right + Math.max(0.5, medianHeight * 0.12)) previous.right = Math.max(previous.right, interval.right)
      else merged.push({ ...interval })
    }
    const gaps = merged.slice(1).map((interval, index) => interval.left - merged[index].right)
    const sortedGaps = [...gaps].sort((left, right) => left - right)
    const rowMedianGap = sortedGaps.length ? sortedGaps[Math.floor(sortedGaps.length / 2)] : 0
    const rowGutters: number[] = []
    for (let index = 1; index < merged.length; index += 1) {
      const gap = gaps[index - 1]
      if (gap + medianHeight * .001 < minimumGutter) continue
      // A normal row can contain several word spaces, so repeated gaps alone
      // are not sufficient evidence of a column boundary. Keep a sole gap
      // (the common one-word-per-column case), or require the gap to be
      // materially larger than the row's normal spacing. This remains
      // adaptive for compact layouts where the gutter is below 15pt.
      const evenlySpacedWideRow = gaps.length > 1 && (rowMedianGap >= medianHeight * 2 || merged.every((interval) => interval.right - interval.left >= medianHeight * 4)) && gap >= rowMedianGap * 0.8
      if (gaps.length > 1 && gap < rowMedianGap * 1.7 && !evenlySpacedWideRow) continue
      rowGutters.push(index)
    }
    for (const [position, index] of rowGutters.entries()) {
      // Reject small islands; the prose check below also excludes numbers and notation.
      const ink = (start: number, end: number) => merged.slice(start, end).reduce((sum, interval) => sum + interval.right - interval.left, 0)
      const laneInk = Math.min(ink(rowGutters[position - 1] ?? 0, index), ink(index, rowGutters[position + 1] ?? merged.length))
      if (laneInk + medianHeight * .001 < medianHeight * 2) continue
      const center = (merged[index - 1].right + merged[index].left) / 2
      if (ruledBands.some(band => center > band.left && center < band.right && rowY(row[0]) >= band.top && rowY(row[0]) <= band.bottom)) continue
      if (neighbors.flat().some(word => word.textRunRect && word.textRunRect.x < center && word.textRunRect.x + word.textRunRect.width > center)) continue
      // Both sides must contain text runs, rather than invoice fields, ticks or numeric cells.
      const prose = (left: number, right: number) => neighbors.some(row => {
        let start = Infinity, end = -Infinity, letters = 0
        for (const word of [...row].sort((a,b) => a.rect.x-b.rect.x)) {
          const rect = word.rect
          if (rect.height < medianHeight * .85 || rect.x < left - medianHeight * .2 || rect.x + rect.width > right + medianHeight * .2) continue
          if (rect.x-end > medianHeight * .8) { start = rect.x; letters = 0 }
          end = rect.x + rect.width
          letters += word.text.match(/\p{L}/gu)?.length || 0
          if (end-start >= medianHeight * 6 && letters >= 6 || letters >= 4 && (word.textRunRect?.width || 0) >= medianHeight * 8) return true
        }
        return false
      })
      if (!prose(-Infinity, merged[index-1].right) || !prose(merged[index].left, Infinity)) continue
      candidateGaps.push({ left: merged[index - 1].right, right: merged[index].left, row: lineIndex, laneInk })
    }
  })
  // Seed with narrow gaps and intersect their empty corridors. Short lines
  // widen a gutter asymmetrically; averaging gap centers splits the same
  // gutter into competing clusters and lets formulas pull it into prose.
  for (const gap of candidateGaps.sort((a, b) => a.right - a.left - (b.right - b.left))) {
    // Wide indented/formula gaps may overlap several seeds. Repeated edges
    // identify the real gutter; first-match lets an isolated word gap steal them.
    const cluster = gutterClusters.filter(candidate => Math.min(candidate.right, gap.right) - Math.max(candidate.left, gap.left) >= minimumGutter * .4)
      .sort((a, b) => Math.min(Math.abs(a.left - gap.left), Math.abs(a.right - gap.right)) - Math.min(Math.abs(b.left - gap.left), Math.abs(b.right - gap.right)))[0]
    if (cluster) {
      cluster.left = Math.max(cluster.left, gap.left); cluster.right = Math.min(cluster.right, gap.right)
      cluster.center = (cluster.left + cluster.right) / 2
      cluster.gaps.push(gap); cluster.rows.add(gap.row)
    } else gutterClusters.push({ center: (gap.left + gap.right) / 2, left: gap.left, right: gap.right, gaps: [gap], rows: new Set([gap.row]) })
  }
  const gutterCorridor = Math.max(1.5, minimumGutter * 0.45)
  const automaticColumnBoundaries = gutterClusters
    .filter((cluster) => cluster.rows.size >= 3)
    .map(cluster => {
      // Use repeated text edges, not a median dominated by indented equations.
      const edge = (values: number[]) => {
        const sorted = [...values].sort((a,b) => a-b)
        let best = sorted.slice(0,1)
        for (let start = 0; start < sorted.length; start++) {
          const band = sorted.slice(start).filter(value => value - sorted[start] <= medianHeight * .12)
          if (band.length > best.length) best = band
        }
        return best[Math.floor(best.length / 2)]
      }
      const typical = [...cluster.gaps].sort((a,b) => a.right-a.left-(b.right-b.left)).slice(0, Math.ceil(cluster.gaps.length / 2))
      const center = (edge(typical.map(gap => gap.left)) + edge(typical.map(gap => gap.right))) / 2
      // Ragged lines can put the modal edge outside the shared empty corridor.
      const clearance = Math.min(gutterCorridor,(cluster.right-cluster.left)*.4)
      return {...cluster,center:center <= cluster.left+clearance || center >= cluster.right-clearance ? cluster.center : center}
    })
    // A real gutter has substantially more support than conflicting text.
    // Page-wide whitespace alone can otherwise promote equation-number gaps
    // when staggered lines contribute extra supporting neighborhoods.
    .filter((cluster) => {
      // Full-width tables above/below a prose band do not contradict its gutter.
      const corridor = Math.min(gutterCorridor, (cluster.right - cluster.left) * .4)
      const crossingProse = visualRows.filter(row => row.some(word => {
        const rect = word.textRunRect || word.rect
        return rect.width >= medianHeight * 8 && rect.x < cluster.center - corridor && rect.x + rect.width > cluster.center + corridor
          && !ruledBands.some(band => cluster.center > band.left && cluster.center < band.right && rowY(word) >= band.top && rowY(word) <= band.bottom)
      })).length
      if (crossingProse > cluster.rows.size * 2) return false
      const support = [...cluster.rows].map(index => rowY(visualRows[index][0])).sort((a,b) => a-b)
      const bands: number[][] = []
      for (const y of support) {
        const previous = bands.at(-1)
        if (previous && y - previous.at(-1)! <= medianHeight * 4) previous.push(y)
        else bands.push([y])
      }
      return bands.some(support => {
        if (support.length < 3) return false
        // Aligned label/value rows also leave an empty corridor. Look for
        // consecutive reading lines, or longer proof of prose at wider leading.
        const leading = medianHeight * 2.25
        const continuous = support.some((y, i) => i >= 2 && y - support[i - 1] <= leading && support[i - 1] - support[i - 2] <= leading)
        if (!continuous) {
          const fullRows = new Set(cluster.gaps.filter(gap => {
            const y = rowY(visualRows[gap.row][0])
            return y >= support[0] && y <= support.at(-1)! && gap.laneInk >= medianHeight * 11
          }).map(gap => gap.row))
          if (fullRows.size < 6) return false
        }
        const band = visualRows.filter(row => rowY(row[0]) >= support[0] && rowY(row[0]) <= support.at(-1)!)
        return band.filter(row => row.some(word => (word.textRunRect || word.rect).x < cluster.center + corridor && (word.textRunRect || word.rect).x + (word.textRunRect || word.rect).width > cluster.center - corridor)).length <= Math.min(band.length * .25, support.length * .5)
      })
    })
    .sort((left, right) => left.center - right.center)
    .map((cluster) => cluster.center)
  const columnBoundaries = override?.columnBoundaries === undefined
    ? automaticColumnBoundaries
    : [...new Set(override.columnBoundaries.filter(Number.isFinite))].sort((left, right) => left - right)
  words.forEach((word) => { word.columnBoundaries = columnBoundaries })
  interface VisualRun { words: WordBox[]; left: number; right: number; baselineY: number; column?: number }
  const runs: VisualRun[] = []
  // Split a visual row at the gutter between newspaper columns. Ordinary
  // word fragments remain in one run, while two columns become independent
  // runs that can be ordered column-by-column below.
  for (const line of lines) {
    const sorted = [...line.words].sort((left, right) => left.rect.x - right.rect.x || left.rect.y - right.rect.y || left.order - right.order)
    let current: VisualRun | undefined
    for (const word of sorted) {
      const previousWord = current?.words.at(-1)
      const crossesColumnBoundary = previousWord ? columnBoundaries.some((boundary) => previousWord.rect.x + previousWord.rect.width / 2 < boundary && word.rect.x + word.rect.width / 2 >= boundary) : false
      if (!current || crossesColumnBoundary) {
        current = { words: [word], left: word.rect.x, right: word.rect.x + word.rect.width, baselineY: line.baselineY ?? line.top }
        runs.push(current)
      } else {
        current.words.push(word)
        current.right = Math.max(current.right, word.rect.x + word.rect.width)
      }
    }
  }
  // A column gutter is empty across the page, while ordinary word gaps are
  // filled by text on another line. Merge all horizontal word coverage first
  // and use only stable, font-sized gaps as boundaries. This avoids treating
  // an indented formula or a short equation fragment as a new column and
  // naturally supports any number of columns.
  const columns = Array.from({ length: columnBoundaries.length + 1 }, () => ({ runs: [] as VisualRun[] }))
  for (const run of runs) {
    const center = (run.left + run.right) / 2
    let targetIndex = 0
    for (const boundary of columnBoundaries) {
      if (center >= boundary) targetIndex += 1
    }
    const target = columns[targetIndex]
    target.runs.push(run)
    // Keep every fragment in a visual run in the same column. Reclassifying
    // individual formula glyphs with a second x-boundary heuristic can move
    // them across a narrow gutter and corrupt cross-column selections.
    run.column = targetIndex
    const ambiguous = columnBoundaries.some((boundary) => run.left < boundary && run.right > boundary || run.words.some((word) => word.textRunRect && word.textRunRect.x < boundary && word.textRunRect.x + word.textRunRect.width > boundary))
    run.words.forEach((word) => { word.column = targetIndex; word.columnAmbiguous = ambiguous })
  }
  // Keep structural visual content together even though the surrounding page
  // is ordered column-major. A caption or wide equation may be emitted as
  // several runs, one per line, and only the first line may actually cross a
  // gutter. Group adjacent gutter-crossing runs and explicit Fig./Table
  // captions into a visual block so selection can use geometry for the whole
  // block rather than accidentally traversing the rest of a column.
  const captionStart = (run: VisualRun): boolean => {
    const rtl = run.words.filter(word => word.rtl).length > run.words.length / 2
    const readingOrder = (a: WordBox, b: WordBox) => (rtl ? -1 : 1) * (a.rect.x - b.rect.x) || a.order - b.order
    const sorted = [...run.words].sort(readingOrder)
    const first = sorted[0]
    if (!first) return false
    if (captionLabel(first.text)) return Boolean(captionLabel(sorted.map(word => word.text).join(' ')))
    if (!captionMarkerPattern.test(first.text)) return false
    const second = sorted[1] ?? words.filter(word => {
      if (!captionNumberPattern.test(word.text) || Math.abs((word.baselineY ?? word.rect.y) - (first.baselineY ?? first.rect.y)) >= first.rect.height * .35) return false
      const gap = rtl ? first.rect.x - word.rect.x - word.rect.width : word.rect.x - first.rect.x - first.rect.width
      return gap >= -first.rect.height * .1 && gap < first.rect.height * 1.8
    }).sort(readingOrder)[0]
    return Boolean(second && captionNumberPattern.test(second.text) && captionLabel([...new Set([...sorted,second])].sort(readingOrder).map(word => word.text).join(' ')))
  }
  const equationWords = new Set(textRows.filter(row => {
    const text = row.map(word => word.text).join(''), operators = text.match(/[=+−∑∫√×÷<>≤≥/]/gu)?.length || 0
    return operators >= 2 && operators / text.length >= .1 && columnBoundaries.some(boundary => row.some(word => word.rect.x + word.rect.width < boundary) && row.some(word => word.rect.x > boundary))
  }).flat())
  const structuralRuns = runs.filter((run) => run.words.some((word) => word.columnAmbiguous || equationWords.has(word)) || captionStart(run)).sort((left, right) => left.baselineY - right.baselineY || left.left - right.left)
  const blockRuns: VisualRun[][] = []
  for (const run of structuralRuns) {
    const previousBlock = blockRuns.at(-1)
    const previous = previousBlock?.at(-1)
    const verticalGap = previous ? run.baselineY - previous.baselineY : Number.POSITIVE_INFINITY
    const horizontalOverlap = previous ? Math.max(0, Math.min(previous.right, run.right) - Math.max(previous.left, run.left)) : 0
    const sameColumn = previous?.column !== undefined && previous.column === run.column
    const gutterRun = run.words.some((word) => word.columnAmbiguous) || Boolean(previous?.words.some((word) => word.columnAmbiguous))
    // A caption marker starts a new block even when image labels/formula
    // fragments share the same baseline immediately before it.
    if (captionStart(run)) blockRuns.push([run])
    else if (previousBlock && previous && verticalGap >= -medianHeight * 0.55 && verticalGap <= medianHeight * 1.75 && (sameColumn || gutterRun || horizontalOverlap > 0)) previousBlock.push(run)
    else blockRuns.push([run])
  }
  let nextVisualBlock = 0
  for (const block of blockRuns) {
    const blockTop = Math.min(...block.map((run) => run.baselineY))
    const blockBottom = Math.max(...block.map((run) => run.baselineY))
    const expandedBottom = blockBottom + medianHeight * .55
    const blockLeft = Math.min(...block.map((run) => run.left))
    const blockRight = Math.max(...block.map((run) => run.right))
    // Include non-ambiguous fragments on the same visual row as a structural
    // run. This covers a caption or equation split exactly at a narrow gutter.
    const blockWords = runs.filter((run) => {
      const sameRow = run.baselineY >= blockTop - medianHeight * 0.55 && run.baselineY <= expandedBottom
      const overlap = Math.max(0, Math.min(blockRight, run.right) - Math.max(blockLeft, run.left))
      return sameRow && (overlap > 0 || run.column !== undefined && block.some((candidate) => candidate.column === run.column))
    }).flatMap((run) => run.words)
    if (!blockWords.length) continue
    blockWords.forEach((word) => { word.visualBlock = nextVisualBlock })
    nextVisualBlock += 1
  }
  // Caption ownership is final: interleaved structural runs from the other column
  // must not overwrite its continuation rows.
  const captionTextRight=words.reduce((right,word)=>/^\d+$/.test(word.text)?right:Math.max(right,word.rect.x+word.rect.width),-Infinity)
  const captionOwnership=new Map<WordBox,number|undefined>()
  for (const caption of runs.filter(captionStart)) {
    const captionHeights=caption.words.filter(word=>/\p{L}/u.test(word.text)).map(word=>word.rect.height).sort((a,b)=>a-b)
    const height=captionHeights[Math.floor(captionHeights.length/2)]||Math.max(...caption.words.map(word=>word.rect.height))
    const letterCount=(run:VisualRun,accept:(word:WordBox)=>boolean)=>run.words.reduce((count,w)=>count+(/\p{L}/u.test(w.text)&&accept(w)?w.text.length:0),0)
    const spanning=caption.words.some(word=>word.columnAmbiguous) || columnBoundaries.some(boundary=>Math.abs(caption.right-boundary)<=height*2 && runs.some(other=>other!==caption&&!captionStart(other)&&Math.abs(other.baselineY-caption.baselineY)<height*.4&&letterCount(other,w=>Math.abs(w.rect.height-height)<=height*.07)>=letterCount(other,()=>true)*.6&&other.left>=boundary-height*.3&&other.left-boundary<height*2))
    let bottom=caption.baselineY
    const members:WordBox[]=[]
    for(const run of [...runs].sort((a,b)=>a.baselineY-b.baselineY||a.left-b.left)) {
      if(run.baselineY<caption.baselineY-height*.4 || !spanning&&run.column!==caption.column)continue
      if(run.baselineY-bottom>height*1.8)break
      if(run!==caption&&captionStart(run)&&run.baselineY>caption.baselineY+height*.4)break
      if(letterCount(run,w=>w.rect.height>height*1.08)>letterCount(run,()=>true)*.5)break
      if(!spanning&&Math.min(caption.right,run.right)-Math.max(caption.left,run.left)<=0)continue
      members.push(...run.words);bottom=Math.max(bottom,run.baselineY)
    }
    if(members.length) { members.forEach(word=>{
      if(/^\d+$/.test(word.text)&&word.rect.width<height*2&&(word.rect.x+word.rect.width<textLeft-height*.3||word.rect.x>captionTextRight+height*.3))return
      if(captionOwnership.has(word)&&captionOwnership.get(word)===word.column&&caption.column!==word.column)return
      word.visualBlock=nextVisualBlock;captionOwnership.set(word,caption.column)
    });nextVisualBlock++ }
  }
  // A full-width rule immediately beside a math cluster separates that display from column prose.
  // Require math and visible ink on both sides of a gutter to avoid treating table rules or headers as equations.
  for (const rule of openRules) {
    if (ruledBands.some(band => rule.y >= band.top && rule.y <= band.bottom && Math.abs(band.left - rule.x) < medianHeight)) continue
    const boundary = columnBoundaries.find(x => x - rule.x >= medianHeight * 7 && rule.x + rule.width - x >= medianHeight * 7)
    if (boundary === undefined) continue
    const rows = textRows.map(words => words.filter(word => word.visualRegion === undefined && !captionOwnership.has(word) &&
      word.rect.x + word.rect.width > rule.x && word.rect.x < rule.x + rule.width)).filter(row => row.length)
    for (const direction of [-1, 1]) {
      const adjacent = rows.filter(row => (rowY(row[0]) - rule.y) * direction > 0)
      if (direction < 0) adjacent.reverse()
      const cluster: WordBox[] = []
      let previous = rule.y
      for (const row of adjacent) {
        const y = rowY(row[0])
        if (Math.abs(y - previous) > medianHeight * 2.1) break
        const prose = row.filter(word => /^\p{L}{3,}$/u.test(word.text))
        if (prose.length >= 3 && prose.reduce((width, word) => width + word.rect.width, 0) >= medianHeight * 6) break
        cluster.push(...row)
        previous = y
      }
      if (!cluster.some(word => equationWords.has(word)) ||
        !cluster.some(word => word.rect.x + word.rect.width < boundary - medianHeight * 2) ||
        !cluster.some(word => word.rect.x > boundary + medianHeight * 2)) continue
      const equation = { top: Math.min(...cluster.map(word => word.rect.y)), bottom: Math.max(...cluster.map(word => word.rect.y + word.rect.height)) }
      for (const word of cluster) {
        word.ruledEquation = equation
        word.visualBlock = nextVisualBlock
        word.columnAmbiguous = true
      }
      nextVisualBlock++
    }
  }
  for (const region of override?.spanningRegions || []) {
    if (!Number.isFinite(region.top) || !Number.isFinite(region.bottom) || region.bottom <= region.top) continue
    const regionWords = words.filter((word) => word.rect.y < region.bottom && word.rect.y + word.rect.height > region.top)
    if (!regionWords.length) continue
    regionWords.forEach((word) => { word.visualBlock = nextVisualBlock; delete word.ruledEquation })
    nextVisualBlock += 1
  }
  const ordered = columns.flatMap((column) => column.runs
    .sort((left, right) => left.baselineY - right.baselineY || left.left - right.left)
    .flatMap((run) => run.words.filter(word => word.rtl).length > run.words.length / 2 ? [...run.words].reverse() : run.words))
  for (const [cap, first] of dropped) {
    if (first.column !== cap.column) continue
    ordered.splice(ordered.indexOf(cap), 1)
    ordered.splice(ordered.indexOf(first), 0, cap)
  }
  // Keep whitespace out of column/paragraph detection, but give a real inline
  // gap its own caret interval. This also covers PDF.js synthetic space items.
  for (const line of lines) {
    const row = [...line.words].sort((a, b) => a.rect.x - b.rect.x)
    row.forEach((word, index) => {
      const next = row[index + (word.rtl ? -1 : 1)]
      if (!next || !horizontalWords.has(word) || !horizontalWords.has(next) || Boolean(next.rtl) !== Boolean(word.rtl) || word.lineBreakAfter) return
      const sameBlock = word.columnAmbiguous && next.columnAmbiguous && word.visualBlock !== undefined && word.visualBlock === next.visualBlock
      if (word.column !== next.column && !sameBlock) return
      if (Math.abs(word.baselineY! - next.baselineY!) > Math.min(word.rect.height, next.rect.height) * .18) return
      const gap = word.rtl ? word.rect.x - next.rect.x - next.rect.width : next.rect.x - word.rect.x - word.rect.width
      if (gap > .01 && gap <= Math.min(word.rect.height, next.rect.height) * 1.6) word.spaceAfter = { text: ' ', width: gap }
    })
  }
  return columns.flatMap((_column, columnIndex) => ordered.filter((word) => word.column === columnIndex))
}
