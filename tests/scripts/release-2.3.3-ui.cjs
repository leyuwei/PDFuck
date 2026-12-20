const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { tmpdir } = require('node:os')
const { PDFDocument, PDFHexString, PDFString, PDFName } = require('pdf-lib')
const { _electron } = require('playwright')
const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.resolve('tests/output/release-2.3.3',executable ? 'packaged' : 'source')

async function main() {
  const profile = await fs.mkdtemp(path.join(tmpdir(),'pdfuck-233-'))
  const file = path.join(profile,'Document info.pdf')
  const pdf = await PDFDocument.create()
  const sheet = pdf.addPage()
  sheet.drawText('Review this page')
  sheet.node.addAnnot(pdf.context.register(pdf.context.obj({
    Type:'Annot', Subtype:'Text', Rect:[60,600,80,620], Contents:PDFHexString.fromText('Review this page'),
    CreationDate:PDFString.of("D:20250514120000+08'00'"), M:PDFString.of('D:20261201000000Z'),
  })))
  const xmp = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description xmlns:pdfaid="http://www.aiim.org/pdfa/ns/id/" pdfaid:part="2" pdfaid:conformance="U"/></rdf:RDF></x:xmpmeta>'
  pdf.catalog.set(PDFName.of('Metadata'),pdf.context.register(pdf.context.stream(xmp,{Type:'Metadata',Subtype:'XML'})))
  await fs.writeFile(file,await pdf.save())
  await fs.mkdir(output,{recursive:true})
  let app, page
  const errors = []
  const start = async () => {
    app = await _electron.launch({executablePath:executable || require('electron'),
      args:[...(executable ? [] : [path.resolve('out/main/index.js')]),'--user-data-dir='+profile,file],
      env:{...process.env,PDFUCK_TEST_USER_DATA:profile}})
    page = await app.firstWindow()
    page.setDefaultTimeout(6000)
    page.on('console',m=>{if(m.type()==='error') console.log(m.text().slice(0,250))})
    page.on('pageerror',e=>errors.push(e.message))
    await app.evaluate(({ BrowserWindow })=>BrowserWindow.getAllWindows()[0].setContentSize(1170,820))
    await page.locator('.pdf-page canvas[data-rendered="true"]').first().waitFor()
    const guide = page.locator('.guide-card header button')
    if (await guide.isVisible()) await guide.click()
    assert.equal(await page.locator('.about-trigger small').innerText(),'v2.3.3')
  }
  try {
    await start()
    const launch = page.locator('.reading-tools > button:first-child.document-info-action')
    const dialog = page.locator('.document-info')
    let layouts = 0
    for (const language of ['zh','en','ja','ru','es','fr','de','pt','ko','ar']) {
      if (language !== 'zh') {
        await page.locator('.tool-panel .language-picker-trigger').click()
        await page.locator('.tool-panel .language-picker-options button[lang="'+language+'"]').click()
      }
      if (language === 'en') await page.getByRole('button',{name:'Dark',exact:true}).click()
      await page.evaluate(size => {
        const key = 'pdfuck.interface-size.v1'
        localStorage.setItem(key,String(size))
        window.dispatchEvent(new StorageEvent('storage',{key}))
      }, [14,16,12,18][layouts%4])
      assert.equal((await launch.boundingBox()).height,(await page.locator('.search-pdf-action').boundingBox()).height)
      await launch.click()
      await dialog.waitFor()
      assert.equal(await dialog.locator('input').count() >= 6,true)
      assert.equal(await dialog.locator('.window-scroll-body').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
      if (language === 'zh' || language === 'ar') await dialog.screenshot({path:path.join(output,language+'.png')})
      if (language === 'zh') {
        const r = await dialog.boundingBox()
        await page.mouse.move(r.x+2,r.y+r.height*.6)
        await page.mouse.down()
        await page.mouse.move(r.x+140,r.y+r.height*.6,{steps:8})
        await page.mouse.up()
        await page.waitForFunction(width=>document.querySelector('.document-info').offsetWidth<width-80,r.width)
        assert.ok((await dialog.boundingBox()).width < r.width-80)
      }
      if (language !== 'ar') await dialog.locator('.floating-close').click()
      layouts++
    }
    await dialog.getByText('PDF/A-2u',{exact:true}).waitFor()
    const created = '2010-02-03T12:34:56', modified = '2012-03-04T11:12:13'
    await dialog.locator('[name=CreationDate]').fill(created)
    await dialog.locator('[name=ModDate]').fill(modified)
    await dialog.locator('input[type=file]').setInputFiles(path.resolve('node_modules/pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf'))
    await dialog.locator('input[name=Title]').fill('PDFuck · 文档 اختبار')
    await dialog.locator('footer .primary').click()
    await dialog.waitFor({state:'hidden'})
    const saved = await PDFDocument.load(await fs.readFile(file),{updateMetadata:false})
    assert.equal(saved.getTitle(),'PDFuck · 文档 اختبار')
    assert.equal(saved.getCreationDate().toISOString(),new Date(created).toISOString())
    assert.equal(saved.getModificationDate().toISOString(),new Date(modified).toISOString())
    const destination = filename => app.evaluate(({dialog},filePath) => {
      dialog.showSaveDialog = async () => ({canceled:false,filePath})
    },filename)
    const without = path.join(profile,'no-font.pdf'), locked = path.join(profile,'locked.pdf'), unlocked = path.join(profile,'plain.pdf')
    const sourceBytes = await fs.readFile(file)
    await launch.click()
    const font = dialog.locator('.info-font').filter({hasText:'LiberationSans'})
    await font.locator('button').click()
    await destination(without)
    await dialog.locator('footer .primary').click()
    await dialog.waitFor({state:'hidden'})
    assert.ok((await fs.stat(without)).size < sourceBytes.length-50000)
    await launch.click()
    const protection = dialog.locator('.info-protection')
    await protection.locator('button').click()
    const inputs = protection.locator('input')
    const password = 'Trial 密码 233'
    await inputs.first().fill(password)
    await inputs.last().fill('mismatch')
    assert.ok(await dialog.locator('footer .primary').isDisabled())
    await inputs.last().fill(password)
    await destination(locked)
    await dialog.locator('footer .primary').click()
    await dialog.waitFor({state:'hidden'})
    await assert.rejects(PDFDocument.load(await fs.readFile(locked)),/encrypted/)
    assert.ok(sourceBytes.equals(await fs.readFile(file)))
    await app.evaluate(({BrowserWindow},path) => BrowserWindow.getAllWindows()[0].webContents.send('pdf:open-external',path),locked)
    await page.locator('.secure-storage-dialog .modal-actions button').first().click()
    await page.locator('.password-field input').fill(password)
    await page.locator('.password-dialog .primary').click()
    await page.locator('.password-dialog').waitFor({state:'hidden'})
    await page.locator('.window-tab.current').filter({hasText:'locked.pdf'}).waitFor()
    await launch.click()
    await protection.locator('button').click()
    assert.equal(await inputs.count(),1)
    await destination(unlocked)
    await inputs.first().fill('incorrect')
    await dialog.locator('footer .primary').click()
    await dialog.locator('.info-error').waitFor()
    await assert.rejects(fs.stat(unlocked),{code:'ENOENT'})
    await inputs.first().fill(password)
    await dialog.locator('footer .primary').click()
    await dialog.waitFor({state:'hidden'})
    const plain = await PDFDocument.load(await fs.readFile(unlocked),{updateMetadata:false})
    assert.equal(plain.getTitle(),saved.getTitle())
    assert.equal(plain.getModificationDate().toISOString(),new Date(modified).toISOString())
    await page.locator('.window-tab.current .window-tab-close').click()
    await page.locator('.window-tab.current').filter({hasText:'Document info.pdf'}).waitFor()
    await page.locator('.nav-rail > button').nth(2).click()
    const date = page.locator('.annotation-date')
    await date.waitFor()
    assert.equal(await date.getAttribute('datetime'),'2025-05-14T04:00:00.000Z')
    await page.locator('.annotation-author-button').click()
    const panel = page.locator('.annotation-author-window')
    await panel.screenshot({path:path.join(output,'dates.png')})
    await panel.getByRole('switch').nth(1).click()
    await panel.locator('footer .primary').click()
    await date.waitFor({state:'detached'})
    await app.close()
    await start()
    await page.locator('.nav-rail > button').nth(2).click()
    await page.locator('.annotation-row').waitFor()
    assert.equal(await page.locator('.annotation-date').count(),0)
    await page.locator('.annotation-author-button').click()
    assert.equal(await page.locator('.annotation-author-window').getByRole('switch').nth(1).getAttribute('aria-checked'),'false')
    assert.deepEqual(errors,[])
    const result = {version:'2.3.3',layouts,resized:true,metadata:true,dates:true,restart:true,customDates:true,fonts:true,pdfa:true,protection:true}
    await fs.writeFile(path.join(output,'ui.json'), JSON.stringify(result))
    console.log(result)
  } catch (e) {
    console.log(await page?.locator('.info-error,.error-dialog').allTextContents())
    await page?.screenshot({scale:'css',path:path.join(output,'failure.png')}).catch(()=>{})
    console.log(errors)
    throw e
  } finally {
    await app?.evaluate(({app})=>app.exit(0)).catch(()=>{})
    await app?.close().catch(()=>{})
    await fs.rm(profile,{recursive:true,force:true,maxRetries:3})
  }
}
main().catch(e=>{console.error(e);process.exitCode=1})
