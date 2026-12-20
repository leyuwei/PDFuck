import { printGrayLevel } from '../shared/print-gray'
import type { PrintPdfOptions } from '../shared/contracts'
import type { IppRasterPrinter } from './ipp-print'

interface RasterPage {
  width: number
  height: number
  stride: number
  pixels?: Uint8Array
  landscape?: boolean
}

export function urfDocumentHeader(pages: number): Buffer {
  const header = Buffer.from('UNIRAST\0\0\0\0\0', 'ascii')
  header.writeUInt32BE(pages, 8)
  return header
}

function compressLine(line: Buffer, channels: number): Buffer {
  const pixels = line.length / channels
  const output = Buffer.allocUnsafe(line.length + pixels + 1)
  const same = (a: number, b: number) => line[a * channels] === line[b * channels] &&
    (channels === 1 || (line[a * channels + 1] === line[b * channels + 1] && line[a * channels + 2] === line[b * channels + 2]))
  let position = 0
  for (let start = 0; start < pixels;) {
    let end = start + 1
    if (end === pixels || same(start, end)) {
      while (end < pixels && end - start < 128 && same(start, end)) end++
      output[position++] = end - start - 1
      line.copy(output, position, start * channels, (start + 1) * channels)
      position += channels
    } else {
      while (end < pixels && end - start < 128 && (end + 1 === pixels || !same(end, end + 1))) end++
      output[position++] = 257 - (end - start)
      position += line.copy(output, position, start * channels, end * channels)
    }
    start = end
  }
  return output.subarray(0, position)
}

/** AirPrint raster framing and pixel runs follow the open CUPS raster reader. */
export function urfPage(page: RasterPage, format: IppRasterPrinter, duplex: PrintPdfOptions['duplex'], back: boolean): Buffer {
  const width = page.landscape ? page.height : page.width
  const height = page.landscape ? page.width : page.height
  const channels = format.color ? 3 : 1
  const header = Buffer.alloc(32)
  header[0] = channels * 8
  header[1] = format.color ? 1 : 0
  header[2] = duplex === 'shortEdge' ? 2 : duplex === 'longEdge' ? 3 : 1
  header[3] = format.quality
  header.writeUInt32BE(width, 12)
  header.writeUInt32BE(height, 16)
  header.writeUInt32BE(format.dpi, 20)
  const output: Buffer[] = [header]
  const lineSize = width * channels
  const transform = back ? format.duplexMode : 1
  const rotate = (transform === 3 && duplex === 'longEdge') || (transform === 4 && duplex === 'shortEdge')
  const flipX = rotate || (transform === 2 && duplex === 'shortEdge')
  const flipY = rotate || (transform === 2 && duplex === 'longEdge')
  let previous = Buffer.alloc(lineSize, 255)
  let row = Buffer.alloc(lineSize, 255)
  let repeat = 0
  const flush = () => { output.push(Buffer.of(repeat - 1), compressLine(previous, channels)) }
  for (let y = 0; y < height; y++) {
    if (page.pixels) {
      const sourceY = flipY ? height - 1 - y : y
      for (let x = 0; x < width; x++) {
        const sourceX = flipX ? width - 1 - x : x
        const pixel = page.landscape ? sourceX * page.stride + (height - 1 - sourceY) * 4
          : sourceY * page.stride + sourceX * 4
        const b = page.pixels[pixel], g = page.pixels[pixel + 1], r = page.pixels[pixel + 2]
        if (format.color && !format.grayscale) {
          row[x * 3] = r
          row[x * 3 + 1] = g
          row[x * 3 + 2] = b
        } else {
          const gray = printGrayLevel(r, g, b)
          if (format.color) row[x * 3] = row[x * 3 + 1] = row[x * 3 + 2] = gray
          else row[x] = gray
        }
      }
    }
    if (repeat && repeat < 256 && previous.equals(row)) repeat++
    else {
      if (repeat) flush()
      const swap = previous
      previous = row
      row = swap
      repeat = 1
    }
  }
  if (repeat) flush()
  return Buffer.concat(output)
}

/** Reject a filter artifact that does not even contain a complete first page header. */
export function validUrfHeader(header: Buffer, duplex: PrintPdfOptions['duplex']): boolean {
  const mode = duplex === 'shortEdge' ? 2 : duplex === 'longEdge' ? 3 : 1
  return header.length >= 44 && header.subarray(0, 8).equals(urfDocumentHeader(0).subarray(0, 8)) &&
    header[12] > 0 && header[14] === mode && header.readUInt32BE(24) > 0 &&
    header.readUInt32BE(28) > 0 && header.readUInt32BE(32) > 0
}
