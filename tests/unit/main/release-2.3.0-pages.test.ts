import { PDFDocument, degrees } from 'pdf-lib'
import { spawnSync } from 'node:child_process'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { expect, it } from 'vitest'
import { PdfDocumentModel } from '../../../src/renderer/src/lib/pdf-document'
import { bundledQpdf, writeLargeOutput } from '../../../src/main/large-pdf-operations'

async function fixture() {
  const doc = await PDFDocument.create()
  doc.addPage([320, 480]).drawText('Original portrait')
  const landscape = doc.addPage([360, 210])
  landscape.setRotation(degrees(90))
  landscape.drawText('Original rotated page')
  return await doc.save()
}

const order = [2, 1, 3, 0]
const blanks = { 2: { width: 210, height: 360 }, 3: { width: 210, height: 360 } }
const rotations = { 3: 90 }
async function checkOutput(bytes: Uint8Array) {
  const pages = (await PDFDocument.load(bytes)).getPages()
  expect(pages.map(page => [page.getWidth(), page.getHeight(), page.getRotation().angle]))
    .toEqual([[210, 360, 0], [360, 210, 90], [210, 360, 90], [320, 480, 0]])
  expect([pages[0], pages[2]].every(page => !page.node.Contents())).toBe(true)
  expect([pages[1], pages[3]].every(page => page.node.Contents())).toBe(true)
}

it('applies inserted pages, rotation and reorder together and supports undo', async () => {
  const bytes = await fixture()
  const model = await PdfDocumentModel.load(bytes)
  await expect(model.arrangePages([0, 2], {}, { 2: { width: -10, height: 100 } })).rejects.toThrow()
  expect(model.pageCount).toBe(2)
  await model.arrangePages(order, rotations, blanks)
  await checkOutput(model.bytes)
  await model.undo()
  expect(model.pageCount).toBe(2)
  await model.redo()
  await checkOutput(model.bytes)
})

const qpdf = process.env.PDFUCK_TEST_QPDF || bundledQpdf(resolve('resources'), process.cwd())
const hasQpdf = spawnSync(qpdf, ['--version'], { windowsHide: true }).status === 0
it.skipIf(!hasQpdf)('writes blank pages in range-based PDFs while keeping the original pages and rotation', async () => {
  const root = await mkdtemp(join(tmpdir(), 'pdfuck-230-large-'))
  try {
    const input = join(root, 'source.pdf'), output = join(root, 'managed.pdf')
    const bytes = await fixture()
    await writeFile(input, bytes)
    await writeLargeOutput(qpdf, input, output, { pages: order, rotations, blanks }, async () => input)
    await checkOutput(await readFile(output))
    expect(new Uint8Array(await readFile(input))).toEqual(bytes)
  } finally { await rm(root, { recursive: true, force: true }) }
})
