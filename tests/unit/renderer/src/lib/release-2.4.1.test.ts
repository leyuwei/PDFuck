import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getDocument, normalizeUnicode } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { PDFArray, PDFDocument, PDFName, PDFRawStream, StandardFonts, decodePDFRawStream } from 'pdf-lib'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'
import { expect, it } from 'vitest'
import { nativeTextFont } from '../../../../../src/renderer/src/lib/native-page-text'
import { writePageText } from '../../../../../src/renderer/src/lib/page-text-write'
import { textItemsToEditableRegions, textItemsToWordBoxes } from '../../../../../src/renderer/src/lib/text-layout'

const viewport = [1, 0, 0, -1, 0, 300] as const
const item = (str: string, x: number, y: number, width: number, fontName = 'latin'): TextItem =>
  ({ str, dir: 'ltr', width, height: 10, transform: [10, 0, 0, 10, x, y], fontName, hasEOL: false })
const regions = (items: TextItem[]) => textItemsToEditableRegions(items, {}, [...viewport], {
  latin: { name: 'TimesNewRoman' }, han: { name: 'SimSun' }
})

it('keeps alternating fonts in visual order and preserves each source', () => {
  const result = regions([item('卷第', 22, 250, 20, 'han'), item('47', 10, 250.2, 10),
    item('7', 44, 250.2, 5), item('期', 51, 250, 10, 'han'), item('July', 180, 250, 20)])
  expect(result.map(box => box.text)).toEqual(['47 卷第 7 期', 'July'])
  expect(result[0].lines[0].sources?.map(s => s.font)).toEqual(['latin', 'han', 'latin', 'han'])
})

it('does not extend a second row across a different label on the first row', () => {
  const boxes = regions([item('Label', 10, 250, 30), item('body', 46, 250, 60, 'han'), item('next line', 10, 235, 96, 'han')])
  expect(boxes.map(b => b.text)).toEqual(['Label', 'body', 'next line'])
})

it('deletes a multiline box after unpainted spaces without a typesetter or loss of adjacent text', async () => {
  const unicode: string[] = [], toFontChar: number[] = []
  for (const char of ' ABX') {
    const code = char.charCodeAt(0)
    unicode[code] = char
    if (char !== ' ') toFontChar[code] = code
  }
  const font = nativeTextFont({name:'Subset', toUnicode:{_map:unicode}, toFontChar, widths:{32:250}, defaultWidth:500}, s=>s)!
  const [box] = regions([item('A', 15, 250, 5), item('B', 15, 236, 5)])
  box.nativeFonts = {latin:font}
  const pdf = await PDFDocument.create(), page = pdf.addPage([200,300])
  page.node.setFontDictionary(PDFName.of('F'),pdf.context.register(pdf.context.obj({Type:'Font',Subtype:'TrueType',BaseFont:'Subset'})))
  page.node.addContentStream(pdf.context.register(pdf.context.flateStream('BT /F 10 Tf 10 250 Td (  AX) Tj 0 -14 Td (  B) Tj ET')))
  const copy = await PDFDocument.load(await pdf.save()), target = copy.getPage(0)
  await writePageText(copy,target,[...viewport],box,'',box.style,true,undefined,box.rect)
  const streams = target.node.Contents() as PDFArray
  const operators = new TextDecoder().decode(decodePDFRawStream(streams.lookup(0,PDFRawStream)).decode())
  expect(operators).toContain('-500 <58>')
  expect(operators).not.toMatch(/<41>|<42>/)
})

it('columns keep narrow gutters separate, including a late-painted full stop and a citation', () => {
  const boxes = textItemsToEditableRegions([
    {...item('Left', 10, 250, 87), hasEOL:true}, item('[39],', 103, 250, 20),
    item('right', 126, 250, 50), item('.', 97, 250, 2), item('Second', 10, 237, 89), item('more', 103, 237, 73)
  ], {}, [...viewport], {}, [101])
  expect(boxes.map(b=>b.text)).toEqual(['Left.\nSecond','[39], right\nmore'])
})

