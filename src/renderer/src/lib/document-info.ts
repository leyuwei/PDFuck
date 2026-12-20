import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFRef, PDFString, decodePDFRawStream, parseDate } from 'pdf-lib'

export function pdfDate(value?: string) {
  if (!value) return
  const date = parseDate(value.startsWith('D:') ? value : 'D:' + value) || new Date(value)
  return Number.isFinite(date.getTime()) ? date : undefined
}

const name = PDFName.of
function infoDict(doc: PDFDocument) {
  const value = doc.context.lookup(doc.context.trailerInfo.Info)
  return value instanceof PDFDict ? value : undefined
}
export const editableFields = ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer'] as const

export function pdfaDeclaration(xml?: string) {
  if (!xml || /<!DOCTYPE/i.test(xml)) return
  const tree = new DOMParser().parseFromString(xml,'application/xml')
  if (tree.querySelector('parsererror')) return
  const ns = 'http://www.aiim.org/pdfa/ns/id/'
  const read = (key: string) => {
    const element = tree.getElementsByTagNameNS(ns,key)[0]
    if (element) return element.textContent?.trim()
    for (const node of tree.getElementsByTagNameNS('*','Description')) {
      if (node.hasAttributeNS(ns,key)) return node.getAttributeNS(ns,key)?.trim()
    }
  }
  const part = read('part'), level = read('conformance')?.toLowerCase() || ''
  if (part && /^[1-4]$/.test(part)) return 'PDF/A-' + part + (/^[abuef]$/.test(level) ? level : '')
}

export interface FontChanges { add: Uint8Array[]; remove: string[] }
const programs = ['FontFile','FontFile2','FontFile3'].map(key => name(key))

export function documentInfo(doc: PDFDocument) {
  const info = infoDict(doc)
  const values: Record<string,string> = Object.create(null)
  const writable = new Set<string>([...editableFields,'CreationDate','ModDate'])
  for (const [key, ref] of info?.entries() || []) {
    const value = doc.context.lookup(ref)
    const label = key.decodeText()
    if (value instanceof PDFString || value instanceof PDFHexString) {
      values[label] = value.decodeText()
      if (!['CreationDate','ModDate','PDFuckLastEditor','PDFuckRevisions'].includes(label)) writable.add(label)
    } else values[label] = value instanceof PDFRawStream ? String(ref) : String(value)
  }

  const fonts = new Map<string,boolean>()
  const descriptors = new Map<string,Set<PDFDict>>()
  const inspect = (dict: PDFDict) => {
    if (dict.get(name('Type')) !== name('Font')) return
    const base = dict.lookup(name('BaseFont'))
    const subtype = dict.lookup(name('Subtype'))
    const children = dict.lookup(name('DescendantFonts'))
    const descendant = children instanceof PDFArray && children.lookup(0)
    const descriptor = (descendant instanceof PDFDict ? descendant : dict).lookup(name('FontDescriptor'))
    const embedded = subtype === name('Type3') || descriptor instanceof PDFDict && programs.some(key => descriptor.has(key))
    const label = base instanceof PDFName ? base.decodeText() : String(subtype)
    if (embedded && descriptor instanceof PDFDict && subtype !== name('Type3')) {
      if (!descriptors.has(label)) descriptors.set(label,new Set())
      descriptors.get(label)!.add(descriptor)
    }
    fonts.set(label, embedded || !!fonts.get(label))
  }
  for (const [, object] of doc.context.enumerateIndirectObjects()) if (object instanceof PDFDict) inspect(object)
  for (const page of doc.getPages()) {
    const resources = page.node.Resources()?.lookup(name('Font'))
    if (!(resources instanceof PDFDict)) continue
    for (const [, ref] of resources.entries()) {
      if (ref instanceof PDFDict) inspect(ref)
    }
  }
  return { values, writable, fonts, descriptors, version: doc.context.header.toString().match(/PDF-([\d.]+)/)?.[1] }
}

