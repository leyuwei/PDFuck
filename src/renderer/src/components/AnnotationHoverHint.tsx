import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import type { AnnotationRecord } from '../types'
import { AnnotationContent } from './AnnotationContent'

export function AnnotationHoverHint({ anchor, annotation, onEnter, onLeave }: {
  anchor: HTMLElement
  annotation: AnnotationRecord
  onEnter(): void
  onLeave(): void
}) {
  const hint = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = hint.current
    const page = anchor.closest('.pdf-page')
    const viewer = anchor.closest<HTMLElement>('.viewer')
    if (!element || !page || !viewer) return
    const gap = 6
    const place = () => {
      const area = viewer.getBoundingClientRect()
      const sheet = page.getBoundingClientRect()
      const mark = anchor.getBoundingClientRect()
      const left = Math.max(0, area.left + viewer.clientLeft, sheet.left) + gap
      const top = Math.max(0, area.top + viewer.clientTop, sheet.top) + gap
      const right = Math.min(window.innerWidth, area.left + viewer.clientLeft + viewer.clientWidth, sheet.right) - gap
      const bottom = Math.min(window.innerHeight, area.top + viewer.clientTop + viewer.clientHeight, sheet.bottom) - gap
      if (right - left < 36 || bottom - top < 25 || mark.right < left - gap || mark.left > right + gap ||
        mark.bottom < top - gap || mark.top > bottom + gap) {
        element.style.visibility = 'hidden'
        return
      }
      const below = bottom - mark.bottom - gap
      const above = mark.top - top - gap
      const room = Math.max(above, below)
      element.style.maxWidth = `${Math.min(340, right - left)}px`
      element.style.maxHeight = `${Math.min(240, room >= 40 ? room : bottom - top)}px`
      const width = element.offsetWidth, height = element.offsetHeight
      const x = (mark.left + mark.right - width) / 2
      const y = height <= below || below >= above ? mark.bottom + gap : mark.top - gap - height
      element.style.left = `${Math.max(left, Math.min(right - width, x))}px`
      element.style.top = `${Math.max(top, Math.min(bottom - height, y))}px`
      element.style.visibility = 'visible'
    }
    place()
    const resize = new ResizeObserver(place)
    resize.observe(viewer)
    resize.observe(page)
    resize.observe(element)
    viewer.addEventListener('scroll', place, { passive: true })
    window.addEventListener('resize', place)
    return () => {
      resize.disconnect()
      viewer.removeEventListener('scroll', place)
      window.removeEventListener('resize', place)
    }
  }, [anchor])

  return createPortal(<div ref={hint} id={`annotation-hint-${annotation.id}`} role="tooltip"
    className="annotation-hover-hint" dir="auto" onPointerEnter={onEnter} onPointerLeave={onLeave}
    onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()}
    onDoubleClick={event => event.stopPropagation()} onContextMenu={event => event.stopPropagation()}>
    <AnnotationContent text={annotation.content} marks={annotation.marks} markdown={false} />
  </div>, anchor.closest('.app-shell') ?? document.body)
}