it('columns retain an indented first line even when all right edges coincide', () => {
  const [box] = regions([item('Reputation', 27, 250, 122), item('aggregates', 17, 237, 132), item('reports', 17, 224, 132)])
  expect(box.style.align).toBe('left')
  expect(box.lines.map(l=>l.rect.x)).toEqual([27,17,17])
})

it('columns move only the right side of a shared TJ array, with kerning, rise and scaling', async () => {
  const pdf = await PDFDocument.create(), page = pdf.addPage([300,300])
  const font = await pdf.embedFont(StandardFonts.Courier)
  page.node.setFontDictionary(PDFName.of('F'),font.ref)
  const stream = 'BT /F 10 Tf 92 Tz 1.3 Ts 0.12 Tc 10 250 Td [(Left) -12000 (Ri) 35 (ght)] TJ ET'
  page.node.addContentStream(pdf.context.register(pdf.context.flateStream(stream)))
  async function read(bytes: Uint8Array) {
    const task = getDocument({data:bytes.slice(),fontExtraProperties:true,standardFontDataUrl:resolve('node_modules/pdfjs-dist/standard_fonts')+'/'})
    try {
      const p = await (await task.promise).getPage(1)
      await p.getOperatorList()
      const content = await p.getTextContent(), items = content.items.filter((i): i is TextItem => 'str' in i && !!i.str.trim())
      const id = items[0].fontName, f = p.commonObjs.get(id)
      return textItemsToEditableRegions(items,content.styles,[...viewport],{[id]:{name:f.name,native:nativeTextFont(f,normalizeUnicode)}},[100])
    } finally {await task.destroy()}
  }
  const original = await pdf.save(), copy = await PDFDocument.load(original)
  const [left, right] = await read(original)
  expect(right.text).toBe('Right')
  await writePageText(copy,copy.getPage(0),[...viewport],right,right.text,right.style,true,undefined,
    {...right.rect,x:right.rect.x-20,y:right.rect.y+40})
  const after = await read(await copy.save())
  expect(after.map(b=>b.text)).toEqual(['Left','Right'])
  expect(after[0].rect).toEqual(left.rect)
  expect(after[1].rect.x).toBeCloseTo(right.rect.x-20,4)
  expect(after[1].rect.y).toBeCloseTo(right.rect.y+40,4)
  expect(after[1].rect.width).toBeCloseTo(right.rect.width,4)
})

it.each([
  ['figure-label-protection-220.pdf', 1],
  ['3657778f5908b894acc031634ea41488.pdf', 2]
] as const)('columns preserve every non-space character on historical page %s', async (file, pageNumber) => {
  const task = getDocument({data:new Uint8Array(readFileSync(resolve('tests/fixtures', file))),useWasm:false,
    standardFontDataUrl:resolve('node_modules/pdfjs-dist/standard_fonts')+'/'})
  try {
    const page = await (await task.promise).getPage(pageNumber)
    const content = await page.getTextContent(), items = content.items.filter(i=>'str' in i)
    const matrix = page.getViewport({scale:1}).transform as [number, number, number, number, number, number]
    const boundaries = textItemsToWordBoxes(items,content.styles,matrix)[0].columnBoundaries!
    expect(boundaries).toHaveLength(1)
    const boxes = textItemsToEditableRegions(items,content.styles,matrix,{},boundaries)
    const chars = (text:string) => Array.from(text.replace(/\s/g,'')).sort().join('')
    expect(chars(boxes.map(b=>b.text).join(''))).toBe(chars(items.map(i=>i.str).join('')))
    const sources = boxes.flatMap(b=>b.lines.flatMap(l=>l.sources!.map(s=>s.text)))
    expect(sources.sort()).toEqual(items.map(i=>i.str).filter(t=>t.trim()).sort())
    for (const box of boxes) {
      const runs = box.sourceRects
      const left = runs.some(r=>r.x+r.width<boundaries[0])
      const right = runs.some(r=>r.x>boundaries[0])
      expect(left && right,box.text.slice(0,35)).toBe(false)
    }
  } finally {await task.destroy()}
})
