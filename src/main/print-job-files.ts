import { randomUUID } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { LARGE_PDF_THRESHOLD, type PrintJobSettings } from '../shared/contracts'

interface PrintJob {
  owner: number
  folder: string
  settings: PrintJobSettings
  files: string[]
  pending?: Promise<void>
}

/** Preparation can fail or be canceled before anything reaches the spooler. */
export class PrintJobFiles {
  private readonly jobs = new Map<string, PrintJob>()

  begin(owner: number, temp: string, settings: PrintJobSettings): string {
    if ([...this.jobs.values()].some(job => job.owner === owner)) throw new Error('ui.aPrintJobIsAlreadyBeingDispatchedPleaseWait')
    const id = randomUUID()
    this.jobs.set(id, { owner, folder: mkdtempSync(join(temp, 'PDFuck-print-')), settings, files: [] })
    return id
  }

  async append(owner: number, id: string, data: Uint8Array): Promise<void> {
    const job = this.jobs.get(id)
    if (!job || job.owner !== owner || job.pending || !(data instanceof Uint8Array) || !data.length ||
        data.length > LARGE_PDF_THRESHOLD) throw new Error('ui.thePrintContentCouldNotBeLoadedPleaseTryAgain')
    const file = join(job.folder, `chunk-${job.files.length}.pdf`)
    job.pending = writeFile(file, data, { mode: 0o600 })
    try {
      await job.pending
      job.files.push(file)
    } finally { job.pending = undefined }
  }

  async submit<T>(owner: number, id: string, dispatch: (job: PrintJob) => Promise<T>): Promise<T> {
    const job = this.jobs.get(id)
    if (!job || job.owner !== owner || job.pending || !job.files.length) throw new Error('ui.thePrintContentCouldNotBeLoadedPleaseTryAgain')
    this.jobs.delete(id)
    try { return await dispatch(job) }
    finally { await this.remove(job) }
  }

  async cancel(owner: number, id: string): Promise<void> {
    const job = this.jobs.get(id)
    if (!job || job.owner !== owner) return
    this.jobs.delete(id)
    await job.pending?.catch(() => undefined)
    await this.remove(job)
  }

  async closeOwner(owner: number): Promise<void> {
    await Promise.all([...this.jobs.keys()].map(id => this.cancel(owner, id)))
  }

  private async remove(job: PrintJob): Promise<void> {
    await rm(job.folder, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined)
  }
}
