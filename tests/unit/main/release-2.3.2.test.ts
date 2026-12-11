import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { expect, it, vi } from 'vitest'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import { macUpdateScript } from '../../../src/main/update-installer'
import { buildDirectPrintOptions, buildMacosCupsPrintArguments, validPrintOptions } from '../../../src/main/print-settings'
import { configureDeviceMode, validateDeviceMode } from '../../../src/main/windows-print-spool'
import { buildNativePrintJobOptions } from '../../../src/main/windows-printing'
import { relativeFloatingPosition, restoreFloatingPosition } from '../../../src/renderer/src/lib/floating-window'
import { storyboardSplitPositions } from '../../../src/renderer/src/lib/page-selection'
import { createImposedPrintSides, DEFAULT_PRINT_PDF_OPTIONS, planPrintLayout, printCellsForSheet, printPaperSize, validPrintMargins } from '../../../src/renderer/src/lib/print-layout'
import { textItemsToWordBoxes, textSelectionBetween } from '../../../src/renderer/src/lib/text-layout'
import { INTERFACE_LANGUAGES, translateMessage } from '../../../src/shared/i18n-catalogue'

vi.mock('electron', () => ({ shell: {} }))

it('keeps viewport-relative position through a resize and a zero-travel axis', () => {
  const saved = relativeFloatingPosition(284, 236, 400, 300, 1100, 820, 108)
  const collapsed = restoreFloatingPosition(saved, 400, 504, 650, 620, 108)
  expect(collapsed.top).toBe(108)
  const moved = relativeFloatingPosition(140, collapsed.top, 400, 504, 650, 620, 108, saved)
  expect(restoreFloatingPosition(moved, 400, 300, 1100, 820, 108).top).toBe(236)
  expect(restoreFloatingPosition({ left: 200, top: 200 }, 400, 300, 1100, 820, 108)).toEqual({ left: 200, top: 200 })
})

it('keeps multiple split points after inserts, reorders and page removal', () => {
  expect(storyboardSplitPositions([0, 4, 1, 2, 3], new Set(), new Set([1, 3]))).toEqual([2, 4])
  expect(storyboardSplitPositions([3, 0, 4, 1, 2], new Set([4, 1, 2]), new Set([1, 3]))).toEqual([])
  expect(storyboardSplitPositions([0, 1, 2, 3], new Set([1]), new Set([1, 2]))).toEqual([1])
})

const settings = { ...DEFAULT_PRINT_PDF_OPTIONS, pageSize: 'custom', customPaper: { width: 110, height: 205 }, orientation: 'portrait' } as const
const margins = { top: 10, left: 9, right: 8, bottom: 7 }

it('sends physical custom media to each platform and detects rejected Windows sizes', () => {
  expect(validPrintOptions(settings)).toBe(true)
  expect(validPrintOptions({ ...settings, customPaper: { width: 0, height: 200 } })).toBe(false)
  expect(validPrintOptions({ ...settings, anchor: 9 })).toBe(false)
  expect(buildDirectPrintOptions(settings, 'Office').pageSize).toEqual({ width: 110_000, height: 205_000 })
  expect(buildMacosCupsPrintArguments(settings, 'Office', '/tmp/out.pdf')).toContain('media=Custom.110x205mm')
  const mode = Buffer.alloc(48)
  const layout = { fields: 0, duplex: 8, copies: 10, orientation: 12, paper: 14, collate: 16, paperWidth: 18, paperLength: 20 }
  const native = buildNativePrintJobOptions(settings)
  configureDeviceMode(mode, layout, native)
  expect(mode.readInt16LE(layout.paper)).toBe(0)
  expect(mode.readInt16LE(layout.paperWidth)).toBe(1100)
  expect(mode.readInt16LE(layout.paperLength)).toBe(2050)
  validateDeviceMode(mode, layout, native)
  mode.writeInt16LE(2100, layout.paperWidth)
  expect(() => validateDeviceMode(mode, layout, native)).toThrow(/custom paper/)
})

