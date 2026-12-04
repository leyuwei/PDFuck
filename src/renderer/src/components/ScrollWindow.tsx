import { floatingTop, useFloatingWindow } from '../lib/floating-window'
import { ui, useInterfaceLanguage } from '../lib/i18n'
import { Children, cloneElement, isValidElement, useEffect, useRef, type ComponentPropsWithRef, type ReactElement, type ReactNode } from 'react'

/** The heading is outside the scrollport, so scrollbars cannot cross its title. */
export function ScrollWindow({ children, footer, className = '', autoHideScrollbar = false, resizable = true, onDismiss, ref: externalRef, ...props }: ComponentPropsWithRef<'div'> & {
  autoHideScrollbar?: boolean
  footer?: ReactNode
  resizable?: boolean
  onDismiss?(): void
}) {
  useInterfaceLanguage()
  const body = useRef<HTMLDivElement>(null)
  const automaticDrag = !externalRef && (className.split(/\s+/).includes('modal') ||
    props.role === 'dialog' || props.role === 'alertdialog')
  const floating = useFloatingWindow(automaticDrag, false, {
    storageKey: `pdfuck.modal-window.${className.trim().split(/\s+/).sort().join('.')}.v1`,
    resizable,
  })
  useEffect(() => {
    const element = automaticDrag ? floating.ref.current : typeof externalRef === 'object' ? externalRef?.current : undefined
    const backdrop = element?.closest<HTMLElement>('.modal-backdrop')
    if (!backdrop) return
    const update = () => backdrop.style.setProperty('--dialog-titlebar-height', `${floatingTop()-8}px`)
    update(); window.addEventListener('resize',update)
    return () => window.removeEventListener('resize',update)
  }, [automaticDrag, externalRef])
  useEffect(() => {
    if (!autoHideScrollbar || !body.current) return
    const element = body.current
    let timer: ReturnType<typeof setTimeout>
    const hide = () => {
      if (element.matches(':active')) { timer = setTimeout(hide, 1500); return }
      delete element.dataset.scrollbarVisible
    }
    const reveal = () => {
      element.dataset.scrollbarVisible = 'true'
      clearTimeout(timer)
      timer = setTimeout(hide, 1500)
    }
    const events = ['pointermove', 'pointerdown', 'keydown', 'focusin', 'scroll', 'wheel'] as const
    events.forEach(event => element.addEventListener(event, reveal, { passive: true }))
    reveal()
    return () => {
      clearTimeout(timer)
      events.forEach(event => element.removeEventListener(event, reveal))
      delete element.dataset.scrollbarVisible
    }
  }, [autoHideScrollbar])
  const items = Children.toArray(children)
  const first = items[0]
  const heading = isValidElement(first) ? first as ReactElement<{ children?: ReactNode }> : undefined
  const headingProps = automaticDrag ? { ...floating.dragHandlers, 'data-floating-heading': true } : {}
  const close = onDismiss && <button type="button" className="floating-close" aria-label={ui('ui.close')} onClick={onDismiss}>
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7" /></svg>
  </button>
  let title = heading
  if (heading && close && /^h[1-6]$/.test(String(heading.type))) {
    title = <header {...headingProps}>{heading}{close}</header>
  } else if (heading && close) {
    title = cloneElement(heading, headingProps, heading.props.children, close)
  } else if (heading && automaticDrag) {
    title = cloneElement(heading, headingProps)
  }
  const role = props.role || (onDismiss ? 'dialog' : undefined)
  return <div {...props} role={role} aria-modal={props['aria-modal'] ?? (onDismiss && automaticDrag ? true : undefined)}
    ref={automaticDrag ? floating.ref : externalRef} data-floating-window={automaticDrag || undefined}
    style={automaticDrag ? { ...props.style, ...floating.style, position: 'fixed' } : props.style} className={`${className} scroll-window`}>
    {title}
    <div ref={body} className={`window-scroll-body${autoHideScrollbar ? ' auto-hide-scrollbar' : ''}`}>{heading ? items.slice(1) : items}</div>
    {footer}
  </div>
}
