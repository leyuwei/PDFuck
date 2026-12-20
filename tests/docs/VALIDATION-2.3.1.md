# PDFuck 2.3.1 定向验收

## 修复清单

- 「返回跳转前」按钮随内容占高，窄阅读区的长译文可换行。点击后恢复跳转前的页码与滚动位置。
- 功能引导的步骤标题、引导进度和「跳过引导」固定在顶部。正文独立滚动，标题和操作随界面字号增长，并跟随阿拉伯语的从右向左布局。
- 图表预览的标题与「跳转到图表」在窄浮窗中可换行，仍可看到页码和关闭按钮。
- 阅读区的分析提示、临时文件提示和返回按钮各自保留内容所需的高度，依次排列。

## 新增界面测试

用两页合成 PDF 触发图表预览、跳转和返回。欢迎引导和返回按钮共检查十语言、明暗主题和四档字号的 80 组组合。另测德语和阿拉伯语练习态、收起与展开、正文滚动时标题固定、键盘关闭、图表预览窄宽度，以及阅读提示与返回按钮同时出现的布局。用文本边界验证实际字形是否完整显示。

```powershell
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.3.1-floating-ui.cjs
node scripts/prepare-qpdf.cjs
npm run render:windows-installer
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.1-floating-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.1
git diff --check
```

## Windows x64 成品核验

类型检查、生产构建和新增界面专项均通过。源码构建与 Windows 解包成品各通过 80 组欢迎引导与返回按钮检查，以及 2 组练习引导检查。打包核验确认了版本、201 个包内构建文件、NSIS 内嵌程序、x64 架构和更新摘要。便携版实际启动成功，两个 EXE 均未签名。安装版验收范围为内嵌载荷。本轮交付面向 Windows x64。

界面检查结果和截图分别写入 `tests/output/release-2.3.1/source` 与 `tests/output/release-2.3.1/packaged`。签名状态与 SHA-256 见 `release/PDFuck-2.3.1-Windows-release.json` 和 `release/PDFuck-2.3.1-Windows-SHA256SUMS.txt`。
