const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { _electron } = require('playwright')

const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.resolve('tests/output/release-2.4.1', executable ? 'packaged' : 'source')
async function main() {
  await fs.mkdir(output, {recursive:true})
  const profile = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'pdfuck-241-text-'))

  const file = path.join(profile,'journal.pdf')
  const original = await fs.readFile(process.argv[2])
  await fs.writeFile(file,original)
  let app
  const errors = []
  const start = async () => {
    app = await _electron.launch({executablePath:executable || require('electron'),
      args:[...(executable ? [] : [path.resolve('out/main/index.js')]),'--user-data-dir='+profile,file],
      env:{...process.env,PDFUCK_TEST_USER_DATA:profile}})
    const page = await app.firstWindow()
    page.setDefaultTimeout(12000)
    page.on('pageerror', e => errors.push(e.message))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280,850))
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    assert.equal(await page.locator('.about-trigger small').innerText(),'v2.4.1')
    return page
  }
  try {
    const page = await start()
    const nav = page.locator('.nav-rail > button'), panel = page.locator('.tool-panel')

    const notice = page.locator('.temporary-document-warning button')
    if (await notice.isVisible()) await notice.click()
    const boxes = page.locator('.page-text-region')
    const editor = page.locator('.page-text-inline-editor')
    const toolbar = page.locator('.page-text-format-toolbar')
    const header = page.locator('.page-text-region[aria-label*="Vol.47"]')
    const enable = async () => {
      await nav.nth(1).click()
      if (!await page.locator('.pdf-page.tool-edit_text').count()) await panel.locator('.tool-button:has(svg.edit_text)').click()
      await boxes.first().waitFor()
    }
    const checkLayout = async () => {
      const result = await toolbar.evaluate(el => {
        const viewer = el.closest('.viewer'), area = viewer.getBoundingClientRect(), box = el.getBoundingClientRect()
        return [box.left >= area.left, box.right <= area.left + viewer.clientWidth,
          box.top >= area.top, box.bottom <= area.top + viewer.clientHeight,
          el.scrollWidth <= el.clientWidth + 1, el.scrollHeight <= el.clientHeight + 1,
          [...el.querySelectorAll('button,input,select,label')].every(child => {
            const r = child.getBoundingClientRect()
            return r.left >= box.left && r.top >= box.top && r.right <= box.right && r.bottom <= box.bottom
          })]
      })
      assert.ok(result.every(Boolean), JSON.stringify(result))
    }
    const apply = async (button='.toolbar-apply') => {
      await toolbar.locator(button).click()
      await page.waitForFunction(() => !document.querySelector('.page-text-inline-editor') || document.querySelector('.page-text-save-status'))
      assert.equal(await editor.count(),0,'edit failed')
      await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
      await boxes.first().waitFor()
    }
    async function savedText() {
      await page.locator('.quick-save').click()
      await page.waitForFunction(()=>!document.querySelector('.window-tab.current .window-dirty-dot'))
      const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
      const task = pdfjs.getDocument({data:new Uint8Array(await fs.readFile(file)),useWasm:false})
      try {
        const content = await (await (await task.promise).getPage(1)).getTextContent()
        return content.items.map(i=>i.str).join('').replace(/\s/g,'')
      } finally { await task.destroy() }
    }
    await enable()
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(990,760))
    const overlaps = await boxes.evaluateAll(elements => {
      const rects = elements.map(el => el.getBoundingClientRect())
      return rects.some((a,i) => rects.slice(i+1).some(b => Math.min(a.right,b.right)-Math.max(a.left,b.left)>1 && Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top)>1))
    })
    assert.equal(overlaps,false)
    await header.click()
    assert.equal(await editor.inputValue(),'Vol.47 No.7')
    assert.equal(await toolbar.locator('.format-size input').inputValue(),'7.5')
    await app.evaluate(({ipcMain}) => {
      const channel = 'pdf:render-page-text', handler = ipcMain._invokeHandlers.get(channel)
      ipcMain.removeHandler(channel)
      ipcMain.handleOnce(channel, () => {
        ipcMain.handle(channel,handler)
        throw new Error('Simulated typesetting failure')
      })
    })
    await editor.fill('Vol.47')
    await toolbar.locator('.toolbar-apply').click()
    await toolbar.locator('[role=status]').waitFor()
    assert.equal(await editor.inputValue(),'Vol.47')
    await checkLayout()
    await toolbar.screenshot({path:path.join(output,'retry.png')})
    await apply()
    const saved = page.locator('.page-text-region[data-saved-block]')
    await saved.waitFor()
    const partial = await savedText()
    assert.match(partial,/Vol\.47/)
    assert.doesNotMatch(partial,/No\.7(?!\d)/)
    await saved.click()
    assert.equal(await editor.inputValue(),'Vol.47')
    await apply('.toolbar-delete')
    await header.waitFor({state:'detached'})
    const date = page.locator('.page-text-region[aria-label*="July 2026"]')
    await date.click()
    await editor.press('Control+a')
    await editor.press('Backspace')
    assert.equal(await editor.inputValue(),'')
    await apply()
    await date.waitFor({state:'detached'})
    const title = page.locator('.page-text-region[aria-label*="面向区块链"]')
    await title.click()
    await apply('.toolbar-delete')
    await title.waitFor({state:'detached'})
    const history = page.locator('.history-controls button')
    await history.first().click()
    await title.waitFor()
    await history.last().click()
    await title.waitFor({state:'detached'})
    const text = await savedText()
    assert.doesNotMatch(text,/Vol\.47|No\.7(?!\d)|July2026|面向区块链/)
    assert.match(text,/通信学报JournalonCommunications/)
    assert.match(text,/47卷第7期2026年7月/)
    const labels = new Set()
    const accents = ['#b84360','#8bb6ff','#ffffff','#000000']
    await nav.nth(0).click()
    for (const lang of ['zh','en','ja','ru','es','fr','de','pt','ko','ar']) {
      const i = labels.size
      await panel.locator('.language-picker-trigger').click()
      await panel.locator('.language-picker-options button[lang="'+lang+'"]').click()
      await panel.locator('.segmented').nth(1).locator('button').nth(i%2).click()
      if (i < accents.length) {
        await panel.locator('.theme-color-trigger').first().click()
        const hex = page.locator('.theme-color-hex input')
        await hex.fill(accents[i])
        await page.locator('.theme-color-hex button').click()
        await page.waitForFunction(color=>document.querySelector('.app-shell').style.getPropertyValue('--app-accent').toLowerCase()===color,accents[i])
      }
      await page.evaluate(size => {
        const key = 'pdfuck.interface-size.v1'
        localStorage.setItem(key, String(size))
        window.dispatchEvent(new StorageEvent('storage',{key}))
      }, [12,14,16,18][i%4])

      await enable()
      await page.locator('.page-text-region[aria-label*="Journal on"]').click()
      labels.add(await toolbar.locator('.toolbar-delete').getAttribute('aria-label'))
      await checkLayout()
      const color = await toolbar.evaluate(el=>getComputedStyle(el).color)
      assert.equal(color, i%2 ? 'rgb(230, 237, 248)' : 'rgb(24, 32, 51)')
      if (lang==='ar' || lang==='de') await toolbar.screenshot({path:path.join(output,lang+'.png')})
      await toolbar.locator('.toolbar-cancel').click()
      await nav.nth(0).click()
    }
    assert.equal(labels.size,10)
    assert.deepEqual(errors,[])
    assert.ok(original.equals(await fs.readFile(process.argv[2])))
    const report = {version:'2.4.1', layouts:labels.size, retry:true, deletion:true, reopened:true}
    await fs.writeFile(path.join(output,'ui.json'),JSON.stringify(report))
    console.log(report)
  } finally {
    if (app) {
      await app.evaluate(({BrowserWindow}) => BrowserWindow.getAllWindows().forEach(w=>w.destroy())).catch(()=>{})
      await app.close()
    }
    await fs.rm(profile,{force:true,recursive:true,maxRetries:4})
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
