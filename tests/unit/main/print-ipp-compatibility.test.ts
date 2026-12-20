import { PDFDocument, rgb } from 'pdf-lib'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { describe, expect, it, vi } from 'vitest'
import type { PrintPdfOptions } from '../../../src/shared/contracts'
import { windowsQueueJobFailed } from '../../../src/main/print-queue-status'
import { getIppRasterPrinter } from '../../../src/main/ipp-print'
import { printWindowsIppRaster, windowsIppEndpoint } from '../../../src/main/windows-ipp-print'
import { urfDocumentHeader, urfPage } from '../../../src/main/urf-print'

const uuid = '16a65700-007c-1000-bb49-74da783f00b0'
const options: PrintPdfOptions = { pageSize: 'A4', orientation: 'auto', duplex: 'longEdge', copies: 2,
  quality: 600, multiPage: false, rows: 1, columns: 1, scale: 100, frame: false }
const format = { url: '', dpi: 300, color: false, duplexMode: 1, quality: 4 }

function readUrf(document: Buffer) {
  if (document.subarray(0, 8).toString() !== 'UNIRAST\0') throw new Error('wrong format')
  let i = 12
  const pages = []
  for (let page = 0; page < document.readUInt32BE(8); page++) {
    const width = document.readUInt32BE(i + 12), height = document.readUInt32BE(i + 16)
    const channels = document[i] / 8, dpi = document.readUInt32BE(i + 20), duplex = document[i + 2]
    i += 32
    const pixels: number[] = []
    for (let line = 0; line < height;) {
      const repeat = document[i++] + 1
      const row: number[] = []
      while (row.length < width * channels) {
        const control = document[i++]
        if (control < 128) {
          const pixel = document.subarray(i, i + channels)
          i += channels
          for (let k = 0; k <= control; k++) row.push(...pixel)
        } else {
          const bytes = (257 - control) * channels
          row.push(...document.subarray(i, i + bytes))
          i += bytes
        }
        if (i > document.length) throw new Error('truncated')
      }
      if (row.length !== width * channels || line + repeat > height) throw new Error('invalid row framing')
      for (let k = 0; k < repeat; k++) pixels.push(...row)
      line += repeat
    }
    pages.push({ width, height, dpi, duplex, pixels })
  }
  expect(i).toBe(document.length)
  return pages
}

function ippAttribute(tag: number, key: string, value: string | number | boolean) {
  const name = Buffer.from(key)
  const data = typeof value === 'string' ? Buffer.from(value) : Buffer.alloc(typeof value === 'boolean' ? 1 : 4)
  if (typeof value === 'number') data.writeInt32BE(value)
  if (typeof value === 'boolean') data[0] = Number(value)
  const result = Buffer.alloc(5)
  result[0] = tag
  result.writeUInt16BE(name.length, 1)
  result.writeUInt16BE(data.length, 3)
  return Buffer.concat([result.subarray(0, 3), name, result.subarray(3), data])
}

async function virtualPrinter(test: (url: string, requests: Array<{ op: number; body: Buffer }>) => Promise<void>,
  settings: { format?: boolean; rejected?: boolean; decodeFailure?: boolean; jam?: boolean } = {}) {
  const requests: Array<{ op: number; body: Buffer }> = []
  const server = createServer(async (req, res) => {
    const chunks: Buffer[] = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks)
    const op = body.readUInt16BE(2)
    requests.push({ op, body })
    const h = Buffer.from([2, 0, 0, op === 0x04 && settings.rejected ? 0x0b : 0, 0, 0, 0, 1, op === 0x0b ? 4 : 2])
    if (op === 0x04 && settings.rejected) h[2] = 4
    const attr = ippAttribute
    const caps = op === 0x0b ? [
      attr(0x45, 'printer-uuid', 'urn:uuid:' + uuid),
      attr(0x49, 'document-format-supported', 'image/urf'),
      ...(settings.format === false ? [] : [attr(0x49, '', 'application/PCLm')]),
      attr(0x44, 'urf-supported', 'W8'), attr(0x44, '', 'RS300'), attr(0x44, '', 'DM1'), attr(0x44, '', 'PQ4'),
      attr(0x44, 'sides-supported', 'one-sided'), attr(0x44, '', 'two-sided-long-edge'), attr(0x44, '', 'two-sided-short-edge'),
      attr(0x44, 'media-supported', 'iso_a4_210x297mm'), attr(0x22, 'printer-is-accepting-jobs', true),
      ...(settings.jam ? [attr(0x44, 'printer-state-reasons', 'media-jam-error')] : [])
    ] : op === 2 ? [attr(0x21, 'job-id', 27), attr(0x23, 'job-state', 5)] : op === 9
      ? [attr(0x23, 'job-state', settings.decodeFailure ? 8 : 9),
        attr(0x44, 'job-state-reasons', settings.decodeFailure ? 'document-format-error' : 'job-completed-successfully')] : []
    res.setHeader('Content-Type', 'application/ipp')
    res.end(Buffer.concat([h, ...caps, Buffer.of(3)]))
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  try { await test(`http://127.0.0.1:${(server.address() as AddressInfo).port}/ipp/print`, requests) }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())) }
}

