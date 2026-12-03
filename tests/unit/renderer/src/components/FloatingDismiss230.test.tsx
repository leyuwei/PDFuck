// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { ConfirmDialog, ErrorDialog, MergeFilesDialog, OpenPdfDialog, PageDeleteDialog, PageNumberDialog,
  PageSelectionDialog, PdfPasswordDialog, SaveAsRequiredDialog, SecureStorageNoticeDialog, TextDialog,
  UnsavedCloseDialog, UpdateDialog } from '../../../../../src/renderer/src/components/Dialogs'
import { setInterfaceLanguage } from '../../../../../src/renderer/src/lib/i18n'

vi.mock('../../../../../src/renderer/src/lib/pdfjs', () => ({ AnnotationMode: { DISABLE: 0 } }))

it('closes each newly covered dialog through its cancel action and keeps alerts explicit', async () => {
  const container = document.body.appendChild(document.createElement('div'))
  const root = createRoot(container)
  const cancel = vi.fn(), submit = vi.fn()
  const dialogs: ReactNode[] = [
    <TextDialog onCancel={cancel} onSubmit={submit} />,
    <PageNumberDialog existingCount={0} pageCount={3} onCancel={cancel} onSubmit={submit} onDelete={submit} />,
    <SaveAsRequiredDialog target="protected.pdf" onCancel={cancel} onSaveAs={submit} />,
    <PdfPasswordDialog state={{ fileName: 'protected.pdf', reason: 'required' }} onCancel={cancel} onSubmit={submit} />,
    <SecureStorageNoticeDialog onCancel={cancel} onContinue={submit} />,
    <PageDeleteDialog pageCount={3} currentPage={0} onCancel={cancel} onSubmit={submit} />,
    <PageSelectionDialog purpose="export" pageCount={3} currentPage={0} onCancel={cancel} onSubmit={submit} />,
    <OpenPdfDialog recent={[]} onCancel={cancel} onBrowse={submit} onClear={submit} onOpen={submit} />,
    <MergeFilesDialog files={[]} pageCount={3} creating={false} onCancel={cancel} onSubmit={submit} />,
    <UpdateDialog update={{ status: 'available', currentVersion: '2.3.0', latestVersion: '2.3.1' }} onLater={cancel} onDownload={submit} onSkip={submit} />,
    <ConfirmDialog message="Convert this file?" onCancel={cancel} onConfirm={submit} />,
  ]
  try {
    setInterfaceLanguage('en')
    for (const [index, element] of dialogs.entries()) {
      await act(async () => root.render(element))
      const dialog = container.querySelector('[role="dialog"]')!
      const close = dialog.firstElementChild?.querySelector<HTMLButtonElement>('.floating-close')
      expect(close?.getAttribute('aria-label')).toBe('Close')
      expect(close?.querySelector('svg')).not.toBeNull()
      expect(dialog.querySelector('.window-scroll-body .floating-close')).toBeNull()
      await act(async () => close?.click())
      expect(cancel).toHaveBeenCalledTimes(index + 1)
    }
    expect(submit).not.toHaveBeenCalled()
    for (const alert of [
      <ErrorDialog message="Failed" onClose={cancel} />,
      <UnsavedCloseDialog message="Unsaved" onDecision={submit} />,
      <ConfirmDialog message="Discard?" destructive onCancel={cancel} onConfirm={submit} />,
    ]) {
      await act(async () => root.render(alert))
      const dialog = container.querySelector('[role="alertdialog"]')!
      expect(dialog.firstElementChild?.querySelector('button')).toBeNull()
      expect(dialog.querySelectorAll('.modal-actions button').length).toBeGreaterThan(0)
    }
  } finally {
    await act(async () => root.unmount())
    container.remove()
    setInterfaceLanguage('zh')
  }
})
