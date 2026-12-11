import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useInterfaceLanguage } from '../lib/i18n'

function clippedLabel(button: HTMLElement): boolean {
  const labels = button.querySelectorAll<HTMLElement>('span, strong, b, small, em, code, time, kbd, p, div')
  return [button, ...labels].some(label => label.clientWidth > 0 && label.scrollWidth > label.clientWidth &&
    label.innerText?.trim() && getComputedStyle(label).textOverflow === 'ellipsis')
}

export function ButtonHints() {
  const language = useInterfaceLanguage()
  const [hint, setHint] = useState<{ text: string; x: number; y: number; dark: boolean }>()
  const tooltip = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => { if (hint && tooltip.current) { const width=tooltip.current.offsetWidth; Object.assign(tooltip.current.style,{left:`${Math.max(8,Math.min(window.innerWidth-width-8,hint.x-width/2))}px`,transform:'none',top:`${Math.max(8,Math.min(window.innerHeight-tooltip.current.offsetHeight-8,hint.y))}px`}) } }, [hint])
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>, current: HTMLElement | undefined, title: string | null = null
    const clear = () => { clearTimeout(timer); if (current && title !== null && !current.hasAttribute('title')) current.setAttribute('title', title); if(current){const ids=(current.getAttribute('aria-describedby')||'').split(/\s+/).filter(id=>id&&id!=='pdfuck-button-hint');if(ids.length)current.setAttribute('aria-describedby',ids.join(' '));else current.removeAttribute('aria-describedby')} current?.removeAttribute('data-app-hint-active'); current = undefined; title = null; setHint(undefined) }
    let tabNavigation = false
    const keydown = (event: KeyboardEvent) => {
      clear()
      tabNavigation = event.key === 'Tab'
    }
    const pointerdown = () => { tabNavigation = false; clear() }
    const show = (event: Event) => {
      if (!(event.target instanceof Element)) return
      const button = event.target.closest<HTMLElement>('button, a[title], .modal-actions > a, a[role="button"], .window-tab')
      if (!button || button === current && (event.type === 'pointermove' || button.dataset.appHintActive)) return
      clear()
      const floatingHeader = button.closest('.modal header, .window-scroll-heading, [data-floating-window] > header, .print-dialog-heading, .page-manager-heading')
      if (floatingHeader && event.type === 'pointerover') return;
      if (floatingHeader && event.type === 'focusin' && !tabNavigation) return
      if (event.type === 'focusin') tabNavigation = false
      const pointer = event instanceof PointerEvent ? event : undefined
      if (pointer?.buttons) return
      const truncated = clippedLabel(button)
      if (!truncated && button.closest('.annotation-row, .annotation-hover-hint, .annotation-source, .rich-editor-content')) return
      current = button; title = button.getAttribute('title'); if (title !== null) button.removeAttribute('title')
      const visible = button.innerText.replace(/\s+/g, ' ').trim()
      const text = (truncated && visible) || button.dataset.hint || title || button.getAttribute('aria-label') || undefined
      if (!text || !truncated && (text.replace(/\s+/g,' ').trim() === visible || (!button.dataset.hint && !title && !button.querySelector('svg') && !(visible.length<=3&&!/[\p{L}\p{N}]/u.test(visible))))) return
      button.dataset.appHintActive = 'true'
      timer = setTimeout(() => { if (!button.isConnected || (pointer ? !button.matches(':hover') : document.activeElement !== button)) { clear(); return }; const r = button.getBoundingClientRect(); button.setAttribute('aria-describedby',`${button.getAttribute('aria-describedby')||''} pdfuck-button-hint`.trim()); setHint({ text, x: Math.max(12, Math.min(window.innerWidth - 12, r.left + r.width / 2)), y: r.bottom + 42 < window.innerHeight ? r.bottom + 8 : Math.max(8, r.top - 40), dark: Boolean(button.closest('.theme-dark')) }) }, truncated ? 500 : 1500)
    }
    const leave = (event: PointerEvent | FocusEvent) => {
      if (event.target instanceof Node && current?.contains(event.target) &&
        (!(event.relatedTarget instanceof Node) || !current.contains(event.relatedTarget))) clear()
    }
    const scroll = () => { if (current && !current.matches(':hover, :focus-within')) clear() }
    document.addEventListener('pointerover', show, true); document.addEventListener('pointermove', show, true); document.addEventListener('focusin', show, true)
    document.addEventListener('pointerout', leave, true); document.addEventListener('focusout', leave, true)
    document.addEventListener('pointerdown', pointerdown, true); document.addEventListener('scroll', scroll, true); document.addEventListener('keydown', keydown, true); window.addEventListener('blur', clear)
    return () => { clear(); document.removeEventListener('pointerover', show, true); document.removeEventListener('pointermove', show, true); document.removeEventListener('focusin', show, true); document.removeEventListener('pointerout', leave, true); document.removeEventListener('focusout', leave, true); document.removeEventListener('pointerdown', pointerdown, true); document.removeEventListener('scroll', scroll, true); document.removeEventListener('keydown', keydown, true); window.removeEventListener('blur', clear) }
  }, [language])
  return hint ? createPortal(<div id="pdfuck-button-hint" ref={tooltip} className={`app-button-hint${hint.dark ? ' theme-dark' : ''}`} role="tooltip" dir="auto" style={{ left: hint.x, top: hint.y }}>{hint.text}</div>, document.body) : null
}
