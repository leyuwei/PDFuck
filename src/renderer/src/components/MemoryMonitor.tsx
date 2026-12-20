import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { MemorySnapshot } from '../../../shared/contracts'
import { t, ui, useInterfaceLanguage } from '../lib/i18n'
import { ScrollWindow } from './ScrollWindow'
import './memory-monitor.css'

const MiB = 1024 ** 2
const SAMPLE_INTERVAL = 5000
const RELEASE_INTERVAL = 120000

function highMemory({ usedBytes, totalBytes, availableBytes }: MemorySnapshot): boolean {
  return usedBytes >= Math.min(2048 * MiB, totalBytes * .2) ||
    (usedBytes >= 256 * MiB && availableBytes < totalBytes * .08)
}

export function MemoryMonitor({ savedTabs, onCloseTabs }: { savedTabs: number; onCloseTabs(): Promise<number> }) {
  const language = useInterfaceLanguage()
  const [snapshot, setSnapshot] = useState<MemorySnapshot | null>()
  const [open, setOpen] = useState(false)
  const [closingTabs, setClosingTabs] = useState(false)
  const [notice, setNotice] = useState<{ closed: number } | 'released'>()
  const trigger = useRef<HTMLButtonElement>(null)
  const backdrop = useRef<HTMLDivElement>(null)
  const lastRelease = useRef(-Infinity)
  const release = useCallback(() => {
    window.desktop.releaseInactiveMemory()
    lastRelease.current = Date.now()
  }, [])

  useEffect(() => {
    let active = true
    let sampling = false
    let highSamples = 0
    const sample = async () => {
      if (sampling || document.hidden || !window.desktop.memorySnapshot) return
      sampling = true
      try {
        const value = await window.desktop.memorySnapshot()
        if (!active) return
        if (!(value.totalBytes > 0) || !Number.isFinite(value.usedBytes) || value.usedBytes < 0) {
          highSamples = 0
          setSnapshot(null)
          return
        }
        setSnapshot(value)
        highSamples = highMemory(value) ? highSamples + 1 : 0
        if (highSamples >= 2 && Date.now() - lastRelease.current >= RELEASE_INTERVAL) {
          release()
          setNotice('released')
        }
      } catch {
        if (active) setSnapshot(null)
        highSamples = 0
      } finally { sampling = false }
    }
    void sample()
    const timer = window.setInterval(() => void sample(), SAMPLE_INTERVAL)
    const visibility = () => { highSamples = 0; void sample() }
    document.addEventListener('visibilitychange', visibility)
    return () => { active = false; window.clearInterval(timer); document.removeEventListener('visibilitychange', visibility) }
  }, [release])

  useEffect(() => {
    if (!open) return
    backdrop.current?.querySelector<HTMLButtonElement>('.floating-close')?.focus()
    return () => trigger.current?.focus({ preventScroll: true })
  }, [open])

  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 0 })
  const mb = (bytes: number) => number.format(bytes / 1_000_000)
  const share = snapshot ? Math.min(1, snapshot.usedBytes / snapshot.totalBytes) : 0
  const percentage = new Intl.NumberFormat(language, { style: 'percent', maximumFractionDigits: 1 }).format(share)
  const high = Boolean(snapshot && highMemory(snapshot))
  const usage = snapshot ? t('memory.usage', { used: mb(snapshot.usedBytes), total: mb(snapshot.totalBytes) }) :
    ui(snapshot === null ? 'memory.unavailable' : 'memory.loading')
  const title = ui('memory.title')
  const close = () => setOpen(false)
  const closeTabs = async () => {
    setClosingTabs(true)
    try {
      const closed = await onCloseTabs()
      release()
      setNotice({ closed })
    } finally { setClosingTabs(false) }
  }
  return <>
    <button ref={trigger} type="button" className="memory-trigger" aria-haspopup="dialog" aria-label={title}
      data-pressure={high ? 'high' : undefined} title={`${title} · ${usage}`} onClick={() => { setNotice(undefined); setOpen(true) }}>
      <svg viewBox="0 0 30 30" aria-hidden="true">
        <circle cx="15" cy="15" r="12" />
        <circle className="memory-ring-value" cx="15" cy="15" r="12" pathLength="100" strokeDasharray={`${share * 100} 100`} transform="rotate(-90 15 15)" />
      </svg>
      <span dir="auto">{snapshot ? `${mb(snapshot.usedBytes)} MB` : '—'}</span>
    </button>
    {open && createPortal(
      <div ref={backdrop} className="modal-backdrop" onClick={event => { if (event.target === event.currentTarget) close() }}
        onKeyDown={event => { event.stopPropagation(); if (event.key === 'Escape') { event.preventDefault(); close() } }}>
        <ScrollWindow resizable={false} className="modal memory-dialog" aria-labelledby="memory-title" onDismiss={close}
          footer={<footer className="modal-actions">
            {savedTabs > 0 && <button type="button" className="memory-close-tabs" disabled={closingTabs} onClick={() => void closeTabs()}>
              {t('memory.closeTabs', { count: number.format(savedTabs) })}
            </button>}
            <button type="button" className="primary memory-release" disabled={closingTabs} onClick={() => { release(); setNotice('released') }}>{ui('memory.release')}</button>
          </footer>}>
          <h2 id="memory-title">{title}</h2>
          <div className="memory-usage"><span>{usage}</span>{snapshot && <strong dir="auto">{percentage}</strong>}</div>
          {high && <p role="status" className="memory-warning">{ui('memory.high')}</p>}
          <p>{ui('memory.suggestion')}</p>
          {savedTabs > 0 && <p>{ui('memory.protectedTabs')}</p>}
          {notice && <p role="status">{notice === 'released' ? ui('memory.released') : t('memory.tabsClosed', { count: number.format(notice.closed) })}</p>}
        </ScrollWindow>
      </div>, trigger.current?.closest('.app-shell') ?? document.body)}
  </>
}
