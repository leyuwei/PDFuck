# PDFuck 2.3.0 验收

## 改动与验证

- 接续表格顶边缺失时，根据成组竖线的近页顶起点和第一条公共收底横线恢复单元格。原件与脱密夹具分别在三种缩放和两种文字输入顺序下做 48 组拖选。Electron 窗口额外执行两次实际鼠标跨格拖选。
- 页面管理的详情栏在预览上方提供前插、后插空白页操作，空白页取所选页的可见尺寸及方向。统一缩放提供 50%、75%、100%、125%、150% 和 200% 六档。新测试验证了预览缩放、前后插入、取消、保存后回读、旋转页面尺寸、撤销重做，以及 QPDF 按需读取路径。
- 缓存设置入口及弹窗按钮用常规字重。浮窗标题栏的关闭与最小化按钮在悬停或键盘聚焦时显示描边。新增界面测试覆盖这些状态、十语言、明暗主题和四档预置字号，共 80 组。
- macOS 自动安装在退出前检查 DMG 中的应用标识、版本、签名和 CPU 架构。架构检查使用系统 `file`，安装脚本保留日志。测试覆盖安装预检失败、退出后启动、隔离路径和 Windows Shell 启动及取消提权。Office 测试覆盖 Homebrew 路径、打开临时副本、PowerPoint 到 Keynote 的回退及缺少转换器。

## 脱密夹具

`tests/fixtures/154509eadd15468a84ea2631a441658a.pdf` 是一页合成版式。保留表格线段及文字坐标，换用合成文字、数字和嵌入字体。重建时检查了 37 行原文，确认没有图片、链接、批注、附件、控件和原始元数据，同时比对原件的 SHA-256。夹具哈希见 `tests/fixtures/sanitization-manifest.json`。

## Windows 打包与核验

新增的五项单测、48 组 PDF 拖选、源码及解包程序的新增界面测试、类型检查和生产构建均通过。便携版已实际启动。核验了 201 个包内构建文件、NSIS 内嵌的应用二进制和 `app.asar`，以及 `latest.yml` 中的更新包摘要。安装版和便携版均未签名。Windows Shell 的安装启动及拒绝提权由测试模拟，未改动本机已有安装。

图表识别与框选重跑 550 项历史单测，2.2.7 与 2.3.0 均为 521 通过、28 失败、1 跳过，失败用例名称一致。89 个历史脚本中 34 通过、40 退出失败、8 超时、7 缺样本或前置输出。已用 2.2.7 基线重跑每个未通过的脚本，未发现基线通过而本版失败的项目。

```powershell
node scripts/prepare-qpdf.cjs
node tests/scripts/run-vitest.cjs run release-2.3.0-platform release-2.3.0-pages
node tests/scripts/release-2.3.0-table.cjs
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.3.0-ui.cjs
node tests/scripts/release-2.2.0-visual-history.cjs <已构建的 2.2.7 基线目录> --2.3.0
npm run render:windows-installer
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.0-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.0
```

设置 `PDFUCK_230_TABLE_ORIGINAL` 可让 PDF 专项同时测试私有原件。报告写入 `tests/output/release-2.3.0`，成品发布记录和校验清单位于 `release`。

## macOS 打包与待实机验证项

本轮工作区为 Windows，尚无可用的 macOS 构建环境。待在 Mac 上按打包指引第 6 节生成 APP、DMG 和 ZIP，并核对自动化授权声明。本轮只在 Windows 执行可移植的 updater 和 Office 定向测试。

