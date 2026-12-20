import { useFloatingWindow } from '../lib/floating-window'
import { ScrollWindow } from './ScrollWindow'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { annotationAuthorColors, MAX_ANNOTATION_AUTHOR_LENGTH, normalizeAnnotationAuthor } from '../lib/annotation-author'
import { ui, useInterfaceLanguage } from '../lib/i18n'

function AuthorGlyph({ size = 15 }: { size?: number }) {
  return <svg className="annotation-author-glyph" width={size} height={size} viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="6.5" r="3" /><path d="M4.5 16c.5-3.2 2.4-5 5.5-5s5 1.8 5.5 5" /></svg>
}

interface Props {
  author: string
  showAuthors: boolean
  showDates: boolean
  theme: 'light' | 'dark'
  accent: string
  onSave(author: string, showAuthors: boolean, showDates: boolean): void
}

export function AnnotationAuthorSettings({ author, showAuthors, showDates, theme, accent, onSave }: Props) {
  useInterfaceLanguage()
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(author)
  const [show, setShow] = useState(showAuthors)
  const [dates, setDates] = useState(showDates)
  const floating = useFloatingWindow(open, false, { storageKey: 'pdfuck.annotation-author-window.v1' })
  const anchor = trigger.current?.getBoundingClientRect()
  const initialPosition = { left: Math.max(10, Math.min(window.innerWidth - 340, (anchor?.right || window.innerWidth - 20) - 330)), top: Math.max(10, Math.min(window.innerHeight - 330, (anchor?.bottom || 70) + 8)) }
  const normalized = normalizeAnnotationAuthor(name)
  const valid = Boolean(name.trim())
  const colors = annotationAuthorColors(normalized)
  const badgeStyle = { '--author-bg': colors.background, '--author-border': colors.border, '--author-text': colors.text } as CSSProperties

  useEffect(() => {
    if (!open) return
    setName(author); setShow(showAuthors); setDates(showDates)
  }, [author, open, showAuthors, showDates])

  const save = () => {
    if (!valid) return
    onSave(normalized, show, dates)
    setOpen(false)
  }

  return <>
    <button ref={trigger} type="button" className="annotation-author-button" aria-expanded={open} aria-haspopup="dialog" title={ui("ui.setAnnotationAuthor")} onClick={() => setOpen((value) => !value)}><AuthorGlyph /><span>{ui("ui.author")}</span></button>
    {open && createPortal(<ScrollWindow ref={floating.ref} className={`annotation-author-window${theme === 'dark' ? ' theme-dark' : ''}`} style={{ ...(floating.style || initialPosition), '--app-accent': accent } as CSSProperties & { '--app-accent': string }} role="dialog" aria-modal="false" aria-label={ui("ui.annotationAuthor")} footer={
      <footer className="settings-window-actions"><button type="button" onClick={() => setOpen(false)}>{ui("ui.cancel")}</button><button type="button" className="primary" disabled={!valid} onClick={save}>{ui("ui.saveSettings")}</button></footer>
    }>
      <header className="settings-window-heading" {...floating.dragHandlers} title={ui("ui.dragAnnotationAuthorWindow")}><div><span><AuthorGlyph size={18} /></span><b>{ui("ui.annotationAuthor")}</b></div><button type="button" aria-label={ui("ui.closeAnnotationAuthorSettings")} title={ui("ui.close")} onPointerDown={(event) => event.stopPropagation()} onClick={() => setOpen(false)}>×</button></header>
      <div className="annotation-author-body">
        <label className={`annotation-author-name${valid ? '' : ' invalid'}`}><span>{ui("ui.authorName")}</span><input autoFocus value={name} maxLength={MAX_ANNOTATION_AUTHOR_LENGTH} placeholder={ui("ui.enterAnAuthorName")} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); save() } }} /><small>{ui("ui.theNameIsSavedOnThisDeviceAndWrittenInto")}</small></label>
        <button type="button" className="annotation-author-visible annotation-author-switch" role="switch" aria-checked={show} onClick={() => setShow((value) => !value)}><b>{ui("ui.showAuthorsInTheList")}</b><i className="settings-switch-track" aria-hidden="true" /></button>
        <button type="button" className="annotation-author-visible annotation-author-switch" role="switch" aria-checked={dates} onClick={() => setDates(value => !value)}><b>{ui("info.showDates")}</b><i className="settings-switch-track" aria-hidden="true" /></button>
        <div className="annotation-author-preview"><span>{ui("ui.listPreview")}</span><b className="annotation-author-badge" style={badgeStyle} title={normalized}><i /><span dir="auto">{normalized}</span></b></div>
      </div>
    </ScrollWindow>, document.body)}
  </>
}
