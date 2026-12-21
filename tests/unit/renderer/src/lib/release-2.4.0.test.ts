import { expect, it } from 'vitest'
import { PDFDocument, PDFDict, PDFName, PDFArray, PDFNumber } from 'pdf-lib'
import { PdfDocumentModel } from '../../../../../src/renderer/src/lib/pdf-document'
import { automaticQuoteSelection, buildAutomaticAnnotationPage, parseAutomaticAnnotationResponse, draftAutomaticAnnotations, reviewPageText } from '../../../../../src/renderer/src/lib/automatic-annotation'
import { automaticPageContext } from '../../../../../src/renderer/src/lib/automatic-annotation-context'
import { normalizeLabSelection, normalizeCopiedText } from '../../../../../src/renderer/src/lib/clipboard-text'
import { textSelectionBetween, type WordBox } from '../../../../../src/renderer/src/lib/text-layout'

const word = (text: string, x: number, y: number, options: Partial<WordBox> = {}): WordBox =>
  ({ text, rect: { x, y, width: Array.from(text).length * 5, height: 10 }, order: x, textRun:x, column:0, ...options })
const blocks = (words: WordBox[]) => buildAutomaticAnnotationPage(0, words).blocks

it('distinguishes markup from page edits through save, undo, redo and branching', async () => {
  const doc = await PDFDocument.create()
  doc.addPage()
  doc.addPage()
  const model = await PdfDocumentModel.load(await doc.save())
  const id = await model.addAnnotation(0,'highlight',[word('quote',10,10).rect],'批注')
  const prepared = await model.prepareSave('tester')
  model.markSaved(undefined,prepared)
  await model.arrangePages([0])
  await model.deleteAnnotation(id)
  expect((await model.undo())?.annotationsOnly).toBe(true)
  expect(model.annotations()[0].content).toBe('批注')
  expect((await model.undo())?.annotationsOnly).toBe(false)
  expect(model.pageCount).toBe(2)
  expect((await model.undo())?.annotationsOnly).toBe(true)
  expect(model.annotations()).toHaveLength(0)
  expect((await model.redo())?.annotationsOnly).toBe(true)
  expect((await model.redo())?.annotationsOnly).toBe(false)
  await model.updateAnnotationColor(id,'#123456')
  expect(model.canRedo).toBe(false)
  expect((await model.undo())?.annotationsOnly).toBe(true)
})

it('keeps prose after inline labels without targeting section titles or jumping across columns and figures', () => {
  const words = [word('Abstract—Real',10,10),word('text.',78,10),word('Index',10,22),word('Terms—AI',38,22),
    word('II.',10,34),word('METHODS',28,34),word('Body',10,46,{visualBlock:1}),
    word('axis',33,46,{visualRegion:2}),word('cell',60,46,{tableCell:2}),
    word('Next',270,46,{column:1,visualBlock:1})]
  const page = blocks(words)
  expect(page.map(b => b.text)).toEqual(['Real text.', 'AI','Body','Next'])
  expect(automaticQuoteSelection(page[0],'Real',0)?.rects[0]).toMatchObject({x:55,width:20})
  expect(automaticQuoteSelection(page[2],'Body Next',0)).toBeUndefined()
  expect(reviewPageText(words)).toContain('METHODS')
})

it('joins tight runs and line-end splits while preserving PDF line geometry and real word breaks', () => {
  const words = [word('dif',10,10),word('ferent',25.1,10),word('inter-',58,10),word('faces',10,22)]
  const [block] = blocks(words)
  expect(block.text).toBe('different inter-faces')
  const quote = automaticQuoteSelection(block,block.text,0)
  expect(quote?.rects).toEqual(textSelectionBetween(words,{wordIndex:0,offset:0},{wordIndex:3,offset:5})?.rects)
  expect(automaticQuoteSelection(block,'differentinter-faces',0)).toBeUndefined()
})

it('resolves repeated exact quotes after non-BMP characters and ignores only whitespace edits', () => {
  const [block] = blocks([word('𠀀',0,0),word('a',8,0),word('part',16,0),word('apart',39,0),word('apart',67,0)])
  expect(automaticQuoteSelection(block,'apart',1)?.rects[0].x).toBe(67)
  const finding = {blockId:block.id,quote:'apart',occurrence:1,action:'replace',replacementText:'a part',insertSide:null,reason:'spacing'}
  const payload = {version:1,contextSummary:'',findings:[finding,{...finding,occurrence:0,replacementText:'separate'}]}
  const response = parseAutomaticAnnotationResponse(JSON.stringify(payload),[block],'brief')
  expect(response.findings).toHaveLength(1)
  expect(draftAutomaticAnnotations(response,[block]).drafts[0].rects[0].x).toBe(39)
})

