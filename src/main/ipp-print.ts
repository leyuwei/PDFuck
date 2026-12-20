import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import type { PrintPdfOptions, PrintPaperPreset } from '../shared/contracts'

import { hasPrintFailureReason, PrintQueueError } from './print-queue-status'

const ippFormat = 'image/urf'
const media: Record<PrintPaperPreset, string> = {
  A3: 'iso_a3_297x420mm', A4: 'iso_a4_210x297mm', A5: 'iso_a5_148x210mm',
  Letter: 'na_letter_8.5x11in', Legal: 'na_legal_8.5x14in', Tabloid: 'na_tabloid_11x17in'
}
const sides = { simplex: 'one-sided', longEdge: 'two-sided-long-edge', shortEdge: 'two-sided-short-edge' }
type Attribute = [tag: number, name: string, value: string | number | boolean]
type Attributes = Map<string, Array<string | number | boolean>>
export interface IppRasterPrinter { url: string; dpi: number; color: boolean; grayscale?: boolean; duplexMode: number; quality: number; deviceError?: string }

function attribute([tag, name, value]: Attribute): Buffer {
  const key = Buffer.from(name)
  const bytes = typeof value === 'string' ? Buffer.from(value) : Buffer.alloc(typeof value === 'boolean' ? 1 : 4)
  if (typeof value === 'number') bytes.writeInt32BE(value)
  if (typeof value === 'boolean') bytes[0] = Number(value)
  const buffer = Buffer.alloc(5 + key.length + bytes.length)
  buffer[0] = tag
  buffer.writeUInt16BE(key.length, 1)
  key.copy(buffer, 3)
  buffer.writeUInt16BE(bytes.length, key.length + 3)
  bytes.copy(buffer, key.length + 5)
  return buffer
}

function decode(bytes: Buffer): { status: number; attributes: Attributes } {
  if (bytes.length < 9 || bytes.readInt32BE(4) !== 1) throw new Error('Invalid IPP response')
  const attributes: Attributes = new Map()
  let name = '', offset = 8
  while (offset < bytes.length) {
    const tag = bytes[offset++]
    if (tag === 3) return { status: bytes.readUInt16BE(2), attributes }
    if (tag < 0x10) { name = ''; continue }
    const n = bytes.readUInt16BE(offset)
    offset += 2
    if (n) name = bytes.toString('utf8', offset, offset + n)
    offset += n
    const length = bytes.readUInt16BE(offset)
    offset += 2
    if (offset + length > bytes.length) break
    const value = bytes.subarray(offset, offset += length)
    if (!name || tag < 0x20) continue
    const values = attributes.get(name) ?? []
    values.push(tag === 0x21 || tag === 0x23 ? value.readInt32BE(0)
      : tag === 0x22 ? !!value[0] : value.toString('utf8'))
    attributes.set(name, values)
  }
  throw new Error('Truncated IPP response')
}

async function ipp(url: string, operation: number, args: Attribute[], job: Attribute[] = [],
  data?: { length: number; stream: Readable }) {
  const header = Buffer.alloc(9)
  header[0] = 2
  header.writeUInt16BE(operation, 2)
  header.writeUInt32BE(1, 4)
  header[8] = 1
  const request = Buffer.concat([header, attribute([0x47, 'attributes-charset', 'utf-8']),
    attribute([0x48, 'attributes-natural-language', 'en']),
    attribute([0x45, 'printer-uri', url.replace(/^http(s?):/, 'ipp$1:')]),
    ...args.map(attribute), ...(job.length ? [Buffer.of(2), ...job.map(attribute)] : []), Buffer.of(3)])
  async function* payload() {
    yield request
    if (data) yield* data.stream
  }
  const response = await fetch(url, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(data ? 600_000 : 5000),
    headers: { 'content-type': 'application/ipp', 'content-length': String(request.length + (data?.length ?? 0)) },
    body: data ? Readable.from(payload()) : request, ...(data ? { duplex: 'half' } : {})
  } as RequestInit)
  if (!response.ok || !response.headers.get('content-type')?.startsWith('application/ipp') || !response.body) {
    await response.body?.cancel()
    throw new Error(`Printer returned HTTP ${response.status}`)
  }
  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      if ((length += value.length) > 256 * 1024) throw new Error('Invalid IPP response size')
      chunks.push(value)
    }
  } finally { await reader.cancel().catch(() => undefined) }
  return decode(Buffer.concat(chunks, length))
}

function requested(names: string[]): Attribute[] {
  return names.map((name, index) => [0x44, index ? '' : 'requested-attributes', name])
}

