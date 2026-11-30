const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { PDFDocument } = require('pdf-lib')
const { load, root } = require('./release-2.1.17-table-review.cjs')

const archive = path.join(root, 'tests/fixtures/0cfe6596149f4d66bfaea668955c783b.pdf')
const tableArchive = path.join(root, 'tests/fixtures/e0e1f40e6e7f42d097c964118c7926c0.pdf')
const scratch = path.join(root, 'tests/tmp/release-2.2.4')
const figureOriginal = process.env.PDFUCK_224_FIGURE_ORIGINAL
const tableOriginal = process.env.PDFUCK_224_TABLE_ORIGINAL
const { textItemsToWordBoxes, textCaretAtPoint, textSelectionBetween } = load('text-layout')
const { pageGraphics, detectPageVisuals, isolateVisualWords } = load('page-visuals')
const { classifyPageMargins } = load('page-margins')
const { nativeTextFont } = load('native-page-text')
const { selectionTextItems } = load('selection-text-items')
const { indexVisualReferences } = load('visual-references')
const { visualReferences, captionLabel } = load('caption-label')
const { visualReferenceMatches } = load('text-link-matches')

async function algorithmFixture(directory = scratch) {
  const doc = await PDFDocument.create()
  const prose = doc.addPage([612, 792])
  const algorithms = doc.addPage([612, 792])
  const below = doc.addPage([612, 792])
  const text = (page, content, x, y, size = 11) => page.drawText(content, { x, y, size })
  text(prose, 'See Algorithm 1 for the first pass and Alg. II for the second.', 54, 645)
  text(prose, 'Algorithm 9 computes a separate value and has no listing here.', 54, 620)
  text(prose, 'Read Algorithm 3 for the final step.', 54, 595)
  const rule = y => algorithms.drawLine({ start: { x: 54, y }, end: { x: 294, y }, thickness: .6 })
  for (const y of [676, 655, 584]) rule(y)
  text(algorithms, 'Algorithm 1: Sample pass', 54, 663)
  text(algorithms, 'Input: An ordered sequence', 57, 643)
  text(algorithms, '1: Initialize the result', 57, 628)
  text(algorithms, '2: For each item update the result', 57, 613)
  text(algorithms, '3: Return the result', 57, 598)
  text(algorithms, 'Algorithm II: Second pass', 54, 550)
  text(algorithms, 'Require: A list of examples', 57, 535)
  text(algorithms, '1: Initialize the counter', 57, 522)
  text(algorithms, 'Return the total', 57, 509)
  text(algorithms, 'Ordinary prose continues after the second pass.', 54, 493)
  for (const y of [641, 570]) below.drawLine({start:{x:54,y}, end:{x:294,y}, thickness:.6})
  text(below, '1: Read the sample', 57, 627)
  text(below, '2: Check the sample', 57, 612)
  text(below, '3: Return the result', 57, 597)
  text(below, 'Algoritmo 3: Última etapa', 54, 555)
  const file = path.join(directory, 'algorithm-references-224.pdf')
  fs.mkdirSync(directory, { recursive: true })
  fs.writeFileSync(file, await doc.save())
  return file
}

