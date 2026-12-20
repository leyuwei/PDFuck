# PDFuck 2.3.2 定向验收

## 2.3.2 补充修正

- 页间菜单在十种界面语言中使用“插入空白页”的操作文案，缩略图继续显示页面名称。
- 打印机设置按钮的标签沿用打印设置的字体和小字号。新增“无边距”预设，正好填充取宽、高适配比例中较小的一项。测试覆盖超宽和超长页面、零边距、原始宽高比以及单张预览。
- 锚点按钮放在标签旁，页边距下方留出间距，只显示多页打印复选框。界面专项同时检查复选框显隐与打印预览翻页。
- 鼠标离开文件名区域后隐藏复制按钮，键盘聚焦时也可使用。标题文字继续使用原生拖动区域，悬浮时只有独立复制按钮接收点击。[Electron 拖动区域](https://www.electronjs.org/docs/latest/tutorial/custom-window-interactions)
- 版本维持 2.3.2。补充单元验收按用例名称筛选，仅运行缩放、零边距和十语言文案共 4 项。沿用下方的界面及成品验收。旧版同名安装包和便携包已备份到 `release/backups`。

## 交互与输出

- 浮窗按可移动空间的比例记忆位置，并迁移旧版保存的坐标。缩小主窗口后拖动标题栏时，浮窗保持拖动开始时的宽高。标题栏操作提示需要在实际按钮上停留或通过 Tab 导航触发。滚动文件名可以用于拖动主窗口，复制按钮仍可单独点击。
- 页面管理的页间菜单可插入空白页和标记多个切分点。红线跟随其后的页面。保存时选择目录和基础名称，生成带序号的 PDF。取消保存后可继续编辑或再次保存。测试确认原文件内容未被覆盖。
- 框选新增与跨栏公式紧邻的长横线判断。新增用例覆盖截图所示的反向跨栏拖选、单独选择公式，以及普通正文和带表格、图注的页面。用合成页面复现截图中的结构。
- 打印新增 25–1200 mm 自定义纸张、适合宽度、适合高度和正好填充。当前锚点在主面板中显示，九宫格点开后选择。裁切提醒可开启多页打印，按行输出超出区域，可设置预设或自定义边距。测试核对 Windows DEVMODE 和 macOS CUPS 的自定义纸张参数。[Windows DEVMODE](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/ns-wingdi-devmodea) · [CUPS 打印选项](https://openprinting.github.io/cups/doc/options.html)
- 审查共用标题栏的图标槽，并测量打印、缓存、书签识别、页码、水印和页面管理窗口的标题图标对齐。打印增加阿拉伯语深色验证，检查二级浮窗、图标与大字号文本。字号控件和语言控件在四档字号下等高。
- Windows 更新会打开已有确认流程的 NSIS 安装器。macOS 更新脚本在验证镜像后、替换应用前关闭仍运行的 PDFuck 实例。macOS 脚本通过定向逻辑和 Bash 语法检查。

## 验收命令

```powershell
npm run typecheck
node tests/scripts/run-vitest.cjs run tests/unit/main/release-2.3.2.test.ts -t "fits width or height|fills to the|translates the new controls"
npx --no-install electron-vite build
node tests/scripts/release-2.3.2-ui.cjs
node scripts/prepare-qpdf.cjs
npm run render:windows-installer
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.2-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.2
git diff --check
```

仅运行本轮新增专项。Windows 结果记录在 `tests/output/release-2.3.2` 和 `release/PDFuck-2.3.2-Windows-release.json`。Windows 安装版的验收范围为内嵌载荷，整机覆盖更新与实体打印需在相应设备上验证。macOS 镜像需用 Mac 构建和实测。
