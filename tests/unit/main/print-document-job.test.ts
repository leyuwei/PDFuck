import { PDFDocument } from 'pdf-lib'
import { EventEmitter } from 'node:events'
import { writeSync } from 'node:fs'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { bundledQpdf, combinePrintChunks } from '../../../src/main/large-pdf-operations'
import { urfDocumentHeader, urfPage } from '../../../src/main/urf-print'
import { PrintCopyPreparationError, printMacosDocument, printWithMacosCups } from '../../../src/main/macos-printing'
import { PrintJobFiles } from '../../../src/main/print-job-files'
import { buildNativePrintJobOptions } from '../../../src/main/windows-printing'
import { configureDeviceMode, spoolWindowsDocuments, validateDeviceMode } from '../../../src/main/windows-print-spool'
import { submitPreparedPrint } from '../../../src/renderer/src/lib/print-job'
import { imposePrintChunks, planPrintPreparation } from '../../../src/renderer/src/lib/print-layout'
import type { PrintJobSettings, PrintPdfOptions, PrintPdfResult } from '../../../src/shared/contracts'
import { INTERFACE_LANGUAGES, translateMessage } from '../../../src/shared/i18n-catalogue'

const commands = vi.hoisted(() => ({ run: vi.fn(), filter: vi.fn(), ppd: '' }))
vi.mock('node:child_process', async importOriginal => {
  const original = await importOriginal<typeof import('node:child_process')>()
  const { promisify } = await import('node:util')
  const run = promisify(original.execFile)
  return { ...original, spawn: commands.filter, execFile: Object.assign(original.execFile.bind(null), {
    [promisify.custom]: (file: string, args: string[], options: object) =>
      file.startsWith('/usr/') && (file.endsWith('/lp') || file.endsWith('/lpoptions') || file.endsWith('/lpstat'))
        ? commands.run(file, args, options) : run(file, args, options)
  }) }
})
vi.mock('node:fs/promises', async importOriginal => {
  const fs = await importOriginal<typeof import('node:fs/promises')>()
  const read = fs.readFile
  return { ...fs, readFile: ((path: string, ...options: unknown[]) => {
    if (typeof path === 'string' && path.replaceAll('\\', '/').includes('/etc/cups/ppd/')) return Promise.resolve(commands.ppd)
    return Reflect.apply(read, null, [path, ...options])
  }) as typeof read }
})

const options: PrintPdfOptions = { pageSize: 'A4', orientation: 'auto', duplex: 'longEdge', copies: 2,
  quality: 300, multiPage: false, rows: 2, columns: 2, scale: 100, frame: false }
const settings: PrintJobSettings = { name: 'Duplex sample.pdf', printerName: 'Office & Lab', options }
const sent: PrintPdfResult = { status: 'printed' }

