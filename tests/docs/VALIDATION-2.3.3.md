# PDFuck 2.3.3 Windows x64 定向验收

## 选区

- 两份输入均为单页。用已有的 sanitize-fixtures-2116.py 重建合成文字与图形占位，用 sanitize-fixtures-2117.py 的 audit 检查原件哈希不变，分别比对 118 和 113 行。副本无原图、链接、批注、附件或原始文档属性。归档顺序与 sanitization-manifest.json 末两项相同。
- 首页长脚注和通栏页脚各有独立选区。下沉字母随首行进入复制文本，保留原字框。图形的裁剪边界只过滤完全落在边界外的文字，显示与原始 PDF 数据不变。
- 两份原件和两份归档页按 65%、100%、160% 各测正反向选取，共 48 次。归档不保留原始图形的隐藏字流，另有合成裁剪测试。首轮源码及解包成品分别在原件上执行 6 次实际拖选和复制，检查长脚注、首字母、两方向跨栏、右栏隐藏文字。通过测试进程拦截复制结果，不记录原文。
- 图 2 的页不在输入中。用紧邻重复页脚的双栏合成用例检查末行文字和矩形，另在第二份输入上核对左栏底行。该页的实际几何仍待原页验证。
- 用旧版与本版对照直接调用框选、光标、页边界和图文隔离逻辑的历史单测。两次均为 507 项中 476 通过、30 失败、1 跳过，失败名称一致。另有 21 个历史脚本各 7 通过、14 未通过，未新增失败。通过项包括 31 页 2688 段范围检查、216 个表格用例和 72 个跨栏用例。旧脚本中有缺原始输入、脱敏后找不到文字锚点、选区断言失败和 Windows 快捷键不兼容等情况。另试跑的早期窗口脚本仍有旧语言控件、超时和历史环境依赖，未计入通过数。对照记录在 tests/output/release-2.3.3 下的 before.json、final.json 和 compare.txt。

## 文档信息和日期

- 阅读工具首项打开可拖动、可缩放的浮窗。普通 PDF 支持编辑标题、作者、主题、关键词、创建工具、生成器和已有的自定义文本字段，保存整个 PDF，包括已有改动。兼容的 XMP 对应项随标准属性更新，原始 XMP 可查看。创建时间和最后修改时间可按本地时区编辑，精确到秒。当次保存保留手动输入的时间，后续正常编辑继续自动更新修改时间。分段加载的大文档仅展示当前可读取的属性。未记录的字段显示横线。
- 根据 [PDF/A 的 XMP 标识](https://pdfa.org/discovering-pdf-metadata/) 读取文档自报的版本和等级，兼容 XML 属性及元素，不进行整份文档的合规验证。移除字体或更改保护时对有声明的文件给出提醒。
- 允许添加单个不超过 32 MiB 的 TTF / OTF 字体，检查字体嵌入限制。加入首页字体资源，不改写已有文字的字形编码。移除的是 FontFile、FontFile2 或 FontFile3 内嵌字体程序，仅另存为副本，阅读器替代字体可能影响显示。Type 3 字形不提供独立文件移除。测试使用 Liberation Sans 的实际 TTF 文件。
- 完整加载的文档可用 [qpdf](https://qpdf.readthedocs.io/en/stable/cli.html) 生成 AES-256 加密副本，打开密码与所有者密码相同。去除密码保护须通过所有者密码校验，阅读密码不足时拒绝操作。两项操作都强制另存，原件不变。需继续编辑时打开已解除保护的副本。密码通过标准输入交给 qpdf。窗口测试覆盖确认密码不匹配、错误密码不创建输出以及解密后回读日期、标题。
- 常规 PDF 保存采用批注人作为最后编辑者，另记 PDFuck 内成功保存改动的次数。外部文件已有的历史字段保留在其他属性中。无法从缺失信息推算历史次数。
- 新批注写入 CreationDate 与 M。编辑保留创建日期并更新修改日期。仅有 M 的旧批注使用该时间，两者都没有时不虚构日期。列表默认显示日期，悬停查看本地时间。批注人和日期显示开关独立，旧配置默认启用日期，关闭后重启仍关闭。
- 10 项新增单测通过。源码和解包成品各通过十语言窗口检查，覆盖明暗主题、阿拉伯语、四档字号、边缘缩放、元数据保存回读和日期开关重启。截图与结果在 tests/output/release-2.3.3 的 source 和 packaged 子目录。

## 命令与发布范围

```powershell
npm run typecheck
node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.3.3.test.ts tests/unit/main/release-2.3.3-protection.test.ts
node tests/scripts/release-2.3.3-selection.cjs
# 原件可用时，按顺序传入两条 PDF 路径以追加原件检查
npx --no-install electron-vite build
node tests/scripts/release-2.3.3-ui.cjs
node scripts/prepare-qpdf.cjs
npm run render:windows-installer
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
$env:PDFUCK_SMOKE_EXECUTABLE = (Resolve-Path 'release/win-unpacked/PDFuck.exe').Path
node tests/scripts/release-2.3.3-ui.cjs
Remove-Item Env:PDFUCK_SMOKE_EXECUTABLE
node tests/scripts/release-2.2.4-package-check.cjs --2.3.3
git diff --check
```

按本轮范围使用直接生产构建。安装包内的可执行文件和 app.asar 与解包成品一致，核对 202 个构建文件、版本、架构与更新摘要。便携版实际启动通过。Windows 两个产物未签名，未执行整机安装、卸载或文件关联变更。未构建 macOS。绝对路径和 SHA-256 见 release/PDFuck-2.3.3-Windows-release.json。
