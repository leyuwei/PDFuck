import type { DesktopApi, PrintJobSettings, PrintPdfResult } from '../../../shared/contracts'

type PrintDesktop = Pick<DesktopApi, 'printPdf' | 'beginPrintJob' | 'appendPrintChunk' | 'submitPrintJob' | 'cancelPrintJob'>

export async function submitPreparedPrint(
  desktop: PrintDesktop,
  settings: PrintJobSettings,
  count: number,
  chunks: AsyncIterable<Uint8Array>,
  prepare: (data: Uint8Array, index: number) => Promise<Uint8Array>
): Promise<PrintPdfResult> {
  const job = count > 1 ? await desktop.beginPrintJob(settings) : undefined
  let index = 0
  try {
    for await (const chunk of chunks) {
      const data = await prepare(chunk, index++)
      if (!job) return desktop.printPdf({ ...settings, data })
      await desktop.appendPrintChunk(job, data)
    }
    if (!job || index !== count) throw new Error('ui.thePrintContentCouldNotBeLoadedPleaseTryAgain')
    return await desktop.submitPrintJob(job)
  } finally { if (job) await desktop.cancelPrintJob(job).catch(() => undefined) }
}
