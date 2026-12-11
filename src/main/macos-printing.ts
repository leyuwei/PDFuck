import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { open, readFile, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { PDFDocument, PageSizes } from 'pdf-lib'
import type { PrintPdfOptions } from '../shared/contracts'
import { combinePrintChunks, largePdfPageCount } from './large-pdf-operations'
import { validUrfHeader } from './urf-print'
import { hasPrintFailureReason, PrintQueueError } from './print-queue-status'
import { buildMacosCupsPrintArguments, cupsDuplexOptionFromCapabilities, type CupsDuplexOption } from './print-settings'

export function cupsSupportsUrf(ppd: string): boolean {
  return /^\*cupsFilter2?:\s*"image\/urf\s/im.test(ppd)
}

export class PrintCopyPreparationError extends Error {}

export async function printMacosDocument(qpdf: string, folder: string, files: string[], printer: string, title: string, options: PrintPdfOptions): Promise<void> {
  const oneCopy = files.length === 1 ? files[0] : join(folder, 'document.pdf')
  if (files.length > 1) await combinePrintChunks(qpdf, files, oneCopy)
  let printable = oneCopy
  let expectedSides: number | undefined
  if (options.copies > 1) {
    try {
      const sides = await largePdfPageCount(qpdf, oneCopy)
      let blankBack: string | undefined
      if (options.duplex !== 'simplex' && sides % 2 === 1) {
        const custom = options.customPaper
        const [width, height] = options.pageSize === 'custom' && custom
          ? [Math.min(custom.width, custom.height) * 72 / 25.4, Math.max(custom.width, custom.height) * 72 / 25.4]
          : PageSizes[options.pageSize === 'custom' ? 'A4' : options.pageSize]
        const blank = await PDFDocument.create()
        blank.addPage(options.orientation === 'landscape' ? [height, width] : [width, height])
        blankBack = join(folder, 'copy-back.pdf')
        await writeFile(blankBack, await blank.save(), { mode: 0o600 })
      }
      const copies: string[] = []
      for (let copy = 0; copy < options.copies; copy++) {
        copies.push(oneCopy)
        if (blankBack && copy + 1 < options.copies) copies.push(blankBack)
      }
      printable = join(folder, 'copies.pdf')
      await combinePrintChunks(qpdf, copies, printable)
      expectedSides = sides * options.copies + (blankBack ? options.copies - 1 : 0)
    } catch (error) {
      throw new PrintCopyPreparationError('Could not assemble the requested copies.', { cause: error })
    }
  }
  // Some CUPS raster backends submit the payload once regardless of the job's copies option.
  await printWithMacosCups(printable, join(folder, 'document.urf'), printer, title, { ...options, copies: 1 }, expectedSides)
}

/** AirPrint's zero-cost PDF pass-through reaches firmware; URF is rasterized by macOS instead. */
export async function prepareMacosPrinterData(pdfPath: string, rasterPath: string, printer: string, options: PrintPdfOptions, duplex: CupsDuplexOption | null, expectedSides?: number): Promise<string> {
  const ppdPath=join('/etc/cups/ppd',basename(printer)+'.ppd')
  const ppd=await readFile(ppdPath,'utf8').catch(()=> '')
  if(!cupsSupportsUrf(ppd))return pdfPath
  const job=buildMacosCupsPrintArguments(options,printer,pdfPath,duplex)
  const flags:string[]=[]
  for(let i=0;i<job.length;i++) if(job[i]==='-o') {
    const option = job[++i]
    if (!/^(collate|multiple-document-handling)=/.test(option)) flags.push('-o', option)
  }
  const file = await open(rasterPath, 'w+', 0o600)
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn('/usr/sbin/cupsfilter', ['-p', ppdPath, '-i', 'application/pdf', '-m', 'image/urf',
        '-n', '1', ...flags, pdfPath],
      { stdio: ['ignore', file.fd, 'ignore'], signal: AbortSignal.timeout(600_000) })
      let failure: Error | undefined
      child.on('error', error => { failure = error })
      child.once('close', code => code === 0 ? resolve() : reject(failure ?? new Error('macOS could not prepare the AirPrint document')))
    })
    const header = Buffer.alloc(45)
    if ((await file.read(header, 0, header.length, 0)).bytesRead !== header.length || !validUrfHeader(header, options.duplex)) {
      throw new Error('macOS did not produce a valid AirPrint raster page for the requested sides.')
    }
    const sides = header.readUInt32BE(8)
    if (expectedSides && sides !== 0 && sides !== 0xffffffff && sides < expectedSides) {
      throw new PrintCopyPreparationError('AirPrint raster page count is smaller than the assembled job.')
    }
  } finally { await file.close() }
  return rasterPath
}

export async function printWithMacosCups(pdfPath: string, rasterPath: string, printer: string, title: string, options: PrintPdfOptions, expectedSides?: number): Promise<void> {
  const run = promisify(execFile)
  let duplex: CupsDuplexOption | null = null
  try {
    const { stdout } = await run('/usr/bin/lpoptions', ['-p', printer, '-l'], { timeout: 5000 })
    duplex = cupsDuplexOptionFromCapabilities(stdout)
  } catch { /* Driverless queues use IPP sides directly. */ }
  const printable = await prepareMacosPrinterData(pdfPath, rasterPath, printer, options, duplex, expectedSides)
  const args = buildMacosCupsPrintArguments(options, printer, printable, duplex, title)
  args.splice(-2, 0, '-o', 'document-format=' + (printable === rasterPath ? 'image/urf' : 'application/pdf'))
  const env = { ...process.env, LC_ALL: 'C' }
  const { stdout } = await run('/usr/bin/lp', args, { env, timeout: 600_000 })
  const job = /^request id is (\S+-\d+)/m.exec(stdout)?.[1]
  if (!job) return
  for (let attempt = 0; attempt < 4; attempt++) {
    await new Promise(wait => setTimeout(wait, 350))
    const queue = await run('/usr/bin/lpstat', ['-W', 'all', '-l', '-o', printer], { env, timeout: 5000 }).catch(() => null)
    if (!queue) return
    let current = false
    for (const line of queue.stdout.split(/\r?\n/)) {
      if (/^\S/.test(line)) current = line.split(/\s+/, 1)[0] === job
      if (!current) continue
      const reasons = /^\s+Alerts:\s*(.*)$/.exec(line)?.[1].split(/\s+/) ?? []
      if (hasPrintFailureReason(reasons)) throw new PrintQueueError('CUPS reported a job error for ' + job)
      if (reasons.includes('job-completed-successfully')) return
    }
  }
}
