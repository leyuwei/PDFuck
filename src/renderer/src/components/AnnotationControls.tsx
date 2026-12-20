import { useAnnotationView } from '../lib/annotation-preferences'
import { AnnotationContent } from './AnnotationContent'
import { AnnotationRichEditor } from './AnnotationRichText'
import { AnnotationEditSplit } from './AnnotationEditSplit'
import { ANNOTATION_PALETTE, QUICK_REPLIES, quickReply } from '../lib/annotation-style'
import type { AnnotationReply } from '../types'
import { ui, useInterfaceLanguage } from '../lib/i18n'

export function AnnotationColorPicker({ color, onChange, compact = false }: { color: string; onChange(color: string): void; compact?: boolean }) {
  useInterfaceLanguage()
  const t = ui
  return <div className={`annotation-color-picker${compact ? ' compact' : ''}`}><span className="annotation-control-label">{t("ui.color")}</span><div className="annotation-swatches">
    {ANNOTATION_PALETTE.map((item) => <button type="button" key={item.color} className={color.toLowerCase() === item.color ? 'active' : ''} style={{ backgroundColor: item.color }} title={t(item.label)} aria-label={`${t("ui.annotationColor")}${t(item.label)}`} onClick={() => onChange(item.color)} />)}
    <label className="annotation-custom-color" title={t("ui.customColor")}><input type="color" aria-label={t("ui.customAnnotationColor")} value={color} onChange={(event) => onChange(event.target.value)} /><span aria-hidden="true"><svg viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 6h8M6 2v8" /></svg></span></label>
  </div></div>
}

export function AnnotationReplyPicker({ reply, onChange }: { reply?: AnnotationReply; onChange(reply?: AnnotationReply): void }) {
  const { markdown } = useAnnotationView()
  useInterfaceLanguage()
  const t = ui
  const custom = reply?.status === 'custom' ? reply : undefined
  return <div className="annotation-reply-picker">
    <div className="quick-reply-row">{QUICK_REPLIES.map((item) => <button type="button" key={item.status} className={reply?.status === item.status ? `active ${item.status}` : item.status} onClick={() => onChange(reply?.status === item.status ? undefined : quickReply(item.status))}><i /><span className="button-label">{t(item.label)}</span></button>)}{reply && <button type="button" className="clear-reply" onClick={() => onChange(undefined)}>{t("ui.clear")}</button>}</div>
    <AnnotationEditSplit enabled={markdown} preview={<AnnotationContent text={custom?.content ?? ''} marks={custom?.marks} markdown />}>
      <AnnotationRichEditor label={t("ui.customReply")} text={custom?.content ?? ''} marks={custom?.marks} onChange={(content, marks) => onChange(content ? { status: 'custom', content, marks, aiGenerated: custom?.aiGenerated } : undefined)} />
    </AnnotationEditSplit>
  </div>
}
