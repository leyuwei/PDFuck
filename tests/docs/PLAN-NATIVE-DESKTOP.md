# PDFuck 大版本计划 · 减小安装包与迁移桌面框架

2026-12-20 · 基于 2.3.3（`6616378`）· 评估稿，未变更正式构建。范围依据 [README](../../README.md)、[打包指南](../../PACKAGING_GUIDE.md) 和 [2.3.3 验收记录](VALIDATION-2.3.3.md)。

**建议先交付 Electron 精简，再用两周左右验证 Tauri 2。** 若约 93 MiB 的 Windows 下载体积可接受，完成精简回归即可停止。若希望再减半，优先验证 Rust 原生宿主配系统 WebView。PDF 排版、数据安全、打印、升级和体积都达标后，才让它接替 Electron。现阶段不把换框架列为大版本发布的必要条件。

## 1. 体积到底花在哪里

本机 Windows x64，Electron 43.4.0、electron-builder 26.15.3。使用现有 `out/`，只在临时目录改打包清单。1 MiB = 1,048,576 字节。解包值为文件长度合计，不含用户缓存、按需资源和安装时临时空间。

| 2.3.3 | 原版 | 精简试包 | 减幅 |
| --- | ---: | ---: | ---: |
| NSIS Setup | 107.97 MiB | 93.38 MiB | 13.5% |
| 便携 EXE | 107.60 MiB | 93.01 MiB | 13.6% |
| win-unpacked | 501.55 MiB | 385.60 MiB | 23.1% |
| 其中 app.asar | 57.13 MiB | 17.13 MiB | |
| 其中 app.asar.unpacked | 88.14 MiB | 12.19 MiB | |

精简后，`resources/` 以外的主程序、Chromium 库、语言包及许可证等仍占 **347.36 MiB**，约为解包总量的 90%。`out/renderer` 仅 13.24 MiB，QPDF 目录 8.70 MiB。重写 React 界面本身对减包的贡献有限。以上是磁盘字节，不能直接推算新框架下载量、内存或启动速度。

macOS 只找到[历史 2.1.18 arm64 记录](VALIDATION-2.1.18-practice.md)，DMG 约 146.91 MiB。需在 Mac 上用同一提交、同一架构重测原版和精简版，再与原生候选比较。

### Windows 复现实验

1. 从 `package.json` 取 `build` 生成临时 JSON，重定向 `directories.output` 到新的 `tests/tmp/` 子目录，设 `electronDist=node_modules/electron/dist`、`npmRebuild=false`。复用已装依赖和生产输出，仅用于体积实验。
2. 在 `files` 追加排除模式 `!node_modules/<目录>{,/**/*}`。目录为 `pdfjs-dist`、`@napi-rs`、`react`、`react-dom`、`react-markdown`、`remark-gfm`、`pdf-lib/{dist,es,src}`（逐个展开），以及 `koffi/build/koffi/` 下除 `win32_x64` 外的 17 个目录。保留主进程使用的 pdf-lib CJS、PDFium、QPDF、PDF.js Worker、CMap、WASM 和标准字体。正式配置应收窄到具体依赖并保留第三方许可声明，避免通配排除以后新增的原生模块。
3. 执行 `npx --no-install electron-builder --config <临时配置.json> --win --x64 --publish never`，保留原目标顺序 portable、nsis。原版与试包的 Setup 内 `app-64.7z` 均为 LZMA2:26、Solid +、2 块。单打 NSIS 得到 105.20 MiB，使用不同压缩参数，排除该组。
4. 对照原版与试包，Setup 分别为 113,212,219 和 97,912,373 字节，便携版为 112,828,990 和 97,529,148 字节。解包合计 525,908,318 和 404,333,686 字节。

**已核验**。原版与试包内 202 个 `out/` 文件逐字节相同。试包 Setup 内 EXE、ASAR 与解包目录一致。精简版通过 [2.3.3 窗口测试](../scripts/release-2.3.3-ui.cjs)（隔离输出，覆盖十语言布局、元数据、字体、保护副本、重启）和 `--validate-print-backend`。两版通过 `window.desktop` 生成同一中英混排文字片段及 80 段正文，逐页比对尺寸。文字片段均为 1 页，clean、academic、business、editorial、technical 依次为 3、4、3、4、3 页。

