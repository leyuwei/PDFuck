import { useEffect, useRef, useState } from 'react'
import type { DocumentTabsSnapshot } from '../../../shared/contracts'
import { deleteDocumentArchive, DOCUMENT_ARCHIVES_KEY, loadDocumentArchives, saveDocumentArchive, type DocumentArchive } from '../lib/document-archives'
import { t, ui } from '../lib/i18n'
import { useFloatingWindow } from '../lib/floating-window'
import './document-archives.css'

export function DocumentArchives({ snapshot, onRestore }: { snapshot: DocumentTabsSnapshot; onRestore(paths: string[]): Promise<string[]> }) {
  const [open, setOpen] = useState(false), [archives, setArchives] = useState<DocumentArchive[]>([])
  const [name, setName] = useState(''), [editing, setEditing] = useState<string>(), [deleting, setDeleting] = useState<string>()
  const [error, setError] = useState(false), [busy, setBusy] = useState(false), [result, setResult] = useState<{ total: number; failed: string[] }>()
  const root = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null), input = useRef<HTMLInputElement>(null)
  const floating = useFloatingWindow(open, false, { storageKey: 'pdfuck.document-archives-window.v1' })
  const documents = snapshot.documents.filter(item => item.hasDocument)
  const unsaved = documents.some(item => !item.filePath)
  useEffect(() => { if (open && !busy) input.current?.focus() }, [open, busy])
  useEffect(() => {
    if (!open) return
    const refresh = () => { try { setArchives(loadDocumentArchives()); setError(false) } catch { setError(true) } }
    refresh()
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const storage = (event: StorageEvent) => { if (event.key === DOCUMENT_ARCHIVES_KEY) refresh() }
    document.addEventListener('pointerdown', outside); window.addEventListener('storage', storage)
    return () => { document.removeEventListener('pointerdown', outside); window.removeEventListener('storage', storage) }
  }, [open])
  const close = () => { setOpen(false); trigger.current?.focus() }
  const restore = async (archive: DocumentArchive) => {
    setBusy(true); setResult(undefined)
    try { setResult({ total: archive.paths.length, failed: await onRestore(archive.paths) }) }
    catch { setResult({ total: archive.paths.length, failed: archive.paths }) }
    finally { setBusy(false); setOpen(true) }
  }
  return <div className="document-archives" ref={root} onKeyDown={event => { if (open && event.key === 'Escape') { event.stopPropagation(); close() } }}>
    <button type="button" ref={trigger} className="window-manager-heading" aria-label={ui('archives.title')}
      aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(value => !value)}>
      <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinejoin="round" strokeLinecap="round">
        <path d="M4.5 12 3.3 5.7a1 1 0 0 1 .8-1.2L13 2.7l1.7 8.5" fill="var(--theme-accent-soft)" />
        <path d="M7 12V4.5A1.5 1.5 0 0 1 8.5 3H16l4 4v5Z" fill="var(--archive-paper)" />
        <path d="M15.5 3.5V7H19M10 8h3" />
        <path d="M3 11h18a1 1 0 0 1 1 1.1l-1 7.4a2 2 0 0 1-2 1.7H5a2 2 0 0 1-2-1.7l-1-7.4A1 1 0 0 1 3 11Z" fill="currentColor" />
        <path d="M9 15.5h6" stroke="var(--archive-paper)" strokeWidth="2" />
      </svg>
    </button>
    {open && <div ref={floating.ref} style={floating.style && { ...floating.style, position: 'fixed', maxHeight: 'var(--floating-max-height)' }}
      className="document-archives-popover" role="dialog" aria-labelledby="document-archives-title" aria-busy={busy}>
      <header {...floating.dragHandlers}><h2 id="document-archives-title">{ui('archives.title')}</h2><button type="button" onClick={close} aria-label={ui('ui.close')}>×</button></header>
      <div className="document-archives-body">
        <p className="archive-hint">{ui('archives.hint')}</p>
        <form onSubmit={event => { event.preventDefault(); try { setArchives(saveDocumentArchive(name, documents.map(item => item.filePath!).filter(Boolean), editing)); setName(''); setEditing(undefined); setError(false); setResult(undefined) } catch { setError(true) } }}>
          <label htmlFor="archive-name">{ui('archives.name')}</label>
          <div className="archive-name-row"><input id="archive-name" ref={input} dir="auto" value={name} maxLength={80} disabled={busy} onChange={event => setName(event.target.value)} /><button type="submit" className="primary" disabled={busy || error || !name.trim() || (!editing && (unsaved || !documents.length))}>{ui(editing ? 'ui.save' : 'archives.saveCurrent')}</button></div>
          {editing && <button type="button" disabled={busy} onClick={() => { setEditing(undefined); setName('') }}>{ui('ui.cancel')}</button>}
          {unsaved && !editing && <small>{ui('archives.unsaved')}</small>}
        </form>
        {error && <p className="archive-notice" role="alert">{ui('archives.storageError')}</p>}
        {busy && <p role="status">{ui('archives.restoring')}</p>}
        {result && <div className="archive-notice" role="status"><b>{t('archives.result', { count: result.total - result.failed.length, failed: result.failed.length })}</b>{result.failed.length > 0 && <><p>{ui('archives.unavailable')}</p><ul>{result.failed.map(path => <li key={path}><bdi>{path}</bdi></li>)}</ul></>}</div>}
        <div className="archive-list">{archives.length ? archives.map(archive => <article key={archive.id}>
          <button type="button" className="archive-restore" disabled={busy} onClick={() => void restore(archive)} title={ui('archives.restore')}><bdi>{archive.name}</bdi><small>{t('archives.files', { count: archive.paths.length })}</small></button>
          {deleting !== archive.id && <div className="archive-actions"><button type="button" className="archive-action-button" disabled={busy} aria-label={ui('archives.rename')} title={ui('archives.rename')} onClick={() => { setEditing(archive.id); setName(archive.name); input.current?.focus() }}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="m4 14 1-4 7-7 3 3-7 7-4 1Zm7-10 3 3" /></svg></button><button type="button" className="archive-action-button danger" disabled={busy} aria-label={ui('archives.delete')} title={ui('archives.delete')} onClick={() => setDeleting(archive.id)}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 6h12M8 3h4l1 3H7l1-3Zm-2 3 1 11h6l1-11M9 9v5m2-5v5" /></svg></button></div>}
          {deleting === archive.id && <div className="archive-delete-confirm"><span>{ui('archives.deleteConfirm')}</span><div><button type="button" className="danger" disabled={busy} onClick={() => { try { setArchives(deleteDocumentArchive(archive.id)); setDeleting(undefined); if (editing === archive.id) { setEditing(undefined); setName('') } } catch { setError(true) } }}>{ui('archives.delete')}</button><button type="button" onClick={() => setDeleting(undefined)}>{ui('ui.cancel')}</button></div></div>}
        </article>) : <p className="archive-empty">{ui('archives.empty')}</p>}</div>
      </div>
    </div>}
  </div>
}