async function sampleRasterJob(url: string) {
  const printer = await getIppRasterPrinter(url, uuid, options)
  expect(printer).toMatchObject({ dpi: 300, duplexMode: 1, color: false, quality: 4 })
  const folder = await mkdtemp(join(tmpdir(), 'PDFuck-ipp-raster-'))
  const pdf = join(folder, 'chunk.pdf')
  const cleanup = vi.fn()
  try {
    await writeFile(pdf, 'synthetic chunk')
    const render = {
      loadDocument: vi.fn(), closeDocument: vi.fn(), getPageCount: () => 3,
      getPageDimensions: () => ({ width: 0.72, height: 0.48 }),
      renderPage: (_: unknown, index: number) => ({ width: 3, height: 2, stride: 12, buffer: new Uint8Array(24).fill(40 + index) }),
      cleanupRenderedPage: cleanup
    }
    return await printWindowsIppRaster(printer!, 'Synthetic Duplex', options, [pdf], render,
      pointer => (pointer as Uint8Array).slice())
  } finally { await rm(folder, { recursive: true, force: true }) }
}

describe('driverless URF compatibility', () => {
  it('uses the installed Windows driver when queue metadata is a locale or other non-URL', () => {
    expect(windowsIppEndpoint('en-us', uuid)).toBeNull()
    expect(windowsIppEndpoint(undefined, uuid)).toBeNull()
    expect(windowsIppEndpoint('http://192.168.1.25:8018/wsd', uuid))
      .toEqual({ url: 'http://192.168.1.25:631/ipp/print', uuid })
    expect(windowsIppEndpoint('ipps://192.168.1.25:8443/ipp/custom', uuid))
      .toEqual({ url: 'https://192.168.1.25:8443/ipp/custom', uuid })
  })

  it('reports the Windows error flag even when the queue also marks a job complete', () => {
    expect(windowsQueueJobFailed(0x3002)).toBe(true)
    expect(windowsQueueJobFailed(0x1000)).toBe(false)
    expect(windowsQueueJobFailed(0x10)).toBe(false)
  })

  it('keeps vendor and non-PCLm formats on the normal system queue', async () => {
    await virtualPrinter(async (url, requests) => {
      expect(await getIppRasterPrinter(url, uuid, options)).toBeNull()
      expect(requests.map(request => request.op)).toEqual([11])
    }, { format: false })
  })

  it('will not send a document to a different IPP device', async () => {
    await virtualPrinter(async (url, requests) => {
      expect(await getIppRasterPrinter(url, 'wrong-uuid', options)).toBeNull()
      expect(requests.map(request => request.op)).toEqual([11])
    })
  })

  it('validates the selected format and duplex binding, then sends a single collated job', async () => {
    await virtualPrinter(async (url, requests) => {
      await expect(sampleRasterJob(url)).resolves.toEqual(27)
      expect(requests.map(value => value.op)).toEqual([11, 4, 2, 9])
      const submitted = requests[2].body
      expect(submitted.includes(Buffer.from('two-sided-long-edge'))).toBe(true)
      expect(submitted.includes(Buffer.from('image/urf'))).toBe(true)
      expect(submitted.includes(Buffer.from('application/PCLm'))).toBe(false)
      const pages = readUrf(submitted.subarray(submitted.indexOf('UNIRAST\0')))
      expect(pages.map(page => page.pixels[0])).toEqual([40, 41, 42, 255, 40, 41, 42])
      expect(pages.every(page => page.duplex === 3 && page.dpi === 300)).toBe(true)
    })
  })

  it.skipIf(process.platform !== 'win32')('sends real PDFium output to a loopback IPP queue', async () => {
    const module = 'windows-pdf-printer-native/lib/adapters/windows/services/pdf-render.service.js'
    const { PdfRenderService } = await import(module)
    const { default: koffi } = await import('koffi')
    const render = new PdfRenderService()
    const document = await PDFDocument.create()
    document.addPage([3.6, 2.4])
    document.addPage([3.6, 2.4]).drawRectangle({ x: 0, y: 0, width: 3.6, height: 2.4, color: rgb(0, 0, 0) })
    const folder = await mkdtemp(join(tmpdir(), 'PDFuck-real-pdfium-'))
    try {
      await render.initialize()
      render.setCacheEnabled(false)
      const path = join(folder, 'chunk.pdf')
      await writeFile(path, await document.save())
      await virtualPrinter(async (url, requests) => {
        const printer = await getIppRasterPrinter(url, uuid, options)
        const id = await printWindowsIppRaster(printer!, 'Real Pdfium Test', { ...options, duplex: 'shortEdge' }, [path],
          render, (pointer, length) => koffi.decode(pointer, 'uint8_t', length) as Uint8Array)
        expect(id).toBe(27)
        const body = requests.find(request => request.op === 2)!.body
        expect(body.includes(Buffer.from('two-sided-short-edge'))).toBe(true)
        const pages = readUrf(body.subarray(body.indexOf('UNIRAST\0')))
        expect(pages.map(page => page.pixels[0])).toEqual([255, 0, 255, 0])
        expect(pages.every(page => page.duplex === 2)).toBe(true)
      })
    } finally {
      render.cleanup()
      await rm(folder, { recursive: true, force: true })
    }
  })

  it('avoids uploading any pages while the printer reports a paper jam', async () => {
    await virtualPrinter(async (url, requests) => {
      await expect(sampleRasterJob(url)).rejects.toThrow('media-jam-error')
      expect(requests.map(value => value.op)).toEqual([11])
    }, { jam: true })
  })

  it('does not upload document bytes if the printer rejects the ticket', async () => {
    await virtualPrinter(async (url, requests) => {
      await expect(sampleRasterJob(url)).rejects.toThrow('rejected the URF job settings')
      expect(requests.map(value => value.op)).toEqual([11, 4])
    }, { rejected: true })
  })

  it('reports a device decoding error without submitting a second time', async () => {
    await virtualPrinter(async (url, requests) => {
      await expect(sampleRasterJob(url)).rejects.toThrow('document-format-error')
      expect(requests.filter(value => value.op === 2)).toHaveLength(1)
    }, { decodeFailure: true })
  })

  it.each([
    [1, 'longEdge', [10, 20, 30, 40, 50, 60]],
    [2, 'longEdge', [40, 50, 60, 10, 20, 30]],
    [2, 'shortEdge', [30, 20, 10, 60, 50, 40]],
    [3, 'longEdge', [60, 50, 40, 30, 20, 10]],
    [4, 'shortEdge', [60, 50, 40, 30, 20, 10]],
    [3, 'shortEdge', [10, 20, 30, 40, 50, 60]],
    [4, 'longEdge', [10, 20, 30, 40, 50, 60]]
  ] as const)('applies duplex raster transform DM%i for %s', (duplexMode, duplex, expected) => {
    const pixels = Buffer.from([10, 20, 30, 40, 50, 60].flatMap(value => [value, value, value, 255]))
    const data = urfPage({ width: 3, height: 2, stride: 12, pixels }, { ...format, duplexMode }, duplex, true)
    expect(readUrf(Buffer.concat([urfDocumentHeader(1), data]))[0].pixels).toEqual(expected)
  })

  it('encodes landscape color into portrait raster with correctly ordered pixels', () => {
    const pixels = Buffer.from([1, 2, 3, 4, 5, 6].flatMap(value => [0, 64, value, 255]))
    const data = urfPage({ width: 3, height: 2, stride: 12, pixels, landscape: true },
      { ...format, color: true }, 'simplex', false)
    expect(readUrf(Buffer.concat([urfDocumentHeader(1), data]))).toEqual([{
      width: 2, height: 3, dpi: 300, duplex: 1, pixels: [3, 6, 2, 5, 1, 4].flatMap(value => [value, 64, 0])
    }])
  })

  it('roundtrips literal/run boundaries and repeated rows longer than one encoded block', () => {
    const row = Array.from({ length: 389 }, (_, i) => i < 129 ? 240 : (i % 131))
    const pixels = Buffer.from(Array.from({ length: 257 }, () => row.flatMap(value => [value, value, value, 255])).flat())
    const raster = urfPage({ width: row.length, height: 257, stride: row.length * 4, pixels }, format, 'simplex', false)
    const [page] = readUrf(Buffer.concat([urfDocumentHeader(1), raster]))
    expect(page.pixels).toEqual(Array.from({ length: 257 }, () => row).flat())
  })
})
