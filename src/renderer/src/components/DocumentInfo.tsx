import { useEffect, useMemo, useRef, useState } from 'react'
import type { PdfProtection, PdfSecurityInfo } from '../../../shared/contracts'
import type { PDFDocumentProxy } from '../lib/pdfjs'
import type { PdfDocumentModel } from '../lib/pdf-document'
import { editableFields, pdfDate, pdfaDeclaration, type FontChanges } from '../lib/document-info'
import { ui, useInterfaceLanguage } from '../lib/i18n'
import { ReadingIcon } from './ReadingIcon'
import { ScrollWindow } from './ScrollWindow'
import './document-info.css'

interface Props {
  model?: PdfDocumentModel
  viewer?: PDFDocumentProxy
  filename: string
  pages: number
  bytes?: number
  encrypted: boolean
  security?: PdfSecurityInfo
  onClose(): void
  canProtect: boolean
  onSave(changes: Record<string,string>, fonts: FontChanges, protection?: PdfProtection): Promise<void>
}

export function DocumentInfo({ model, viewer, filename, pages, bytes, encrypted, security, canProtect, onClose, onSave }: Props) {
  const lang = useInterfaceLanguage()
  const [snapshot] = useState(() => model?.documentInfo())
  const [extra,setExtra] = useState<{info: Record<string,unknown>; xmp?: string; properties?: Record<string,unknown>}>({info:{}})
  const [draft,setDraft] = useState<Record<string,string>>({})
  const [added,setAdded] = useState<File[]>([])
  const [removed,setRemoved] = useState<string[]>([])
  const fileInput = useRef<HTMLInputElement>(null)
  const [protect,setProtect] = useState(false)
  const [password,setPassword] = useState('')
  const [confirmation,setConfirmation] = useState('')
  const [error,setError] = useState('')
  const [busy,setBusy] = useState(false)
  useEffect(() => {
    let active = true
    viewer?.getMetadata().then(({info,metadata}) => {
      if (active) setExtra({info: info as Record<string,unknown>, xmp:metadata?.getRaw(), properties:metadata && Object.fromEntries(metadata)})
    }).catch(() => undefined)
    return () => { active = false }
  },[viewer])
  const fallback: Record<string,string> = {}
  for (const [field,key] of Object.entries({Title:'dc:title',Author:'dc:creator',Subject:'dc:description',Keywords:'pdf:keywords',
    Creator:'xmp:creatortool',Producer:'pdf:producer',CreationDate:'xmp:createdate',ModDate:'xmp:modifydate'})) {
    const value = extra.properties?.[key]
    if (typeof value === 'string' || Array.isArray(value)) fallback[field] = String(value)
  }
  const values: Record<string,string> = {...fallback,...(snapshot?.values || Object.fromEntries(Object.entries(extra.info).filter(([,v]) => typeof v === 'string').map(([k,v]) => [k,String(v)])))}
  const declaration = useMemo(()=>pdfaDeclaration(extra.xmp),[extra.xmp])
  const isLocked = encrypted || !!security?.encrypted
  const copy = protect || removed.length > 0
  const bytesInPassword = new TextEncoder().encode(password).length
  const passwordInvalid = protect && (!password || bytesInPassword > (isLocked ? 4096 : 127) || (!isLocked && password !== confirmation))
  const changes = Object.fromEntries(Object.entries(draft).filter(([k,v]) => v !== (values[k] ?? '')))
  const yesNo = (value: boolean) => ui(value ? 'info.yes' : 'info.no')
  const date = (value: string) => pdfDate(value)?.toLocaleString(lang) || value
  const dateField = (key: 'CreationDate' | 'ModDate') => {
    const initial = pdfDate(values[key])
    const local = initial ? new Date(initial.getTime()-initial.getTimezoneOffset()*60000).toISOString().slice(0,19) : ''
    return <label key={key}><span>{ui(key === 'CreationDate' ? 'info.created' : 'info.modified')}</span>
      <input name={key} type="datetime-local" step="1" dir="ltr" min="0001-01-01T00:00" max="9999-12-31T23:59:59"
        disabled={busy} value={Object.hasOwn(draft,key) ? draft[key] : local} onChange={e => setDraft({...draft,[key]:e.target.value})}/>
    </label>
  }
  const signed = security?.signatures.length ? security.signatures.some(s => s.status !== 'unsigned') : Boolean(extra.info.IsSignaturesPresent)
  const size = snapshot?.bytes ?? bytes
  const facts = [
    [ui('info.file'), filename],
    [ui('info.type'), 'PDF ' + (extra.info.PDFFormatVersion || snapshot?.version || '')],
    [ui('info.size'), size && new Intl.NumberFormat(lang,{style:'unit', unit:'kilobyte', maximumFractionDigits:1}).format(size/1000)],
    [ui('info.pages'), pages],
    [ui('ui.encrypted'), yesNo(encrypted || !!security?.encrypted)],
    [ui('info.signed'), yesNo(signed)],
    [ui('info.pdfa'), declaration || (extra.xmp === undefined && !Object.keys(extra.info).length ? '—' : ui('info.no'))],
    ...(!snapshot ? [[ui('info.created'),date(values.CreationDate)],[ui('info.modified'),date(values.ModDate)]] as const : []),
    [ui('info.editor'), values.PDFuckLastEditor || values.LastModifiedBy || values.LastAuthor],
    [ui('info.count'), values.PDFuckRevisions ? 'PDFuck · ' + values.PDFuckRevisions : values.Revision || values.RevisionNumber],
  ] as const
  const field = (key: string, label: string) => <label key={key}><span dir="auto">{label}</span>
    <input dir="auto" name={key} value={Object.hasOwn(draft,key) ? draft[key] : values[key] || ''} placeholder="—"
      readOnly={!snapshot?.writable.has(key)} disabled={busy} onChange={e => setDraft({...draft,[key]:e.target.value})}/>
  </label>
  const custom = Object.keys(snapshot?.values || {}).filter(k => ![...editableFields,'ModDate','CreationDate','PDFuckRevisions','PDFuckLastEditor'].includes(k))
  const save = async () => {
    setBusy(true)
    setError('')
    try {
      for (const key of ['CreationDate','ModDate']) if (Object.hasOwn(changes,key)) {
        const entered = new Date(changes[key])
        if (!Number.isFinite(entered.getTime()) || entered.getFullYear() > 9999) throw new Error('info.invalid')
        changes[key] = entered.toISOString()
      }
      const add = await Promise.all(added.map(async file => new Uint8Array(await file.arrayBuffer())))
      await onSave(changes,{add,remove:removed},protect ? {action:isLocked ? 'remove' : 'protect',password} : undefined)
    } catch (e) {
      const message = e instanceof Error ? e.message : ''
      const key = (['info.fontInvalid','info.copyOnly','info.invalid','info.passwordInvalid','info.protectionFailed'] as const).find(key => message.endsWith(key))
      setError(ui(key || 'pdf.largeOperationFailed'))
    } finally { setBusy(false) }
  }
  return <div className="modal-backdrop" onKeyDown={e => { if (e.key === 'Escape' && !busy) onClose() }}>
    <ScrollWindow className="modal document-info" aria-labelledby="document-info-title" onDismiss={busy ? undefined : onClose} role="dialog" footer={
      <footer className="modal-actions">
        {error && <span className="info-error" role="alert">{error}</span>}
        <button disabled={busy} onClick={onClose}>{ui(snapshot ? 'ui.cancel' : 'ui.close')}</button>
        {(snapshot || protect) && <button className="primary" disabled={busy || passwordInvalid || (!copy && !added.length && !Object.keys(changes).length)} onClick={save}>{ui(copy ? 'ui.saveAsPdf' : 'ui.savePdf')}</button>}
      </footer>}>
      <header><ReadingIcon kind="info"/><h2 id="document-info-title">{ui('info.title')}</h2></header>
      <div className="info-grid info-facts">{facts.map(([label,value]) => <div key={label}><span>{label}</span><bdi>{value || '—'}</bdi></div>)}</div>
      {signed && <p>{ui('ui.signedPdfNotice')}</p>}
      {canProtect && <section className="info-protection">
        <button type="button" aria-pressed={protect} disabled={busy} onClick={() => { setProtect(!protect); setPassword(''); setConfirmation(''); setError('') }}>
          {ui(isLocked ? 'info.unprotect' : 'info.protect')}
        </button>
        {protect && <div className="info-grid">
          <label><span>{ui(isLocked ? 'info.owner' : 'ui.password')}</span><input type="password" autoComplete="off" disabled={busy} value={password} onChange={e=>setPassword(e.target.value)}/></label>
          {!isLocked && <label><span>{ui('info.repeat')}</span><input type="password" autoComplete="off" disabled={busy} value={confirmation} onChange={e=>setConfirmation(e.target.value)}/></label>}
          {password && passwordInvalid && <span>{ui('info.passwordInvalid')}</span>}
        </div>}
        {protect && <small>{ui('info.copyOnly')}</small>}
      </section>}
      {declaration && (removed.length > 0 || protect) && <p>{ui('info.pdfaWarning')}</p>}
      <h3>{ui('info.metadata')}{!snapshot && ' · ' + ui('info.readonly')}</h3>
      <div className="info-grid">{snapshot && <>{dateField('CreationDate')}{dateField('ModDate')}</>}{editableFields.map(key => field(key,ui(`info.${key}`)))}</div>
      <details open><summary>{ui('info.fonts')} {snapshot && ' · ' + snapshot.fonts.size}</summary>
        {snapshot && <>
          <input ref={fileInput} type="file" hidden multiple accept=".ttf,.otf" onChange={e => {
            const files = Array.from(e.target.files || [])
            e.target.value = ''
            if (files.some(file => !file.size || file.size > 32*1024*1024)) return setError(ui('info.fontInvalid'))
            setAdded([...added,...files])
            setError('')
          }}/>
          <button type="button" className="info-add-font" disabled={busy} onClick={() => fileInput.current?.click()}>{ui('info.addFont')}</button>
          {removed.length > 0 && <p>{ui('info.fontWarning')}</p>}
          {added.map((file,i) => <div key={i} className="info-font"><bdi>+ {file.name}</bdi><button disabled={busy} onClick={()=>setAdded(added.filter((_,n)=>n!==i))}>{ui('ui.undo')}</button></div>)}
        </>}
        {snapshot?.fonts.size ? Array.from(snapshot.fonts, ([font,embedded]) => <div key={font} className="info-font">
          <bdi className={removed.includes(font) ? 'info-removed' : ''}>{font}</bdi>
          <span>{ui(embedded ? 'info.embedded' : 'info.external')}</span>
          {snapshot.descriptors.has(font) && <button disabled={busy} onClick={() => setRemoved(removed.includes(font) ? removed.filter(f=>f!==font) : [...removed,font])}>
            {ui(removed.includes(font) ? 'ui.undo' : 'ui.remove')}
          </button>}
        </div>) : '—'}
      </details>
      <details><summary>{ui('info.other')}</summary>
        <div className="info-grid">{custom.map(key => field(key,key))}</div>
        <pre dir="ltr">{JSON.stringify({Info: snapshot?.values, PDF:extra.info, ...security}, null, 2)}</pre>
      </details>
      {extra.xmp && <details><summary>XMP</summary><pre dir="ltr">{extra.xmp}</pre></details>}
    </ScrollWindow>
  </div>
}
