import { execFile } from 'node:child_process'
import { isIP } from 'node:net'
import { promisify } from 'node:util'
import { open, readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { PrintPdfOptions } from '../shared/contracts'
import { getIppRasterPrinter, submitIppRasterJob, validateIppRasterJob, type IppRasterPrinter } from './ipp-print'
import { PrintQueueError } from './print-queue-status'
import { urfDocumentHeader, urfPage } from './urf-print'

const exec = promisify(execFile)

export async function windowsIppRasterPrinter(printer: string, options: PrintPdfOptions): Promise<IppRasterPrinter | null> {
  if (options.pageSize === 'custom') return null
  // Use Windows' own queue-to-device binding. Require the IPP UUID to match before sending any document.
  const query = `
    $q = Get-Printer | Where-Object { $_.Name -ceq $env:PDFUCK_PRINT_DEVICE } | Select-Object -First 1
    if ($q.DriverName -ne 'Microsoft IPP Class Driver' -or $q.PortName -notmatch '^WSD-[a-f0-9-]+$') { return }
    $port = Get-ItemProperty -LiteralPath ('HKLM:\\SYSTEM\\CurrentControlSet\\Control\\Print\\Monitors\\WSD Port\\Ports\\' + $q.PortName)
    $location = (Get-PnpDeviceProperty -InstanceId ('SWD\\PRINTENUM\\' + $q.PortName) -KeyName 'DEVPKEY_Device_LocationInfo' -ErrorAction SilentlyContinue).Data
    if ($location -and $port.'Printer UUID') {
      [pscustomobject]@{ location = $location; uuid = $port.'Printer UUID' } | ConvertTo-Json -Compress
    }
  `
  const { stdout } = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', query],
    { env: { ...process.env, PDFUCK_PRINT_DEVICE: printer }, timeout: 8000, windowsHide: true }).catch(() => ({ stdout: '' }))
  // Some class-driver queues put a locale or a description in LocationInfo.
  // An absent or unverified address leaves the queue on its normal Windows driver.
  let metadata: { location?: unknown; uuid?: unknown } | null
  try { metadata = JSON.parse(stdout) } catch { return null }
  const target = windowsIppEndpoint(metadata?.location, metadata?.uuid)
  return target ? getIppRasterPrinter(target.url, target.uuid, options) : null
}

export function windowsIppEndpoint(location: unknown, uuid: unknown): { url: string; uuid: string } | null {
  if (typeof location !== 'string' || typeof uuid !== 'string' || !/^[a-f0-9-]{36}$/i.test(uuid)) return null
  const url = URL.parse(location)
  if (!url) return null
  const host = url.hostname
  if (!['http:', 'https:', 'ipp:', 'ipps:'].includes(url.protocol) || url.username || url.password ||
    isIP(host) !== 4 || !/^(10\.|172\.(1[6-9]|2\d|3[01])\.|192\.168\.|169\.254\.)/.test(host)) return null
  const endpoint = url.pathname.startsWith('/ipp/') ? url.pathname : '/ipp/print'
  const secure = url.protocol === 'https:' || url.protocol === 'ipps:'
  const port = url.pathname.startsWith('/ipp/') ? url.port || '631' : '631'
  return { url: `${secure ? 'https' : 'http'}://${host}:${port}${endpoint}`, uuid }
}

interface RasterService {
  loadDocument(data: Buffer): unknown
  closeDocument(document: unknown): void
  getPageCount(document: unknown): number
  getPageDimensions(document: unknown, index: number): { width: number; height: number }
  renderPage(document: unknown, index: number, settings: { width: number; height: number; maintainAspectRatio: boolean }):
    { buffer: unknown; width: number; height: number; stride: number }
  cleanupRenderedPage(page: unknown): void
}

export async function printWindowsIppRaster(printer: IppRasterPrinter, name: string, options: PrintPdfOptions,
  files: string[], render: RasterService, copyPixels: (pointer: unknown, size: number) => Uint8Array): Promise<number> {
  if (printer.deviceError) throw new PrintQueueError('The selected printer needs attention: ' + printer.deviceError)
  await validateIppRasterJob(printer, name, options)
  const path = join(dirname(files[0]), 'document.urf-pages')
  const output = await open(path, 'wx', 0o600)
  let count = 0
  let lastPage: { width: number; height: number; stride: number; landscape: boolean } | undefined
  try {
    for (const file of files) {
      const bytes = await readFile(file)
      const document = render.loadDocument(bytes)
      try {
        const pages = render.getPageCount(document)
        for (let index = 0; index < pages; index++) {
          const size = render.getPageDimensions(document, index)
          const width = Math.round(size.width * printer.dpi / 72)
          const height = Math.round(size.height * printer.dpi / 72)
          if (width < 1 || height < 1 || width * height * 4 > 128 * 1024 * 1024) throw new Error('Invalid URF raster dimensions')
          const bitmap = render.renderPage(document, index, { width, height, maintainAspectRatio: false })
          try {
            lastPage = { width: bitmap.width, height: bitmap.height, stride: bitmap.stride, landscape: options.orientation === 'landscape' }
            const pixels = copyPixels(bitmap.buffer, bitmap.stride * bitmap.height)
            await output.writeFile(urfPage({ ...lastPage, pixels }, printer, options.duplex, count % 2 === 1))
            count++
          } finally { render.cleanupRenderedPage(bitmap) }
        }
      } finally { render.closeDocument(document) }
    }
  } finally { await output.close() }
  if (!count || !lastPage) throw new Error('No printable pages')
  const blank = options.duplex !== 'simplex' && options.copies > 1 && count % 2
    ? urfPage(lastPage, printer, options.duplex, true) : undefined
  return submitIppRasterJob(printer, name, options, path,
    urfDocumentHeader(count * options.copies + (blank ? options.copies - 1 : 0)), blank)
}
