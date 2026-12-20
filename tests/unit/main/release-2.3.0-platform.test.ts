import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { convertOfficeDocument, libreOfficeCandidates } from '../../../src/main/office-import'
import { macUpdateTarget, prepareUpdateLaunch } from '../../../src/main/update-installer'

const { execFile, spawn, openPath } = vi.hoisted(() => ({ execFile: vi.fn(), spawn: vi.fn(), openPath: vi.fn() }))
vi.mock('electron', () => ({ shell: { openPath } }))
vi.mock('node:child_process', () => ({ execFile, spawn }))
const scratch: string[] = []
async function temporary() {
  const root = await mkdtemp(join(tmpdir(), 'pdfuck-230-'))
  scratch.push(root)
  return root
}
afterEach(async () => {
  vi.resetAllMocks()
  await Promise.all(scratch.splice(0).map(root => rm(root, { recursive: true, force: true })))
})

it('checks the Mac installer before quitting and detaches with a log only for installation', async () => {
  const root = await temporary()
  const exe = "/Applications/O'Brien/PDFuck.app/Contents/MacOS/PDFuck"
  const check = () => prepareUpdateLaunch(root, '/tmp/测试.dmg', '2.3.0', exe, 'darwin', 'arm64', '安装失败')
  execFile.mockImplementationOnce((_command, _args, _options, done) => done(new Error('bad image')))
  await expect(check()).rejects.toThrow('bad image')
  expect(spawn).not.toHaveBeenCalled()
  execFile.mockImplementationOnce((_command, _args, _options, done) => done(null, '', ''))
  const launch = await check()
  const script = join(root, 'install-update.sh')
  expect(execFile).toHaveBeenLastCalledWith('/bin/bash', [script, '--check'], expect.anything(), expect.any(Function))
  const contents = await readFile(script, 'utf8')
  expect(contents).toContain('/usr/bin/file -b')
  expect(contents).toContain('/usr/bin/codesign --verify --deep --strict')
  expect(contents.indexOf('then exit 0; fi')).toBeLessThan(contents.indexOf('/usr/bin/ditto'))
  expect(contents).toContain('previous.app')
  const child = Object.assign(new EventEmitter(), { unref: vi.fn() })
  spawn.mockImplementationOnce(() => { queueMicrotask(() => child.emit('spawn')); return child })
  await launch()
  expect(spawn).toHaveBeenCalledWith('/bin/bash', [script, '--install'], expect.objectContaining({ detached: true, stdio: ['ignore', expect.any(Number), expect.any(Number)] }))
  expect(child.unref).toHaveBeenCalledOnce()
  expect(macUpdateTarget('/private/var/folders/AppTranslocation/123/d/PDFuck.app')).toBe('/Applications/PDFuck.app')
  expect(macUpdateTarget('/Volumes/PDFuck/PDFuck.app')).toBe('/Applications/PDFuck.app')
  expect(macUpdateTarget('/Users/u/Applications/PDFuck.app')).toBe('/Users/u/Applications/PDFuck.app')
})

it('opens the Windows installer through Shell and reports a declined elevation', async () => {
  const launch = await prepareUpdateLaunch('', 'C:\\Users\\Demo User\\更新.exe', '2.3.0', '', 'win32', 'x64', '')
  expect(openPath).not.toHaveBeenCalled()
  openPath.mockResolvedValueOnce('').mockResolvedValueOnce('UAC canceled')
  await expect(launch()).resolves.toBeUndefined()
  await expect(launch()).rejects.toThrow('UAC canceled')
  expect(execFile).not.toHaveBeenCalled()
})

it('imports a staged PPTX through Keynote if PowerPoint cannot export it', async () => {
  const root = await temporary()
  const source = join(root, '演示 示例.PPTX')
  await writeFile(source, 'test presentation')
  const applications = ['/Applications/Microsoft PowerPoint.app', '/Applications/Keynote.app']
  const execute = vi.fn(async (command: string, args: string[]) => {
    expect(command).toBe('/usr/bin/osascript')
    expect(args[2]).not.toBe(source)
    expect(await readFile(args[2], 'utf8')).toBe('test presentation')
    if (args[1].includes('Microsoft PowerPoint')) {
      expect(args[1]).toContain('save openedDocument in outputFile as save as PDF')
      throw new Error('Automation denied')
    }
    expect(args[1]).toContain('tell application "Keynote"')
    await writeFile(args[3], '%PDF-1.7\nfixture')
  })
  const options = { platform: 'darwin' as const, homePath: root, temporaryPath: root, resourcesPath: root,
    environment: { PATH: '' }, execute, exists: (file: string) => file === '/usr/bin/osascript' || applications.includes(file) }
  expect(libreOfficeCandidates(options)).toContain('/opt/homebrew/bin/soffice')
  expect(Buffer.from(await convertOfficeDocument(source, options)).toString()).toContain('%PDF-1.7')
  expect(execute).toHaveBeenCalledTimes(2)
  await expect(convertOfficeDocument(source, { ...options, exists: file => file === '/usr/bin/osascript' }))
    .rejects.toMatchObject({ code: 'converter-unavailable' })
  expect(await readFile(source, 'utf8')).toBe('test presentation')
})
