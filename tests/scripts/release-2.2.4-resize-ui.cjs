const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const http = require('node:http')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { _electron: electron } = require('playwright')
const { PDFDocument, PDFHexString } = require('pdf-lib')

const root = path.resolve(__dirname, '../..')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const version = require('../../package.json').version
const output = path.join(root, 'tests/output/release-2.2.4-resize', executable ? 'packaged' : 'source')

async function main() {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'pdfuck-window-fill-'))
  const server = http.createServer(async (request, response) => {
    for await (const _ of request) { /* Consume the request from the isolated test profile. */ }
    response.writeHead(200, { 'Content-Type':'text/event-stream' })
    response.end('data: {"choices":[{"delta":{"content":"Translated sample"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n')
  })
  let app
  const checks = []
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
    await fs.mkdir(output, { recursive:true })
    const doc = await PDFDocument.create()
    const pdf = doc.addPage([612, 792])
    pdf.drawText('Resize sample and translation text', { x:80, y:680, size:16 })
    pdf.node.addAnnot(doc.context.register(doc.context.obj({
      Type:'Annot', Subtype:'Text', Rect:[80,590,100,610],
      Contents:PDFHexString.fromText('Keep this draft'), NM:PDFHexString.fromText('resize-note')
    })))
    const file = path.join(profile, 'resize-test.pdf')
    await fs.writeFile(file, await doc.save())
    const launch = async () => {
      app = await electron.launch({ executablePath:executable || require('electron'),
        args:[...(executable ? [] : [path.join(root, 'out/main/index.js')]), '--user-data-dir=' + profile, file],
        env:{ ...process.env, PDFUCK_TEST_USER_DATA:profile } })
      const page = await app.firstWindow()
      page.setDefaultTimeout(7500)
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1340, 950))
      await page.locator('.pdf-page .text-map span').first().waitFor({state:'attached'})
      const guide = page.locator('.guide-card header button')
      if (await guide.waitFor({timeout:1200}).then(() => true, () => false)) await guide.click()
      const notice = page.locator('.temporary-document-warning button')
      if (await notice.isVisible()) await notice.click()
      return page
    }
    const stop = async () => {
      if (!app) return
      const child = app.process()
      if (process.platform === 'win32' && child.exitCode === null) {
        spawnSync('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide:true, stdio:'ignore' })
      } else if (child.exitCode === null) child.kill()
      await app.close().catch(() => {})
      app = undefined
    }

    const page = await launch()
    const fixtureSettings = 'http://127.0.0.1:' + server.address().port + '/v1'
    await page.evaluate(baseUrl => {
      localStorage.setItem('pdfuck.ai-settings.v1', JSON.stringify({ provider:'custom', baseUrl, apiKey:'sample', model:'sample' }))
      localStorage.setItem('pdfuck.annotation-window.v1.position', JSON.stringify({ left:240, top:135 }))
    }, fixtureSettings)
    const drag = async (x,y,dx,dy) => {
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+dx,y+dy,{steps:8})
      await page.mouse.up()
    }
    const measure = async (window, surface, footer) => window.evaluate((element, [surface, footer]) => {
      const rect = element.getBoundingClientRect()
      const target = element.querySelector(surface).getBoundingClientRect()
      const body = element.querySelector('.window-scroll-body, .pdf-search-body') || element
      const actions = footer && element.querySelector(footer).getBoundingClientRect()
      const heading = element.firstElementChild.getBoundingClientRect()
      return { height:rect.height, width:rect.width, targetHeight:target.height, targetWidth:target.width,
        gap:rect.bottom - (actions ? actions.bottom : target.bottom), headerTop:heading.top,
        scroll:Math.max(0,body.scrollHeight-body.clientHeight), viewport:innerHeight, bottom:rect.bottom }
    }, [surface, footer])
    async function resize(window, surface, footer, delta = 135, edge = 'top') {
      const initial = await window.boundingBox()
      if (edge === 'bottom') await drag(initial.x+initial.width*.65, initial.y+initial.height-3,0,delta)
      else await drag(initial.x+initial.width*.65,initial.y+3,0,-delta)
      return measure(window,surface,footer)
    }

    const annotation = page.locator('.annotation-dialog')
    await page.locator('.nav-rail > button').nth(2).click()
    await page.locator('.annotation-content-value').first().dblclick()
    await annotation.waitFor()
    const markdown = annotation.locator('.annotation-markdown-toggle input')
    await markdown.check()
    const input = '.annotation-editor-fields > .annotation-edit-split .rich-editor-content'
    const actions = '.annotation-dialog .modal-actions'
    const initial = await measure(annotation,input,actions)
    const expanded = await resize(annotation,input,actions,135,'bottom')
    assert.ok(expanded.height - initial.height >= 100, JSON.stringify({initial,expanded}))
    assert.ok(expanded.targetHeight - initial.targetHeight >= 100 && expanded.gap <= 24, JSON.stringify({initial,expanded}))
    await page.screenshot({path:path.join(output,'annotation-resize.png')})
    const preview = await measure(annotation,'.annotation-editor-fields > .annotation-edit-split .annotation-edit-preview',actions)
    assert.ok(preview.targetHeight > expanded.targetHeight && preview.targetHeight - expanded.targetHeight < 160)
    const wide = await annotation.boundingBox()
    await drag(wide.x+wide.width-3, wide.y+wide.height*.6, -105, 0)
    const narrower = await measure(annotation,input,actions)
    assert.ok(expanded.width-narrower.width >= 100 && expanded.targetWidth-narrower.targetWidth > 45)
    const plainBefore = await markdown.uncheck().then(() => measure(annotation,input,actions))
    assert.ok(plainBefore.gap <= 24 && plainBefore.targetHeight >= expanded.targetHeight)
    const smaller = await resize(annotation,input,actions,-85,'bottom')
    assert.ok(plainBefore.height - smaller.height > 60 && plainBefore.targetHeight - smaller.targetHeight > 60)
    const editor = annotation.locator(input)
    assert.equal(await editor.innerText(),'Keep this draft')
    const longText = Array.from({length:50}, (_, index) => 'Resize text line ' + index).join('\n')
    await editor.fill(longText)
    const long = await measure(annotation,input,actions)
    assert.ok(long.scroll > 200 && long.gap <= 24, JSON.stringify(long))
    assert.equal(await editor.innerText(),longText)
    await annotation.locator('.annotation-dialog-close').click()
    await page.locator('.annotation-content-value').first().dblclick()
    assert.ok(Math.abs((await annotation.boundingBox()).height - smaller.height) <= 2, 'manual size is restored')
    await markdown.check()
    const nav = page.locator('.nav-rail > button')
    await annotation.locator('.annotation-dialog-close').click()
    await nav.first().click()
    await page.locator('.tool-panel .segmented').nth(1).locator('button').nth(1).click()
    await page.locator('.tool-panel .language-picker-trigger').click()
    await page.locator('.tool-panel .language-picker-options button[lang="ar"]').click()
    await page.evaluate(() => {
      const key = 'pdfuck.interface-size.v1'
      localStorage.setItem(key, '18')
      window.dispatchEvent(new StorageEvent('storage', { key }))
    })
    await nav.nth(2).click()
    await page.locator('.annotation-content-value').first().dblclick()
    const rtl = await measure(annotation,input,actions)
    assert.equal(await page.locator('html').getAttribute('dir'),'rtl')
    assert.ok(rtl.gap <= 24 && rtl.bottom <= rtl.viewport - 7)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1100, 680))
    await page.waitForFunction(() => {
      const dialog = document.querySelector('.annotation-dialog')
      return innerHeight <= 685 && dialog.getBoundingClientRect().bottom <= innerHeight - 7
    })
    assert.ok((await measure(annotation,input,actions)).gap <= 24)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1340, 950))
    await page.waitForFunction(() => innerHeight >= 940)
    await page.screenshot({path:path.join(output,'annotation-resize-rtl.png')})
    await annotation.locator('.annotation-dialog-close').click()
    checks.push('annotation: Markdown, plain text, long content, persistence, dark RTL and largest font')

    const modules = page.locator('.nav-rail > button')
    const showModule = async index => {
      const button = modules.nth(index)
      if (await button.getAttribute('aria-expanded') !== 'true') await button.click()
    }
    await showModule(2)
    await page.locator('.translation-toggle').click()
    const translationSettings = page.locator('.translation-settings-dialog')
    await translationSettings.locator('footer button.primary').click()
    await showModule(0)
    assert.ok(await page.evaluate(() => JSON.parse(localStorage.getItem('pdfuck.lab-preferences.v1'))?.translationEnabled))
    const zoom = page.locator('input.zoom-value')
    await zoom.fill('100')
    await zoom.press('Enter')
    const word = page.locator('.pdf-page .text-map span').first()
    await word.scrollIntoViewIfNeeded()
    const box = await word.boundingBox()
    await page.mouse.dblclick(box.x+box.width/2,box.y+box.height/2)
    await page.locator('.pdf-page .text-selection').first().waitFor()
    await page.mouse.click(box.x+box.width/2,box.y+box.height/2,{button:'right'})
    await page.locator('.context-menu .translate-item').click()
    const translation = page.locator('.translation-dialog')
    await translation.getByText('Translated sample').waitFor()
    const result = '.translation-result'
    const translationBox = await translation.boundingBox()
    await drag(translationBox.x+translationBox.width*.5, translationBox.y+16, 0, 135-translationBox.y)
    const before = await measure(translation,result,'.modal-actions')
    const after = await resize(translation,result,'.modal-actions',125,'bottom')
    assert.ok(after.height-before.height > 75 && after.targetHeight-before.targetHeight > 75 && after.gap<=8,
      JSON.stringify({before,after}))
    await translation.locator('header button').click()
    checks.push('translation: growing result panel and bottom actions')

    async function checkGrowing(window, surface, footer, name) {
      await window.waitFor({state:'visible'})
      const initial = await measure(window,surface,footer)
      let direction = 'bottom'
      if (initial.viewport - initial.bottom < 100) direction = 'top'
      const next = await resize(window,surface,footer,100,direction)
      assert.ok(next.height-initial.height >= 70 && next.targetHeight-initial.targetHeight >= 60,
        JSON.stringify({name,initial,next}))
      assert.ok(next.gap <= 30 && next.bottom <= next.viewport-7, JSON.stringify({name,next}))
      checks.push(name)
    }
    await showModule(0)
    await page.keyboard.press('Control+f')
    const search = page.locator('.pdf-search-panel')
    const query = search.locator('.pdf-search-input-row input')
    await query.fill('Resize')
    await query.press('Enter')
    await search.locator('.pdf-search-result').first().waitFor()
    await checkGrowing(search,'.pdf-search-results',null,'search: results viewport fills the resized window')
    await search.locator('.pdf-search-heading button').click()

    await showModule(1)
    await page.locator('.document-memo-launch').click()
    const memo = page.locator('.document-memo')
    await memo.locator('textarea').fill('Memo draft')
    await checkGrowing(memo,'textarea',null,'memo: editable area grows with the window')
    assert.equal(await memo.locator('textarea').inputValue(),'Memo draft')
    await memo.locator('header button').click()

    await showModule(2)
    await page.locator('.drawing-board-launch').click()
    const drawing = page.locator('.drawing-board-window')
    await checkGrowing(drawing,'canvas','footer','drawing: canvas expands above its actions')
    await drawing.locator('header button').last().click()

    await page.locator('.annotation-lab-settings-trigger').click()
    const models = page.locator('.ai-model-settings')
    await models.waitFor()
    const modelLayout = await measure(models,'.window-scroll-body','footer')
    const modelBefore = await models.boundingBox()
    await drag(modelBefore.x + modelBefore.width - 3, modelBefore.y + 140, -140, 0)
    const modelNarrow = await measure(models,'.window-scroll-body','footer')
    assert.ok(modelLayout.targetWidth-modelNarrow.targetWidth >= 100 && modelNarrow.gap <= 18)
    await models.locator('header button').click()
    checks.push('model settings: responsive form and bottom actions')

    await page.locator('.annotation-lab-launch:has(svg.ai_polish)').evaluate(button => button.click())
    const polish = page.locator('.ai-polish-window:not(.lab-workflow-window)')
    await checkGrowing(polish,'textarea','.window-scroll-body > button.primary','AI polishing: prompt expands in the resized window')
    await polish.locator('header button').last().click()

    await page.locator('.full-review-launch').evaluate(button => button.click())
    const consent = page.locator('.lab-disclaimer:not(.translation-settings-dialog)')
    await consent.locator('.lab-consent-check input').check()
    const consentBefore = await measure(consent,'.lab-disclaimer-copy','footer')
    const consentAfter = await resize(consent,'.lab-disclaimer-copy','footer',90,
      consentBefore.viewport-consentBefore.bottom < 100 ? 'top' : 'bottom')
    assert.ok(consentAfter.height-consentBefore.height >= 65 && consentAfter.gap <= 6)
    await consent.locator('footer button.primary').click()
    const review = page.locator('.full-review-window')
    await checkGrowing(review,'textarea','.window-scroll-body > button.primary','AI review: resizable prompt and pinned consent actions')
    await review.locator('header button').last().click()

    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1080,680))
    await page.waitForFunction(() => innerHeight <= 685)
    await showModule(1)
    await page.locator('.tool-panel button:has(svg.manage)').first().evaluate(button => button.click())
    const manager = page.locator('.page-manager-dialog')
    await manager.waitFor()
    const managerFit = await measure(manager,'.window-scroll-body','.page-manager-footer')
    assert.ok(managerFit.bottom <= managerFit.viewport - 7 && managerFit.gap <= 20, JSON.stringify(managerFit))
    await manager.locator('.page-manager-close').click()

    await showModule(0)
    await page.locator('.cache-settings-launch').evaluate(button => button.click())
    const cache = page.locator('.cache-settings')
    await cache.waitFor()
    const cacheFit = await measure(cache,'.window-scroll-body','.cache-footer')
    assert.ok(cacheFit.bottom <= cacheFit.viewport - 7 && cacheFit.gap <= 2, JSON.stringify(cacheFit))
    await cache.locator('header button').click()
    checks.push('page manager and cache settings: content and actions fit the minimum viewport')

    await fs.writeFile(path.join(output,'results.json'),JSON.stringify({version,checks},null,2)+'\n')
    console.log(checks)
    await stop()
  } finally {
    if (app) {
      const child = app.process()
      if (process.platform === 'win32') spawnSync('taskkill.exe', ['/pid', String(child.pid), '/T', '/F'], { windowsHide:true, stdio:'ignore' })
      else child.kill()
      await app.close().catch(() => {})
    }
    await new Promise(resolve => server.close(resolve))
    await fs.rm(profile, {recursive:true,force:true,maxRetries:6,retryDelay:200})
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
