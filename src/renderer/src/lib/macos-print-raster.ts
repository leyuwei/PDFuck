import { PDFDocument } from 'pdf-lib'
import { exportPdfPages } from './export'

/** CUPS receives image-only pages so invoice fonts, masks and transparency stay out of printer firmware. */
export async function rasterizeMacPrintJob(data: Uint8Array, quality = 300, padCopy = false, grayscale = false): Promise<Uint8Array> {
  const source = await PDFDocument.load(data)
  const output = await PDFDocument.create()
  const rasters = await exportPdfPages(data, 'png', Math.min(300, quality), undefined, undefined, undefined, grayscale)
  for (const [index, raster] of rasters.entries()) {
    const image = await output.embedPng(raster.data)
    const { width, height } = source.getPage(index).getSize()
    output.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height })
  }
  if (padCopy) {
    const { width, height } = source.getPage(source.getPageCount() - 1).getSize()
    output.addPage([width, height])
  }
  return output.save({ useObjectStreams: false })
}
