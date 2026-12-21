const assert = require('node:assert/strict')
const { PDFDocument } = require('pdf-lib')
const fs = require('node:fs/promises')
const path = require('node:path')
const { _electron } = require('playwright')

const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.resolve('tests/output/release-2.4.0-hyphens', executable ? 'packaged' : 'source')
async function main() {
  await fs.mkdir(output, {recursive:true})
  const profile = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'pdfuck-240-hyphen-'))
  const file = path.join(profile,'compound.pdf')
  const pdf = await PDFDocument.create()
  const sheet = pdf.addPage([500,650])
  sheet.drawText('A well-', {x:40,y:560,size:14})
  sheet.drawText('known result holds.', {x:40,y:542,size:14})
  await fs.writeFile(file,await pdf.save())
  let app
  const errors = []
  const start = async () => {
    app = await _electron.launch({executablePath:executable || require('electron'),
      args:[...(executable ? [] : [path.resolve('out/main/index.js')]),'--user-data-dir='+profile,file],
      env:{...process.env,PDFUCK_TEST_USER_DATA:profile}})
    const page = await app.firstWindow()
    page.setDefaultTimeout(6000)
    page.on('pageerror', e => errors.push(e.message))
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1280,850))
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    assert.equal(await page.locator('.about-trigger small').innerText(),'v2.4.0')
    return page
  }
  try {
    const page = await start()
    const nav = page.locator('.nav-rail > button'), panel = page.locator('.tool-panel')
    const icon = page.locator('.window-manager-heading')
    const labels = new Set(), colors = new Set()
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
      const label = await icon.getAttribute('aria-label')
      assert.ok(label && !labels.has(label))
      labels.add(label)
      if (lang==='zh') assert.equal(label,'文档归档组')
      assert.equal(await icon.innerText(),'')
      const box = await icon.boundingBox(), svg = icon.locator('svg'), shape = await svg.boundingBox()
      assert.ok(shape.width >= 20 && shape.width <= 26 && shape.height===shape.width)
      assert.ok(Math.abs(shape.x+shape.width/2-box.x-box.width/2)<1 && Math.abs(shape.y+shape.height/2-box.y-box.height/2)<1)
      colors.add(await svg.evaluate(el=>getComputedStyle(el).color))
      if (i<4) await page.screenshot({path:path.join(output,lang+'.png'),clip:{x:Math.max(0,box.x-8),y:Math.max(0,box.y-4),width:205,height:44}})
      if (lang==='zh'||lang==='ar') {
        await icon.hover()
        assert.equal(await page.locator('#pdfuck-button-hint').innerText(),label)
        await icon.click()
        assert.equal(await page.locator('#document-archives-title').innerText(),label)
        await page.locator('#archive-name').press('Escape')
        await page.locator('.document-archives-popover').waitFor({state:'hidden'})
      }
    }
    assert.ok(colors.size>=3)
    await page.evaluate(()=>{
      localStorage.setItem('pdfuck.ai-settings.v1',JSON.stringify({provider:'custom',baseUrl:'http://127.0.0.1:1/v1',apiKey:'stub',model:'test'}))
      window.dispatchEvent(new Event('pdfuck:ai-settings-changed'))
      localStorage.setItem('pdfuck.lab.full-review-consent.v1','accepted')
    })
    await app.evaluate(({ipcMain,app})=>{
      app.testBlocks = []
      ipcMain.removeHandler('ai:request')
      ipcMain.handle('ai:request',(_,req)=>{
        const message = JSON.parse(req.body).messages.at(-1).content
        const {targetBlocks} = JSON.parse(message.split('INPUT_JSON\n').at(-1))
        app.testBlocks.push(...targetBlocks)
        const block = targetBlocks.find(b=>b.text.includes('well-known'))
        const findings = block ? [{blockId:block.blockId,quote:'well-known',occurrence:0,action:'replace',replacementText:'wellknown',insertSide:null,reason:'format'}] : []
        const content = JSON.stringify({version:1,contextSummary:'',findings})
        return {status:200,statusText:'OK',body:JSON.stringify({choices:[{message:{content},finish_reason:'stop'}]})}
      })
    })
    await nav.nth(2).click()
    const line = text=>page.locator('.text-map span',{hasText:text}).first().boundingBox()
    const first = await line('well-'), last = await line('known')
    await page.mouse.move(first.x+0.5,first.y+first.height/2)
    await page.mouse.down()
    await page.mouse.move(last.x+last.width-0.5,last.y+last.height/2,{steps:10})
    await page.mouse.up()
    await page.locator('.annotation-lab-tools > button').first().click()
    assert.match(await page.locator('.ai-polish-selection').innerText(),/well-known/)
    await page.locator('.ai-polish-window .lab-window-actions button').last().click()
    await page.locator('.automatic-annotation-launch').click()
    await page.locator('input[name=automatic-annotation-scope][value=document]').check()
    await page.locator('input[name=automatic-annotation-detail][value=brief]').check()
    await page.locator('.automatic-issue-actions button').last().click()
    await page.locator('.automatic-issue-grid input').first().check()
    await page.locator('.automatic-start').click()
    await page.locator('.automatic-annotation-progress.complete,.ai-polish-error').first().waitFor()
    assert.deepEqual(await page.locator('.ai-polish-error').allInnerTexts(),[])
    const items = await app.evaluate(({app})=>app.testBlocks)
    assert.ok(items.some(b=>b.text==='A well-known result holds.'), JSON.stringify(items))
    assert.equal(await page.locator('.annotation-row').count(),0)
    assert.deepEqual(errors,[])
    const result = {version:'2.4.0',layouts:labels.size,archiveHint:true,compound:true,filtered:true}
    await fs.writeFile(path.join(output,'ui.json'), JSON.stringify(result,null,2))
    console.log(result)
  } finally {
    await app?.evaluate(({app})=>app.exit(0)).catch(()=>{})
    await fs.rm(profile,{recursive:true,force:true,maxRetries:4})
  }
}
main().catch(error=>{console.error(error);process.exitCode=1})