it('fits width or height and aligns with each physical edge', () => {
  const sizes = [{ width: 940, height: 600 }]
  const options = { ...settings, margins }
  const [cell] = printCellsForSheet(sizes, 0, { ...options, scaleMode: 'width', anchor: 0 })
  expect(cell.width).toBeCloseTo(cell.area.width)
  expect(cell.y + cell.height).toBeCloseTo(cell.area.y + cell.area.height)
  const [byHeight] = printCellsForSheet(sizes, 0, { ...options, scaleMode: 'height', anchor: 8 })
  expect(byHeight.height).toBeCloseTo(byHeight.area.height)
  expect(byHeight.width).toBeGreaterThan(byHeight.area.width)
  expect(byHeight.x + byHeight.width).toBeCloseTo(byHeight.area.x + byHeight.area.width)
  expect(validPrintMargins({ ...options, margins: { ...margins, left: 120 } })).toBe(false)
})

it.each([
  { size: { width: 940, height: 600 }, limiting: 'width' },
  { size: { width: 210, height: 940 }, limiting: 'height' },
] as const)('fills to the $limiting limit without clipping or tiling and supports zero margins', ({ size, limiting }) => {
  const options = { ...settings, margins: { top: 0, left: 0, right: 0, bottom: 0 }, scaleMode: 'fill', scale: 175, anchor: 8, smartSplit: true } as const
  const [paperWidth, paperHeight] = printPaperSize(options)
  const [cell] = printCellsForSheet([size], 0, options)
  const [fit] = printCellsForSheet([size], 0, { ...options, scaleMode: limiting })
  expect(cell).toEqual(fit)
  expect(cell.area).toEqual({ x: 0, y: 0, width: paperWidth, height: paperHeight })
  expect(cell.width).toBeLessThanOrEqual(paperWidth + 1e-6)
  expect(cell.height).toBeLessThanOrEqual(paperHeight + 1e-6)
  expect(cell.width / cell.height).toBeCloseTo(size.width / size.height)
  expect(planPrintLayout([0], options, new Map([[0, size]]))).toEqual({
    sides: [{ pages: [0] }], overflow: false, tooMany: false
  })
})

it('tiles every overhanging part at the same scale and emits one PDF page for each side', async () => {
  const source = await PDFDocument.create()
  source.addPage([940, 600]).drawText('Tile me')
  const options = { ...settings, margins, scaleMode: 'height', smartSplit: true } as const
  const sizes = new Map([[0, { width: 940, height: 600 }]])
  const { sides, overflow, tooMany } = planPrintLayout([0], options, sizes)
  expect(overflow).toBe(true)
  expect(tooMany).toBe(false)
  expect(sides.map(side => side.tile)).toEqual([0, 1, 2, 3].map(column => ({ column, row: 0 })))
  const [first, last] = [sides[0], sides.at(-1)!].map(side => printCellsForSheet([...sizes.values()], 0, options, 'portrait', side.tile)[0])
  expect(last.width).toBe(first.width)
  expect(last.x + first.area.width * 3).toBeCloseTo(first.x)
  const reversed = planPrintLayout([0, 1], { ...options, reverseOrder: true, duplex: 'longEdge' }, sizes).sides
  expect(reversed.slice(0, 2)).toEqual([{ pages: [1] }, { pages: [] }])
  const job = await createImposedPrintSides(await source.save(), sides, options)
  const output = await PDFDocument.load(job.data)
  expect(output.getPageCount()).toBe(4)
  expect([output.getPage(0).getWidth(), output.getPage(0).getHeight()]).toEqual(printPaperSize(options))
})

const height = 780
const item = (str: string, x: number, y: number, width: number, size = 10): TextItem =>
  ({ str, width, height: size, dir: 'ltr', fontName: 'f', hasEOL: true, transform: [size, 0, 0, size, x, height - y] })

