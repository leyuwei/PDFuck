import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { configureDeviceMode, spoolWindowsDocuments, validateDeviceMode } from './windows-print-spool'
import { printWindowsIppRaster, windowsIppRasterPrinter } from './windows-ipp-print'
import { validateIppRasterJob } from './ipp-print'
import { PrintQueueError, windowsQueueJobFailed } from './print-queue-status'
import type { PrintPdfOptions } from '../shared/contracts'
import type { NativePrintJobOptions } from './windows-printing'

interface WindowsPrintCommand {
  appPath: string
  dll: string
  files: string[]
  name: string
  printer: string
  options: NativePrintJobOptions
  requested?: PrintPdfOptions
  inspectIpp?: boolean
  outputFile?: string
  inspectDuplex?: boolean
}

async function print({ appPath, dll, files, name, printer, options, requested, outputFile, inspectDuplex, inspectIpp }: WindowsPrintCommand) {
  const requireNative = createRequire(join(appPath, 'package.json'))
  const koffi = requireNative('koffi') as typeof import('koffi')
  const importNative = (suffix: string) => import(pathToFileURL(requireNative.resolve('windows-pdf-printer-native/lib/adapters/windows/' + suffix)).href)
  const { WindowsPrinterAdapter } = await importNative('windows-printer.adapter.js')
  const api = await importNative('api/index.js')
  const adapter = new WindowsPrinterAdapter(printer)
  const render = adapter.pdfRenderService
  const previous = process.cwd()
  try {
    process.chdir(dirname(dirname(dll)))
    await render.initialize()
  } finally { process.chdir(previous) }
  try {
    render.setCacheEnabled(false)
    if (requested) {
      const endpoint = await windowsIppRasterPrinter(printer, requested)
      if (inspectIpp) {
        if (endpoint) await validateIppRasterJob(endpoint, name, requested)
        return { compatible: !!endpoint, rasterDpi: endpoint?.dpi }
      }
      if (endpoint) {
        const jobId = await printWindowsIppRaster(endpoint, name, requested, files, render,
          // Electron's V8 sandbox forbids external ArrayBuffers. Decode copies the PDFium bitmap.
          (pointer, length) => koffi.decode(pointer, 'uint8_t', length) as Uint8Array)
        return { jobId }
      }
    }
    const spooler = koffi.load('winspool.drv')
    const loadMode = spooler.func('DocumentPropertiesW', 'int32', ['void*', 'void*', 'str16', 'void*', 'void*', 'uint32'])
    const gdi = koffi.load('gdi32.dll')
    const create = gdi.func('CreateDCW', 'void*', ['str16', 'str16', 'str16', 'void*'])
    const handle = adapter.devModeConfigService.openPrinter(printer)
    if (!handle) throw new Error('Cannot open the selected printer')
    let dc
    try {
      const offset = (field: string) => koffi.offsetof(api.DEVMODEW, 'dm' + field)
      const layout = { fields: offset('Fields'), duplex: offset('Duplex'), copies: offset('Copies'),
        orientation: offset('Orientation'), paper: offset('PaperSize'), paperWidth: offset('PaperWidth'), paperLength: offset('PaperLength'), collate: offset('Collate') }
      const bytes = loadMode(null, handle, printer, null, null, 0)
      if (bytes < layout.collate + 2) throw new Error('Invalid driver DEVMODE size')
      const mode = Buffer.alloc(bytes)
      if (loadMode(null, handle, printer, mode, null, api.DM_OUT_BUFFER) !== 1) throw new Error('Cannot read printer settings')
      const publicSize = mode.readUInt16LE(offset('Size'))
      if (publicSize < layout.collate + 2 || publicSize + mode.readUInt16LE(offset('DriverExtra')) > bytes) {
        throw new Error('Invalid driver DEVMODE layout')
      }
      configureDeviceMode(mode, layout, options)
      if (loadMode(null, handle, printer, mode, mode, api.DM_IN_BUFFER | api.DM_OUT_BUFFER) !== 1) throw new Error('Printer settings were rejected')
      validateDeviceMode(mode, layout, options)
      if (inspectDuplex) return { duplex: mode.readInt16LE(layout.duplex) }
      dc = create('WINSPOOL', printer, null, mode)
    } finally { api.ClosePrinter(handle) }
    if (!dc) throw new Error('Cannot create printer device context')
    try {
      const width = api.GetDeviceCaps(dc, api.HORZRES), height = api.GetDeviceCaps(dc, api.VERTRES)
      const dpiX = api.GetDeviceCaps(dc, api.LOGPIXELSX), dpiY = api.GetDeviceCaps(dc, api.LOGPIXELSY)
      if (!(width > 0 && height > 0 && dpiX > 0 && dpiY > 0)) throw new Error('Invalid printer resolution')
      const checked = (result: number, operation: string) => {
        if (result <= 0) throw new Error(`${operation} failed (${api.GetLastError()})`)
      }
      let jobId = 0
      await spoolWindowsDocuments(files, options, {
        start: () => {
          jobId = api.StartDocW(dc, { cbSize: koffi.sizeof(api.GDI_DOCINFOW), lpszDocName: name,
            lpszOutput: outputFile ?? null, lpszDatatype: null, fwType: 0 })
          checked(jobId, 'StartDoc')
        },
        withChunk: async (file, consume) => {
          const chunk = { bytes: await readFile(file), document: undefined as unknown }
          chunk.document = render.loadDocument(chunk.bytes)
          try {
            await consume(render.getPageCount(chunk.document), (index) =>
              adapter.printPdfPage(dc, chunk.document, index, width, height, options.quality, dpiX, dpiY, options.grayscale))
          } finally { render.closeDocument(chunk.document) }
        },
        blank: () => { checked(api.StartPage(dc), 'StartPage'); checked(api.EndPage(dc), 'EndPage') },
        end: () => checked(api.EndDoc(dc), 'EndDoc'),
        abort: () => { api.AbortDoc(dc) }
      })
      await checkWindowsJob(spooler, koffi, adapter.devModeConfigService.openPrinter(printer), api.ClosePrinter, jobId)
      return { jobId }
    } finally { api.DeleteDC(dc) }
  } finally { render.cleanup() }
}

async function checkWindowsJob(spooler: ReturnType<typeof import('koffi').load>, koffi: typeof import('koffi'),
  handle: unknown, close: (handle: unknown) => void, id: number) {
  if (!handle) return
  const getJob = spooler.func('GetJobW', 'int32', ['void*', 'uint32', 'uint32', 'void*', 'uint32', 'void*'])
  const size = Buffer.alloc(4)
  const statusOffset = 7 * koffi.sizeof('void*')
  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      size.fill(0)
      getJob(handle, id, 1, null, 0, size)
      const needed = size.readUInt32LE(0)
      if (needed < statusOffset + 4 || needed > 1024 * 1024) return
      const job = Buffer.alloc(needed)
      if (!getJob(handle, id, 1, job, job.length, size)) return
      const status = job.readUInt32LE(statusOffset)
      if (windowsQueueJobFailed(status)) throw new PrintQueueError(`Windows print job ${id} reported a printer error (0x${status.toString(16)})`)
      if (status & 0x80) return
      await new Promise(wait => setTimeout(wait, 400))
    }
  } finally { close(handle) }
}

process.parentPort!.once('message', async ({ data }: { data: WindowsPrintCommand }) => {
  try {
    const result = await print(data)
    process.parentPort!.postMessage({ success: true, ...result })
  } catch (error) {
    process.parentPort!.postMessage({ error: error instanceof Error ? error.message : String(error), queueError: error instanceof PrintQueueError })
  }
})
