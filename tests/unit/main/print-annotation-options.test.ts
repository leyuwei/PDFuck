import { expect, it } from 'vitest'
import { validPrintOptions } from '../../../src/main/print-settings'
import { DEFAULT_PRINT_PDF_OPTIONS } from '../../../src/renderer/src/lib/print-layout'

it('accepts a boolean annotation choice and preserves requests that predate the option', () => {
  const { printAnnotations: _, ...legacy } = DEFAULT_PRINT_PDF_OPTIONS
  expect(validPrintOptions(legacy)).toBe(true)
  expect(validPrintOptions({ ...legacy, printAnnotations: true })).toBe(true)
  expect(validPrintOptions({ ...legacy, printAnnotations: false })).toBe(true)
  expect(validPrintOptions({ ...legacy, printAnnotations: 'yes' })).toBe(false)
})
