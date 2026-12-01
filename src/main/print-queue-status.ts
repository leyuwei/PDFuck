export class PrintQueueError extends Error {}

export function hasPrintFailureReason(reasons: string[]): boolean {
  return reasons.some(reason => /^(?:document-format-error|document-unprintable|compression-error|job-completed-with-errors|aborted-by-system|cups-filter-crashed|cups-filter-failed)$/.test(reason))
}

export function windowsQueueJobFailed(status: number): boolean {
  // JOB_STATUS_ERROR, OFFLINE, PAPEROUT, BLOCKED_DEVQ, USER_INTERVENTION.
  return (status & (0x2 | 0x20 | 0x40 | 0x200 | 0x400)) !== 0
}