// Preserve other languages, custom namespaces and unrelated structured fields.
function syncXmp(doc: PDFDocument, changes: Record<string,string>) {
  const raw = doc.catalog.lookup(name('Metadata'))
  if (!(raw instanceof PDFRawStream) || typeof DOMParser === 'undefined') return
  let xml: string
  try { xml = new TextDecoder('utf-8', {fatal:true}).decode(decodePDFRawStream(raw).decode()) } catch { return }
  if (/<!DOCTYPE/i.test(xml)) return
  const tree = new DOMParser().parseFromString(xml, 'application/xml')
  if (tree.querySelector('parsererror')) return
  const dc = 'http://purl.org/dc/elements/1.1/', pdf = 'http://ns.adobe.com/pdf/1.3/', xmp = 'http://ns.adobe.com/xap/1.0/'
  const mapping: Record<string,[string,string]> = { Title:[dc,'title'], Author:[dc,'creator'], Subject:[dc,'description'],
    Keywords:[pdf,'Keywords'], Creator:[xmp,'CreatorTool'], Producer:[pdf,'Producer'], CreationDate:[xmp,'CreateDate'], ModDate:[xmp,'ModifyDate'] }
  let changed = false
  for (const [field, value] of Object.entries(changes)) {
    if (!Object.hasOwn(mapping,field)) continue
    const [uri, key] = mapping[field]
    for (const node of tree.getElementsByTagNameNS(uri,key)) {
      const options = Array.from(node.getElementsByTagNameNS('*','li'))
      const target = options.find(item => item.getAttribute('xml:lang') === 'x-default') || options[0] || node
      if (target.childElementCount === 0) { target.textContent = value; changed = true }
    }
    for (const node of tree.getElementsByTagNameNS('*','Description')) {
      if (node.hasAttributeNS(uri,key)) { node.setAttributeNS(uri,node.getAttributeNodeNS(uri,key)!.name,value); changed = true }
    }
  }
  if (changed) {
    const stream = doc.context.stream(Uint8Array.from(new TextEncoder().encode(new XMLSerializer().serializeToString(tree))), { Type:'Metadata', Subtype:'XML' })
    const ref = doc.catalog.get(name('Metadata'))
    if (ref instanceof PDFRef) doc.context.assign(ref,stream)
    else doc.catalog.set(name('Metadata'), doc.context.register(stream))
  }
}

async function embedFont(doc: PDFDocument, bytes: Uint8Array, existing: Map<string,boolean>) {
  const {default:kit} = await import('@pdf-lib/fontkit')
  try {
    const signature = new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getUint32(0)
    if (signature !== 0x00010000 && signature !== 0x4f54544f) throw new Error()
    const font = kit.create(bytes)
    const flags = (font as unknown as {'OS/2'?: {fsType?: {noEmbedding:boolean; bitmapOnly:boolean; viewOnly:boolean}}})['OS/2']?.fsType
    if (!font.postscriptName || flags?.noEmbedding || flags?.bitmapOnly || flags?.viewOnly || existing.get(font.postscriptName)) throw new Error()
    doc.registerFontkit(kit)
    const resource = await doc.embedFont(bytes,{subset:false,customName:font.postscriptName})
    // Add a resource without drawing new text or changing existing glyph encodings.
    const page = doc.getPage(0).node
    const resources = page.Resources()?.clone() || doc.context.obj({})
    const fonts = resources.lookupMaybe(name('Font'),PDFDict)?.clone() || doc.context.obj({})
    fonts.set(fonts.uniqueKey('PDFuckFont'),resource.ref)
    resources.set(name('Font'),fonts)
    page.set(name('Resources'),resources)
    existing.set(font.postscriptName,true)
  } catch { throw new Error('info.fontInvalid') }
}

export async function updateDocumentInfo(doc: PDFDocument, changes: Record<string,string>, fonts?: FontChanges) {
  const {writable,descriptors,fonts:existing} = documentInfo(doc)
  if (Object.keys(changes).some(key => !writable.has(key))) throw new Error('info.invalid')
  const removed = new Set<PDFRef>()
  for (const label of fonts?.remove || []) {
    const targets = descriptors.get(label)
    if (!targets) throw new Error('info.fontInvalid')
    for (const dict of targets) for (const key of programs) {
      const ref = dict.get(key)
      if (ref instanceof PDFRef) removed.add(ref)
      dict.delete(key)
    }
    existing.delete(label)
  }
  // A subset can be shared by several font descriptors.
  for (const group of descriptors.values()) for (const dict of group) for (const key of programs) {
    const ref = dict.get(key)
    if (ref instanceof PDFRef) removed.delete(ref)
  }
  for (const ref of removed) doc.context.delete(ref)
  for (const data of fonts?.add || []) await embedFont(doc,data,existing)
  if (!infoDict(doc)) doc.context.trailerInfo.Info = doc.context.register(doc.context.obj({}))
  const info = infoDict(doc)!
  for (const [field,value] of Object.entries(changes)) {
    if (field === 'CreationDate' || field === 'ModDate') {
      const date = new Date(value)
      if (!Number.isFinite(date.getTime())) throw new Error('info.invalid')
      info.set(name(field),PDFString.fromDate(date))
    } else if (value) info.set(name(field), PDFHexString.fromText(value))
    else info.delete(name(field))
  }
  syncXmp(doc, changes)
}

export function recordSave(doc: PDFDocument, editor: string, previous: number, keepModified: boolean) {
  const now = new Date()
  if (!keepModified) doc.setModificationDate(now)
  const info = infoDict(doc)!
  info.set(name('PDFuckLastEditor'), PDFHexString.fromText(editor))
  info.set(name('PDFuckRevisions'), PDFString.of(String(previous + 1)))
  if (!keepModified) syncXmp(doc, {ModDate:now.toISOString()})
}

export function revision(doc: PDFDocument) {
  const revisions = infoDict(doc)?.lookup(name('PDFuckRevisions'))
  const count = revisions instanceof PDFString ? Number(revisions.decodeText()) : 0
  return Number.isSafeInteger(count) && count >= 0 ? count : 0
}