```bash
npm run typecheck
npx --no-install electron-vite build
npm run render:dmg-background
npx --no-install electron-builder --mac dir --config.electronDist=node_modules/electron/dist --publish never
APP=release/mac-arm64/PDFuck.app
# Intel 构建的 APP 通常位于 release/mac。没有 Developer ID 时进行 ad-hoc 签名。
codesign --force --deep --sign - "$APP"
codesign --force --sign - --entitlements resources/entitlements.mac.plist "$APP"
codesign --verify --deep --strict "$APP"
codesign -d --entitlements - "$APP"
npx --no-install electron-builder --prepackaged "$APP" --mac dmg --publish never
ditto -c -k --keepParent "$APP" release/PDFuck-2.3.0-macOS.zip
hdiutil verify release/PDFuck-2.3.0-macOS.dmg
PDFUCK_SMOKE_EXECUTABLE="$PWD/$APP/Contents/MacOS/PDFuck" node tests/scripts/release-2.3.0-ui.cjs
shasum -a 256 release/PDFuck-2.3.0-macOS.{dmg,zip}
```

在 Mac 验收时，通过安装副本测试从 2.3.0 启动后续版本更新，覆盖正常重启、拒绝权限、错误镜像和未保存文档取消。用本地 PPTX 和 DOCX 分别测试拖入确认后转换、LibreOffice 和系统自动化两条路径，并在办公软件保留一个已打开的文档核对其状态。

## 浮窗布局修订

- 主题色、纸张背景选择窗使用共用标题栏和独立内容滚动区。标题栏贴合外框。浮窗内容统一采用 16 CSS 像素内边距，页面管理、打印、画板等分栏窗口在各自区域应用该间距。
- 打开文档、文字编辑、页码、选页导出、合并、密码、更新、翻译设置等浮窗补齐标题栏关闭按钮。关闭调用原有取消或稍后处理动作。警告和错误弹窗保留明确的确认、取消或保存操作。
- 颜色和语言选择器共用 SVG 展开箭头。展开后箭头翻转，遵循系统的减少动画设置。深色主题的颜色输入区和阿拉伯语环境的十六进制颜色显示一并核对。

```powershell
node tests/scripts/run-vitest.cjs run FloatingDismiss230
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.3.0-floating-ui.cjs
node tests/scripts/release-2.3.0-ui.cjs
node tests/scripts/release-2.2.4-resize-ui.cjs
node tests/scripts/release-2.2.4-ui.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.0-floating-ui.cjs
node tests/scripts/release-2.3.0-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.0 --floating
```

关闭行为测试覆盖 11 类新增或补齐关闭的窗口及 3 类警告。源码和 Windows 解包成品均通过 14 类窗口的边距与关闭测试，以及两种颜色浮窗的 160 组语言、主题和字号组合。源码额外重跑 9 项窗口缩放，以及续表、图表预览和算法跳转专项。便携版已实际启动，201 个包内构建文件和 NSIS 内嵌应用通过比对，发布摘要和 SHA-256 清单已更新。截图和界面报告位于 `tests/output/release-2.3.0-floating`。

## 批注建议与浮窗底栏修订

- 编辑批注的「生成 AI 修改建议」位于正文滚动区，与批注编辑区及原文卡片共用左右边界。取消与确定位于固定底栏，和滚动区之间有分隔线及 12 CSS 像素的上方间距。
- 内嵌建议填满窗口内容宽度。原文、自动上下文、手动补充和提示词共用外层滚动区。进入建议页从顶部开始，返回或按 Escape 保留编辑草稿。
- 浮窗的固定底栏统一使用分隔线和上方间距，随内容滚动的操作组与前项保留段间距。打印、页面管理、缓存、翻译设置、画板等窗口已实测。
- 初版 Windows 2.3.0 可复现 AI 入口位于固定底栏的问题。修订后的定向测试覆盖长原文、宽窄窗口、中德阿三种界面语言、明暗主题、重复进入建议及草稿返回。四项相关批注单测通过。完整对话框单测与 `b649103` 普通源码快照均为 14 项通过、8 项失败，失败名称相同。

```powershell
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.3.0-annotation-layout.cjs
node tests/scripts/release-2.3.0-floating-ui.cjs
node tests/scripts/release-2.3.0-ui.cjs
node tests/scripts/release-2.2.4-resize-ui.cjs
node tests/scripts/release-2.2.0-visual-references-ui.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.0-annotation-layout.cjs
node tests/scripts/release-2.3.0-floating-ui.cjs
node tests/scripts/release-2.3.0-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.0 --floating --annotation
```