describe('software-collated duplex copies', () => {
  const descending = [615, 614, 613, 612, 611]
  let folder: string
  let qpdf: string

  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'PDFuck collated copies '))
    qpdf = bundledQpdf(folder, process.cwd())
    commands.run.mockReset().mockImplementation(async (file: string) => ({
      stdout: file === '/usr/bin/lpoptions' ? 'Duplex/Binding: None DuplexNoTumble DuplexTumble' : ''
    }))
    commands.filter.mockReset()
  })

  afterEach(async () => {
    commands.ppd = ''
    await rm(folder, { recursive: true, force: true, maxRetries: 3 })
  })

  async function stage(chunks: number[][]) {
    return Promise.all(chunks.map(async (widths, chunk) => {
      const file = join(folder, `chunk ${chunk}.pdf`)
      const doc = await PDFDocument.create()
      for (const width of widths) doc.addPage([width, 800]).drawText(String(width))
      await writeFile(file, await doc.save())
      return file
    }))
  }

  function queueArguments(): string[] {
    const queue = commands.run.mock.calls.filter(([file]) => file === '/usr/bin/lp')
    expect(queue).toHaveLength(1)
    const args: string[] = queue[0][1]
    expect(args[args.indexOf('-n') + 1]).toBe('1')
    return args
  }

  it.each([
    { duplex: 'longEdge', copies: 3, widths: descending, split: true, landscape: false, sides: 'two-sided-long-edge', blank: 595.28 },
    { duplex: 'shortEdge', copies: 2, widths: descending, split: false, landscape: true, sides: 'two-sided-short-edge', blank: 841.89 },
    { duplex: 'longEdge', copies: 2, widths: descending.slice(0, 4), split: true, landscape: false, sides: 'two-sided-long-edge' },
    { duplex: 'simplex', copies: 2, widths: descending, split: true, landscape: false, sides: 'one-sided' },
    { duplex: 'longEdge', copies: 1, widths: descending, split: true, landscape: false, sides: 'two-sided-long-edge' },
    { duplex: 'shortEdge', copies: 99, widths: [611], split: false, landscape: false, sides: 'two-sided-short-edge', blank: 595.28 }
  ] as const)('submits a single macOS PDF for $copies copies with $duplex', async (sample) => {
    const widths = [...sample.widths]
    const files = await stage(sample.split ? [widths.slice(0, 2), widths.slice(2)] : [widths])
    await printMacosDocument(qpdf, folder, files, settings.printerName, settings.name,
      { ...options, duplex: sample.duplex, copies: sample.copies, orientation: sample.landscape ? 'landscape' : 'auto' })
    const args = queueArguments()
    expect(args).toEqual(expect.arrayContaining(['document-format=application/pdf', 'sides=' + sample.sides]))
    const pdf = await PDFDocument.load(await readFile(args.at(-1)!))
    const blank = 'blank' in sample ? sample.blank : undefined
    const sequence = Array.from({ length: sample.copies }, (_, index) =>
      blank && index + 1 < sample.copies ? [...widths, blank] : widths).flat()
    expect(pdf.getPages().map(page => page.getWidth())).toEqual(sequence)
    if (blank) {
      const back = pdf.getPage(widths.length)
      expect(back.getHeight()).toBe(sample.landscape ? 595.28 : 841.89)
      expect(back.node.Contents()).toBeUndefined()
    }
    expect(commands.filter).not.toHaveBeenCalled()
  })

  it.each([false, true])('checks that the AirPrint raster includes every assembled side (short stream: %s)', async (shortStream) => {
    commands.ppd = '*cupsFilter2: "image/urf image/urf 10 -"'
    const widths = descending.slice(0, 3)
    const files = await stage([widths.slice(0, 2), widths.slice(2)])
    let filterInput: number[] = []
    commands.filter.mockImplementation((_command, args: string[], { stdio }) => {
      const child = new EventEmitter()
      void readFile(args.at(-1)!).then(data => PDFDocument.load(data)).then(pdf => {
        filterInput = pdf.getPages().map(page => page.getWidth())
        const output = shortStream ? filterInput.slice(0, 3) : filterInput
        const rasterPages = output.map((_, index) => urfPage({ width: 1, height: 1, stride: 4 },
          { url: '', dpi: 300, color: false, duplexMode: 1, quality: 4 }, 'longEdge', index % 2 === 1))
        writeSync(stdio[1], Buffer.concat([urfDocumentHeader(rasterPages.length), ...rasterPages]))
        child.emit('close', 0)
      }).catch(error => { child.emit('error', error); child.emit('close', 1) })
      return child
    })
    const job = printMacosDocument(qpdf, folder, files, settings.printerName, settings.name, options)
    if (shortStream) {
      await expect(job).rejects.toBeInstanceOf(PrintCopyPreparationError)
      expect(commands.run.mock.calls.map(([file]) => file)).toEqual(['/usr/bin/lpoptions'])
    } else {
      await job
      const args = queueArguments()
      expect(args).toContain('document-format=image/urf')
      expect((await readFile(args.at(-1)!)).readUInt32BE(8)).toBe(7)
    }
    expect(filterInput).toEqual([...widths, 595.28, ...widths])
    expect(commands.filter).toHaveBeenCalledExactlyOnceWith('/usr/sbin/cupsfilter',
      expect.arrayContaining(['-n', '1', 'sides=two-sided-long-edge']), expect.anything())
  })

  it('sends nothing to CUPS if copy assembly fails', async () => {
    await expect(printMacosDocument(qpdf, folder, [join(folder, 'missing.pdf')], settings.printerName,
      settings.name, options)).rejects.toBeInstanceOf(PrintCopyPreparationError)
    expect(commands.run).not.toHaveBeenCalled()
    expect(commands.filter).not.toHaveBeenCalled()
  })

  it.each(['longEdge', 'shortEdge'] as const)('keeps three %s GDI copies collated across uneven chunks', async duplex => {
    const output: string[] = []
    await spoolWindowsDocuments(['part-1', 'part-2'], buildNativePrintJobOptions({ ...options, duplex, copies: 3 }), {
      start: () => output.push('start'),
      withChunk: async (file, consume) => consume(file === 'part-1' ? 2 : 3, async index => { output.push(file + '/' + index) }),
      blank: () => output.push('blank'),
      end: () => output.push('end'),
      abort: () => output.push('abort')
    })
    const copy = ['part-1/0', 'part-1/1', 'part-2/0', 'part-2/1', 'part-2/2']
    expect(output).toEqual(['start', ...copy, 'blank', ...copy, 'blank', ...copy, 'end'])
  })

  it('localizes the total sheet count and copy preparation error in ten languages', () => {
    const layouts = INTERFACE_LANGUAGES.map(language => translateMessage(language, 'print.layoutCopies', { copies: 3, sheets: 9 }))
    for (const layout of layouts) {
      expect(layout).toContain('3')
      expect(layout).toContain('9')
      expect(layout).not.toMatch(/[{}]/)
    }
    expect(new Set(layouts).size).toBe(10)
    expect(new Set(INTERFACE_LANGUAGES.map(language => translateMessage(language, 'ui.couldNotPreparePrintCopies'))).size).toBe(10)
  })
})

