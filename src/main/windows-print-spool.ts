import type { NativePrintJobOptions } from './windows-printing'

export interface WindowsPrintSpool {
  start(): void
  withChunk(file: string, print: (count: number, page: (index: number) => Promise<void>) => Promise<void>): Promise<void>
  blank(): void
  end(): void
  abort(): void
}

/** One GDI job contains every side and every collated copy. */
export async function spoolWindowsDocuments(files: string[], options: NativePrintJobOptions, spool: WindowsPrintSpool): Promise<void> {
  if (!files.length) throw new Error('No printable pages')
  spool.start()
  try {
    for (let copy = 0; copy < options.copies; copy++) {
      let sides = 0
      for (const file of files) await spool.withChunk(file, async (count, print) => {
        if (count < 1) throw new Error('No printable pages')
        for (let index = 0; index < count; index++) await print(index)
        sides += count
      })
      // Start the next copy on a fresh sheet, even when the current copy ends on a front.
      if (options.duplex !== 1 && sides % 2 && copy + 1 < options.copies) spool.blank()
    }
    spool.end()
  } catch (error) {
    spool.abort()
    throw error
  }
}

interface DeviceModeLayout {
  fields: number
  duplex: number
  copies: number
  orientation: number
  paper: number
  paperWidth?: number
  paperLength?: number
  collate: number
}

const DM_COPIES = 0x100
const DM_DUPLEX = 0x1000

/** Edit the public fields in place and leave driver-private bytes intact. */
export function configureDeviceMode(mode: Buffer, layout: DeviceModeLayout, options: NativePrintJobOptions) {
  const dimensions = options.paperDimensions
  const fields = 0x1 | DM_COPIES | DM_DUPLEX | 0x8000
  const mediaFields = 0x2 | 0x4 | 0x8
  const previous = mode.readUInt32LE(layout.fields)
  mode.writeUInt32LE(((previous & ~mediaFields) | fields | (dimensions ? 0xc : 0x2)) >>> 0, layout.fields)
  if (dimensions) {
    mode.writeInt16LE(Math.round(dimensions.width / 100), layout.paperWidth!)
    mode.writeInt16LE(Math.round(dimensions.height / 100), layout.paperLength!)
  }
  mode.writeInt16LE(options.orientation, layout.orientation)
  mode.writeInt16LE(options.paperSize, layout.paper)
  mode.writeInt16LE(options.duplex, layout.duplex)
  mode.writeInt16LE(1, layout.copies)
  mode.writeInt16LE(0, layout.collate)
}

export function validateDeviceMode(mode: Buffer, layout: DeviceModeLayout, options: NativePrintJobOptions) {
  const fields = mode.readUInt32LE(layout.fields)
  if (options.paperDimensions && ((fields & 0xc) !== 0xc ||
    mode.readInt16LE(layout.paperWidth!) !== Math.round(options.paperDimensions.width / 100) ||
    mode.readInt16LE(layout.paperLength!) !== Math.round(options.paperDimensions.height / 100))) {
    throw new Error('The driver did not accept the requested custom paper dimensions')
  }
  if (fields & DM_DUPLEX ? mode.readInt16LE(layout.duplex) !== options.duplex : options.duplex !== 1) {
    throw new Error('The driver did not accept the requested duplex setting')
  }
  if ((fields & DM_COPIES) && mode.readInt16LE(layout.copies) !== 1) throw new Error('The driver did not accept a single device copy')
}
