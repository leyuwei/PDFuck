const {load}=require('./release-2.1.17-table-review.cjs'),fs=require('fs'),l=load('text-layout'),v=load('page-visuals'),m=load('page-margins')
async function inspect(file,scale=1){
 const {getDocument,OPS,normalizeUnicode}=await import('pdfjs-dist/legacy/build/pdf.mjs')
 const task=getDocument({standardFontDataUrl:require('path').resolve('node_modules/pdfjs-dist/standard_fonts')+'/',data:new Uint8Array(fs.readFileSync(file)),fontExtraProperties:true}),p=await(await task.promise).getPage(1),c=await p.getTextContent(),o=await p.getOperatorList(),items=load('selection-text-items').selectionTextItems(c.items.filter(i=>'str'in i),o,OPS),fonts={}
 for(const name of new Set(items.map(i=>i.fontName))){const f=p.commonObjs.get(name);fonts[name]={name:f.name,native:load('native-page-text').nativeTextFont(f,normalizeUnicode)}}
 const vp=p.getViewport({scale}),g=v.pageGraphics(o,vp.transform,OPS),base=l.textItemsToWordBoxes(items,c.styles,vp.transform,fonts,undefined,g,w=>m.classifyPageMargins(w,vp,g,[],true)),vis=v.detectPageVisuals(base,g,vp),words=v.isolateVisualWords(base,vis)
 await task.destroy()
 return {words,vis,items,fonts}
}
const assert = require('node:assert/strict')
async function main() {
  const inputs = ['d2907545adcd400683bfce06c83f3cb6','bffe766cbc1e4716976055766d06fd11'].map(id=>'tests/fixtures/'+id+'.pdf')
  inputs.push(...process.argv.slice(2))
  let ranges = 0
  for (const [index,file] of inputs.entries()) for (const scale of [.65,1,1.6]) {
    const {words} = await inspect(file,scale)
    const pick = (a,b) => {
      assert.ok(a && b)
      const start = {wordIndex:words.indexOf(a),offset:0}, end = {wordIndex:words.indexOf(b),offset:b.text.length}
      const selected = l.textSelectionBetween(words,start,end)
      assert.ok(selected)
      assert.deepEqual(l.textSelectionBetween(words,end,start),selected)
      ranges+=2
      return selected
    }
    const body = words.filter(w=>w.visualRegion===undefined && !w.columnAmbiguous)
    const at = (col,y) => body.find(w=>w.column===col && w.baselineY>y*scale)
    if (index%2===0) {
      const notes = words.filter(w=>w.visualRegion===-4)
      assert.ok(notes.length>200 && notes[0].baselineY<415*scale)
      const note = pick(notes[0],notes.at(-1))
      assert.ok(note.rects.every(r=>r.x+r.width<305*scale && r.y>395*scale))
      assert.equal(note.rects.length,37)
      const cap = words.find(w=>w.dropCapLine)
      const paragraph = pick(cap,at(1,440))
      assert.ok(paragraph.text.startsWith(cap.text+words[words.indexOf(cap)+1].text))
      assert.ok(paragraph.rects.every(r=>r.x>305*scale))
      const cross = pick(at(0,350),at(1,460))
      assert.ok(cross.rects.every(r=>r.y>190*scale && (r.x>305*scale || r.y<390*scale)))
      assert.ok(cross.text.includes(paragraph.text))
    } else {
      const cross = pick(at(0,600),at(1,490))
      assert.ok(cross.rects.some(r=>r.x<300*scale && r.y>735*scale))
      assert.ok(cross.rects.every(r=>r.y>40*scale))
      assert.ok(!/[\x00-\x08\x0b-\x1f]/.test(cross.text))
      const right = cross.rects.filter(r=>r.x>305*scale && r.y>350*scale)
      assert.ok(right.length>8)
      assert.ok(right.every(r=>r.height>9*scale || r.width<10*scale))
    }
  }
  console.log({files:inputs.length,ranges})
}
main().catch(error=>{console.error(error); process.exitCode=1})
