const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', 'node_modules', 'windows-pdf-printer-native')
if (!fs.existsSync(root)) process.exit(0)

const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
if (manifest.version !== '2.1.1') throw new Error(`Unsupported windows-pdf-printer-native version: ${manifest.version}`)

const files = []
function collect(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const target = path.join(directory, entry.name)
    if (entry.isDirectory()) collect(target)
    else if (entry.isFile() && entry.name.endsWith('.js')) files.push(target)
  }
}
collect(path.join(root, 'lib'))

let changed = 0
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8')
  let patched = source.replace(/((?:from\s+|import\s*\()(['"]))(\.{1,2}\/[^'"]+)(\2\)?)/g, (match, prefix, quote, specifier, suffix) => {
    if (/\.(?:js|json|node)$/i.test(specifier)) return match
    const resolved = path.resolve(path.dirname(file), specifier)
    if (fs.existsSync(`${resolved}.js`)) return `${prefix}${specifier}.js${suffix}`
    if (fs.existsSync(path.join(resolved, 'index.js'))) return `${prefix}${specifier}/index.js${suffix}`
    return match
  })
  if (path.basename(file) === 'windows-printer.adapter.js') {
    // With positive source and destination sizes, a negative scan-line count signals GDI_ERROR.
    patched = patched.replace('if (result === 0) {', 'if (result <= 0) {')
      .replace('renderDpi, printerDpiX, printerDpiY) {', 'renderDpi, printerDpiX, printerDpiY, grayscale = false) {')
      .replace('backgroundColor: 0xFFFFFFFF\n', 'backgroundColor: 0xFFFFFFFF,\n            grayscale\n')
    if (!patched.includes('printerDpiY, grayscale = false)') || !patched.includes('            grayscale\n')) {
      throw new Error('Could not enable grayscale in the Windows printer adapter')
    }
  }
  if (path.basename(file) === 'pdf-render.service.js') {
    patched = patched.replace('this.pdfium.FPDF_PRINTING | this.pdfium.FPDF_ANNOT // flags',
      'this.pdfium.FPDF_PRINTING | this.pdfium.FPDF_ANNOT | (options.grayscale ? this.pdfium.FPDF_GRAYSCALE : 0) // flags')
    if (!patched.includes('options.grayscale ? this.pdfium.FPDF_GRAYSCALE')) {
      throw new Error('Could not enable grayscale in the PDFium renderer')
    }
  }
  if (patched !== source) {
    fs.writeFileSync(file, patched)
    changed += 1
  }
}

console.log(`windows-pdf-printer-native ESM compatibility: ${changed ? `${changed} file(s) patched` : 'already patched'}`)
