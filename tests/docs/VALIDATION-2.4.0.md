# PDFuck 2.4.0 Windows x64 定向验收

## 首次构建范围

- 纯批注操作和保存的元数据更新保留底图。用 PDF.js 的显示存储按对象 ID 隐藏已有标记，覆盖层随编辑和历史记录更新。正文、页面等操作仍走原有重载流程。
- 字符位置计算考虑 PDF 横向缩放，行尾标记不再包含模拟的字间空白。单个 AI 选区保留阅读顺序。高亮、下划线、删除和替换采用原生文本标记，批注内容与原文分开。
- PDF 全文评价、上下文和自动批注共用基于字框的文本拼接。自动批注按栏、版面分区和相邻行分组，跳过已识别的图表、页边文字和章节标题，移除行首摘要与关键词标签。手选范围保留显式选择的内容。引文按发送文本的位置映射回原始字框，拒绝跨栏和仅改动空白的替换。Markdown / TXT 保留源码路径。

## 新增验证

- 7 项单测覆盖混合编辑历史、章节和行内标签、碎片拼接、换行断词、重复引文、Unicode 字符位置、阿拉伯语选区、跨栏和跨单元格拦截，以及五种标记请求的 PDF 字典和坐标顺序。
- Electron 在隔离配置下打开合成的双页 PDF。两页正文相同，只有第一页带原生高亮。以第二页作对照，比较两页底图，监测画布节点与尺寸、绘制状态。执行删除、撤销、重做、鼠标拖选、添加、保存和重启后再删除。十种界面语言各检查一次批注原文，轮换明暗主题及 12、14、16、18 四档预置字号。
- 测试机使用已安装的 PyMuPDF 1.28.0 生成样本并独立读取成品 PDF。按保存的 QuadPoints 取回横向放大 140% 的两行英文与中文句中四字，单独检查批注内容，最后确认删除后保存的文件已无批注。此工具只用于测试。
- 仅运行本轮新增测试和交付核验。未请求在线模型，未在 Acrobat、福昕等商业编辑器中实测。PDF 文字层、字体映射及阅读器自身的摘录规则仍可能影响结果。标题和换行判断基于版面和文本特征。

## 首次构建复现命令

```powershell
node scripts/prepare-qpdf.cjs
npm run typecheck
node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.4.0.test.ts
npx --no-install electron-vite build
node tests/scripts/release-2.4.0-ui.cjs
npm run render:windows-installer
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.4.0-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.4.0
git diff --check
```

## 首次构建交付核验

类型检查、7 项新增单测、生产构建和差异检查通过。源码构建和解包程序均通过上述窗口测试。已核对 202 个生产文件、包内版本、x64 架构、安装器内的程序与 app.asar 以及 latest.yml 的更新包摘要。便携版已实际启动并确认版本。

安装版和便携版未签名，Windows SmartScreen 可能提示未知发布者。未执行整机安装、卸载或修改文件关联，未构建 macOS 版。绝对路径、签名和 SHA-256 见 release/PDFuck-2.4.0-Windows-release.json。

## 2.4.0 同版本重新打包

- 实验室自动批注、上下文和全文评价保留跨行的可见连字符（U+002D、U+2010、U+2011），识别单独绘制的行尾短横。跨行软连字符 U+00AD 不进入拼接结果。手选润色、翻译和原文显示保留可见连字符，普通复制逻辑不变。
- PDF 自动批注按引文出现位置过滤仅去掉跨行连字符或改动空白的修订。行内同词和涉及其他字词的修改仍可落批注。可见连字符也可能只是排版断词，本轮保留原字形，并在模型提示中说明该歧义。
- 左上角归档入口只显示文稿和归档盒图标。中文悬停提示和弹窗标题为“文档归档组”。覆盖 10 种语言、12/14/16/18 四档预置字号、浅深两种模式及四种自定义主题色，核对图标居中、提示文字、点击打开及 Esc 关闭。实际悬停验证使用中文和阿拉伯文。
- 本轮仅运行 4 项与换行有关的单测（含一项更新预期）及本轮新增的窗口测试。测试从临时 PDF 选取跨行词组，在隔离的 Electron 进程中模拟 AI 回复。核对手选润色和自动批注请求均含 well-known，拦截 wellknown 误改。未连接在线模型，未运行历史测试套件。

### 本轮复现命令

```powershell
node scripts/prepare-qpdf.cjs
node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.4.0.test.ts -t "hyphen|line-end"
npm run typecheck
npx --no-install electron-vite build
node tests/scripts/release-2.4.0-hyphens-ui.cjs
npm run render:windows-installer
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.4.0-hyphens-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.4.0 --hyphens
git diff --check
git diff --exit-code HEAD -- README.md
```

### 本轮验收结果

4 项定向单测、类型检查、生产构建、源码及解包版窗口测试通过。安装器内的程序和 app.asar 已与解包版比对，202 个生产文件与构建输出一致。便携版已启动，版本为 2.4.0。Windows x64 两个包均未签名，未执行系统安装或卸载。本轮报告的 revision 为 lab-hyphens-and-archive-icon。