async function main() {
  const { getDocument, OPS, normalizeUnicode } = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const report = { figureLayouts: 0, figureDrags: 0, tableLayouts: 0, tableDrags: 0, algorithmLayouts: 0, bodyLinks: 0 }
  const inputs = [['figure archive', archive], ['table archive', tableArchive], ['algorithms', await algorithmFixture()]]
  if (figureOriginal) inputs.push(['figure original', figureOriginal])
  if (tableOriginal) inputs.push(['table original', tableOriginal])
  for (const [kind, file] of inputs) {
    const data = fs.readFileSync(file)
    const task = getDocument({ data: new Uint8Array(data), fontExtraProperties: true, useWasm: false,
      standardFontDataUrl: path.join(root, 'node_modules/pdfjs-dist/standard_fonts') + '/' })
    try {
      const document = await task.promise
      for (const scale of [.7, 1, 1.6]) for (const reverseItems of [false, true]) {
        const pages = []
        for (let index = 0; index < document.numPages; index++) {
          const page = await document.getPage(index + 1)
          const view = page.getViewport({ scale })
          const [content, operators] = await Promise.all([page.getTextContent(), page.getOperatorList()])
          const items = selectionTextItems(content.items.filter(item => 'str' in item), operators, OPS)
          const fonts = {}
          for (const id of new Set(items.map(item => item.fontName))) if (page.commonObjs.has(id)) {
            const font = page.commonObjs.get(id)
            fonts[id] = { name: font.name, native: nativeTextFont(font, normalizeUnicode) }
          }
          const graphics = pageGraphics(operators, view.transform, OPS)
          const base = textItemsToWordBoxes(reverseItems ? [...items].reverse() : items, content.styles, view.transform,
            fonts, undefined, graphics, words => classifyPageMargins(words, view, graphics, [], index === 0))
          const visuals = detectPageVisuals(base, graphics, view)
          pages.push({ pageIndex: index, visuals, words: isolateVisualWords(base, visuals) })
        }
        if (kind === 'algorithms') {
          const listing = pages[1]
          assert.deepEqual(listing.visuals.map(({ label, kind }) => [label, kind]), [['Algorithm 1', 'algorithm'], ['Algorithm II', 'algorithm']])
          assert.equal(listing.words.find(word => word.text === 'Ordinary')?.visualRegion, undefined)
          assert.equal(listing.words.find(word => word.text.startsWith('Require'))?.visualRegion, 1)
          assert.ok(listing.words.filter(word => word.tableCell !== undefined).length === 0)
          assert.deepEqual(pages[2].visuals.map(({ label, kind }) => [label, kind]), [['Algoritmo 3', 'algorithm']])
          assert.equal(pages[2].words.find(word => word.text === 'Check')?.visualRegion, 0)
          const index = indexVisualReferences(pages)
          const links = visualReferenceMatches(pages[0].words, index, 0)
          assert.deepEqual(links.map(link => link.target.label), ['Algorithm 1', 'Algorithm II', 'Algoritmo 3'])
          assert.equal(visualReferenceMatches(listing.words, index, 1).length, 0)
          report.algorithmLayouts++
          report.bodyLinks += links.length
          continue
        }
        const { words, visuals } = pages[0]
        const at = (x, y, anchor) => textCaretAtPoint(words, { x: x * scale, y: y * scale }, anchor)
        const location = `${kind} at ${scale} reversed=${reverseItems}`
        if (kind.startsWith('table')) {
          const table = visuals.find(visual => visual.kind === 'table')
          assert.equal(table?.cells?.length, 11, location + ' complete grid with merged cells')
          const rightCell = words[at(285, 365).wordIndex].tableCell
          assert.notEqual(rightCell, undefined, location + ' right-hand anchor')
          assert.notEqual(words[at(160, 390).wordIndex].tableCell, rightCell, location + ' adjacent cell remains independent')
          for (const [ax, ay, bx, by] of [[285, 365, 160, 456], [460, 521, 155, 314], [160, 390, 430, 495]]) {
            const anchor = at(ax, ay)
            const { tableCell, tableCellRect: bounds } = words[anchor.wordIndex]
            assert.ok(bounds, location + ' anchor is inside a recognized cell')
            const focus = at(bx, by, anchor)
            assert.equal(words[focus.wordIndex].tableCell, tableCell, location + ' drag stays in its starting cell')
            const selection = textSelectionBetween(words, anchor, focus)
            assert.ok(selection?.rects.length >= 2, location + ' multiline cell selection')
            assert.ok(selection.rects.every(rect => rect.x >= bounds.x - .01 && rect.y >= bounds.y - .01 &&
              rect.x + rect.width <= bounds.x + bounds.width + .01 && rect.y + rect.height <= bounds.y + bounds.height + .01),
            location + ' selected glyph boxes stay within all four edges')
            report.tableDrags++
          }
          report.tableLayouts++
          continue
        }
        const region = visuals.findIndex(visual => visual.label === (kind === 'figure archive' ? 'Fig. 7' : 'Fig. 3'))
        assert.ok(region >= 0, location)
        assert.ok(visuals[region].rect.width / scale >= 510, location + ' complete caption width')
        for (const [ax, ay, bx, by] of [[221, 377, 98, 122], [98, 122, 221, 377]]) {
          const anchor = at(ax, ay)
          const focus = at(bx, by, anchor)
          assert.equal(words[anchor?.wordIndex]?.visualRegion, region, location + ' anchor')
          assert.equal(words[focus?.wordIndex]?.visualRegion, region, location + ' focus')
          const selection = textSelectionBetween(words, anchor, focus)
          assert.ok(selection?.rects.some(rect => rect.y / scale < 135 && rect.x / scale < 160), location + ' reaches upper-left artwork')
          assert.ok(selection.rects.some(rect => (rect.x + rect.width) / scale > 520 && rect.y / scale > 350), location + ' selects across the right side of the caption')
          report.figureDrags++
        }
        const body = at(56, 413)
        assert.equal(words[body?.wordIndex]?.visualRegion, undefined, location + ' body anchor')
        assert.equal(words[at(98, 122, body)?.wordIndex]?.visualRegion, undefined, location + ' body drags skip artwork')
        report.figureLayouts++
      }
      assert.ok(fs.readFileSync(file).equals(data), kind + ' input was unchanged')
    } finally { await task.destroy() }
  }
  for (const text of ['See Alg. II', '如算法2所示', 'アルゴリズム2に示す', 'Алгоритм 2', 'الخوارزمية ٢', 'Algoritmo 2', 'Algorithme 2', 'Algorithmus 2', '알고리즘 2']) {
    assert.equal(visualReferences(text)[0]?.kind, 'algorithm', text)
  }
  assert.equal(captionLabel('Algorithm 2 returns a scalar.'), undefined)
  console.log(report)
}

module.exports = { algorithmFixture, archive, tableArchive, figureOriginal, tableOriginal }
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1 })
