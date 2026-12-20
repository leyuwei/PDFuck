import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react'

/** Keep web controls below Electron's native draggable title bar. */
export function floatingTop(): number {
  return Math.max(8, ...[...document.querySelectorAll('.titlebar, .window-manager-bar')].map((element) => element.getBoundingClientRect().bottom + 8))
}

export function clampFloatingPosition(left: number, top: number, width: number, height: number, viewportWidth: number, viewportHeight: number, minTop = 8) {
  return {
    left: Math.max(8, Math.min(left, viewportWidth - width - 8)),
    top: Math.max(minTop, Math.min(top, viewportHeight - height - 8))
  }
}

export interface FloatingSize { width: number; height: number }

export function clampFloatingSize(width: number, height: number, viewportWidth: number, viewportHeight: number, minWidth = 320, minHeight = 240): FloatingSize {
  const maxWidth = Math.max(1, viewportWidth - 16)
  const maxHeight = Math.max(1, viewportHeight - 16)
  const effectiveMinWidth = Math.min(minWidth, maxWidth)
  const effectiveMinHeight = Math.min(minHeight, maxHeight)
  return {
    width: Math.max(effectiveMinWidth, Math.min(maxWidth, Number.isFinite(width) ? width : effectiveMinWidth)),
    height: Math.max(effectiveMinHeight, Math.min(maxHeight, Number.isFinite(height) ? height : effectiveMinHeight))
  }
}

interface FloatingWindowOptions {
  storageKey?: string
  resizable?: boolean
  minWidth?: number
  minHeight?: number
}

function readFloatingSize(key: string | undefined): FloatingSize | undefined {
  if (!key || typeof localStorage === 'undefined') return undefined
  try {
    const value = JSON.parse(localStorage.getItem(key) || '')
    if (!value || !Number.isFinite(value.width) || !Number.isFinite(value.height) || value.width <= 0 || value.height <= 0) return undefined
    return { width: value.width, height: value.height }
  } catch { return undefined }
}

type FloatingPosition = { left: number; top: number; relative?: true }

function positionRoom(width: number, height: number, viewportWidth: number, viewportHeight: number, minTop: number) {
  return { x: Math.max(0, viewportWidth - width - 16), y: Math.max(0, viewportHeight - height - minTop - 8) }
}

export function relativeFloatingPosition(left: number, top: number, width: number, height: number, viewportWidth: number, viewportHeight: number, minTop: number, previous?: FloatingPosition): FloatingPosition {
  const { x, y } = positionRoom(width, height, viewportWidth, viewportHeight, minTop)
  const ratio = (value: number) => Math.max(0, Math.min(1, value))
  return { left: x ? ratio((left - 8) / x) : previous?.left ?? .5, top: y ? ratio((top - minTop) / y) : previous?.top ?? .5, relative: true }
}

export function restoreFloatingPosition(position: FloatingPosition, width: number, height: number, viewportWidth: number, viewportHeight: number, minTop: number) {
  const { x, y } = positionRoom(width, height, viewportWidth, viewportHeight, minTop)
  return position.relative
    ? clampFloatingPosition(8 + position.left * x, minTop + position.top * y, width, height, viewportWidth, viewportHeight, minTop)
    : clampFloatingPosition(position.left, position.top, width, height, viewportWidth, viewportHeight, minTop)
}

function readFloatingPosition(key: string | undefined): FloatingPosition | undefined {
  if (!key) return undefined
  try {
    const value = JSON.parse(localStorage.getItem(`${key}.position`) || '')
    return value && Number.isFinite(value.left) && Number.isFinite(value.top) ? { left: value.left, top: value.top, relative: value.relative === true ? true : undefined } : undefined
  } catch { return undefined }
}

function saveFloatingPosition(key: string | undefined, position: FloatingPosition) {
  if (key) { try { localStorage.setItem(`${key}.position`, JSON.stringify(position)) } catch { /* Storage is optional. */ } }
}

