const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { load, root } = require('./release-2.1.17-table-review.cjs')
const { textItemsToWordBoxes, textCaretAtPoint, textSelectionBetween } = load('text-layout')
const { pageGraphics, detectPageVisuals, isolateVisualWords } = load('page-visuals')
const { classifyPageMargins } = load('page-margins')
const { nativeTextFont } = load('native-page-text')
const { selectionTextItems } = load('selection-text-items')
const fixture = path.join(root, 'tests/fixtures/154509eadd15468a84ea2631a441658a.pdf')

async function main() {
  const { getDocument, OPS, normalizeUnicode } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  let drags = 0
  for (const file of [fixture, process.env.PDFUCK_230_TABLE_ORIGINAL].filter(Boolean)) {
    const bytes = fs.readFileSync(file)
    const task = getDocument({ data: new Uint8Array(bytes), fontExtraProperties: true, useWasm: false,
      standardFontDataUrl: path.join(root, 'node_modules/pdfjs-dist/standard_fonts') + '/' })
    try {
      const pdf = await task.promise
      const page = await pdf.getPage(1)
      const [content, operators] = await Promise.all([page.getTextContent(), page.getOperatorList()])
      const items = selectionTextItems(content.items.filter(item => 'str' in item), operators, OPS)
      const fonts = {}
      for (const id of new Set(items.map(item => item.fontName))) if (page.commonObjs.has(id)) {
        const font = page.commonObjs.get(id)
        fonts[id] = { name: font.name, native: nativeTextFont(font, normalizeUnicode) }
      }
      for (const scale of [.7, 1, 1.6]) for (const reverse of [false, true]) {
        const view = page.getViewport({ scale })
        const graphics = pageGraphics(operators, view.transform, OPS)
        const base = textItemsToWordBoxes(reverse ? [...items].reverse() : items, content.styles, view.transform,
          fonts, undefined, graphics, words => classifyPageMargins(words, view, graphics, [], true))
        const words = isolateVisualWords(base, detectPageVisuals(base, graphics, view))
        const at = (x, y, anchor) => textCaretAtPoint(words, { x: x * scale, y: y * scale }, anchor)
        const cell = words[at(452, 112)?.wordIndex]?.tableCellRect
        assert.ok(cell && Math.abs(cell.x / scale - 441.6) < 1 && Math.abs(cell.y / scale - 28.5) < 1, 'open-top cell must be detected')
        assert.notEqual(words[at(380, 155)?.wordIndex]?.tableCellRect, cell)
        for (const [ax, ay, bx, by] of [[451, 105, 110, 175], [486, 220, 550, 58], [463, 141, 459, 8], [465, 149, 300, 350]]) {
          const anchor = at(ax, ay)
          const focus = at(bx, by, anchor)
          assert.equal(words[focus?.wordIndex]?.tableCellRect, cell)
          const selection = textSelectionBetween(words, anchor, focus)
          assert.ok(selection?.rects.length >= 2, 'multi-line text remains selectable')
          assert.ok(selection.rects.every(rect => rect.x >= cell.x - .01 && rect.y >= cell.y - .01 &&
            rect.x + rect.width <= cell.x + cell.width + .01 && rect.y + rect.height <= cell.y + cell.height + .01))
          drags++
        }
      }
    } finally { await task.destroy() }
    assert.deepEqual(fs.readFileSync(file), bytes)
  }
  console.log({ drags })
}

module.exports = { fixture }
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1 })
