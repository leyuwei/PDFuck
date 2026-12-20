import { PDFDocument } from 'pdf-lib'
import { expect, it, vi } from 'vitest'
import { exportPdfPages } from '../../../../../src/renderer/src/lib/export'
import { rasterizeMacPrintJob } from '../../../../../src/renderer/src/lib/macos-print-raster'

vi.mock('../../../../../src/renderer/src/lib/export', () => ({ exportPdfPages: vi.fn() }))

it('rasterizes the staged sides once and leaves duplex copy boundaries to the spooler', async () => {
  const source = await PDFDocument.create()
  source.addPage([595, 842])
  source.addPage([842, 595])
  source.addPage([595, 842])
  const pixels = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aN1sAAAAASUVORK5CYII=', 'base64')
  vi.mocked(exportPdfPages).mockResolvedValue([1, 2, 3].map(pageNumber => ({ data: pixels, pageNumber })))
  const pdf = await PDFDocument.load(await rasterizeMacPrintJob(await source.save(), 600, true))
  expect(vi.mocked(exportPdfPages)).toHaveBeenCalledTimes(1)
  expect(exportPdfPages).toHaveBeenCalledWith(expect.any(Uint8Array), 'png', 300, undefined, undefined, undefined, true)
  expect(pdf.getPages().map(page => page.getSize())).toEqual(source.getPages().map(page => page.getSize()))
})