it('respects multilingual headings, CJK prefixes, explicit table selections and RTL boundaries', () => {
  for (const text of ['引言','概要','서론','Introduction','Введение','Resumen','Resumo','Résumé','Einleitung','مقدمة'])
    expect(blocks([word(text,0,0)])).toHaveLength(0)
  expect(blocks([word('摘要：研究',0,0)])[0].text).toBe('研究')
  const arabic = word('مرحبا',30,10,{rtl:true,tableCell:3,boundaries:[25,20,15,10,5,0]})
  const rects = [{x:40,y:10,width:15,height:10}]
  const [block] = buildAutomaticAnnotationPage(0,[arabic],{pageIndex:0,text:'مرح',rects}).blocks
  expect(block.text).toBe('مرح')
  expect(automaticQuoteSelection(block,block.text,0)?.rects).toEqual(rects)
})

it('exports native markup quads in selection order across columns for manual and Lab annotations', async () => {
  const doc = await PDFDocument.create()
  doc.addPage([500,600])
  const initial = await doc.save()
  const rects = [word('end',10,480).rect,word('start',270,40).rect]
  for (const kind of ['highlight','underline','delete','replace','ai_polish'] as const) {
    const model = await PdfDocumentModel.load(initial)
    await model.addAnnotations([{kind,pageIndex:0,rects,content:'原文',aiGenerated:kind==='ai_polish'}])
    const saved = await PDFDocument.load(model.bytes)
    const annot = saved.getPage(0).node.Annots()!.lookup(0,PDFDict)
    const subtype = kind === 'underline' ? 'Underline' : kind === 'replace' || kind === 'delete' ? 'StrikeOut' : 'Highlight'
    expect(annot.lookup(PDFName.of('Subtype'))).toEqual(PDFName.of(subtype))
    const quads = annot.lookup(PDFName.of('QuadPoints'),PDFArray)
    expect(quads.asArray().map((_,i)=>quads.lookup(i,PDFNumber).asNumber())).toEqual([
      10,120,25,120,10,110,25,110,270,560,295,560,270,550,295,550
    ])
  }
})

it('will not repair a quote by jumping into a different column or another table cell', () => {
  for (const barrier of [{column:1},{tableCell:3},{bodyBand:1},{visualRegion:4}]) {
    const words = [word('left',0,0),word('right',25,0,barrier)]
    const block = {id:'p1-b1',pageIndex:0,text:'left right',words}
    expect(automaticQuoteSelection(block,block.text,0)).toBeUndefined()
  }
})

it('preserves printed hyphens in Lab text, context and selections, joining only soft wraps', () => {
  for (const mark of ['-', '‐', '‑', '\u00ad']) {
    const words = [word('state-of' + mark,10,10), word('the-art',10,22)]
    const text = 'state-of' + (mark === '\u00ad' ? '' : mark) + 'the-art'
    const [block] = blocks(words)
    expect(block.text).toBe(text)
    expect(reviewPageText(words)).toBe(text)
    expect(automaticPageContext(words,[words[1].rect],'highlight',1).text).toBe(text)
    expect(normalizeLabSelection('state-of' + mark + ' the-art')).toBe(text)
    expect(automaticQuoteSelection(block,text,0)?.rects).toEqual(words.map(w=>w.rect))
  }
  expect(normalizeLabSelection('E-\nMail und COVID-\n19')).toBe('E-Mail und COVID-19')
  expect(normalizeCopiedText('inter-\nfaces')).toBe('interfaces')
})

it('filters only wrap hyphen edits at the requested occurrence, retaining real edits and inline hyphens', () => {
  const [block] = blocks([word('well-known',0,10), word('well-',54,10), word('known',0,22)])
  expect(block.text).toBe('well-known well-known')
  const finding = {blockId:block.id,quote:'well-known',occurrence:1,action:'replace',replacementText:'wellknown',insertSide:null,reason:'format'}
  const inline = {...finding,occurrence:0}
  const real = {...finding,replacementText:'widely known'}
  const payload = {version:1,contextSummary:'',findings:[finding, {...finding,quote:'-',action:'delete',replacementText:null},inline,real]}
  const response = parseAutomaticAnnotationResponse(JSON.stringify(payload),[block],'brief')
  expect(response.findings).toEqual([inline,real])
  expect(draftAutomaticAnnotations(response,[block]).drafts.map(d=>d.rects.length)).toEqual([1,2])
})

it('keeps a separately drawn line-end hyphen inside its original selection', () => {
  const [block] = blocks([word('well',10,10),word('-',31,10),word('known',10,22)])
  expect(block.text).toBe('well-known')
  expect(automaticQuoteSelection(block,'-',0)?.rects).toEqual([{x:31,y:10,width:5,height:10}])
  expect(automaticQuoteSelection(block,block.text,0)?.joined).toBe('wellknown')
})
