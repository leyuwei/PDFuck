// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { PDFDict, PDFDocument, PDFName, PDFRawStream, PDFString } from 'pdf-lib'
import { PdfDocumentModel } from '../../../../../src/renderer/src/lib/pdf-document'
import { pdfDate } from '../../../../../src/renderer/src/lib/document-info'
import { classifyPageMargins, marginSamples } from '../../../../../src/renderer/src/lib/page-margins'
import { textSelectionBetween, type WordBox } from '../../../../../src/renderer/src/lib/text-layout'
import { selectionTextItems } from '../../../../../src/renderer/src/lib/selection-text-items'
import { loadPreferences, savePreferences } from '../../../../../src/renderer/src/lib/app-preferences'
import type { TextItem } from 'pdfjs-dist/types/src/display/api'

it('keeps the bottom line next to a repeated imprint when dragging both ways into another column', () => {
  const word = (text: string, x: number, y: number, height = 10): WordBox =>
    ({ text, order:0, rect:{x,y:y-height,width:230,height},baselineY:y,column:x<300?0:1 })
  const footer = word('Repeating imprint',50,774,7)
  const words = [word('Start',50,752), word('Final line',50,764),footer,word('Next',320,100),word('Other',320,112)]
  const marks = classifyPageMargins(words,{width:600,height:800},[],[marginSamples([footer],800)])
  words.forEach((w,i)=>{w.order=i; w.visualRegion=marks.get(w)})
  const a={wordIndex:0,offset:0},b={wordIndex:3,offset:4}
  const range = textSelectionBetween(words,a,b)
  expect(range?.text).toBe('Start Final line Next')
  expect(range?.rects).toHaveLength(3)
  expect(textSelectionBetween(words,b,a)).toEqual(range)
})

it('drops only invisible form text and restores the parent clip for the same font', () => {
  const ops = {setFont:1, transform:2, beginGroup:3, showText:4, endGroup:5}
  const show = (unicode:string) => [[{unicode}]]
  const item = (str:string,x:number) => ({str,fontName:'f',transform:[10,0,0,10,x,50],width:10} as TextItem)
  const items = [item('Inside',110),item('Ghost',310),item('Real',310)]
  const result = selectionTextItems(items,{fnArray:[1,2,3,4,4,5,4],
    argsArray:[['f'],[1,0,0,1,100,0],[{bbox:[0,0,100,100]}],show('Inside'),show('Ghost'),null,show('Real')]},ops)
  expect(result.map(i=>i.str)).toEqual(['Inside','Real'])
})

it('defaults to visible dates for new and old profiles and persists an explicit opt-out', () => {
  localStorage.clear()
  expect(loadPreferences().showAnnotationDates).toBe(true)
  localStorage.setItem('pdfuck.preferences.v1','{"theme":"dark"}')
  expect(loadPreferences().showAnnotationDates).toBe(true)
  savePreferences({...loadPreferences(),showAnnotationDates:false})
  expect(loadPreferences().showAnnotationDates).toBe(false)
  localStorage.clear()
})

it('embeds creation and modification dates and preserves the original date when editing a legacy note', async () => {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage()
  const old = "D:20250405160000+08'00'"
  page.node.addAnnot(pdf.context.register(pdf.context.obj({Type:'Annot',Subtype:'Text',Rect:[40,40,60,60],M:PDFString.of(old)})))
  const model = await PdfDocumentModel.load(await pdf.save())
  await model.updateAnnotation(model.annotations()[0].id,'Edited')
  await model.addAnnotation(0,'note',[],'New',{x:100,y:100})
  const saved = await PDFDocument.load(model.bytes)
  const notes = saved.getPage(0).node.Annots()!
  expect(notes.size()).toBe(2)
  for (let i=0;i<2;i++) {
    const note = notes.lookup(i,PDFDict)
    const created = note.lookup(PDFName.of('CreationDate'),PDFString).decodeText()
    const modified = note.lookup(PDFName.of('M'),PDFString).decodeText()
    if (!i) expect(pdfDate(created)?.toISOString()).toBe('2025-04-05T08:00:00.000Z')
    else expect(created).toBe(modified)
    expect(modified).not.toBe(old)
  }
})

