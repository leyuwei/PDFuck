const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs/promises')
const path = require('node:path')
const { _electron } = require('playwright')

const executable = process.env.PDFUCK_SMOKE_EXECUTABLE
const output = path.resolve('tests/output/release-2.4.0', executable ? 'packaged' : 'source')
const file = path.join(output, 'review.pdf')
const mupdf = script => execFileSync('python', ['-X','utf8','-c','import fitz,sys\nfile=sys.argv[1]\n'+script, file], {encoding:'utf8'})
async function main() {
  await fs.mkdir(output, {recursive:true})
  const profile = await fs.mkdtemp(path.join(require('node:os').tmpdir(), 'pdfuck-240-'))
  mupdf(String.raw`
doc=fitz.open()
p=doc.new_page(width=500,height=650)
for y,line in [(110,"Before precise original words"),(132,"across lines after.")]:
    pt=fitz.Point(42,y)
    p.insert_text(pt,line,fontsize=14,morph=(pt,fitz.Matrix(1.4,1)))
p.insert_text((42,180),"existing mark",fontsize=14)
p.insert_text((42,215),"选取中文原文检查",fontname="china-s",fontsize=14)
doc.fullcopy_page(0)
p=doc[0]
a=p.add_highlight_annot(p.search_for("existing mark"))
a.set_info(content="old")
a.update()
doc.save(file)
`)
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
    let page = await start()
    const nav = page.locator('.nav-rail > button'), panel = page.locator('.tool-panel')
    let layouts = 0
    for (const lang of ['zh','en','ja','ru','es','fr','de','pt','ko','ar']) {
      await nav.nth(0).click()
      await panel.locator('.language-picker-trigger').click()
      await panel.locator('.language-picker-options button[lang="'+lang+'"]').click()
      await panel.locator('.segmented').nth(1).locator('button').nth(layouts%2).click()
      await page.evaluate(size => {
        const key = 'pdfuck.interface-size.v1'
        localStorage.setItem(key, String(size))
        window.dispatchEvent(new StorageEvent('storage',{key}))
      }, [12,14,16,18][layouts%4])
      await nav.nth(2).click()
      await page.locator('.annotation-row .annotation-content-value').first().dblclick()
      assert.equal((await page.locator('.annotation-source mark').first().innerText()).trim(),'existing mark')
      await page.locator('.annotation-dialog-close').click()
      layouts++
    }
    const watch = async () => {
      await page.locator('.text-map span').first().waitFor()
      await page.locator('.pdf-page[data-page="1"] canvas[data-rendered="true"]').waitFor()
      await page.evaluate(async () => {
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const canvas = document.querySelector('.pdf-page canvas')
        const observer = new MutationObserver(records => window.paintCount += records.length)
        window.paintCount = 0
        observer.observe(canvas,{attributes:true,attributeFilter:['width','height','data-rendered']})
        window.initialCanvas = canvas
        const reference = document.querySelector('.pdf-page[data-page="1"] canvas')
        if (canvas.toDataURL() !== reference.toDataURL()) throw Error('Base canvas differs from unmarked page')
      })
    }
    const check = async n => {
      await page.waitForFunction(n => document.querySelectorAll('.annotation-hit').length === n,n)
      assert.ok(await page.evaluate(() => window.initialCanvas === document.querySelector('.pdf-page canvas') && !window.paintCount), 'canvas changed')
    }
    const remove = async () => {
      await page.locator('.annotation-row .annotation-content-value').first().click()
      await page.locator('.annotation-actions .danger').click()
    }
    await watch()
    await remove()
    await check(0)
    await page.keyboard.press('Control+z')
    await check(1)
    await page.keyboard.press('Control+y')
    await check(0)
    const word = text => page.locator('.text-map span',{hasText:text}).first().boundingBox()
    const drag = async (a,b,from=0,to=1) => {
      await page.mouse.move(a.x+a.width*from+0.5,a.y+a.height/2)
      await page.mouse.down()
      await page.mouse.move(b.x+b.width*to-0.5,b.y+b.height/2,{steps:12})
      await page.mouse.up()
    }
    await drag(await word('precise'),await word('lines'))
    await page.keyboard.press('Control+h')
    await page.locator('.annotation-editor-fields .rich-editor-content').first().fill('修改 café')
    await page.locator('.annotation-dialog-actions .primary').click()
    await check(1)
    const chinese = await word('选取中文原文检查')
    await drag(chinese,chinese,.25,.75)
    await page.keyboard.press('Control+u')
    await check(2)
    await page.keyboard.press('Control+s')
    await page.waitForFunction(() => !document.querySelector('.window-dirty-dot'))
    mupdf(String.raw`
doc=fitz.open(file)
p=doc[0]
a=p.first_annot
assert a.info["content"]=="修改 café"
v=a.vertices
assert len(v)==8,v
quotes=[p.get_textbox(fitz.Quad(v[i:i+4]).rect).strip() for i in (0,4)]
assert quotes==["precise original words","across lines"],(quotes,v)
u=a.next
assert u.type[1]=="Underline"
assert p.get_textbox(fitz.Quad(u.vertices).rect).strip()=="中文原文",u.vertices
`)
    await check(2)
    await page.keyboard.press('Control+z')
    await check(1)
    await page.locator('.text-selection').first().waitFor({state:'detached'})
    await page.keyboard.press('Control+y')
    await check(2)
    await app.close()
    page = await start()
    await page.locator('.nav-rail > button').nth(2).click()
    await watch()
    await remove()
    await check(1)
    await remove()
    await check(0)
    await page.keyboard.press('Control+z')
    await check(1)
    await page.keyboard.press('Control+y')
    await check(0)
    await page.keyboard.press('Control+s')
    await page.waitForFunction(() => !document.querySelector('.window-dirty-dot'))
    await check(0)
    mupdf('doc=fitz.open(file); p=doc[0]; assert p.first_annot is None')
    assert.deepEqual(errors,[])
    const results = {version:'2.4.0',layouts,stableCanvas:true,reopened:true,externalQuote:true}
    await fs.writeFile(path.join(output,'ui.json'), JSON.stringify(results))
    console.log(results)
  } finally {
    await app?.evaluate(({app}) => app.exit(0)).catch(()=>{})
    await fs.rm(profile,{recursive:true,force:true,maxRetries:4})
  }
}
main().catch(error => {console.error(error); process.exitCode = 1})