export async function getIppRasterPrinter(url: string, uuid: string, options: PrintPdfOptions): Promise<IppRasterPrinter | null> {
  const response = await ipp(url, 0x0b, requested(['printer-uuid', 'document-format-supported', 'urf-supported',
    'sides-supported', 'printer-is-accepting-jobs', 'printer-state-reasons', 'media-supported'])).catch(() => null)
  if (!response || response.status > 2 ||
    response.attributes.get('printer-uuid')?.[0]?.toString().toLowerCase() !== 'urn:uuid:' + uuid.toLowerCase()) return null
  const caps = response.attributes
  const formats = caps.get('document-format-supported')?.map(value => value.toString().toLowerCase()) ?? []
  if (!formats.includes('application/pclm') || !formats.includes(ippFormat)) return null
  const urf = caps.get('urf-supported')?.map(String) ?? []
  const graySupported = urf.some(value => /^W8(?:-16)?$/.test(value))
  const color = urf.includes('SRGB24') && !(options.grayscale && graySupported)
  const dpis = urf.filter(value => /^RS\d+(?:-\d+)*$/.test(value))
    .flatMap(value => value.slice(2).split('-').map(Number)).filter(dpi => dpi > 0 && dpi <= 600)
  const dpi = dpis.sort((a, b) => Math.abs(a - options.quality) - Math.abs(b - options.quality) || a - b)[0]
  const duplexMode = Number(urf.find(value => /^DM[1-4]$/.test(value))?.slice(2) ?? 0)
  if ((!color && !graySupported) || !dpi) throw new Error('The printer does not advertise a compatible URF raster mode')
  if (options.duplex !== 'simplex' && (!duplexMode || !caps.get('sides-supported')?.includes(sides[options.duplex]))) {
    throw new Error('The printer does not accept the requested duplex binding')
  }
  if (caps.get('printer-is-accepting-jobs')?.[0] === false) throw new Error('The selected printer is not accepting jobs')
  if (options.pageSize === 'custom') throw new Error('Custom media requires a system printer driver')
  if (caps.has('media-supported') && !caps.get('media-supported')!.includes(media[options.pageSize])) {
    throw new Error('The selected printer does not accept this paper size')
  }
  const supportedQuality = urf.filter(value => /^PQ[3-5](?:-[3-5])*$/.test(value)).flatMap(value => value.slice(2).split('-').map(Number))
  const quality = options.quality === 150 ? 3 : options.quality === 600 ? 5 : 4
  const deviceError = caps.get('printer-state-reasons')?.map(String).find(reason => /^(?:media-jam|cover-open|door-open)-error$/.test(reason))
  return { url, dpi, color, grayscale: options.grayscale, duplexMode, deviceError, quality: supportedQuality.includes(quality) ? quality : supportedQuality[0] ?? 0 }
}

function ticket(name: string, options: PrintPdfOptions): { args: Attribute[]; job: Attribute[] } {
  if (options.pageSize === 'custom') throw new Error('Custom media requires a system printer driver')
  return {
    args: [[0x42, 'job-name', name], [0x49, 'document-format', ippFormat], [0x22, 'ipp-attribute-fidelity', true]],
    job: [[0x44, 'sides', sides[options.duplex]], [0x44, 'media', media[options.pageSize]], [0x21, 'copies', 1]]
  }
}

export async function validateIppRasterJob(printer: IppRasterPrinter, name: string, options: PrintPdfOptions) {
  const { args, job } = ticket(name, options)
  const result = await ipp(printer.url, 0x04, args, job)
  if (result.status !== 0) throw new Error(`Printer rejected the URF job settings (IPP 0x${result.status.toString(16)})`)
}

export async function submitIppRasterJob(printer: IppRasterPrinter, name: string, options: PrintPdfOptions,
  raster: string, header: Buffer, blank: Buffer | undefined) {
  const size = (await stat(raster)).size
  async function* pages() {
    yield header
    for (let copy = 0; copy < options.copies; copy++) {
      if (copy && blank) yield blank
      yield* createReadStream(raster)
    }
  }
  const { args, job } = ticket(name, options)
  const result = await ipp(printer.url, 0x02, args, job, {
    length: header.length + size * options.copies + (blank?.length ?? 0) * (options.copies - 1),
    stream: Readable.from(pages())
  })
  const jobId = result.attributes.get('job-id')?.[0]
  if (result.status >= 0x100 || typeof jobId !== 'number' || jobId <= 0) {
    throw new Error(`The printer did not confirm the URF job (IPP 0x${result.status.toString(16)})`)
  }
  let attributes = result.attributes
  for (let attempt = 0; attempt < 5; attempt++) {
    const state = attributes.get('job-state')?.[0]
    const reasons = attributes.get('job-state-reasons')?.map(String) ?? []
    if (state === 7 || state === 8 || hasPrintFailureReason(reasons)) {
      throw new PrintQueueError(`Printer reported an error on IPP job ${jobId} (${reasons.join(", ")})`)
    }
    if (state === 9 || attempt === 4) break
    await new Promise(wait => setTimeout(wait, 350))
    const check = await ipp(printer.url, 0x09, [[0x21, 'job-id', jobId], ...requested(['job-state', 'job-state-reasons'])]).catch(() => null)
    if (!check || check.status > 2) break
    attributes = check.attributes
  }
  return jobId
}