describe('one print job per document', () => {
  it('prepares N-up sides once with original copy and duplex options, then submits only once', async () => {
    const document = await PDFDocument.create()
    for (let i = 0; i < 17; i++) document.addPage([595, 842]).drawText(String(i + 1))
    const pages = Array.from({ length: 17 }, (_, index) => index).reverse()
    const nUp = { ...options, multiPage: true }
    const chunks = planPrintPreparation(pages, nUp)
    expect(chunks.map(chunk => chunk.flat().length)).toEqual([16, 1])
    expect(chunks.flat(2)).toEqual(pages)

    const steps: string[] = []
    const desktop = {
      printPdf: vi.fn(), beginPrintJob: vi.fn(async () => 'job'),
      appendPrintChunk: vi.fn(async (_job: string, bytes: Uint8Array) => {
        steps.push('stage:' + (await PDFDocument.load(bytes)).getPageCount())
      }),
      submitPrintJob: vi.fn(async () => { steps.push('submit'); return sent }),
      cancelPrintJob: vi.fn(async () => { steps.push('cleanup') })
    }
    const jobSettings = { ...settings, options: nUp }
    await expect(submitPreparedPrint(desktop, jobSettings, chunks.length,
      imposePrintChunks(await document.save(), chunks, nUp), async bytes => bytes)).resolves.toBe(sent)
    expect(steps).toEqual(['stage:4', 'stage:1', 'submit', 'cleanup'])
    expect(desktop.beginPrintJob).toHaveBeenCalledExactlyOnceWith(jobSettings)
    expect(desktop.submitPrintJob).toHaveBeenCalledExactlyOnceWith('job')
    expect(desktop.printPdf).not.toHaveBeenCalled()
  })

  it('cleans up staged data if a later part cannot be prepared', async () => {
    const desktop = { printPdf: vi.fn(), beginPrintJob: vi.fn(async () => 'job'),
      appendPrintChunk: vi.fn(async () => {}), submitPrintJob: vi.fn(), cancelPrintJob: vi.fn(async () => {}) }
    async function* failAfterFirstChunk() {
      yield Uint8Array.of(1)
      throw new Error('render failed')
    }
    await expect(submitPreparedPrint(desktop, settings, 2, failAfterFirstChunk(), async bytes => bytes)).rejects.toThrow('render failed')
    expect(desktop.appendPrintChunk).toHaveBeenCalledTimes(1)
    expect(desktop.cancelPrintJob).toHaveBeenCalledExactlyOnceWith('job')
    expect(desktop.submitPrintJob).not.toHaveBeenCalled()
  })

  it('combines staged PDF chunks with QPDF in original page order and removes all job files', async () => {
    const root = await mkdtemp(join(tmpdir(), 'PDFuck stage test '))
    try {
      const jobs = new PrintJobFiles()
      const job = jobs.begin(1, root, settings)
      await expect(jobs.append(2, job, Uint8Array.of(1))).rejects.toThrow()
      for (const widths of [[595, 610], [612, 625, 630]]) {
        const pdf = await PDFDocument.create()
        for (const width of widths) pdf.addPage([width, 842])
        await jobs.append(1, job, await pdf.save())
      }
      const folder = await jobs.submit(1, job, async ({ folder, files, settings: request }) => {
        expect(request).toEqual(settings)
        const result = join(folder, 'whole document.pdf')
        await combinePrintChunks(bundledQpdf(root, process.cwd()), files, result)
        const pdf = await PDFDocument.load(await readFile(result))
        expect(pdf.getPages().map(page => page.getWidth())).toEqual([595, 610, 612, 625, 630])
        return folder
      })
      await expect(stat(folder)).rejects.toMatchObject({ code: 'ENOENT' })
    } finally { await rm(root, { recursive: true, force: true }) }
  })
})