export function useFloatingWindow(active: unknown, bottomRight: boolean | 'end' = false, options: FloatingWindowOptions = {}) {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{ left: number; top: number }>()
  const [size, setSize] = useState<FloatingSize>()
  const drag = useRef<{ x: number; y: number; left: number; top: number; width: number; height: number } | undefined>(undefined)
  const moved = useRef(false)
  const positions = useRef(new Map<string, FloatingPosition>())
  const relativePosition = useRef<FloatingPosition | undefined>(undefined)
  const sizeRef = useRef<FloatingSize | undefined>(undefined)
  const { storageKey, resizable = true, minWidth = 240, minHeight = 140 } = options
  const rememberPosition = (next: { left: number; top: number }) => {
    const bounds = ref.current!.getBoundingClientRect()
    const { width, height } = drag.current ?? bounds
    const previous = relativePosition.current?.relative ? relativePosition.current : undefined
    const relative = relativeFloatingPosition(next.left, next.top, width, height, window.innerWidth, window.innerHeight, floatingTop(), previous)
    relativePosition.current = relative
    if (storageKey) positions.current.set(storageKey, relative)
    saveFloatingPosition(storageKey, relative)
  }
  useLayoutEffect(() => {
    const element = ref.current
    if (!element || !active) return
    element.dataset.floatingWindow = ''
    if (resizable) element.dataset.floatingResizable = ''
    const restoredPosition = (storageKey && positions.current.get(storageKey)) || readFloatingPosition(storageKey)
    moved.current = Boolean(restoredPosition)
    relativePosition.current = restoredPosition
    setPosition(undefined)
    const restored = resizable ? readFloatingSize(storageKey) : undefined
    sizeRef.current = restored
    setSize(restored)
    let resizing: { edge: string; pointerId: number; x: number; y: number; bounds: DOMRect } | undefined
    const sizeLimits = () => {
      const css = getComputedStyle(element)
      return {
        minW: parseFloat(css.minWidth) || minWidth,
        minH: parseFloat(css.minHeight) || minHeight,
        maxW: css.maxWidth.endsWith('px') ? parseFloat(css.maxWidth) : Infinity,
        maxH: css.maxHeight.endsWith('px') ? parseFloat(css.maxHeight) : Infinity,
      }
    }
    const fit = () => {
      if (resizing || drag.current) return
      const bounds = element.getBoundingClientRect()
      const minTop = floatingTop()
      const availableHeight = Math.max(1, window.innerHeight - minTop - 8)
      element.style.setProperty('--floating-max-height', `${availableHeight}px`)
      const requested = sizeRef.current
      // Let content size a fresh window. Only apply an explicit size from a drag or saved geometry.
      const { minW, minH, maxW, maxH } = sizeLimits()
      const fitted = requested && clampFloatingSize(requested.width, requested.height, Math.min(window.innerWidth, maxW + 16), Math.min(availableHeight, maxH) + 16, minW, minH)
      if (fitted) setSize(current => current?.width === fitted.width && current.height === fitted.height ? current : fitted)
      const width = fitted?.width ?? bounds.width
      const height = fitted?.height ?? Math.min(bounds.height, availableHeight)
      const legacy = relativePosition.current
      if (legacy && !legacy.relative) {
        const restored = restoreFloatingPosition(legacy, width, height, window.innerWidth, window.innerHeight, minTop)
        relativePosition.current = relativeFloatingPosition(restored.left, restored.top, width, height, window.innerWidth, window.innerHeight, minTop)
        if (storageKey) positions.current.set(storageKey, relativePosition.current)
        saveFloatingPosition(storageKey, relativePosition.current)
      }
      setPosition((current) => {
        const anchored = bottomRight && !moved.current
        const anchorX = bottomRight === 'end' && document.documentElement.dir === 'rtl' ? 16 : window.innerWidth - width - 16
        const saved = relativePosition.current
        const next = saved ? restoreFloatingPosition(saved, width, height, window.innerWidth, window.innerHeight, minTop)
          : clampFloatingPosition(anchored ? anchorX : current?.left ?? bounds.left, anchored ? window.innerHeight - height - 36 : current?.top ?? bounds.top, width, height, window.innerWidth, window.innerHeight, minTop)
        return current?.left === next.left && current.top === next.top ? current : next
      })
    }
    const edgeAt = (event: PointerEvent) => {
      const bounds = element.getBoundingClientRect()
      const x = event.clientX - bounds.left, y = event.clientY - bounds.top
      if (x < 0 || y < 0 || x > bounds.width || y > bounds.height) return ''
      const horizontal = x < bounds.width / 2 ? 'w' : 'e'
      const vertical = y < bounds.height / 2 ? 'n' : 's'
      const dx = Math.min(x, bounds.width - x), dy = Math.min(y, bounds.height - y)
      if (dx <= 15 && dy <= 15) return vertical + horizontal
      if (dx <= 7) return horizontal
      return dy <= 7 ? vertical : ''
    }
    const down = (event: PointerEvent) => {
      if (!resizable || resizing || event.button !== 0) return
      const edge = edgeAt(event)
      if (!edge) return
      resizing = { edge, pointerId: event.pointerId, x: event.clientX, y: event.clientY, bounds: element.getBoundingClientRect() }
      moved.current = true
      element.dataset.floatingEdge = edge
      event.preventDefault()
      event.stopPropagation()
      element.setPointerCapture(event.pointerId)
    }
    const move = (event: PointerEvent) => {
      if (!resizable) return
      if (!resizing) {
        const edge = edgeAt(event)
        if (edge) element.dataset.floatingEdge = edge
        else delete element.dataset.floatingEdge
        return
      }
      if (event.pointerId !== resizing.pointerId) return
      event.preventDefault()
      event.stopPropagation()
      const { edge, bounds } = resizing
      const dx = event.clientX - resizing.x, dy = event.clientY - resizing.y
      const north = edge.includes('n'), west = edge.includes('w')
      const { minW, minH, maxW, maxH } = sizeLimits()
      const availableW = Math.min(maxW, west ? bounds.right - 8 : window.innerWidth - 8 - bounds.left)
      const availableH = Math.min(maxH, north ? bounds.bottom - floatingTop() : window.innerHeight - 8 - bounds.top)
      const width = Math.max(1, Math.min(availableW, Math.max(minW, bounds.width + (west ? -dx : edge.includes('e') ? dx : 0))))
      const height = Math.max(1, Math.min(availableH, Math.max(minH, bounds.height + (north ? -dy : edge.includes('s') ? dy : 0))))
      const left = west ? bounds.right - width : bounds.left
      const top = north ? bounds.bottom - height : bounds.top
      sizeRef.current = { width, height }
      Object.assign(element.style, { width: `${width}px`, height: `${height}px`, left: `${left}px`, top: `${top}px`, right: 'auto', bottom: 'auto' })
      setSize(sizeRef.current)
      setPosition({ left, top })
    }
    const leave = () => { if (!resizing) delete element.dataset.floatingEdge }
    const up = (event: PointerEvent) => {
      if (event.pointerId !== resizing?.pointerId) return
      resizing = undefined
      leave()
      const { left, top } = element.getBoundingClientRect()
      rememberPosition({ left, top })
      if (storageKey && sizeRef.current) {
        try { localStorage.setItem(storageKey, JSON.stringify(sizeRef.current)) } catch { /* Storage is optional. */ }
      }
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId)
      fit()
    }
    element.addEventListener('pointerdown', down, true)
    element.addEventListener('pointermove', move, true)
    element.addEventListener('pointerup', up, true)
    element.addEventListener('pointercancel', up, true)
    element.addEventListener('lostpointercapture', up, true)
    element.addEventListener('pointerleave', leave)
    fit()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(fit)
    observer?.observe(element)
    window.addEventListener('resize', fit)
    window.addEventListener('interface-size-change', fit)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', fit)
      window.removeEventListener('interface-size-change', fit)
      element.removeEventListener('pointerdown', down, true)
      element.removeEventListener('pointermove', move, true)
      element.removeEventListener('pointerup', up, true)
      element.removeEventListener('pointercancel', up, true)
      element.removeEventListener('lostpointercapture', up, true)
      element.removeEventListener('pointerleave', leave)
      delete element.dataset.floatingWindow
      delete element.dataset.floatingResizable
      delete element.dataset.floatingEdge
    }
  }, [active, bottomRight, minHeight, minWidth, resizable, storageKey])
  const style: CSSProperties | undefined = position || size ? {
    ...(position ? { ...position, right: 'auto', bottom: 'auto' } : {}),
    ...(size ? { width: size.width, height: size.height } : {}),
  } : undefined
  const moveTo = (left: number, top: number, requestedSize?: FloatingSize) => {
    const bounds = ref.current?.getBoundingClientRect()
    if (!bounds) return
    const nextSize = requestedSize && resizable
      ? clampFloatingSize(requestedSize.width, requestedSize.height, window.innerWidth, window.innerHeight, minWidth, minHeight)
      : bounds
    if (requestedSize && resizable && (nextSize.width !== bounds.width || nextSize.height !== bounds.height)) {
      sizeRef.current = { width: nextSize.width, height: nextSize.height }
      setSize(sizeRef.current)
    }
    relativePosition.current = undefined
    const next = clampFloatingPosition(left, top, nextSize.width, nextSize.height, window.innerWidth, window.innerHeight, floatingTop())
    setPosition(current => current?.left === next.left && current.top === next.top ? current : next)
  }
  return { ref, style, moveTo, dragHandlers: {
    onPointerDown(event: React.PointerEvent) {
      if (event.button !== 0 || (event.target as HTMLElement).closest('button, input, textarea, select, a, [contenteditable="true"]')) return
      event.preventDefault()
      const bounds = ref.current!.getBoundingClientRect()
      drag.current = { x: event.clientX, y: event.clientY, left: bounds.left, top: bounds.top, width: bounds.width, height: bounds.height }
      event.currentTarget.setPointerCapture(event.pointerId)
    },
    onPointerMove(event: React.PointerEvent) {
      if (!drag.current || !ref.current) return
      moved.current = true
      const bounds = drag.current
      const next = clampFloatingPosition(drag.current.left + event.clientX - drag.current.x, drag.current.top + event.clientY - drag.current.y, bounds.width, bounds.height, window.innerWidth, window.innerHeight, floatingTop())
      setPosition(next); rememberPosition(next)
    },
    onPointerUp() { drag.current = undefined },
    onPointerCancel() { drag.current = undefined },
    onLostPointerCapture() { drag.current = undefined }
  } }
}