**未核验**。尚未做全量回归、字形逐项比对、便携版启动、系统安装升级卸载、实机出纸及 Mac 测试。试包只作测量，未发布。本轮没有 Tauri 产物。

## 2. 三条路线

| 方案 | 能保留什么 | 成本与取舍 |
| --- | --- | --- |
| 精简 Electron | 保留全部现有实现和打包体系 | 最快，下载量减少约 15 MiB，仍携带 Chromium 和 Node |
| **Tauri 2 + React** | Rust 编译桌面程序，沿用 Web 界面、PDF.js、pdf-lib、QPDF 和现有文档格式 | 有望大幅降低分发体积。需迁移 Node 能力并适配两种浏览器内核，推荐先验证 |
| 全原生 UI，Windows 用 WinUI，Mac 用 AppKit / SwiftUI | 可共享部分 PDF 库、文档协议和测试样本 | 要重做交互、文字层、编辑器、排版和两套无障碍行为。若产品硬性禁止 WebView，再单独立项 |

[Tauri 的系统 WebView](https://v2.tauri.app/reference/webview-versions/) 在 Windows 上使用 WebView2，在 macOS 上使用 WKWebView。用户仍在 WebView 中操作 React 界面。仅切到 Tauri 不能满足“界面也必须由原生控件组成”的要求。

**Windows 的离线约束会改变结论。** [微软的 Evergreen 运行时](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/distribution) 可由应用共享，安装前仍需检测。建议标准 Setup 在缺失时引导安装，便携版先检查，禁止静默改系统。必须让缺运行时、无网络的机器也能开箱使用时，保留可独立运行的 Electron 包，直到离线替代物通过验收。[Tauri 安装指南](https://v2.tauri.app/distribute/windows-installer/) 估计内嵌离线安装器另增约 127 MB，固定运行时约 180 MB。分别报告已有运行时和缺失运行时的首次总下载、占盘和离线行为。

## 3. 迁移边界与首轮验证

优先保留 [渲染层](../../src/renderer/src)、[共享契约](../../src/shared/contracts.ts) 和 `window.desktop` 调用点。当前渲染层有 151 个 TS/TSX 文件，主进程有 39 个 TS 文件，`DesktopApi` 含 89 个成员（含属性和事件）。[preload](../../src/preload/index.ts) 是天然切换点。先实现验证需要的几个方法，沿用类型检查。生产包只加载一个宿主实现，不新建通用中间层。

### 第一关 · 先用 Mac 验证能否写回文字

[html-pdf.ts](../../src/main/html-pdf.ts) 通过隐藏窗口的 `printToPDF` 生成 PDF。[page-text.ts](../../src/main/page-text.ts) 用 SVG 布局、嵌入字体和字形映射修正 Chromium 的 ToUnicode 与 ActualText 输出。[App.tsx](../../src/renderer/src/App.tsx) 的正文编辑与表单写回都调用它。[Markdown/TXT](../../src/main/markdown.ts) 和 [Lab 报告](../../src/main/lab-report.ts) 也走同一个出口。删除 Electron 会同时影响这四条路径。

- 在隔离、无文件权限的排版窗口中，Windows 试 [WebView2 PrintToPdfStream](https://learn.microsoft.com/en-us/microsoft-edge/webview2/how-to/print)，Mac 对比 [WKWebView 的 PDF 与打印接口](https://developer.apple.com/documentation/webkit/wkwebview)。分别测单块文字与分页文档。测量字体加载完成后的结果，检查纸张、边距、分页、背景、标签及阅读顺序。避免将 Chromium 特有的字形修正直接套到 WebKit 输出上。
- 用中英混排、阿拉伯文、子集字体、缺字回退、同名多行表单跑编辑、保存、重开、再编辑。独立阅读器复制及搜索正确，字段仍可填，只读项不变，无重复字和裁切。五模板、TXT、长报告对照各自平台的基线，检查页数与关键断点。整页截图不能作为文字回写方案。
- 若必须附带 Chromium 才能达标，停止本轮切换。继续交付精简 Electron，另行评估排版替换的必要性。

### 第二关 · 保持真实 PDF 工作流

- 用普通 Vite 构建现有页面，复用 [构建配置](../../electron.vite.config.ts) 中的 Worker 与资源复制和 [PDF.js 补丁](../../scripts/pdfjs-glyph-fallback.ts)。该补丁同时处理字形及稀疏分段读取，主线程和 Worker 都要检查。以最低拟支持的 WebKit 和 WebView2 版本实测 `getOrInsertComputed`、`toBase64`、Canvas、WASM、字体和输入法。用 CJK、JBIG2、JPEG 2000、双栏公式、表格和跨页选区复验。仅当失败时考虑兼容构建，并重新验证补丁匹配。
- 跑打开 → 选取 → 批注 → 撤销重做 → 另存 → 关闭重开。再测页面重排、书签、链接、图形、元数据、字体、签名提示和受保护副本。用 [QPDF 原有平台清单](../../scripts/prepare-qpdf.cjs) 随包带目标架构工具和依赖库，保留权限检查和标准输入传密。Windows 大扫描页继续保留 PDFium 回退。
- 按[现有读取策略](../../src/renderer/src/lib/pdfjs.ts)测试 128 MiB 阈值两侧及 GiB 级文件。保留 64 KiB 分块、单次分段 IPC 上限 1 MiB 和窗口所有权校验，使用 [二进制返回](https://v2.tauri.app/develop/calling-rust/) 和有界分块写入。检查打开、跳末页、单页修改、提交、取消及关闭后句柄释放。避免整份 PDF 被序列化为 JSON 数组或 Base64。
- 在原文件只读、磁盘满、文件被占用、外部改写、写入中断时，核对旧文件哈希、内存修改和另存入口。任何丢失原件或静默丢改动的情况均阻断切换。

### 第三关 · 迁走实际依赖 Node 的能力

| 现有实现 | 最小迁移与验收 |
| --- | --- |
| [主窗口与文件](../../src/main/index.ts) | 在原生侧处理路径授权、对话框、单实例、拖放、文件关联、标签分离、关闭确认、内存与缓存。同步 `filePath(file)` 改接原生拖放事件。按窗口限制命令，排版窗口不接桌面桥。 |
| [Windows 打印](../../src/main/windows-print-worker.ts) / [macOS 打印](../../src/main/macos-printing.ts) | 先做各一份真实作业。Windows 用独立原生进程调 PDFium、GDI 和打印队列，替代 Koffi 与 utilityProcess。Mac 保留 QPDF 与 CUPS 参数。覆盖双面、灰度、自定义纸张、裁切、多份、失败与取消。HTML 转 PDF 与打印机出纸分别验收。 |
| [OCR](../../src/main/ocr-worker.ts) / [语法](../../src/main/grammar.ts) | 当前 Tesseract.js 依赖 Node Worker。先试浏览器 Worker + WASM，验证 11 种语言资产、离线重启、取消和隐藏文字层。复用 LanguageTool、JRE 和资源校验，必要时更新资源格式与清单。保留断点续传和代理。 |
| AI、编码、EPS、Office | 在宿主处理流式请求、取消和代理。保留可复用的纯 TS 逻辑，核验编码往返、换行及不可表示字符拒写。复用外部转换工具，限制可执行程序和参数。避免为复用少量代码长期打包完整 Node。 |
| 设置、凭据、升级 | 用过渡版按白名单导出非敏感 localStorage 数据及 JSON，覆盖文档备忘、标签组、阅读位置、模板。API Key、PDF 密码和代理密码单独处理，禁止明文导出，无法安全迁移时提示重录。普通 PDF 不触发安全存储。旧数据保留，迁移可重试，共享资源先校验兼容性。 |

## 4. 建议排期与停止条件

按一名熟悉项目、能处理 Rust 和双端系统 API 的开发者估算，需有 Windows、Apple Silicon 和 Intel 测试环境。时间为预算建议，待原型后重估。

| 阶段 | 预算 | 完成条件 |
| --- | ---: | --- |
| P0 精简并冻结样本 | 2–4 人日 | 收窄生产依赖，补 Mac 基线、许可核对和双端回归。若体积已满足产品目标，到此结束。 |
| P1 可行性原型 | 8–12 人日 | 独立应用 ID、配置目录和输出目录。先测 Mac 排版，再测两端 PDF 读写、大文件和打印最短路径。打出真实包，列明缺失模块大小。若关键能力失败或收益不足，保留 Electron。 |
| P2 功能迁移 | 6–10 人周 | 优先文件安全、文字、表单、大文件与打印，再迁窗口、资源、AI、转换、更新和用户数据。逐项核对 89 个契约成员及调用结果，正式包不得保留占位功能。 |
| P3 候选发布 | 2–4 人周 | 完成双端升级、回滚、签名、安装与性能比较，发布候选包通过下列验收后再切默认下载。 |

**建议决策线**。同架构、功能齐全、同等签名和压缩条件下，标准 Setup 与 DMG 分别比精简 Electron 小至少 50%（Windows 约 46.7 MiB 以内）。便携版单列。相同设备、系统版本、字体及样本对比冷启动、首屏、跳页、保存和进程组峰值内存，记录 WebView 子进程。每组至少五次，冷、热分列，比较中位数与最差值。关键耗时或峰值回退超过 10% 时先定位原因。以上为建议目标，尚无原生实测。测试报告单列已知历史失败，参考 [2.3.3 对照结果](VALIDATION-2.3.3.md)，核心场景必须通过。

## 5. 交付与回退

沿用[打包指南第 3–8 节](../../PACKAGING_GUIDE.md#3-更新版本号)的交付要求。P0 继续走 Electron 流程，P1 以后新增原生目标检查。正式切换时再更新指南和一键脚本。

- **版本与资源**。继续由 `package.json` 提供版本，核对锁文件、原生构建元数据、EXE 属性、Info.plist、界面与文件名。原生版用打包资源清单、哈希及成品执行检查代替 ASAR 检查。核验 QPDF 动态库、PDFium、Worker、字体、WASM 及许可。开发版与成品分开测。
- **Windows x64**。交付解包目录、`PDFuck-<版本>-Windows-Setup.exe` 和 `PDFuck-<版本>-Windows.exe`。单文件便携需另做封装验证，不能只交一个依赖旁边 DLL 的 EXE。先验证能否复用当前 NSIS 模板及资源。保留正式 `cn.pdfuck.app`、现有卸载标识、十语言旧版检测、目录选择、快捷方式和文件关联。实测全新安装、2.x 覆盖、UAC、卸载、断网便携及 WebView2 缺失。记录 Authenticode 状态。
- **macOS arm64 / x64**。分架构生成 `PDFuck.app`、[DMG](https://v2.tauri.app/distribute/dmg/) 和 ZIP，文件名包含架构以免覆盖。核对原 Bundle ID、主程序名、关联及冷启动。检查图标、背景、Applications 链接、Finder 布局和包内工具签名。执行 `codesign --verify --deep --strict`、`hdiutil verify`，验证 ZIP 解压启动。正式分发使用 Developer ID、公证及 Gatekeeper 验证，ad-hoc 仅作内部测试。
- **测试迁移**。保留 Vitest、十语言和字号审计，沿用 [tests/fixtures](../fixtures) 脱敏样本。Playwright 的 `_electron` 启动和主进程注入不能直接沿用，先移植关键行为断言。Windows 可用 tauri-driver，Mac 按 [Tauri 测试指南](https://v2.tauri.app/develop/tests/webdriver/) 评估嵌入式 WebDriver，最终签名包再做系统级实测。覆盖双主题、四档字号、键盘操作及未保存关闭。发布清单记录未测项、CPU、签名、公证、绝对路径、SHA-256 和发布 JSON。
- **升级和回退**。用 [2.x 更新资产筛选](../../src/main/app-update.ts) 与 [安装校验](../../src/main/update-installer.ts) 实测从旧版发现、下载及升级。候选包单独分发，避免被旧版自动选中。保留已验证的 2.x 包和只读旧配置，用副本检查新旧版本双向打开批注、回复、表单和 OCR 层。回退前先保存用户修改，恢复应用与配置时不覆盖文档。验证完成前保留 Electron 发布能力。