describe('Windows GDI job', () => {
  it.each(['longEdge', 'shortEdge'] as const)('keeps every page and copy in one %s job', async duplex => {
    const steps: string[] = []
    await spoolWindowsDocuments(['first', 'last'], buildNativePrintJobOptions({ ...options, duplex }), {
      start: () => steps.push('start'),
      withChunk: async (file, consume) => consume(file === 'first' ? 4 : 1, async index => { steps.push(file + index) }),
      blank: () => steps.push('blank'),
      end: () => steps.push('end'),
      abort: () => steps.push('abort')
    })
    expect(steps).toEqual(['start', 'first0', 'first1', 'first2', 'first3', 'last0', 'blank',
      'first0', 'first1', 'first2', 'first3', 'last0', 'end'])
  })

  it('aborts the whole GDI job if a page fails', async () => {
    const end = vi.fn(), abort = vi.fn()
    const withChunk = vi.fn(async (_file, consume) => {
      await consume(1, async () => { throw new Error('EndPage failed') })
    })
    await expect(spoolWindowsDocuments(['first', 'last'], buildNativePrintJobOptions(options), {
      start: vi.fn(), withChunk, blank: vi.fn(), end, abort
    })).rejects.toThrow('EndPage failed')
    expect(withChunk).toHaveBeenCalledTimes(1)
    expect(abort).toHaveBeenCalledTimes(1)
    expect(end).not.toHaveBeenCalled()
  })

  it.each([['longEdge', 2], ['shortEdge', 3]] as const)('validates %s after the driver merges its private settings', (duplex, value) => {
    const mode = Buffer.alloc(32, 0x55)
    const layout = { fields: 0, orientation: 4, paper: 6, copies: 8, duplex: 10, collate: 12 }
    mode.writeUInt32LE(0x80000000, layout.fields)
    const job = buildNativePrintJobOptions({ ...options, duplex })
    configureDeviceMode(mode, layout, job)
    expect(mode.readInt16LE(layout.duplex)).toBe(value)
    expect(mode.readInt16LE(layout.copies)).toBe(1)
    expect(mode.subarray(14)).toEqual(Buffer.alloc(18, 0x55))
    expect(() => validateDeviceMode(mode, layout, job)).not.toThrow()
    mode.writeInt16LE(1, layout.duplex)
    expect(() => validateDeviceMode(mode, layout, job)).toThrow('did not accept the requested duplex setting')
  })
})

