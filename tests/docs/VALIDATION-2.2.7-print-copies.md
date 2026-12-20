# PDFuck 2.2.7 双面多份打印验收

macOS 原先只准备一份打印数据，并向 CUPS 传递份数。部分光栅后端可能将份数重置为 1，造成队列接受作业后只输出一份。

多份作业现在按排版完成后的页序组装所有副本，并向 CUPS 一次提交。长边和短边双面的奇数面作业只在相邻副本之间补空白背面，使每份从新纸正面开始。普通驱动的 PDF 路径和 AirPrint 的 URF 路径共用这一步。AirPrint 光栅头声明页数且少于已组装的面数时，应用在送入队列前报告错误。打印窗口的多份总用纸量和份数准备失败提示支持十种界面语言。

## 本轮测试

- 13 项定向单元测试覆盖单份、多份、99 份上限、单双面、奇偶面、横向纸张和分批页序。macOS 用真实 QPDF 处理合成文档并模拟 CUPS，包含 AirPrint 报告页数不足和准备失败的用例。Windows GDI 模拟验证长边和短边双面三份页序，附十种语言的文案检查。
- Windows IPP 回环用真实 Electron 打印进程与 PDFium。两批共三面打印三份，模拟设备收到一个长边双面作业，依次解码出三份完整内容与两张空白背面。源码构建和 Windows 包内打印进程使用相同的新增用例。
- Windows x64 安装版、便携版和包内资源核验通过。测试没有操作实体打印机。当前 Windows 主机的 electron-builder 拒绝生成 macOS 应用，macOS 安装包和实机出纸仍待在 Mac 上验证。README 保持原样。

```powershell
node tests/scripts/run-vitest.cjs run tests/unit/main/print-document-job.test.ts tests/unit/renderer/src/lib/print-document-raster.test.ts -t 'software-collated duplex copies|leaves duplex copy boundaries'
npm run typecheck
npx --no-install electron-vite build
node node_modules/electron/cli.js tests/scripts/print-ipp-real-pipeline.cjs --duplex-copies
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_PRINT_TEST_ASAR = (Resolve-Path -LiteralPath 'release/win-unpacked/resources/app.asar').Path
node node_modules/electron/cli.js tests/scripts/print-ipp-real-pipeline.cjs --duplex-copies
node tests/scripts/print-document-package-check.cjs --assets-only
```