it('round-trips Unicode Info, fonts and XMP, supports undo, and counts successful writes only', async () => {
  const doc = await PDFDocument.create()
  doc.addPage().drawText('demo')
  doc.setTitle('Before')
  const xml = '<r xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title><li xml:lang="fr">Essai</li><li xml:lang="x-default">Before</li></dc:title></r>'
  doc.catalog.set(PDFName.of('Metadata'),doc.context.register(doc.context.stream(xml,{Type:'Metadata',Subtype:'XML'})))
  const model = await PdfDocumentModel.load(await doc.save())
  expect(model.documentInfo().fonts.get('Helvetica')).toBe(false)
  await model.updateDocumentInfo({Title:'中文 & PDF', Author:'باب'})
  await model.undo()
  expect(model.documentInfo().values.Title).toBe('Before')
  await model.redo()
  await model.prepareSave('Test')
  expect(model.documentInfo().values.PDFuckRevisions).toBeUndefined()
  const prepared = await model.prepareSave('Test')
  model.markSaved(undefined,prepared)
  const reopened = await PdfDocumentModel.load(prepared.data)
  expect(reopened.documentInfo().values).toMatchObject({Author:'باب',Title:'中文 & PDF',PDFuckRevisions:'1',PDFuckLastEditor:'Test'})
  const raw = (await PDFDocument.load(prepared.data)).catalog.lookup(PDFName.of('Metadata')) as PDFRawStream
  const text = new TextDecoder().decode(raw.getContents())
  expect(text).toContain('中文 &amp; PDF')
  expect(text).toContain('Essai')
  await reopened.updateDocumentInfo({Title:''})
  expect(reopened.documentInfo().values.Title).toBeUndefined()
})

it('keeps both manually entered dates in Info and XMP on save and resumes automatic timestamps on the next edit',async () => {
  const doc = await PDFDocument.create()
  doc.addPage()
  const xml = '<r xmlns:xmp="http://ns.adobe.com/xap/1.0/"><xmp:CreateDate>old</xmp:CreateDate><xmp:ModifyDate>old</xmp:ModifyDate></r>'
  doc.catalog.set(PDFName.of('Metadata'),doc.context.register(doc.context.stream(xml,{Type:'Metadata',Subtype:'XML'})))
  const model = await PdfDocumentModel.load(await doc.save())
  const dates = {CreationDate:'2001-04-05T01:02:03.000Z', ModDate:'2007-05-04T03:02:01.000Z'}
  await model.updateDocumentInfo(dates)
  const prepared = await model.prepareSave('Editor')
  model.markSaved(undefined,prepared)
  const saved = await PDFDocument.load(model.bytes,{updateMetadata:false})
  expect(saved.getCreationDate()?.toISOString()).toBe(dates.CreationDate)
  expect(saved.getModificationDate()?.toISOString()).toBe(dates.ModDate)
  const metadata = saved.catalog.lookup(PDFName.of('Metadata')) as PDFRawStream
  const raw = new TextDecoder().decode(metadata.getContents())
  expect(raw).toContain(dates.ModDate)
  expect(raw).toContain(dates.CreationDate)
  await model.updateDocumentInfo({Title:'Later'})
  expect((await model.prepareSave('Editor')).repairedDocument?.getModificationDate()?.toISOString()).not.toBe(dates.ModDate)
})

it('reads PDF/A identification by namespace from elements and attributes',async () => {
  const {pdfaDeclaration} = await import('../../../../../src/renderer/src/lib/document-info')
  const ns = 'http://www.aiim.org/pdfa/ns/id/'
  expect(pdfaDeclaration('<Description xmlns:id="'+ns+'" id:part="2" id:conformance="U"/>')).toBe('PDF/A-2u')
  expect(pdfaDeclaration('<r xmlns:id="'+ns+'"><id:part>4</id:part><id:conformance>F</id:conformance></r>')).toBe('PDF/A-4f')
  expect(pdfaDeclaration('<r>PDF/A-2b</r>')).toBeUndefined()
})

it('embeds and removes a real TTF program without discarding existing text resources',async () => {
  const {readFileSync} = await import('node:fs')
  const bytes = Uint8Array.from(readFileSync('node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'))
  const pdf = await PDFDocument.create()
  pdf.addPage().drawText('hello')
  const model = await PdfDocumentModel.load(await pdf.save())
  const before = model.bytes.length
  await model.updateDocumentInfo({}, {add:[bytes],remove:[]})
  expect(model.bytes.length).toBeGreaterThan(before+50000)
  const saved = await PdfDocumentModel.load(model.bytes)
  expect(saved.documentInfo().fonts.get('LiberationSans')).toBe(true)
  await saved.updateDocumentInfo({}, {add:[],remove:['LiberationSans']})
  expect(saved.bytes.length).toBeLessThan(model.bytes.length-50000)
  expect(saved.documentInfo().fonts.get('LiberationSans')).toBe(false)
  expect(saved.documentInfo().fonts.has('Helvetica')).toBe(true)
  await saved.undo()
  expect(saved.documentInfo().fonts.get('LiberationSans')).toBe(true)
  await expect(saved.updateDocumentInfo({}, {add:[new Uint8Array(10)],remove:[]})).rejects.toThrow('info.fontInvalid')
  expect(saved.documentInfo().fonts.get('LiberationSans')).toBe(true)
})