it('keeps cross-column prose out of the ruled equation above it in both drag directions', () => {
  const formula = [item('a + b = c', 120, 81, 100), item('x + y = z', 280, 81, 110), item('(25)', 454, 81, 20), item('j', 301, 96, 5, 7)]
  const body = Array.from({ length: 6 }, (_, row) => [
    item('Left body text stays readable', 40, 125 + row * 15, 205),
    item('Right body text stays selectable', 266, 125 + row * 15, 208)
  ]).flat()
  const words = textItemsToWordBoxes([...formula, ...body], { f: { fontFamily: 'serif', ascent: .8, descent: -.2, vertical: false } },
    [1, 0, 0, -1, 0, height], {}, { columnBoundaries: [256] }, [{ image: false, parts: 1, rect: { x: 40, y: 104, width: 434, height: .8 } }])
  const lastLeft = words.lastIndexOf(words.filter(word => word.text === 'Left').at(-1)!)
  const lastRight = words.lastIndexOf(words.filter(word => word.text === 'selectable').at(-1)!)
  const anchor = { wordIndex: lastLeft, offset: 0 }
  const focus = { wordIndex: lastRight, offset: 10 }
  const result = textSelectionBetween(words, anchor, focus)
  expect(words.filter(word => word.ruledEquation).map(word => word.text)).toEqual(expect.arrayContaining(['(25)', 'j']))
  expect(result?.text).toContain('Left body text stays readable')
  expect(result?.text).toContain('Right body text stays selectable')
  expect(result?.text).not.toMatch(/\(25\)|\+/)
  expect(textSelectionBetween(words, focus, anchor)).toEqual(result)
  const equationStart = words.findIndex(word => word.text === 'a')
  const equationEnd = words.findIndex(word => word.text === '(25)')
  expect(textSelectionBetween(words, { wordIndex: equationStart, offset: 0 }, { wordIndex: equationEnd, offset: 4 })?.text).toContain('(25)')
})

it('keeps ordinary prose selection and table/caption structure outside the equation heuristic', () => {
  const graphics = [104, 128, 152].map(y => ({ image: false, parts: 1, rect: { x: 40, y, width: 430, height: .5 } }))
  const items = [
    item('Table 2. Changes by group', 40, 91, 190),
    item('Group A', 46, 121, 60), item('Result 2 + 2 = 4', 278, 121, 100),
    item('Group B', 46, 145, 60), item('Result 4 + 4 = 8', 278, 145, 100),
    item('Ordinary left column prose', 40, 196, 210),
    item('Ordinary right column prose', 263, 196, 210),
    item('Another row for the right column', 263, 212, 210)
  ]
  const words = textItemsToWordBoxes(items, { f: { fontFamily: 'serif', ascent: .8, descent: -.2, vertical: false } },
    [1, 0, 0, -1, 0, height], {}, { columnBoundaries: [255] }, graphics)
  expect(words.every(word => !word.ruledEquation)).toBe(true)
  const start = words.findIndex(word => word.text === 'Ordinary' && word.rect.x > 255)
  const end = words.lastIndexOf(words.filter(word => word.text === 'column' && word.rect.x > 255).at(-1)!)
  const selected = textSelectionBetween(words, { wordIndex: start, offset: 0 }, { wordIndex: end, offset: 6 })
  expect(selected?.text).toContain('Ordinary right column prose')
  expect(selected?.text).toContain('Another row for the right column')
  expect(selected?.text).not.toMatch(/Group|Result|left/)
})

it('validates the macOS image before closing other instances and keeps the Windows confirmation path', () => {
  const script = macUpdateScript('/tmp/update.dmg', '/Applications/PDFuck.app', '2.3.2', 1001, 'arm64', '/tmp/update.sh')
  expect(script.indexOf('then exit 0; fi')).toBeLessThan(script.indexOf('/bin/kill -KILL'))
  expect(script.indexOf('/bin/kill -KILL')).toBeLessThan(script.indexOf('/usr/bin/ditto'))
  expect(script).toContain('*/PDFuck.app/Contents/MacOS/PDFuck')
  const nsis = readFileSync('node_modules/app-builder-lib/templates/nsis/include/allowOnlyOneInstallerInstance.nsh', 'utf8')
  expect(nsis).toContain('MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)"')
  expect(readFileSync('src/main/update-installer.ts', 'utf8')).toContain('shell.openPath(file)')
})

it('translates the new controls in every interface language', () => {
  expect(translateMessage('zh', 'page.insertBlank')).toBe('插入空白页')
  expect(translateMessage('zh', 'print.margin.none')).toBe('无边距')
  for (const language of INTERFACE_LANGUAGES) {
    expect(translateMessage(language, 'page.insertBlank')).not.toBe(translateMessage(language, 'page.managerBlankPage'))
    expect(translateMessage(language, 'page.splitCount', { count: 3 })).toContain('3')
    for (const key of ['page.markSplit', 'print.smartSplit', 'print.anchor.topLeft', 'print.paperInvalid', 'page.insertBlank', 'print.margin.none'] as const) {
      expect(translateMessage(language, key)).not.toBe(key)
    }
  }
})
