import { expect, it, vi } from 'vitest'

vi.mock('../../../../../src/renderer/src/lib/pdfjs', () => ({
  AnnotationMode: { ENABLE: 1 }, getDocument: vi.fn()
}))

import { renderExportPage } from '../../../../../src/renderer/src/lib/export'
import type { PDFDocumentProxy } from '../../../../../src/renderer/src/lib/pdfjs'

it('exports gray print pixels while preserving alpha and the ordinary color path', async () => {
  const render = { promise: Promise.resolve() }
  const document = {
    getPage: async () => ({ getViewport: () => ({ width: 2, height: 1 }), render: () => render, cleanup: vi.fn() })
  } as unknown as PDFDocumentProxy
  const pixels = { data: new Uint8ClampedArray([255, 0, 0, 80, 0, 255, 0, 220]) }
  const context = { getImageData: vi.fn(() => pixels), putImageData: vi.fn() }
  const canvas = { width: 0, height: 0, getContext: () => context, toBlob: (write: (blob: Blob) => void) => write(new Blob(['png'])) }
  vi.stubGlobal('window', { document: { createElement: () => canvas } })
  try {
    await renderExportPage(document, 1, 'png', 72)
    expect(context.getImageData).not.toHaveBeenCalled()
    await renderExportPage(document, 1, 'png', 72, undefined, true)
    expect([...pixels.data]).toEqual([77, 77, 77, 80, 149, 149, 149, 220])
    expect(context.putImageData).toHaveBeenCalledWith(pixels, 0, 0)
  } finally { vi.unstubAllGlobals() }
})
