const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { _electron } = require('playwright')

const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.resolve('tests/output/release-2.4.1-theme', executable ? 'packaged' : 'source')
async function main() {
  await fs.mkdir(output, {recursive:true})
  const profile = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'pdfuck-241-text-'))

  const file = path.join(profile,'journal.pdf')
  const {PDFDocument,PDFName,PDFString}=require('pdf-lib')
  const doc=await PDFDocument.create(), sheet=doc.addPage(), ctx=doc.context
  const root=ctx.obj({Type:'Outlines',Count:1}), parent=ctx.register(root)
  const ref=ctx.register(ctx.obj({Parent:parent,Title:PDFString.of('Black bookmark'),C:[0,0,0],Dest:[sheet.ref,'Fit']}))
  root.set(PDFName.of('First'),ref)
  root.set(PDFName.of('Last'),ref)
  doc.catalog.set(PDFName.of('Outlines'),parent)
  await fs.writeFile(file,await doc.save())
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
    if (await page.locator('.bookmark-expand').isVisible()) await page.locator('.bookmark-expand').click()
    const title=page.locator('.bookmark-title span').first()
    await title.waitFor()
    await fs.rename(file,file+'.moved')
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
      if (i%2) {
        const rgb=await title.evaluate(el=>getComputedStyle(el).color)
        assert.ok(!['rgb(0, 0, 0)','#000000'].includes(rgb),rgb)
      }
      if (i===3) {
        await page.locator('.folder-button').hover()
        const hint=page.locator('#pdfuck-button-hint')
        await hint.waitFor()
        const lightInk = el => {
          const ctx = document.createElement('canvas').getContext('2d')
          ctx.fillStyle = getComputedStyle(el).color
          ctx.fillRect(0,0,1,1)
          return ctx.getImageData(0,0,1,1).data[1] > 120
        }
        for (const element of [hint,title,page.locator('.bookmark-toolbar output')]) assert.ok(await element.evaluate(lightInk))
        assert.ok((await hint.innerText()).trim())
        const rect=await hint.boundingBox()
        await page.waitForTimeout(350)
        await fs.writeFile(path.join(output,'hint.png'),await app.evaluate(async ({BrowserWindow},rect)=>
          (await BrowserWindow.getAllWindows()[0].webContents.capturePage({x:Math.floor(rect.x),y:rect.y,width:rect.width,height:rect.height})).toPNG(),rect))
        await page.locator('.bookmark-panel').screenshot({path:path.join(output,'bookmarks.png')})
      }
      if (!i) {
        await page.locator('.open-button').click()
        await page.locator('.open-pdf-recent-item').first().click()
      } else await page.locator('.folder-button').click()
      const message=await page.locator('#error-dialog-message').innerText()
      assert.doesNotMatch(message,/ENOENT|Error invoking|ui\.fileMissing/)
      if(!i) assert.match(message,/文件已不存在/)
      labels.add(message)
      await page.locator('.error-dialog .primary').click()
    }
    assert.equal(labels.size,10)
    assert.deepEqual(errors,[])
    const report={version:'2.4.1',languages:labels.size,bookmark:true,hint:true,missing:true}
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
