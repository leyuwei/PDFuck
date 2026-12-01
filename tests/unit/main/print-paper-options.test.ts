import { PDFDocument, rgb } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { buildDirectPrintOptions, buildMacosCupsPrintArguments, validPrintOptions } from '../../../src/main/print-settings'
import { urfPage } from '../../../src/main/urf-print'
import { buildNativePrintJobOptions } from '../../../src/main/windows-printing'
import { DEFAULT_PRINT_PDF_OPTIONS, imposePrintChunks, planPrintPreparation, planPrintSides } from '../../../src/renderer/src/lib/print-layout'

const base = DEFAULT_PRINT_PDF_OPTIONS
const pages = [0, 1, 2, 3, 4]

describe('paper settings', () => {
  it('validates new switches without changing defaults for existing jobs', () => {
    const { grayscale: _gray, reverseOrder: _reverse, ...legacy } = base
    expect(validPrintOptions(legacy)).toBe(true)
    expect(validPrintOptions({ ...base, grayscale: 'yes' })).toBe(false)
    expect(validPrintOptions({ ...base, reverseOrder: 1 })).toBe(false)
    expect(validPrintOptions({ ...base, grayscale: true, reverseOrder: true })).toBe(true)
    expect(planPrintSides(pages, legacy).flat()).toEqual(pages)
  })

  it('reverses simplex pages after grouping N-up positions', () => {
    expect(planPrintSides(pages, { ...base, reverseOrder: true })).toEqual([[4], [3], [2], [1], [0]])
    expect(planPrintSides(pages, { ...base, multiPage: true, rows: 1, columns: 2, reverseOrder: true }))
      .toEqual([[4], [2, 3], [0, 1]])
  })

  it.each(['longEdge', 'shortEdge'] as const)('keeps paired sides and reserves the blank back in %s mode', async duplex => {
    const options = { ...base, duplex, reverseOrder: true }
    expect(planPrintSides([0], options)).toEqual([[0]])
    expect(planPrintSides([0, 1, 2, 3], options)).toEqual([[2], [3], [0], [1]])
    expect(planPrintSides(pages, options)).toEqual([[4], [], [2], [3], [0], [1]])
    expect(planPrintSides(Array.from({ length: 9 }, (_, index) => index), { ...options, multiPage: true, rows: 1, columns: 2 }))
      .toEqual([[8], [], [4, 5], [6, 7], [0, 1], [2, 3]])

    const pdf = await PDFDocument.create()
    for (const page of pages) pdf.addPage().drawRectangle({ width: 100, height: 50, color: rgb(page / 5, 0, 0) })
    const chunks = planPrintPreparation(pages, options)
    const output = []
    for await (const chunk of imposePrintChunks(await pdf.save(), chunks, options)) output.push(await PDFDocument.load(chunk))
    expect(output.map(chunk => chunk.getPageCount())).toEqual([4, 2])
    expect(output[0].getPages().map(page => Boolean(page.node.Contents()))).toEqual([true, false, true, true])
  })

  it('forwards grayscale to Windows, CUPS and the system fallback', () => {
    const gray = { ...base, grayscale: true }
    expect(buildNativePrintJobOptions(gray).grayscale).toBe(true)
    expect(buildNativePrintJobOptions(base).grayscale).toBeUndefined()
    expect(buildDirectPrintOptions(gray, 'virtual').color).toBe(false)
    expect(buildMacosCupsPrintArguments(gray, 'virtual', '/tmp/print.pdf')).toContain('print-color-mode=monochrome')
    expect(buildMacosCupsPrintArguments(base, 'virtual', '/tmp/print.pdf')).not.toContain('print-color-mode=monochrome')
  })

  it('writes equal RGB channels for an URF device that only accepts RGB', () => {
    const format = { url: '', dpi: 300, color: true, duplexMode: 1, quality: 4 }
    const red = { width: 1, height: 1, stride: 4, pixels: Uint8Array.of(0, 0, 255, 255) }
    const gray = urfPage(red, { ...format, grayscale: true }, 'simplex', false)
    expect([...gray.subarray(34)]).toEqual([77, 77, 77])
    expect([...urfPage(red, format, 'simplex', false).subarray(34)]).toEqual([255, 0, 0])
    expect([...urfPage(red, { ...format, color: false }, 'simplex', false).subarray(34)]).toEqual([77])
  })
})
