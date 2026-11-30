# PDFuck 2.2.4 验收

## 框选与图表关联

- 跨栏图注在行内数学字符后被拆成了多个 PDF 文本片段。图 3 的后半行和续行现在随图注归组，可从最后一行向左上角拖入图内文字，也可反向拖选。相邻正文仍按原阅读顺序框选。
- 第二份原件用多个填充矩形组成表格框线，其中部分短竖线连接相邻行。表格识别保留这些连接段，恢复 11 个单元格，包含左侧跨行合并格。实际鼠标拖出左右及上下边界时，选区都留在起点所在单元格。
- 具备边线或有连贯伪代码的编号算法可出现在现有图表索引中。正文引用沿用图表预览、跳转和返回位置。专项生成标题在上、标题在下及无边线的三种算法版式，检查普通正文、缺失目标、跨页和多语言标记。已有公开脱密夹具没有可核对的算法原标签，算法专项使用合成内容。
- 原件只读。测试夹具为 `0cfe6596149f4d66bfaea668955c783b.pdf` 和 `e0e1f40e6e7f42d097c964118c7926c0.pdf`。正文和字形均用合成内容替换，分别保留中性占位框和中性框线，去除了原图像、链接、批注、附件和文档属性。两份夹具记入 `tests/fixtures/sanitization-manifest.json`。

## 窗口与交付

标题栏共用文档备忘的底色、边线、正文档字号和约 33 CSS 像素高度。源码窗口及解包程序验证浅色和深色主题、十种语言和四档预置字号，共 80 个组合，含阿拉伯语从右至左排版。

```powershell
$env:PDFUCK_224_TABLE_ORIGINAL = 'C:/Users/Yuwei Le/Desktop/document.pdf'
node tests/scripts/release-2.2.4-pdf.cjs
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.2.4-ui.cjs
Remove-Item Env:PDFUCK_224_TABLE_ORIGINAL
git diff --check
npm run render:windows-installer
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.2.4-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs
```

首份图 3 原件在同一路径被第二份原件替换前已单独验证。若另存有首份原件，可通过 `PDFUCK_224_FIGURE_ORIGINAL` 指定其路径。历史窗口与 PDF 回归通过 `node tests/scripts/release-2.2.0-visual-history.cjs <已构建的 2.2.3 参考工作树> --2.2.4` 运行。报告和逐项日志位于 `tests/output/release-2.2.4`。

2026-11-30 的历史回归中，526 项相关单测在 2.2.3 和 2.2.4 上均为 493 项通过、32 项失败和 1 项跳过，失败测试名称一致。78 个历史脚本中有 27 个通过，37 个退出失败、7 个缺少样本或前置输出、7 个超时。对未通过的脚本重跑同一 2.2.3 基线，未发现基线通过而本版失败的脚本。历史失败涉及脱密前的文字匹配、缺失的原件和固有窗口脚本问题，详见 `history/results.json` 及对应日志。

新增 PDF 专项通过 12 组表格布局和 36 次格内拖选，覆盖第二份原件和脱密夹具。三种算法版式在六组布局中解析出共 18 个正文关联。源码与解包程序均通过 80 组标题布局及三次算法预览跳转。安装程序提取出的可执行文件和 `app.asar` 与验收程序逐字节一致，另比对了包内 199 个构建文件、更新摘要和版本号。便携版实际启动并打开约 33 像素的关于窗口。两份 Windows 成品的签名状态均为 `NotSigned`，SHA-256 和发布记录位于 `release`。

## 浮窗尺寸修订

- 批注窗口的编辑区、Markdown 预览和分隔线随窗口宽高伸缩。确定和取消固定在底部，原文和长批注在中间滚动区内阅读。手动调整过的尺寸可以恢复。
- 翻译结果与 AI 润色、图片解读、全文评价、自动批注和修改建议优先把高度分给主要编辑或结果区域。AI 模型设置和确认窗口的操作区贴近底边。缓存设置按内容取高并限制最大高度。
- 共用浮窗逻辑只恢复手动尺寸或已保存的尺寸。应用窗口缩小时约束浮窗边界，恢复工作区尺寸后可重新使用原先的手动尺寸。

```powershell
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.2.4-resize-ui.cjs
node tests/scripts/release-2.2.4-ui.cjs
git diff --check
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.2.4-resize-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --resize
```

源码、解包程序截图及尺寸专项结果位于 `tests/output/release-2.2.4-resize`。

2026-11-30，18 项浮窗相关单测通过。源码与解包程序各通过 9 项布局专项，覆盖批注长文本、Markdown 和纯文本的宽高调整、尺寸恢复、深色阿拉伯语最大字号，以及搜索、文档备忘、画板、翻译和 AI 窗口的实际拖动。页面管理和缓存设置在 Windows 最小窗口尺寸下可访问底部操作。另通过批注格式及回复保存重开测试，以及上一轮图表、框选和 80 组标题布局测试。

安装包中的可执行文件和 `app.asar` 与解包验收程序逐字节一致，199 个构建文件通过比对。便携版实际启动并通过备忘编辑区缩放。安装版和便携版签名状态均为 `NotSigned`，修订后的哈希见 `release/PDFuck-2.2.4-Windows-SHA256SUMS.txt`。
