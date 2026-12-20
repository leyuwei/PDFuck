import { execFileSync } from 'node:child_process'
import { expect, it } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { bundledQpdf, changePdfProtection } from '../../../src/main/large-pdf-operations'

it('round trips a protected copy with the owner password and rejects an incorrect password', async () => {
  const command = bundledQpdf('', process.cwd())
  const doc = await PDFDocument.create()
  doc.addPage().drawText('Content')
  doc.setTitle('Metadata')
  const original = await doc.save()
  const password = 'sample 密码! 29'
  const encrypted = await changePdfProtection(command,original,{action:'protect',password})
  await expect(PDFDocument.load(encrypted)).rejects.toThrow(/encrypted/)
  await expect(changePdfProtection(command,encrypted,{action:'remove',password:'incorrect'})).rejects.toThrow('info.protectionFailed')
  const plain = await changePdfProtection(command,encrypted,{action:'remove',password})
  const opened = await PDFDocument.load(plain)
  expect(opened.getTitle()).toBe('Metadata')
  expect(opened.getPageCount()).toBe(1)
  await expect(changePdfProtection(command,original,{action:'protect',password:'x'.repeat(128)})).rejects.toThrow('info.passwordInvalid')
})

it('requires the owner password even when the document opens with a reader password', async () => {
  const command = bundledQpdf('', process.cwd())
  const encrypted = execFileSync(command, ['@-'], {
    input: ['--empty', '--encrypt', '--user-password=reader', '--owner-password=owner',
      '--bits=256', '--', '-', ''].join('\n'),
    windowsHide: true,
  })
  await expect(changePdfProtection(command, encrypted, { action: 'remove', password: 'reader' }))
    .rejects.toThrow('info.protectionFailed')
  const plain = await changePdfProtection(command, encrypted, { action: 'remove', password: 'owner' })
  expect((await PDFDocument.load(plain)).isEncrypted).toBe(false)
})