describe('macOS CUPS job', () => {
  it.each([['longEdge', 'two-sided-long-edge', 'DuplexNoTumble'], ['shortEdge', 'two-sided-short-edge', 'DuplexTumble']] as const)(
    'submits the complete PDF once with %s and collated copies', async (duplex, sides, vendorValue) => {
      commands.run.mockReset().mockImplementation(async file => ({
        stdout: file === '/usr/bin/lpoptions' ? 'Duplex/Binding: None DuplexNoTumble DuplexTumble'
          : file === '/usr/bin/lpstat' ? 'printer-17 owner 42\n\tAlerts: job-completed-successfully' : 'request id is printer-17'
      }))
      await printWithMacosCups('/tmp/whole document.pdf', '/tmp/document.urf', settings.printerName, settings.name, { ...options, duplex })
      const submissions = commands.run.mock.calls.filter(([file]) => file === '/usr/bin/lp')
      expect(submissions).toHaveLength(1)
      expect(submissions[0][1]).toEqual(expect.arrayContaining(['-n', '2', 'sides=' + sides, 'Duplex=' + vendorValue,
        'multiple-document-handling=separate-documents-collated-copies', settings.name]))
      expect(submissions[0][1].slice(-2)).toEqual(['--', '/tmp/whole document.pdf'])
    }
  )

  it('reports CUPS decoding failures for the submitted job without resubmitting', async () => {
    commands.run.mockReset().mockImplementation(async file => ({
      stdout: file === '/usr/bin/lpstat' ? 'printer-99 owner 42\n\tAlerts: job-completed-successfully\nprinter-17 owner 42\n\tAlerts: document-format-error'
        : file === '/usr/bin/lp' ? 'request id is printer-17' : ''
    }))
    await expect(printWithMacosCups('/tmp/whole.pdf', '/tmp/document.urf', settings.printerName, settings.name, options))
      .rejects.toThrow('CUPS reported a job error for printer-17')
    expect(commands.run.mock.calls.filter(([file]) => file === '/usr/bin/lp')).toHaveLength(1)
  })

  it('does not submit a truncated AirPrint raster or fall back to PDF', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'PDFuck invalid AirPrint '))
    commands.ppd = '*cupsFilter2: "image/urf image/urf 10 -"'
    commands.run.mockReset().mockResolvedValue({ stdout: '' })
    commands.filter.mockReset().mockImplementation((_command, _args, { stdio }) => {
      const child = new EventEmitter()
      writeSync(stdio[1], urfDocumentHeader(1))
      queueMicrotask(() => child.emit('close', 0))
      return child
    })
    try {
      await expect(printWithMacosCups(join(folder, 'whole.pdf'), join(folder, 'job.urf'), settings.printerName,
        settings.name, options)).rejects.toThrow('did not produce a valid AirPrint raster page')
      expect(commands.run.mock.calls.map(([file]) => file)).toEqual(['/usr/bin/lpoptions'])
    } finally {
      commands.ppd = ''
      await rm(folder, { recursive: true, force: true })
    }
  })

  it('submits one driverless job if lpoptions cannot list vendor capabilities', async () => {
    commands.run.mockReset().mockImplementation(async file => {
      if (file.endsWith('/lpoptions')) throw new Error('driverless')
      return { stdout: file.endsWith('/lpstat') ? 'printer-18 owner 42\n\tAlerts: job-completed-successfully' : 'request id is printer-18' }
    })
    await printWithMacosCups('/tmp/whole.pdf', '/tmp/document.urf', settings.printerName, settings.name, options)
    expect(commands.run.mock.calls.filter(([file]) => file === '/usr/bin/lp').map(([, args]) => args))
      .toEqual([expect.arrayContaining(['sides=two-sided-long-edge', '/tmp/whole.pdf'])])
  })

  it('streams a single AirPrint raster file and applies copies only to the CUPS job', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'PDFuck AirPrint test '))
    const raster = join(folder, 'job.urf')
    commands.ppd = '*cupsFilter2: "image/urf image/urf 10 -"'
    commands.run.mockReset().mockResolvedValue({ stdout: 'Duplex/Binding: None DuplexNoTumble DuplexTumble' })
    commands.filter.mockReset().mockImplementation((_command, _args, { stdio }) => {
      const child = new EventEmitter()
      writeSync(stdio[1], Buffer.concat([urfDocumentHeader(1), urfPage({ width: 1, height: 1, stride: 4 },
        { url: '', dpi: 300, color: false, duplexMode: 1, quality: 4 }, 'longEdge', false)]))
      queueMicrotask(() => child.emit('close', 0))
      return child
    })
    try {
      await printWithMacosCups(join(folder, 'whole.pdf'), raster, settings.printerName, settings.name, options)
      expect(commands.filter).toHaveBeenCalledTimes(1)
      const [command, flags] = commands.filter.mock.calls[0]
      expect(command).toBe('/usr/sbin/cupsfilter')
      expect(flags).toEqual(expect.arrayContaining(['-n', '1', 'image/urf', 'sides=two-sided-long-edge']))
      expect(flags).not.toContain('collate=true')
      expect(flags).not.toContain('Resolution=300dpi')
      const calls = commands.run.mock.calls.filter(([file]) => file === '/usr/bin/lp')
      expect(calls).toHaveLength(1)
      expect(calls[0][1]).toEqual(expect.arrayContaining(['-n', '2', 'document-format=image/urf', raster]))
    } finally {
      commands.ppd = ''
      await rm(folder, { recursive: true, force: true })
    }
  })
})
