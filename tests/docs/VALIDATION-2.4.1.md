# PDFuck 2.4.1 页面文字编辑验收

## 范围

- 原生 PDF 字体即使缺少空格的绘制字形，仍按 PDF 的字符宽度推进。保留字体、坐标与文字匹配校验。
- 识别时按基线和水平位置整理中英文片段，避免段落框覆盖独立标签和上标。文字编辑时，与文本框相交的已添加图片临时淡显，退出该工具后恢复。图片内容和保存透明度保持不变。
- 工具栏按实际高度、可视区和预置字号换行或滚动。垃圾桶按钮删除整个文本框，清空后点“应用”也可删除。两种操作均沿用文档撤销记录。
- 仅运行 2.4.1 新增专项和交付检查，未运行历史测试集。测试使用本地 test.pdf 的临时副本。样本 SHA-256 为 `8650bba6946447bb10276f9cc7b668b974b5c18a7710cd3eb3b4d342fcaffb07`，仓库不包含样本。

## 复现命令

```powershell
node scripts/prepare-qpdf.cjs
npm run typecheck
node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.4.1.test.ts
npx --no-install electron-vite build
node tests/scripts/release-2.4.1-ui.cjs "$HOME/Desktop/test.pdf"
npm run render:windows-installer
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.4.1-ui.cjs "$HOME/Desktop/test.pdf"
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.4.1
git diff --check
```

## 核对项目

- 3 项单测覆盖中英文原文绑定、跨行合并边界和缺少空格字形时的多行删除。最后一项直接核对内容流中保留的相邻字符和位移。
- Electron 窗口专项在样本首页检查框间交叠、图片覆盖处的鼠标点击、字号显示、模拟失败后的提示与重试。把 Vol.47 No.7 改为 Vol.47 并保存，通过 PDF.js 回读。再删除该框、清空英文日期、删除中文标题并撤销和重做，保存后回读并确认刊名和中文卷期仍在。
- 界面检查轮换 10 种语言、浅深模式、4 种自定义强调色和 12/14/16/18 四档字号，共 10 组。未穷举所有组合。PDF.js 读取样本时会报告缺少 glyf 表并尝试恢复。
- 编辑依赖 PDF 文字层及原文映射。无文字层的扫描图片、转轮廓的文字不在本次验收范围内。未执行系统安装、卸载、文件关联变更或 macOS 构建。

## 结果

3 项单测、类型检查、生产构建和差异检查通过。源码构建与 Windows x64 解包程序分别通过以上窗口专项。便携版实际启动并显示 2.4.1。核对了 202 个生产文件、安装包内程序与 app.asar、版本及 latest.yml 更新摘要。两份 EXE 均未签名，SmartScreen 可能提示未知发布者。

交付目录为 release，绝对路径和各项 SHA-256 见 PDFuck-2.4.1-Windows-release.json 和 PDFuck-2.4.1-Windows-SHA256SUMS.txt。

## 2.4.1 同版本修订（双栏文字及原文移动）

本节对应重新生成的同名 Windows 安装包与便携版。上文记录首次交付。README 未变。

- 编辑框复用自动或手工栏界，避免邻栏的文字、引用和行末句号被合进当前段落。相邻的斜体与正文按基线和字距判断。统一的右边缘加首行缩进不再触发整段右对齐。边框移到文字外侧。
- 只改位置时，预览使用原页面绘制结果。第一次应用时从 PDF 提取所选字形及原字体资源，保留原文字矩阵、字距、字宽比例、上移量和常规填色，平移后仍是可提取文字。后续移动复用已保存的文字块。改动内容、调整尺寸或改字体时仍要重新排版。用户可以把框拖到其他内容上方，软件不会挪开相邻段落。
- 仅运行本次新增的 5 项单测、窗口专项和交付核对。两份历史样本只用作新增检查的输入。figure-label-protection-220.pdf 第 1 页和 3657778f5908b894acc031634ea41488.pdf 第 2 页核对非空白字符、原文片段和分栏。其余单测覆盖窄栏间隙、首行缩进、同一 TJ 指令内的局部移动。
- 窗口专项重新生成双栏 PDF 并连续移动右栏两次，每次保存后回读 8 行、48 个文字片段，比较内容、相对位置、宽度与矩阵，检查左栏原位保留。另在截图对应论文第 4 页的临时副本上核对 6 行、11 个片段及其余页面文字。原件 SHA-256 为 `32e2409565193a818bab37b10f2823ea929579090a7a9db3903e7bf2b54fa56a`，不随仓库分发。
- 文字比对以 PDF.js 可提取的文字为准，不覆盖扫描图、已转路径的文字或损坏的字符映射。窗口样本未覆盖特殊色彩空间或文字裁剪效果。

### 本次复现

```powershell
node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.4.1.test.ts -t columns
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.4.1-columns-ui.cjs
# 可选参数 $paper 为截图对应的本地论文路径
node tests/scripts/release-2.4.1-columns-ui.cjs "$paper"
npm run render:windows-installer
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.4.1-columns-ui.cjs
node tests/scripts/release-2.4.1-columns-ui.cjs "$paper"
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.4.1 --columns
git diff --check
```
### 本次结果

5 项新增单测、类型检查、直接生产构建及差异检查通过。源码构建和解包程序均完成上述双栏样本与论文副本的两次拖动、保存及回读。核对 202 个生产文件、安装包内程序与 app.asar 以及更新摘要，便携版实际启动并显示 2.4.1。交付 JSON 中 revision 为 two-column-native-move，列出了本次产物的路径、签名状态和 SHA-256。安装版和便携版均未签名，未执行整机安装或卸载。

## 2.4.1 同版本修订（主题与失效路径）

书签标题、页码、字号控件和悬停提示适配明暗主题，改善黑白强调色下的文字对比度。文件读取和打开所在目录遇到 ENOENT 或 ENOTDIR 时显示本地化提示，保留其他错误。

仅运行新增的 node tests/scripts/release-2.4.1-theme-ui.cjs，使用临时 PDF 验证黑色书签、暗色提示、移动文件后点击最近文件和所在目录，轮换十种语言。源码构建及解包程序均通过。类型检查、直接生产构建和 git diff --check 通过。沿用上述 Windows 打包命令，使用 node tests/scripts/release-2.2.4-package-check.cjs --2.4.1 --theme 核对 202 个生产文件、安装器内容、版本和便携版启动。发布记录标识为 theme-and-missing-files。安装版与便携版未签名，未执行系统安装和卸载。