源码与 Windows 解包成品各通过 6 组批注建议布局、6 次返回并保留草稿和 6 次重新进入。另验收 14 类浮窗，其中 11 类带操作区的窗口通过间距测量。安装包内嵌应用和更新摘要已复核，便携版已实际启动。长原文由测试脚本生成。截图和对话框单测对照位于 `tests/output/release-2.3.0-annotation`。本轮清理了临时 Git worktree，历史回归报告仍保存在主工作目录。

## PDF 文字光标修订

点击文字放置光标后，左右键按字符移动，上下键沿行移动。连续上下移动会保留目标横坐标，遇到较短的行会先停在该行末尾。鼠标拖选及双击选词后，左右键收起选区并定位到对应端点。Shift 与方向键可扩选，已有的复制快捷键仍可用。用可横向与纵向滚动的三页合成 PDF 验证四个方向键、跨页拖选、复制和无光标时的滚动。

```powershell
node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/text-layout.test.ts -t 'moves vertically|skips fragments'
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.3.0-pdf-caret-ui.cjs
node tests/scripts/release-2.3.0-table.cjs
node tests/scripts/release-2.2.0-visual-references-ui.cjs
node tests/scripts/release-2.3.0-ui.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.0-pdf-caret-ui.cjs
node tests/scripts/release-2.3.0-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.0 --caret
```

旧版 Windows 包可复现下方向键无法移动光标。两项新增文字布局测试、31 项图表与选区单测、24 组续表拖选和图表引用界面回归通过。文字布局全文件有 7 项失败，在修改前的源码快照上也出现这 7 项。早期跨页脚本在 Windows 使用 `Meta+C`，新脚本按平台选择复制快捷键，并实测跨页拖选后的光标定位。键盘操作记录位于 `tests/output/release-2.3.0-caret`。

Windows x64 源码构建及解包成品均通过键盘专项。安装包的内嵌应用、201 个构建文件和更新摘要比对通过，未签名便携版已实际启动。安装包和便携版的 SHA-256 位于 `release/PDFuck-2.3.0-Windows-SHA256SUMS.txt`。

## 批注列表键盘修订

点击批注行或用 Tab 聚焦列表后，上下键切换到相邻批注，焦点、列表选中项和 PDF 定位同步更新。到达首尾时停在当前条目。聚焦批注内容时可按 Enter 打开编辑，编辑区中的方向键沿用文字输入行为。

使用两页含 12 条批注的合成 PDF 验证。旧版从第一条按下方向键时仍停留在第一条。批注面板单测覆盖双击打开编辑，以及鼠标选中时保持列表位置。脚本记录保存在 `tests/output/release-2.3.0-annotation-keys`。

```powershell
npm run typecheck
node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/components/AnnotationPanel.test.tsx
npx --no-install electron-vite build
node tests/scripts/release-2.3.0-annotation-keys.cjs
node tests/scripts/release-2.3.0-annotation-layout.cjs
node tests/scripts/release-2.3.0-pdf-caret-ui.cjs
node tests/scripts/release-2.3.0-ui.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.0-annotation-keys.cjs
node tests/scripts/release-2.3.0-annotation-layout.cjs
node tests/scripts/release-2.3.0-pdf-caret-ui.cjs
node tests/scripts/release-2.3.0-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.0 --annotation --caret --annotation-keys
```

源码和 Windows 解包成品通过上述四个界面脚本。额外从历史界面脚本单独重跑了批注列表部分，正反向拖选、列表自动滚动、跨页删除、撤销及重做通过。安装包内嵌应用、201 个构建文件和更新摘要已核对，便携版启动通过。安装版和便携版均为未签名的 Windows x64 构建。

## 内存管理与界面边界修订

