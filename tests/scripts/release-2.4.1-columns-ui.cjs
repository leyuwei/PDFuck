const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const { _electron } = require('playwright')

const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const sample = process.argv[2]
const output = path.resolve(sample ? 'tests/output/release-2.4.1-paper' : 'tests/output/release-2.4.1-columns', executable ? 'packaged' : 'source')
const { PDFDocument, StandardFonts, rgb } = require('pdf-lib')

const lines = [
  'Reputation aggregates other parties’ reported experiences',
  'and can inform a local trust assessment [28], [47]. It can',
  'be personalized and need not be a universally agreed public',
  'score. Reliability describes successful operation under stated',
  'conditions and is relevant to trust even when failures are',
  'accidental. Security mechanisms establish properties such',
  'as authentication, accountability and confi-',
  'dentiality, while maintaining an explicit scope of authority.'
]
const compact = text => text.replace(/\s/g,'')
async function fixture(file) {
  const doc = await PDFDocument.create(), page = doc.addPage([600,740])
  const roman = await doc.embedFont(StandardFonts.TimesRoman)
  const italic = await doc.embedFont(StandardFonts.TimesRomanItalic)
  for (const [index, line] of lines.entries()) {
    const y = 655 - index * 13
    page.drawText('Left column ' + index + ' always stays in its original position.', {x:30,y,size:10,font:roman})
    const words = line.split(' ')
    const parts = words.map(word => ({word,font:word==='Reliability' ? italic : roman}))
    let x = index ? 307 : 317
    const gap = (568-x-parts.reduce((sum,p)=>sum+p.font.widthOfTextAtSize(p.word,10),0))/(words.length-1)
    for (const {word,font} of parts) {
      page.drawText(word,{x,y,size:10,font,color:word.includes('[') ? rgb(.1,.2,.7) : rgb(0,0,0)})
      x += font.widthOfTextAtSize(word,10) + gap
    }
  }
  await fs.writeFile(file,await doc.save())
}

async function painted(file) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = pdfjs.getDocument({data:new Uint8Array(await fs.readFile(file)),useWasm:false,
    standardFontDataUrl:path.dirname(require.resolve('pdfjs-dist/package.json'))+'/standard_fonts/'})
  try {
    const content = await (await (await task.promise).getPage(1)).getTextContent()
    return content.items.filter(item=>item.str.trim()).map(item=>({
      value:compact(item.str), width:item.width, matrix:item.transform.slice(0,4), x:item.transform[4], y:item.transform[5]
    }))
  } finally {await task.destroy()}
}

async function main() {
  await fs.mkdir(output, {recursive:true})
  const profile = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'pdfuck-241-columns-'))

  const file = path.join(profile,'journal.pdf')
  if (sample) {
    const source = await PDFDocument.load(await fs.readFile(sample))
    const pdf = await PDFDocument.create()
    const [fourth] = await pdf.copyPages(source,[3])
    pdf.addPage(fourth)
    await fs.writeFile(file,await pdf.save())
  } else await fixture(file)
  const before = await painted(file)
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
    await nav.nth(1).click()
    await panel.locator('.tool-button:has(svg.edit_text)').click()
    await boxes.first().waitFor()
    const labels = await boxes.evaluateAll(els=>els.map(el=>el.getAttribute('aria-label')))
    if (!sample) assert.equal(labels.length,2,JSON.stringify(labels))

    const block = page.locator('.page-text-region[aria-label*="Reputation aggregates"]')
    const expected = sample ? lines.slice(0,6).join('\n') : lines.join('\n')
    const snapshot = async name => {
      await block.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}))
      const box = await block.boundingBox()
      await page.screenshot({path:path.join(output,name+'.png'),clip:{x:box.x-3,y:box.y-3,width:box.width+6,height:box.height+6}})
    }
    await snapshot('before')
    await block.click()
    assert.equal(await editor.inputValue(),expected)
    const drag = async (dx,dy) => {
      const move = toolbar.locator('.page-text-move')
      await move.hover()
      const handle = await move.boundingBox()
      const x = handle.x + handle.width/2, y = handle.y + handle.height/2
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+dx,y+dy,{steps:8})
      await page.mouse.up()
      await page.locator('.page-text-move-preview').waitFor({timeout:1500})
      assert.equal(await editor.inputValue(),expected)
      await toolbar.locator('.toolbar-apply').click()
      await page.waitForFunction(()=>!document.querySelector('.page-text-inline-editor') || document.querySelector('.page-text-save-status'))
      assert.equal(await editor.count(),0,'move failed')
      await page.locator('.page-text-region[data-saved-block]').waitFor()
      await page.locator('.quick-save').click()
      await page.waitForFunction(()=>!document.querySelector('.window-tab.current .window-dirty-dot'))
      const after = await painted(file)
      const sorted = values=>values.sort((a,b)=>b.y-a.y||a.x-b.x)
      const selected = before.filter(v=>v.x>308 && v.y<115)
      const left = values=>sample ? values.slice(0,-selected.length) : sorted(values.filter(v=>v.value.startsWith('Left')))
      const right = values=>sample ? values.slice(-selected.length) : sorted(values.filter(v=>!v.value.startsWith('Left')))
      assert.deepEqual(left(after),left(before))
      const a = right(after), b = right(before)
      assert.equal(a.length,b.length)
      const shiftX = a[0].x-b[0].x, shiftY = a[0].y-b[0].y
      assert.ok(Math.abs(shiftX) > 10 && shiftY < (sample ? -5 : -60))
      for (const [index,run] of a.entries()) {
        const source=b[index]
        assert.equal(run.value,source.value)
        assert.deepEqual(run.matrix,source.matrix)
        assert.ok(Math.abs(run.width-source.width)<.01 && Math.abs(run.x-source.x-shiftX)<.01 && Math.abs(run.y-source.y-shiftY)<.01)
      }
      return {runs:a.length,shiftX,shiftY}
    }
    const first = await drag(sample ? 14 : -68,sample ? 20 : 158)
    await block.click()
    const second = await drag(sample ? 8 : 15,sample ? 8 : 21)
    assert.ok(second.shiftX>first.shiftX && second.shiftY<first.shiftY)
    await page.locator('.pdf-page canvas[data-rendered=true]').first().waitFor()
    await snapshot('after')
    assert.deepEqual(errors,[])
    const report={version:'2.4.1',lines:expected.split('\n').length,first,second}
    await fs.writeFile(path.join(output,'ui.json'), JSON.stringify(report))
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
