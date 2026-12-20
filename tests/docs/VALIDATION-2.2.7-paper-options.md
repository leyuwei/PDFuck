# PDFuck 2.2.7 打印选项验收

本轮保留 2.2.7 版本号。打印设置的「纸张设置」新增「灰度打印」和「倒序打印」，两个选项默认关闭，使用现有主题和界面字号。

- 灰度同时应用于打印预览和送印。Windows 原生驱动由 PDFium 渲染灰度，兼容 IPP 队列优先使用设备声明的灰度光栅格式，支持 RGB 的队列可以承载等值的灰度通道。macOS 在生成送印图像时转换像素，并传递 CUPS 单色选项。见 [PDFium 渲染标记](https://pdfium.googlesource.com/pdfium/+/refs/heads/main/public/fpdfview.h)。
- 倒序重排纸张。单面反向送页，N 合一保留每面的内部布局，双面保留原来的正反配对。五页双面从第 5 页及其空白背面开始，再送第 3/4 页和第 1/2 页。纸张统计显示三张，预览可翻看六面。手动双面正面或背面各用当前倒序选项。
- 窄窗下的打印标题按钮位于背景拖动层之上，纸张设置的开关随预置字号换行。

定向测试覆盖本轮新增项。7 项单元测试通过，Electron 界面通过 32 组语言、主题、字号组合，确认灰度预览、双面倒序的空白背面、成品 PDF 页序和手动双面顺序。Microsoft Print to PDF 的红、绿方块输出为两个不同的灰度等级。Windows 重新生成同版本安装版、便携版和 SHA-256，验收包内生产文件及新版新增项。当前环境未进行 macOS 实机打印、打包或实体打印，README 保持原样。

```powershell
node tests/scripts/run-vitest.cjs run tests/unit/main/print-paper-options.test.ts tests/unit/renderer/src/lib/print-gray-pixels.test.ts
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/print-paper-options-ui.cjs
node_modules/.bin/electron.cmd tests/scripts/print-grayscale-windows-virtual.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path -LiteralPath 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/print-paper-options-ui.cjs
$env:PDFUCK_PRINT_TEST_ASAR = (Resolve-Path -LiteralPath 'release/win-unpacked/resources/app.asar').Path
node_modules/.bin/electron.cmd tests/scripts/print-grayscale-windows-virtual.cjs
node tests/scripts/print-document-package-check.cjs --assets-only
```