- 导航栏内存环按应用进程工作集的估算值显示占设备物理内存比例，每 5 秒采样一次。持续偏高时清理闲置渲染缓存，自动清理之间至少间隔两分钟。可以手动清理，或主动关闭已保存的后台标签页。当前标签页、未保存文档和正在处理的文档继续打开。
- 内存管理浮窗复用共用标题栏和滚动区，内容与固定底栏使用 16 CSS 像素的左右内边距，底栏按钮距滚动区域至少 12 CSS 像素。
- 按钮标签超宽时使用单行省略，悬浮提示显示完整文字。批注提示在 PDF 页面与阅读视图的可见交集里定位，长内容可滚动。

```powershell
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.3.0-memory-ui.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.0-memory-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.0 --memory-ui
```

源码和 Windows 解包成品均通过新增专项。测试覆盖真实内存读数、模拟持续内存压力、手动清理、关闭已保存后台标签页、保留未保存内容、浮窗内边距、四种语言与字号组合中的按钮提示，以及页面对角边缘的批注提示。安装包内嵌应用、201 个构建文件和更新摘要已核对，便携版启动通过。界面报告和截图位于 `tests/output/release-2.3.0-memory-ui`。

## 浮窗缩放与单行标题修订

- 独立浮窗可拖四边和角落，角落提供可见拖柄。已手动调整的尺寸和位置沿用各窗口现有的存储键，在主窗口变窄时会重新限制在可见区域内。新建文档、打印和文档归档也接入同一套调整逻辑。引导卡和依附于页面的预览沿用各自的位置约束，可拖动角落。
- 主标题保持单行。保留的副标题跟随主标题，空间不足时省略。关闭等操作按钮仍在标题栏内，正文滚动和底部操作区沿用共用布局。

```powershell
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.3.0-window-resize.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.0-window-resize.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.0 --window-resize
```

新增专项覆盖浮窗边缘与角落、保存尺寸、主窗口缩小、批注草稿，以及中文、德文、俄文和阿拉伯文搭配四档字号与深浅主题。界面报告与截图位于 `tests/output/release-2.3.0-window-resize`。

源码与 Windows 解包成品均通过新增专项，覆盖 18 类独立浮窗及 3 类贴附窗口。安装包内嵌应用、201 个构建文件和更新摘要核对通过，便携版已实际启动。

## 提示框尺寸修订

关闭前保存、普通确认、错误提示、另存位置提示、PDF 密码验证和本机安全存储提示使用固定尺寸。窗口仍随内容、字号和视口调整默认布局，长错误信息可滚动。标题栏仍可拖动，历史缩放尺寸不再应用到这些提示框。编辑、管理、预览和长内容窗口继续支持缩放。

```powershell
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.3.0-fixed-prompts.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.0-fixed-prompts.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.0 --fixed-prompts
```

新增专项使用深色主题、阿拉伯语和最大字号实测六类提示框，同时核对关闭取消后批注仍在、错误长文可滚动，以及内存管理和全文审阅须知仍可缩放。界面报告位于 `tests/output/release-2.3.0-fixed-prompts`。

## 浮窗内容布局修订

界面字号、新建文档、主题色、纸张背景和内存管理忽略旧版保存的尺寸，仍可通过标题栏移动。打开文档的最近文件列表、关于的概览和更新说明、导出的页面选择网格随浮窗伸缩，操作区固定在底部。浮窗副标题使用常规字重，书签识别图标在标题栏垂直居中，跟随语言方向放在标题起始侧。

```powershell
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.3.0-dialog-layout.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.0-dialog-layout.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.0 --dialog-layout
```

专项覆盖有内容与空的最近文件列表、无法检查更新与长更新说明、窄窗口中的页面选择滚动和副标题字重。图标对齐用英语浅色小字号与阿拉伯语深色最大字号组合验证。报告位于 `tests/output/release-2.3.0-dialog-layout`。

源码与 Windows 解包成品均通过专项。安装包内嵌应用、201 个构建文件和更新摘要核对通过，便携版已实际启动。
