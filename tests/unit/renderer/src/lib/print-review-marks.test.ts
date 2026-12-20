import { PDFDocument, PDFDict, PDFName, type PDFPage } from 'pdf-lib'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_PRINT_PDF_OPTIONS, createImposedPrintJob, flattenPdfuckAnnotationsForPrint } from '../../../../../src/renderer/src/lib/print-layout'
import { PdfDocumentModel } from '../../../../../src/renderer/src/lib/pdf-document'
import { classifyRasterPrintAnnotations } from '../../../../../src/renderer/src/lib/print-page-render'

vi.mock('../../../../../src/renderer/src/lib/pdfjs', () => ({ AnnotationMode: {}, OPS: {} }))

const rect = { x: 35, y: 40, width: 140, height: 18 }
const defaults = { ...DEFAULT_PRINT_PDF_OPTIONS }
async function editedPage() {
  const source = await PDFDocument.create()
  source.addPage([400, 500])
  const doc = await PdfDocumentModel.load(await source.save())
  await doc.addAnnotations([
    { pageIndex: 0, kind: 'highlight', rects: [rect, { ...rect, y: 75 }], color: '#ffcc00' },
    { pageIndex: 0, kind: 'delete', rects: [{ ...rect, y: 120 }], color: '#e24b4f' },
    { pageIndex: 0, kind: 'replace', rects: [{ ...rect, y: 160 }], content: 'replacement proposal', color: '#173f7a' },
    { pageIndex: 0, kind: 'underline', rects: [{ ...rect, y: 200 }] },
    { pageIndex: 0, kind: 'note', rects: [rect], point: { x: 260, y: 130 }, content: 'note marker' },
    { pageIndex: 0, kind: 'insert', rects: [rect], point: { x: 250, y: 200, textHeight: 18 }, content: 'insertion proposal' }
  ])
  await doc.addText(0, { ...rect, y: 310 }, 'Permanent text', {
    font: 'Helvetica', size: 12, color: '#333333', align: 'left', bold: false, italic: false, lineHeight: 1.25
  })
  return doc.bytes
}

function addNative(page: PDFPage, annotation: object) {
  page.node.addAnnot(page.doc.context.register(page.doc.context.obj({ Type: 'Annot', ...annotation })))
}

describe('print review marks', () => {
  it('turns on all six editor mark types while always keeping actual added text', async () => {
    const bytes = await editedPage()
    const clean = await PDFDocument.load(bytes)
    const marked = await PDFDocument.load(bytes)
    expect(flattenPdfuckAnnotationsForPrint(clean, false)).toBe(1)
    expect(flattenPdfuckAnnotationsForPrint(marked, true)).toBe(7)
    const sourceBefore = await PDFDocument.load(bytes)
    expect(sourceBefore.getPage(0).node.Annots()?.size()).toBe(7)
    const off = await createImposedPrintJob(bytes, [0], defaults)
    const on = await createImposedPrintJob(bytes, [0], { ...defaults, printAnnotations: true })
    const rendered = await PDFDocument.load(on.data)
    expect(rendered.getPageCount()).toBe(1)
    expect(rendered.getPage(0).node.Annots()?.size() ?? 0).toBe(0)
    expect(Buffer.from(on.data).equals(Buffer.from(off.data))).toBe(false)
  })

  it('includes a native ink path without an appearance and a saved stamp while omitting hidden marks and interactive popups', async () => {
    const source = await PDFDocument.create()
    const page = source.addPage()
    const appearance = source.context.register(source.context.flateStream('1 0 0 rg 0 0 20 20 re f', {
      Type: 'XObject', Subtype: 'Form', BBox: [0, 0, 20, 20], Resources: {}
    }))
    addNative(page, { Subtype: 'Stamp', Rect: [100, 100, 120, 120], F: 4, AP: { N: appearance } })
    addNative(page, { Subtype: 'Ink', Rect: [40, 40, 70, 70], InkList: [[40, 45, 53, 70, 70, 42]], C: [0, .6, .3] })
    addNative(page, { Subtype: 'Highlight', Rect: [90, 90, 140, 110], F: 6, AP: { N: appearance } })
    addNative(page, { Subtype: 'Popup', Rect: [90, 90, 140, 110], F: 4, AP: { N: appearance } })
    const bytes = await source.save()
    expect(flattenPdfuckAnnotationsForPrint(await PDFDocument.load(bytes), true)).toBe(2)
    expect(flattenPdfuckAnnotationsForPrint(await PDFDocument.load(bytes), false)).toBe(0)
    const blank = await createImposedPrintJob(bytes, [0], defaults)
    expect((await PDFDocument.load(blank.data)).getPageCount()).toBe(1)
  })

  it('keeps form appearances with the switch off and never mutates the saved form', async () => {
    const pdf = await PDFDocument.create()
    const page = pdf.addPage([400, 500])
    const field = pdf.getForm().createTextField('saved')
    field.setText('form value')
    field.addToPage(page, { x: 25, y: 90, width: 100, height: 30 })
    field.acroField.getWidgets()[0].dict.delete(PDFName.of('AP'))
    const bytes = await pdf.save({ updateFieldAppearances: false })
    const result = await createImposedPrintJob(bytes, [0], defaults)
    expect(Buffer.from(result.data).includes(Buffer.from('PDFuckPrint'))).toBe(true)
    const reopened = await PDFDocument.load(bytes)
    const widget = reopened.getForm().getTextField('saved').acroField.getWidgets()[0].dict
    expect(widget.get(PDFName.of('AP'))).toBeUndefined()
    expect(reopened.getForm().getTextField('saved').getText()).toBe('form value')
    expect(widget).toBeInstanceOf(PDFDict)
  })

  it('uses the same review choice in range raster rendering and keeps forms and added objects', () => {
    const annotations = [
      { id: 'field', subtype: 'Widget', annotationFlags: 4 },
      { id: 'local-text', subtype: 'FreeText', titleObj: { str: 'PDFuck' } },
      { id: 'external-text', subtype: 'FreeText', hasAppearance: true },
      { id: 'review', subtype: 'Text', hasAppearance: false },
      { id: 'hidden', subtype: 'Ink', annotationFlags: 2 },
      { id: 'popup', subtype: 'Popup' }
    ]
    expect(classifyRasterPrintAnnotations(annotations, false)).toEqual({
      hidden: ['external-text', 'review', 'hidden', 'popup'], markers: []
    })
    expect(classifyRasterPrintAnnotations(annotations, true)).toEqual({
      hidden: ['review', 'hidden', 'popup'], markers: [annotations[3]]
    })
  })
})
