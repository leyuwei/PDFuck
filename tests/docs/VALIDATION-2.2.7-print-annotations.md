# PDFuck 2.2.7 打印批注痕迹验收

本轮保留 2.2.7 版本号，在打印窗口的「纸张设置」新增默认关闭的「打印批注痕迹」。

- 开启后，原位打印高亮、删除线、文本替换的标记、下划线、插入标记、自由位置批注标记及墨迹。复用文档保存的批注外观，并补绘常见的无外观标记。普通和大文件共用选项，打印预览随设置变化。
- 关闭时，打印保留填好的表单及作为页面内容添加的文字、图片、形状、页码和水印。输出使用临时副本，原 PDF 的批注和页面内容可以继续编辑。
- 原位打印沿用纸张尺寸、N 合一、双面、灰度和倒序的同一份排版结果。

## 验收

仅执行本轮新增测试。5 项单元测试覆盖 IPC 选项、应用内批注、原生墨迹、隐藏批注、表单、空白页和范围渲染选择。Electron 测试检查十种语言、开关与预览联动，以及实际送印 PDF 在开启和关闭时的 14 处像素。Windows 安装版和便携版核验包内资源及 SHA-256。成品验收使用虚拟队列，未操作实体打印机。当前环境未生成 macOS 安装包，未进行 Mac 实机打印。README 保持原样。

```powershell
node tests/scripts/run-vitest.cjs run tests/unit/main/print-annotation-options.test.ts tests/unit/renderer/src/lib/print-review-marks.test.ts
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/print-review-marks-ui.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path -LiteralPath 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/print-review-marks-ui.cjs
node tests/scripts/print-document-package-check.cjs --assets-only
```
