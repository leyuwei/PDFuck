# PDFuck macOS / Windows 打包指引

**2.3.0 浮窗内容布局修订（Windows x64）**。界面字号、新建文档、主题色、纸张背景和内存管理采用固定尺寸。打开文档、关于和页面导出的内容区随窗口伸缩。见 [浮窗内容布局修订](tests/docs/VALIDATION-2.3.0.md#浮窗内容布局修订)。

**2.3.0 提示框尺寸修订（Windows x64）**。关闭确认、普通确认、错误及短验证窗口采用随内容呈现的固定尺寸，编辑、管理和长内容窗口继续支持缩放。见 [提示框尺寸修订](tests/docs/VALIDATION-2.3.0.md#提示框尺寸修订)。

**2.3.0 浮窗缩放与单行标题修订（Windows x64）**。共用浮窗支持拖动边缘和角落调整大小，标题与副标题同排显示。沿用 2.3.0 版本号，见 [浮窗缩放与单行标题修订](tests/docs/VALIDATION-2.3.0.md#浮窗缩放与单行标题修订)。

**2.3.0 内存管理与界面边界修订（Windows x64）**。新增常驻内存环、缓存释放和已保存后台标签页关闭操作。按钮标签使用单行省略，批注提示限制在页面可见范围内，固定底栏统一使用浮窗内边距。见 [内存管理与界面边界修订](tests/docs/VALIDATION-2.3.0.md#内存管理与界面边界修订)。

**2.3.0 批注列表键盘修订（Windows x64）**。焦点在批注列表时，上下键选择相邻批注，并定位到 PDF 中对应的位置。沿用 2.3.0 版本号，见 [批注列表键盘修订](tests/docs/VALIDATION-2.3.0.md#批注列表键盘修订)。

**2.3.0 PDF 文字光标修订（Windows x64）**。PDF 文字光标或选区激活时，方向键在文字中定位，视图留在当前位置。沿用 2.3.0 版本号，见 [PDF 文字光标修订](tests/docs/VALIDATION-2.3.0.md#pdf-文字光标修订)。

**2.3.0 批注建议与浮窗底栏修订（Windows x64）**。批注的 AI 建议入口随编辑内容滚动，内嵌建议使用浮窗的可用宽度，固定底栏留出统一间距。沿用 2.3.0 版本号，见 [批注建议与浮窗底栏修订](tests/docs/VALIDATION-2.3.0.md#批注建议与浮窗底栏修订)。

**2.3.0 浮窗布局修订（Windows x64）**。主题色与纸张背景选择窗接入共用标题栏，窗口内容统一边距，普通浮窗补齐关闭入口。颜色及语言选择器共用 SVG 展开箭头。沿用 2.3.0 版本号，定向验收和打包命令见 [浮窗布局修订](tests/docs/VALIDATION-2.3.0.md#浮窗布局修订)。

**2.3.0 续表框选、页面管理和 macOS 导入更新**。续表以共同起点和收底横线恢复缺失上边的单元格边界。页面管理支持在选中页前后插入同尺寸空白页，并统一缩放预览。macOS 更新先验证安装镜像，再退出替换应用。Office 导入支持 LibreOffice、Microsoft Office 及 Pages / Keynote。定向测试、图表和框选历史对照、平台打包命令见 [2.3.0 验收](tests/docs/VALIDATION-2.3.0.md)。

**2.2.7 双面多份打印修订（Windows x64）**。macOS 送印前在同一作业文件中排齐各份，双面奇数面作业在副本之间补空白背面。打印窗口显示多份的总用纸量。沿用 2.2.7 版本号。见 [多份打印验收](tests/docs/VALIDATION-2.2.7-print-copies.md)。

**2.2.7 打印批注痕迹修订（Windows x64）**。纸张设置新增批注痕迹开关，沿用 2.2.7 版本号并重新生成安装版与便携版。见 [打印批注痕迹验收](tests/docs/VALIDATION-2.2.7-print-annotations.md)。

**2.2.7 打印纸张设置修订（Windows x64）**。新增灰度和倒序打印，保留版本号并重新生成安装版和便携版。验收范围见 [灰度与倒序打印验收](tests/docs/VALIDATION-2.2.7-paper-options.md)。

**2.2.7 Electron 打印进程修复（Windows x64）**。修复 URF 位图读取崩溃、通用队列无效元数据，并显示具体打印错误。HP 实机长边双面试打通过，另核对五类 Windows 队列的只读路由。见 [2.2.7 打印验收](tests/docs/VALIDATION-2.2.7.md)。

**2.2.6 PCLm 打印兼容修复（Windows x64）**。通过设备声明的格式选择 URF 兼容路径，保留其他队列的现有驱动，区分入队和设备报错，并检查 macOS AirPrint 过滤输出。Windows 安装版及便携版通过打印专项和包内资源验收。见 [打印兼容性验收](tests/docs/VALIDATION-2.2.6.md)。

**2.2.5 整份送印与双面打印（Windows x64）**。普通和大 PDF 均按一份文档作业送入系统队列，保留内部的分批排版，Windows 与 macOS 支持长边和短边双面。Windows 安装版和便携版已打包，新增定向测试、实装驱动回读及虚拟打印通过。macOS 包待在 Mac 构建。见 [打印验收](tests/docs/VALIDATION-2.2.5.md)。

**2.2.4 浮窗尺寸修订（Windows x64）**。批注编辑区和 Markdown 预览随窗口伸缩，翻译结果和 AI 工作区使用可用高度。沿用 2.2.4 版本号，重建安装版、便携版和校验清单。见 [浮窗尺寸验收](tests/docs/VALIDATION-2.2.4.md#浮窗尺寸修订)。

**2.2.4 框选、算法关联和浮窗标题（Windows x64）**。修复跨栏长图注和表格单元格框选，将编号算法加入现有图表识别和正文跳转，统一浮窗标题样式。按本轮要求执行新增专项、图表与框选回归、类型检查和直接生产构建。见 [2.2.4 验收记录](tests/docs/VALIDATION-2.2.4.md)。

**2.2.3 超长文件名滚动修订（Windows x64）**。Logo 旁的超长文件名在系统默认及减少动画模式下均往返滚动。沿用 2.2.3 版本号，重建安装版及便携版。见 [标题滚动修订验收](tests/docs/VALIDATION-2.2.3.md#标题滚动修订)。

**2.2.3 文档滚动条与复制文件名修订（Windows x64）**。文档滚动条常驻，顶部文件名支持悬停复制。沿用 2.2.3 版本号，重建安装版、便携版及校验清单。仅运行本轮新增专项，见 [文档窗口修订验收](tests/docs/VALIDATION-2.2.3.md#文档窗口修订)。

**2.2.3 文档偏好修订（Windows x64）**。缩小文档备忘标题栏，去掉缓存设置入口的副标题，并在缓存设置中加入文档偏好重置。继续使用 2.2.3 版本号，重建安装版、便携版及校验清单。仅运行本轮新增专项，见 [文档偏好修订验收](tests/docs/VALIDATION-2.2.3.md#文档偏好修订)。

**2.2.3 翻译弹窗、文档备忘与缓存设置（Windows x64）**。修复翻译窗口拖动，增加按文档保存的便签与按项目清理缓存的入口。发布安装版和便携版，附包内版本、签名状态和 SHA-256 校验清单。仅执行本轮新增专项，命令和范围见 [2.2.3 验收记录](tests/docs/VALIDATION-2.2.3.md)。

**2.2.2 大 PDF 单页提示修订（Windows x64）**。编辑和批注时，在画布上方显示原文档页码、单页加载原因和返回全文按钮。超限页提示叠加处理方式。继续使用 2.2.2 版本号，仅运行本轮新增源码专项、类型检查和生产构建，成品仅记录静态交付数据。见 [验收记录](tests/docs/VALIDATION-2.2.2-large-page-notice.md)。

**2.2.2 大 PDF 查看工具与原位编辑修订（Windows x64）**。恢复大 PDF 的六项查看工具。在原标签页编辑和批注，翻页暂存改动，普通保存写回原路径，同时保留另存为入口。继续使用 2.2.2 版本号。仅运行本轮新增源码专项、类型检查和生产构建，成品仅记录静态交付数据。见 [验收记录](tests/docs/VALIDATION-2.2.2-large-in-place.md)。

**2.2.2 大 PDF 编辑、导出及打印修订（Windows x64）**。增加连续页编辑、全文件页面管理、原始流保留的 PDF 导出和分批打印。Windows 单页超限时由独立进程里的 PDFium 渲染，支持在原页上叠加编辑。构建钩子按官方归档的 SHA-256 准备 QPDF 12.4.2。沿用 2.2.2 版本号，交付安装版、便携版和校验清单。测试范围为本轮新增源码专项，成品仅生成静态交付数据。详见 [大 PDF 操作验收](tests/docs/VALIDATION-2.2.2-large-operations.md)。

**2.2.2 大 PDF、故事板和批注残影修订（Windows x64）**：大文件使用按需读取和只读故事板，缩略图可取消与重试。删除批注后从最新 PDF 快照刷新画布。沿用 2.2.2 版本号，重新生成同名安装版、便携版和校验清单。仅运行新增源码专项、类型检查和生产构建。见 [验收记录](tests/docs/VALIDATION-2.2.2-large-pdf.md)。

**2.2.2 首页、边栏与批注复制修订（Windows x64）**：首页打开文档区域移除卡片背景并居中，标题、提示和按钮按主题和强调色保证可读性。四个工具模块及右侧批注列表记住展开状态，批注右键浮窗可拖选并复制正文、原因和回复。继续使用 2.2.2 版本号，重新生成安装版、便携版和校验清单。最终验收采用本轮新增源码专项、类型检查及生产构建。见 [验收记录](tests/docs/VALIDATION-2.2.2-welcome.md)。

**2.2.2 搜索定位和实验室修订（Windows x64）**：PDF 当前搜索匹配增加“当前选择”提示，搜索窗遮挡匹配时会避让。实验室七个入口采用等高单标题布局。沿用 2.2.2 版本号，重建同名安装版、便携版和校验清单。只执行本轮新增专项、类型检查、直接构建和包核验。见 [搜索定位和实验室验收](tests/docs/VALIDATION-2.2.2-selection-lab.md)。

**2.2.2 布局修订交付（Windows x64）**：识别书签窗口改为内容自适应，整理双栏空间与固定底栏。批注人设置、欢迎页、工具模块和搜索空态同步校正间距与控件尺寸。沿用 2.2.2 版本号和同名产物，重新生成安装版、便携版及校验清单。仅执行本轮新增布局专项、类型检查、直接生产构建和包核验。见 [布局修订验收](tests/docs/VALIDATION-2.2.2-layout.md)。

**2.2.2 首轮定向交付（Windows x64）**：PDF 搜索按视口选择首个匹配，正文默认用空心框标示其他匹配。超过 500 条时保留结果总数、列表和当前高亮，由搜索窗口恢复全文框选。自由批注写入标准 PDF `Text` 批注和矢量外观，选区及实验室共用修正后的标题字形分组。批注内容与自定义回复共用 Markdown 分栏，并清理重复固定副标题。按本轮要求只执行新增专项，另做类型检查和直接生产构建。使用 `npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never` 打包。验证命令、成品启动与校验记录见 [2.2.2 验收](tests/docs/VALIDATION-2.2.2.md)。

**2.1.21 插入标记基线补修（2026-11-17，当前交付，版本不变）**：按确认稿把竖线放进字符间隙，基线定位、字高约 55%，三角下缘贴近基线；不再从字框底部向下一行延伸。点击、右键、选区工具栏与自动批注共用字高/基线；预览、SVG、原生 PDF 外观保持一致，修复 RTL 小标记偏移。旧版自建标记当前文档保存/导出/打印时更新外观，支持撤销；外部 Caret 保留定位语义。沿用十语言，README、版本与 package/lock 不变。仅本轮新增 19 单元、11 项窗口与十语言检查、四份归档文件 12 组/1,713 个位置、7 个原生 PDF 标记，以及新增静态包核验。见 `tests/docs/PLAN-2.1.21-insertion.md`、`tests/docs/VALIDATION-2.1.21-insertion.md`。

**2.1.21 定位稳定与 AI 报告补修（2026-11-17，此前交付，版本不变）**：搜索、书签、批注及图表定位取消平滑居中与延时重滚；可见目标（含视口边缘）不移动，视野外直接定位，保留单页/连续/虚拟化。高亮 5 秒，批注清理同步延长，动画不再缩放布局；文内卡片不滚动页面。AI 报告只呈现清晰的回复，自动批注按页列出原文/修改建议/原因，去掉内部 JSON、重复源码、提示词/完整输入与追加原 PDF。十语言新增报告标签。README 与版本未改；仅运行本轮新增专项及静态包核验，见 `tests/docs/PLAN-2.1.21-focus.md`、`tests/docs/VALIDATION-2.1.21-focus.md`。

**2.1.21 Markdown 批注与浮窗位置补修（2026-11-17，此前交付，版本不变）**：Markdown 批注作者独立成行，列表标号/嵌套列表/代码/表格在内容区内显示，兼容 RTL 与单行模式。共用浮窗保存拖动位置，标签切换、隐藏恢复和重新挂载后还原并校正屏幕边界；搜索、实验室、OCR、下载、结果、批注人设置及通用弹窗共用机制。沿用十语言，README、package/lock 与版本不变。仅本轮新增专项与静态包核验；见 `tests/docs/PLAN-2.1.21-window-layout.md`、`tests/docs/VALIDATION-2.1.21-window-layout.md`。

**2.1.21 浮层与图中文字补修（2026-11-17，此前交付，版本不变）**：批注右键合并正文/状态/编辑/颜色/删除，暂停重叠悬停与文内卡片；返回按钮固定在查看区顶部居中提示栈，避开临时提醒；矢量图文字按所属图表局部选择，保留正文/表格边界；插入标记与新保存 PDF 外观统一为上竖线、下三角。引导完成/跳过长期保存，迁移历史版本标记，更新后不再自动提示，保留关于手动重看。沿用十语言，README 与版本不变。新增专项与验收见 `tests/docs/PLAN-2.1.21-overlays.md`、`tests/docs/VALIDATION-2.1.21-overlays.md`。

**2.1.21 状态栏补修（2026-11-16，此前交付，版本不变）**：PDF 选区文字与计数在状态栏右侧排列，页码独立持续显示；长选区文字省略以保留页码空间。保留版权/下载进度与 Markdown 统计，沿用十语言。仅新增并执行 `release-2.1.21-statusbar-ui.cjs` 的 40 组布局和 4 项状态检查，另做类型检查、直接生产构建与 `release-2.1.21-statusbar-package-check.cjs` 静态包核验。README、版本及 package/lock 未改；方案与结果见 `tests/docs/PLAN-2.1.21-statusbar.md`、`tests/docs/VALIDATION-2.1.21-statusbar.md`。

**2.1.21 跨栏连续选择补修（2026-11-16，此前交付，版本不变）**：普通正文跨栏按阅读顺序连接，不再由共享图注块裁成两栏平行文字带；阅读范围保留目标栏上方的非跨栏正文块。单栏共享块限制在本栏，真实图表、单元格、跨栏公式规则保留。README、package.json 和锁文件逐字节不改；仅本轮新增 11 项单元、原件/脱密页 12 组/144 组选区、16 次实际窗口拖选，另做类型检查与直接构建。重打同名 APP/DMG/ZIP，原产物备份到 release/backups；新增包检查为 `release-2.1.21-crossflow-package-check.cjs`，验收见 `tests/docs/VALIDATION-2.1.21-crossflow.md`。

**2.1.21（2026-11-16，此前交付）**：新文档脱密归档至 tests/fixtures；修复页边行号参与伪表格检测、正文 Table/Figure 引用误判标题、左栏图注吞入右栏正文导致的漏选和反向拖选卡住。全 renderer 交互蓝色统一现有主题变量，含页面选中小字/底边、焦点、加载、进度与 portal 弹窗；保留批注、警告、状态和文档内容的独立颜色。十语言 × 两种主题色 × 明暗模式；README 不改。仅本轮新增测试与静态包核验，详见 `tests/docs/PLAN-2.1.21.md`、`tests/docs/VALIDATION-2.1.21.md`。

**2.1.20（2026-11-16，此前交付）**：hint 延迟 1.5 秒并缩小字号，过滤重复按钮文案和批注正文；修复小字号图注导致正常正文被误判为水印的漏字。Markdown 编辑改为可调左右分栏，原文复用复制断行整理；新增平台适配、摘要校验和断点恢复的应用内更新，关闭前处理未保存文档，macOS 安装失败回滚；资源和应用更新下载均可缩至版权位置并点击恢复。浮窗高度按实际位置计算。十语言、README 不改；仅本轮新增测试，详见 `tests/docs/PLAN-2.1.20.md` 与 `tests/docs/VALIDATION-2.1.20.md`。

**2.1.19（2026-11-16，此前交付）**：修复双栏混合字体/公式选区的中段漏选及跨栏扩张；两份新输入脱密归档。共用浮窗支持四边拖动缩放，全局应用内按钮 hint 覆盖禁用控件与键盘焦点，重绘适配图标并固定页码提示半透明。README 不改；仅本轮新增单元、真实输入、UI 和包检查。计划见 `tests/docs/PLAN-2.1.19.md`，结果见 `tests/docs/VALIDATION-2.1.19.md`。


**2.1.18 引导框定位修复（2026-11-14，当前交付）**：引导框逐帧跟随目标位置，并在 PDF 适配缩放时同步测量；替换页面后重新定位，取消框体几何过渡动画。仅运行新增 `GuidePosition.test.tsx`、`release-2.1.18-guide-position-ui.cjs`、类型检查和直接生产构建；重打同版本 macOS arm64 APP/DMG/ZIP，静态核验脚本为 `release-2.1.18-guide-position-package-check.cjs`。README 不变，验收见 `tests/docs/VALIDATION-2.1.18-guide-position.md`。

**2.1.18 示例引导重做（2026-11-14，此前交付）**：重看入口移到关于；欢迎页与查看模块共用地球图标、SVG 国旗及语言原名选择器。三页可编辑练习 PDF 带正文、书签和真实批注，11 步覆盖阅读、批注、页面编辑管理、实验室、OCR/语法、写作及保存导出，配合真实操作按钮和可收起说明。十语言完整翻译，README 不变。仅执行本轮新增 `npm run test:release-2.1.18-practice`、`node tests/scripts/release-2.1.18-practice-ui.cjs`、typecheck 和直接生产构建；重建同版本 macOS arm64 APP/DMG/ZIP，静态检查使用 `node tests/scripts/release-2.1.18-practice-package-check.cjs`。方案与验收见 `tests/docs/PLAN-2.1.18-practice.md`、`tests/docs/VALIDATION-2.1.18-practice.md`。

**2.1.17 滚动与侧栏修复（2026-11-13，最新）**：移除背景大页码；滚动浮窗排除缩放并提高到同方向快速移动判定；两侧栏逐帧直接预览宽度、松手提交，移除拖动时的宽度动画和反复 PDF 适配，修复 RTL 手柄及外层网格撑宽。仅执行本轮新增 21 项单元、源码滚动/缩放及 40 组真实拖动检查。生产构建后仅用 `tests/scripts/release-2.1.17-scroll-package-check.cjs` 静态核验 APP/DMG/ZIP，不启动成品；继续排除按需资源。详见 `tests/docs/SCROLL-RESIZE-2.1.17.md`。

**2.1.17 跨页与页码交互（2026-11-13，此前阶段）**：修复跨页双栏选区溢出；添加文字保存已确认的样式；批注状态改为左侧悬浮操作；新增纸张后方淡色大页码和快速滚动半透明页码提示，二者均只显示数字。仅本轮新增单元、脱敏 PDF 和源码窗口专项，继续使用按需资源基础包。按用户要求，APP/DMG/ZIP 仅静态核验，入口为 `tests/scripts/release-2.1.17-crosspage-package-check.cjs`。范围与命令见 `tests/docs/CROSSPAGE-STATUS-2.1.17.md`。

**2.1.17 按需资源交付（2026-11-13，此前阶段）**：基础包去掉 OCR 引擎/WASM/模型、LanguageTool 和 Java；首次使用才下载，支持断点、代理、暂停和退出恢复。README 去除版本日志。仅本轮新增 36 单元、真实网络/引擎/强制中断及源码窗口专项，成品仅静态核验。打包前不运行 `prepare:grammar`，不得把 `resources/grammar/tmp` 或开发用模型复制进安装包。配置只附带 `resources/feature-notices`。详见 `tests/docs/ON-DEMAND-2.1.17.md`，新的静态核验为 `release-2.1.17-resource-package-check.cjs`。

**2.1.17 离线语法与紧凑窗口（2026-11-13，最新交付）**：语法检查替换为本地 LanguageTool 6.6 + Temurin JRE 17，正文重建、公式/图表/参考文献隔离、精确建议定位和十语言提示；缩小搜索标题并分离结果滚动区，修复栏缝越界，重绘撤销/重做，缩小关于更新说明标题。资源版本、来源、SHA-256 与许可证见 `resources/grammar/manifest.json`、`NOTICE.txt`，先执行 `npm run prepare:grammar`。本轮仅新增专项、类型检查和直接生产构建，成品只做静态代码/语法资源/许可证/签名/DMG/ZIP 核对。具体命令与结果见 `tests/docs/GRAMMAR-SELECTION-2.1.17.md`。

**2.1.17 阅读与批注交互（2026-11-13，此前交付）**：删除批注保留画布及原生外观过滤集合，打印/管理页面/水印预览取最新模型快照；普通弹窗、结果窗标题可拖动；阅读工具六图标与文档独立持久化开关，分析等待提示；搜索标题、缩写定义文案、书签起点闪烁。新增 22 单元、15 组源码交互、20 组十语言/双主题排版、30 页脱敏档案五表定位和 3 组小窗口检查通过。重建 2.1.17 APP/DMG/ZIP，仅运行静态 `release-2.1.17-reading-package-check.cjs`，不启动成品复测。详见 tests/docs/READING-2.1.17.md。

**2.1.17 长段落三线表修复（此前阶段）**：新增表题与顶线/表头线/底线、重复列起点识别，覆盖长段落、单列续行、标题短下划线和多行表注。新 30 页输入已脱敏归档；原件/副本全部页 720 组、此前六份 18 页 216 组、8 项新单元和源码 40 次实际拖选通过。重建 APP/DMG/ZIP，仅执行静态 `release-2.1.17-open-table-package-check.cjs`，不启动成品复测。详见 tests/docs/OPEN-TABLES-2.1.17.md。

**2.1.17 表格回归修复（此前阶段）**：恢复多网格合成表格及单元格，修复紧凑行高漏检、居中表题、无框表格范围和正文隔离。13 项新增单元、六份/18 页 216 组实际 PDF 组合与 16 次源码窗口拖选/复制通过；两张实际表汇总 651/45 个单元格。执行 typecheck、直接生产构建，重建 APP/DMG/ZIP；沿用用户“成品勿复测”要求，仅运行新的静态 `release-2.1.17-table-package-check.cjs`。具体范围见 tests/docs/TABLES-2.1.17.md。


**2.1.17 六份输入归档补充交付（2026-11-12，此前阶段）**：六份/18 页替代内容 PDF 已放入 tests/fixtures，随机文件名，完整 SHA-256 清单；源码逐页 216 组版式、1,159 组正文范围、204 次实际拖选/复制通过（含表题），40 项新增单元通过。追加修复正文被图题吞入、Esc 清选区、跨栏图题页边行号、居中 TABLE 与罗马数字拆分。重新构建 APP/DMG/ZIP；用户明确要求成品勿复测，因此仅执行静态包内字节/版本/资源/签名/DMG/ZIP 核验，不启动成品，也不沿用旧成品运行结果。详见 tests/docs/INPUTS-2.1.17.md 和 VALIDATION-2.1.17.md 最新节。


**2.1.17 需求复核重打包（2026-11-12）**：补齐离屏引文惰性布局与直接字符几何、重复批注闪烁和应用内 hint、正反向及同名缩写定义，修复图题冒号/罗马数字与跨栏归属覆盖。用户确认 HP M1536dnf 故障；本机 PPD 的 PDF 直通已通过主机 URF 路径绕开，真实系统过滤器三种单双面转换通过，尚未物理出纸。新增 36 项单元、1,038 组正文跨行、30 组图题正反向范围，以及源码/成品 UI 和引文性能验证。详见 `tests/docs/VALIDATION-2.1.17.md`。

**2.1.17（2026-11-12，macOS arm64）**：新增缩写快查、内部链接返回；返回按钮与临时目录提醒分别占位。引文按页缓存匹配，删除批注后刷新 PDF 底图，批注提示和列表闪烁。修复局部伪栏缝并扩展图注连续行归组。macOS 保留 CUPS 双面驱动参数，打印数据转换为 300 DPI 图像 PDF；原文档保存不受影响。仅运行本轮新增测试和必要构建检查，未连接真实打印机。计划见 `tests/docs/PLAN-2.1.17.md`，验收见 `tests/docs/VALIDATION-2.1.17.md`。


**2.1.16（2026-11-10，当前交付，macOS arm64）**：修复报销页漏字/字段误分栏、含双侧行号及图表的双栏漏识别、跨栏表注右半边拖选、上方跨栏公式吸入正文，以及整页表格误分栏。选择输入过滤带标记、半透明及几何叠加水印；十语言共用，无新增生产依赖。公开 23 份、223 页 PDF 全部替换内容，仅保留版式/几何，原图片和私密 PDF 对象不复制；143 个表单控件使用合成名称和值。旧原文锚点用例需迁移，Git 历史未自动改写。

本轮仅运行新增 50 项单元、84 组版式/字体/输入顺序组合、244 组逐字选区、脱敏实际输入 12 次窗口拖选，以及源码与最终 APP 各 6 次跨栏/公式/水印拖选、十语言切换；typecheck、直接生产构建、隐私和 diff 检查通过。不运行旧测试全集、`npm run build` 或一键全量打包脚本。

生成 APP：`npx --no-install electron-builder --mac dir --config.electronDist=node_modules/electron/dist`；补齐并严格验证 ad-hoc 签名。成品新增 UI 明确使用独立 `--user-data-dir`，避免单实例锁干扰现有应用。然后以 `--prepackaged release/mac-arm64/PDFuck.app --mac dmg` 生成 DMG，以 `ditto -c -k --keepParent` 生成 ZIP。`node tests/scripts/release-2.1.16-package-check.cjs` 核验版本、全部生产字节、11 个 OCR 模型、签名、DMG/ZIP 和 SHA-256，输出发布 JSON/校验清单。无 Developer ID、未公证；Windows/Intel/真实安装卸载未验证。详见 [计划](tests/docs/PLAN-2.1.16.md)、[验收记录](tests/docs/VALIDATION-2.1.16.md) 和 [夹具隐私说明](tests/fixtures/README.md)。

**2.1.15（2026-11-04，macOS arm64，最新重打包）**：修复公式/缩进混排导致重复栏缝的共享候选归属与边界定位，保留原有图注、表格及手动分栏能力。新增 40 个实文档变体、24 个多栏组合及两档缩放界面检查通过；重跑可执行的历史分栏/选择专项，82 项相关单元通过。4 份早期样本缺失，相关用例明确列为未验证，不能宣称全部通过。类型检查与直接生产构建通过，重建 APP、DMG、ZIP 和 SHA-256。按用户要求不启动成品复测；ad-hoc 签名，未公证、未验证 Windows。详见 [验收记录](tests/docs/VALIDATION-2.1.15.md)。


**2.1.14 实文档追加验收（2026-11-04）**：共享单栏流域与同基线片段修复，搜索选项紧凑换行并记忆可调尺寸。收到用户完整框选回归要求后，追加 203 项相关单元、31 页实文档 3,004 组范围、20 次真实拖选、八份历史界面专项、56 单元格和普通正文跨页检查；缺失历史样本明列于 `tests/docs/VALIDATION-2.1.14.md`。成品实文档检查已完成；用户随后要求停止成品复测，因此未执行成品跨页及最终包核验脚本，具体范围见验收记录。

本文档用于版本更新后的桌面端发布。后续会话应按顺序完成版本同步、检查、生产构建、签名、打包和产物验证，不要只改版本号或只生成其中一个文件。

## 1. 发布产物

macOS（建议在 macOS 上构建）：

- `release/mac-arm64/PDFuck.app`：Apple Silicon 可运行应用；Intel 构建目录通常为 `release/mac/PDFuck.app`。
- `release/PDFuck-<version>-macOS.dmg`：带 Finder 布局的安装镜像。
- `release/PDFuck-<version>-macOS.zip`：便于传输的 `.app` 压缩包。

Windows（建议在 Windows 上构建）：

- `release/win-unpacked/PDFuck.exe`：解包后的可运行程序。
- `release/PDFuck-<version>-Windows-Setup.exe`：NSIS 安装包。
- `release/PDFuck-<version>-Windows.exe`：便携版，实际名称以 `package.json` 的 `artifactName` 为准。

## 2. 环境准备

**2.1.14 当前交付（2026-11-04，macOS arm64）**：修复单栏正文跨行选区、全文评价自定义模板持久化、选区搜索预填与全词匹配、密集书签高亮与页码右侧布局、合并前选择插入/新建，以及 macOS CUPS 双面参数传递。新增文案覆盖十语言。仅运行本轮新增 25 项单元测试、`node tests/scripts/release-2.1.14-ui.cjs`、typecheck、直接生产构建和 diff 检查；不运行旧测试全集。直接生成 APP，ad-hoc 签名后生成 DMG/ZIP；新增 `node tests/scripts/release-2.1.14-package-check.cjs` 核对生产字节、版本、11 个 OCR 模型、签名、DMG/ZIP 完整性及 SHA-256。无 Developer ID，未公证；未向真实打印机发送作业，未做 Windows 实机验证。详见 [验收记录](tests/docs/VALIDATION-2.1.14.md)。

**2.1.13 当前交付（2026-11-03，macOS arm64）**：保留无文档合并入口、十语言外部文件转换确认，以及实验室窗口的尺寸持久化和提示词伸展布局。本轮修正范围越界：恢复“关于”复用的 OCR 组件/样式和普通批注原有行为，仅实验室功能新增调整尺寸与持久化。只运行本轮新增 `node tests/scripts/release-2.1.13-dialog-scope-ui.cjs`，检查十语言“关于”、OCR、普通批注与实验室窗口的真实拖动、间距和尺寸恢复；首轮 6 项单元测试及历史测试不重跑。另执行 typecheck、直接生产构建和 diff 检查。使用 `npx --no-install electron-builder --mac dir --config.electronDist=node_modules/electron/dist` 生成 APP，补齐 ad-hoc 签名，再用 `npx --no-install electron-builder --prepackaged release/mac-arm64/PDFuck.app --mac dmg` 和 `ditto -c -k --keepParent release/mac-arm64/PDFuck.app release/PDFuck-2.1.13-macOS.zip` 生成 DMG/ZIP。按用户最新要求，成品不复测、不启动，也不运行静态包验收脚本；仅生成 SHA-256 发布元数据。验收计划见 [PLAN-2.1.13](tests/docs/PLAN-2.1.13.md)，结果见 [VALIDATION-2.1.13](tests/docs/VALIDATION-2.1.13.md)。

**2.1.12 当前交付（2026-10-30，macOS arm64）**：在表单外观修复后，按[补充计划](tests/docs/PLAN-2.1.12-form-followup.md)增加文字表单选择复制、原字段填写与外观更新，保护连续填写、撤销重做、保存、跨页同名字段及关闭流程；标签增加临时文件时钟图标。本次只运行新增的 10 项单元测试和六组 Electron 交互验收、typecheck、直接生产构建及包检查，不重跑既有 2.1.12 或更早测试。单元命令为 `node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.1.12-form-followup.test.tsx --reporter=json --outputFile=tests/output/form-followup/unit-results.json`；UI 命令为 `node tests/scripts/release-2.1.12-form-followup-ui.cjs`，按用户最新要求，打包后不启动 APP、不运行 APP 测试，仅做交付包完整性、资源一致性与签名校验。验收放 `tests/output/form-followup/{source,packaged}/`，临时输入和隔离配置放 `tests/tmp/form-followup/`，均已忽略。初次 2.1.12 验收属于之前的记录，不代表本次重跑。根 README 只保留能力与使用说明，不记录版本迭代。

打包使用 `npx --no-install electron-builder --mac dir --config.electronDist=node_modules/electron/dist`，补齐并严格验证 ad-hoc 签名。以 `PDFUCK_SMOKE_EXECUTABLE="$PWD/release/mac-arm64/PDFuck.app/Contents/MacOS/PDFuck" node tests/scripts/release-2.1.12-ui.cjs` 验收成品，再用 `electron-builder --prepackaged release/mac-arm64/PDFuck.app --mac dmg` 和 `ditto -c -k --keepParent release/mac-arm64/PDFuck.app release/PDFuck-2.1.12-macOS.zip` 生成 DMG/ZIP。运行新增 `node tests/scripts/release-2.1.12-package-check.cjs` 对照全部生产资源、版本、OCR、签名、DMG、ZIP 和 SHA-256，生成发布清单。无 Developer ID 时明确未公证；不宣称 Windows 或真实打印机/系统安装验收。原表单不扁平化；打印只处理临时副本。现行结果见 [2.1.12 验收](tests/docs/VALIDATION-2.1.12.md)，以下为历史记录。

**2.1.11 图框范围修复交付（历史，2026-10-23，macOS arm64）**：定向执行 `npm run test:release-2.1.11-visual-bounds`（12 项）、typecheck、直接生产构建，以及新增 `node tests/scripts/release-2.1.11-visual-bounds-ui.cjs`。新样本归档在 `tests/fixtures/c51a56aedd2c14bdb9350163dc6d7217.pdf`；逐页检查十页及两页现有表格，验证六个图索引、裁剪后的边界、分图归组、完整图注和正文双向复制。修复共用绘图解析中的 Form BBox、矩阵、路径裁剪及恢复，不用武断的面积上限隐藏错误。源码及最终 APP 分别运行本轮新增窗口验收，输出 `visual-bounds-source/` 与 `visual-bounds-packaged/`；完成 APP 签名后再生成 DMG/ZIP，运行更新后的包检查并更新 SHA-256。版本保持 2.1.11。现行结果见 [验收记录](tests/docs/VALIDATION-2.1.11.md)；下方两轮均为历史记录，未记为本轮重测。

**2.1.11 页外图表/批注修复交付（历史，2026-10-23，macOS arm64）**：保持 2.1.11，定向执行 `npm run test:release-2.1.11-followup`（18 项）和 `node tests/scripts/release-2.1.11-followup-ui.cjs`。源码和最终 APP 均检查页外图表过滤、部分可见/旋转裁切边界、多轮重复自动批注、两轮润色择一、撤销/重做和保存重开。仅运行这些新增项及必要 typecheck、直接生产构建、diff、更新后的 `release-2.1.11-package-check.cjs`；不将上轮结果记为本轮重测。APP、ad-hoc 签名、DMG/ZIP 流程不变；成品 UI 改用 `release-2.1.11-followup-ui.cjs`，更新相同文件名的产物和 SHA-256。人工批注、人工编辑和带回复批注不自动覆盖。现行结果见 [验收记录](tests/docs/VALIDATION-2.1.11.md)。下方原有 2.1.11 测试范围为首轮记录。

**2.1.11 首轮交付（历史，2026-10-23，macOS arm64）**：先按 [计划](tests/docs/PLAN-2.1.11.md) 修改，定向执行 `npm run test:release-2.1.11`、`node tests/scripts/release-2.1.11-ui.cjs` 和 `node tests/scripts/release-2.1.11-papers.cjs`，另做 typecheck、直接生产构建和 diff 检查。仅运行本版新增项，不调用历史全量测试、`npm run build` 或一键发布脚本。共用 AI 操作区留白、CJK 选区完整高度、左侧 12px 状态栏及图表区域隔离/半透明索引见 [验收记录](tests/docs/VALIDATION-2.1.11.md)。

直接 `npx --no-install electron-builder --mac dir --config.electronDist=node_modules/electron/dist` 生成 APP，核验/补齐 ad-hoc 签名；再 `npx --no-install electron-builder --prepackaged release/mac-arm64/PDFuck.app --mac dmg` 和 `ditto -c -k --keepParent release/mac-arm64/PDFuck.app release/PDFuck-2.1.11-macOS.zip`。以 `PDFUCK_SMOKE_EXECUTABLE` 指向最终 APP 的 `Contents/MacOS/PDFuck` 运行本版新增 UI；新增 `node tests/scripts/release-2.1.11-package-check.cjs` 核对全部生产字节、版本、OCR、签名、DMG/ZIP 及 SHA-256。无 Developer ID，明确 ad-hoc、未公证；不宣称 Windows 实机验收。现有 `.gitignore` 已覆盖新装环境和输出，无需修改。

**2.1.10 当前交付（2026-10-19）**：本轮按用户要求只运行新增 `npm run test:release-2.1.10`（12 项定向单元测试及迁移静态检查）、`node tests/scripts/release-2.1.10-ui.cjs`，另执行 typecheck、直接生产构建、diff 和包内资源校验。新 UI 在源码与最终解包成品检查 `tests/fixtures/785904351dabdab98176b914912cc8dd.pdf` 两页的实际栏线、双向跨行选择/复制，以及十语言 × 双主题 × 四字号 80 组工具条布局；新增便携检查使用同一脚本的 `--portable`。修复错行/密集公式漏检和公式编号空隙误报，同时修复长翻译文本的大字号工具条溢出。

测试目录已统一为 `tests/unit/`、`tests/scripts/`、`tests/fixtures/`、`tests/docs/`、`tests/tmp/`、`tests/output/`。已有 `test:*` 命令名保留，内部路径已更新；所有版本文档的命令路径已同步。原始样本可被 Git 跟踪，未新增或修改 `.gitignore`。部分历史输入原本缺失，见 `tests/fixtures/README.md`；不得将未运行的历史用例记为通过。目录、当前完整定向命令和分阶段重测方式见 [测试说明](tests/README.md)，根因和结果见 [2.1.10 验收](tests/docs/VALIDATION-2.1.10.md)。

新增项通过后，直接 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist` 生成 Windows x64 安装包、便携版及解包程序。以 `PDFUCK_SMOKE_EXECUTABLE` 指向 `release/win-unpacked/PDFuck.exe` 运行本轮新增 UI，再运行 `node tests/scripts/release-2.1.10-ui.cjs --portable` 和 `node tests/scripts/release-2.1.10-package-check.cjs`；逐字节校验生产资源、版本、OCR/打印资源、EXE 属性、签名和 SHA-256。当前这次定向交付不调用下文用于全量发布的 `npm test`、`npm run build`、`dist:win` 或一键全量发布脚本；不宣称 macOS 构建或真实系统安装/卸载已验收。

**2.1.9 后续修复重新交付（2026-10-14）**：版本保持 2.1.9，以下现行验收覆盖初次交付与用户补充。`npm run test:release-2.1.9` 现为 4 个新增测试文件、16 项；保留 `tests/scripts/release-2.1.9-ui.cjs` 的中文压缩标点与原文卡片检查，新增 `tests/scripts/release-2.1.9-survey-ui.cjs` 使用 `tests/fixtures/0e86a90471d190285a1db37076d60656.pdf` 第 17/20 页检查纯空格与词尾空格双向选择/复制、特殊符号与跨栏图注、指定页码与上下文/报告隔离、暂停/继续/导出失败恢复、固定操作区与书签底栏。两套新 UI 分别覆盖十语言 × 双主题 × 四字号各 80 组，并在源码和最终解包成品运行；AI 集成通过本地 IPC 测试夹具，不调用外部模型。源码和最终包均用本轮修改重新生成，更新原有同名 Windows 2.1.9 安装包/便携包与 SHA-256；实际运行便携版的新增检查。仅执行本轮新增项、typecheck、直接生产构建、diff 与包内资源检查，不执行历史全量回归。当前记录以 `tests/docs/VALIDATION-2.1.9.md` 与本轮发布 JSON 为准。

**2.1.9 选区、批注原文与简洁文案（2026-10-14）**：本轮按用户要求只运行新增 `npm run test:release-2.1.9`（10 项）与 `node tests/scripts/release-2.1.9-ui.cjs`，另执行 typecheck、直接 `electron-vite build`、diff 检查。新 UI 验证使用 `tests/fixtures/8e25ce03fc94eb2eb33e99ab01bb89a1.pdf` 实际双向拖选、正常/高缩放、剪贴板、批注原文卡片、保存重开，以及十语言 × 双主题 × 四字号的 80 组布局；新增检查也覆盖滚动条出现时缩放不回退。计划与结果见 `tests/docs/PLAN-2.1.9.md` 和 `tests/docs/VALIDATION-2.1.9.md`。不调用旧测试全集、`npm run build`、`dist:win` 或一键全量打包脚本。通过后直接 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist` 生成 Windows x64 安装包/便携版/解包程序，以 `PDFUCK_SMOKE_EXECUTABLE` 指向成品运行本轮新增 UI 检查；运行新增 `node tests/scripts/release-2.1.9-package-check.cjs` 核对所有生产资源、版本、文件属性、签名和 SHA-256。Windows 没有可信签名证书时明确标记未签名；本轮不宣称完成 macOS 构建或全量历史回归。

**2.1.7 可用性修复与重新交付（2026-10-12）**：版本与锁文件保持 2.1.7，无新增依赖。普通增字、换行、缺字和格式调整自动进入既有 Chromium PDF 矢量排版流程；小改动继续复用原指令。编辑前加载与预览相同的保存快照，避免后续编辑解析内存指令流失败。自动复用嵌入字体程序、基线与间距，字体子集缺字时自动补齐并标明。修复段落合并公式编号、平台字体影响几何，以及短行和公式使同一栏沟的候选中心漂移的问题。选择、段落宽度与可视栏线共用实际栏沟。

用户 Markdown 后续可用性修复：完整读取绘制指令中使用的字体，按完整 ToUnicode 字符表区分同名字体子集（包括新子集是原子集的一部分的情况），合并同一字族的段落与字宽，兼容 ExtGState 字体，并将同一字体的自动补字合回原行；打印输出同样读取 Type3 FontDescriptor 字体名，并处理 Chromium 对嵌套子集名中加号的改写，还原私有字形的原文与标点。自动排版的系统补字保留原字体类别。页面编辑失败反馈留在格式栏，保留草稿并可重试，不弹通用错误窗口。

本轮仅执行关键 `tests/unit/renderer/src/lib/release-2.1.7-repair.test.ts`、`tests/unit/renderer/src/lib/release-2.1.7-markdown.test.ts` 共 13 项，以及 `tests/scripts/release-2.1.7-repair-ui.cjs`、`tests/scripts/release-2.1.7-markdown-ui.cjs`、typecheck、生产构建和 diff 检查。新 UI 验收使用用户提供的实际 3b95731def6670092b365d8fc1cf3b0b.md，验证无衬线/衬线 14pt、连续修改、格式、保存重开再次修改、段落外像素保持，以及模拟输出失败时无弹窗且草稿保留并可重试。命令为 `npm run typecheck`、`npm run test:release-2.1.7`；旧 UI 入口转发至当前验收。计划与记录见 `tests/docs/PLAN-2.1.7-repair.md`、`tests/docs/VALIDATION-2.1.7.md`。生成 macOS arm64 APP / DMG / ZIP；以 `PDFUCK_SMOKE_EXECUTABLE` 指向成品执行上述两项关键 UI 验收，使用独立 `--user-data-dir`。随后运行 `node tests/scripts/release-2.1.7-package-check.cjs` 核对生产字节、版本、签名、DMG 和 ZIP，并更新 SHA-256 清单。本机没有 Developer ID，采用 ad-hoc 签名且未公证；不调用旧测试全集或一键打包脚本。

**2.1.6 新建文档与 Tab 缩进（2026-10-07）**：版本及锁文件同步为 2.1.6，无新增依赖。保存左侧增加同高 36px 的新建图标，无标题浮窗仅提供 Markdown/TXT 类型选择；按用户最终要求，选择前不显示警示框。创建后在源码工作区显示临时目录警告风格的保存提醒，空白文件也视为未保存，首次保存强制选择路径，取消保留文档；关闭复用原保存/放弃/取消确认，标签存档不会收录无磁盘路径的新文件。新文档保留字号与换行偏好，原先仅 PDF 视图时自动露出源码。源码 Tab 插入真实制表符或逐行缩进，Shift+Tab 删除一档前导 Tab/最多四空格；保留选区，进入既有撤销历史，兼容输入法，Esc 可离开编辑区。制表符显示宽度为四字符，与 TXT PDF 一致。新浮窗和提醒支持十语言、双主题及四档界面字号，编辑器 S/M/L 沿用原设置。

本轮只运行新增 `tests/unit/renderer/src/lib/release-2.1.6.test.ts`（6 项）、`tests/unit/main/release-2.1.6.test.ts`（2 项），以及新增 `tests/scripts/release-2.1.6-ui.cjs` 的 behavior/layout/labels/edge 阶段；通过后只补测受修改影响项。验收覆盖首次取消/空文件保存/实际 Unicode 文件、Tab/反缩进/选区/撤销重做/输入法/键盘退出、S/M/L/换行、空文档关闭提示，以及最小窗口十语言 × 双主题 × 四字号 80 组布局。最后执行必要 typecheck、生产构建与 diff 检查；不运行旧测试全集、`npm run build` 或一键打包脚本。

通过后直接 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist`，生成 Windows 安装版、便携版与解包 EXE。新增 `node tests/scripts/release-2.1.6-packaged.cjs` 实际启动解包/便携/便携重启，检查新建与 Tab、保存提醒、关闭提示及偏好；`node tests/scripts/release-2.1.6-resources.cjs` 核对最终包内版本、生产文件和原生打印/OCR 资源。记录版本、签名状态及 SHA-256 到 `tests/docs/VALIDATION-2.1.6.md` 和 release 清单。根目录 `index-CWy75cA3.css` 无工程引用且不入包，保留原文件。Windows 不宣称 macOS 原生构建或验收。

**2.1.5 TXT 与共用文字编辑器（2026-10-06）**：版本和锁文件同步为 2.1.5，复用 Markdown 文档状态、历史、搜索、模板及 Chromium PDF 渲染。TXT 使用转义后的纯文本排版；Windows/macOS 配置增加 `.txt` Editor 关联。编码转换直接使用既有 `iconv-lite` 0.6.3，统计检测新增 `chardet` 2.2.0；两者为运行时依赖。先处理 BOM/严格 UTF-8，再检测常见传统编码；保留换行，显式重读处理歧义，不能无损转换则拒绝写入。

共用编辑器固定左侧虚拟行号，以逻辑行显示，底栏图标切换横向滚动/自动换行并保存偏好；续行留白，行号使用独立主题底色与较淡、稍小的数字。底部状态栏显示全文/选区字数及编码。文字颜色按纸张背景计算，复用十语言、双主题、界面四档字号和编辑器 S/M/L。实验室对文字选区润色、修订、翻译及自动检查直接写回原文，评价追加文末；写回进入原有撤销历史，过期/冲突目标拒绝覆盖。仅编辑器视图禁用 PDF 页面、批注、OCR、图像选择和打印入口；保存、搜索、主题、提示及标签按实际文档类型显示。

本轮仅运行新增 `tests/unit/main/release-2.1.5.test.ts` 与 `tests/unit/renderer/src/lib/release-2.1.5.test.tsx`（共 8 项），新增 `tests/scripts/release-2.1.5-ui.cjs --checks=editor,encoding,lab,layout,labels,font,boundary,policy`（支持分阶段），以及必要 typecheck、生产构建、diff 检查。已通过部分保留，修改后仅重测受影响部分；不调用旧测试全集、`npm run build` 或一键发布脚本。新增 UI 覆盖真实 TXT/Markdown 打开、搜索、选区统计、PDF 导出、转换保存、失真保存保护、AI 写回/撤销/过期保护，以及十语言 × 双主题 × 四字号的 80 组布局。

2.1.5 后续修正统一编码弹窗下拉框/按钮高度，区分行号栏颜色与底色，并加入持久化自动换行开关。复用原生 textarea 排版和 DOM Range 定位逻辑行，仅保留可见行号；续行不重复编号，避免序号与正文混淆。追加 `tests/unit/renderer/src/lib/source-editor-layout.test.ts` 和 `tests/scripts/release-2.1.5-wrap-ui.cjs`（可执行 `npm run test:release-2.1.5-wrap`），只补测逻辑偏移、换行偏好、新多语言提示、源码软换行、稀疏行号、空行输入/撤销、搜索定位、20/70% 分栏、S/M/L，以及 80 组主题/语言/界面字号的控件高度与行号布局。重新打包后仅执行 `node tests/scripts/release-2.1.5-packaged.cjs --checks=wrap` 的解包/便携/重启阶段，另核对最终生产资源、版本、签名及哈希；保留此前已通过的验收结果。

通过后直接运行 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist`，生成安装版、便携版、解包 EXE；运行新增 `node tests/scripts/release-2.1.5-packaged.cjs`，实际启动解包、便携及便携重启，核对 Unicode TXT 参数、运行时编码检测、字面 PDF、状态栏、行号、仅编辑器功能边界与偏好。核对最终版本、app.asar 生产文件、编码依赖/许可、原生打印和 OCR 资源、Authenticode 与 SHA-256，记录至 `tests/docs/VALIDATION-2.1.5.md` 和 release 清单。最后的快捷键/保存状态修正仅补测 `--checks=boundary` 成品阶段，并更新哈希；修订请求始终附加仅输出可替换文字的约束。TXT 文件关联配置属于本次新增静态核验；不修改本机默认关联或执行旧安装/卸载全集，Windows 不宣称 macOS 实机验收。

**2.1.4 搜索窗与 Markdown 搜索（2026-10-06）**：清单及锁文件同步为 2.1.4，无新增依赖。共用搜索窗通过 portal 放在 app-shell 内，避开 Markdown 表单样式并继承真实明暗主题及自定义强调色。按正文档字号和视区设置宽度，复选框不压缩、完整选项块换行，标题固定、正文滚动，复用浮窗避让/拖动。源码 Ctrl/⌘+F、PDF 搜索和工具面板入口按当前区域路由；源码结果显示行号、精确选区并滚动定位，支持 Enter/Shift+Enter 遍历、Escape 焦点恢复、大小写/忽略空白/正则及预设，修改后取消过期结果。

本轮仅执行新增 `tests/unit/renderer/src/lib/release-2.1.4.test.ts` 和 `tests/scripts/release-2.1.4-search-ui.cjs`（可用 `--checks=behavior,layout,pdf,accessibility,contrast,navigation` 定向执行），以及必要 typecheck、生产构建和 diff 检查。新布局验收覆盖十语言 × 双主题 × 四字号 × 两种窗口，共 160 组，附加字体族及极窄视区。无需调用旧测试全集、`npm run build` 或一键发布脚本。通过后直接使用 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist`，再运行新增 `node tests/scripts/release-2.1.4-search-packaged.cjs` 实际启动解包、便携及便携重启，检查源码单栏搜索、Unicode 参数、精确定位、真实深色主题和布局。核对版本、包内生产文件、Authenticode 及 SHA-256，记录至 `tests/docs/VALIDATION-2.1.4.md` 与 release 清单。目视后新增结果标题对比度及首次 Shift+Enter 检查；最终修正后仅运行 `--checks=contrast,navigation` 成品阶段，更新所有交付哈希。安装器资源及文件关联沿用原配置，不重复旧安装测试；不宣称 macOS 实机验收。

**2.1.3 Markdown 无标题工作区及交互修复（2026-10-06）**：清单和锁文件同步为 2.1.3，无新增依赖。删除 Markdown 总工具栏与双栏面板标题、外侧留白及卡片边框；源码和 PDF 自标签栏下沿铺满可用区域。只保留一条 47px 底栏，源码/PDF 操作分别与各自分栏对齐；统一 28px 图标按钮，源码 S/M/L 恢复 A− / 当前档位 / A＋ 选择器，字符统计放入提示。取消文本样式底栏入口，改为框选或右键直接在选区/鼠标旁显示工具栏，支持键盘选区、Shift+F10 和 Escape；不抢占正文焦点，保留选区，插入、滚动或外部点击后关闭。提示根据实际按钮和提示尺寸定位，随视区、分栏和字号变化重新计算。渲染状态共用底栏，复用十语言、双主题、四档界面字号和原有偏好。

本轮仅执行新增 `node tests/scripts/release-2.1.3-interaction-fixes-ui.cjs`，支持 `--checks=selection,layout,hints` 分阶段。选区阶段检查真实鼠标/键盘框选、格式插入和撤销、右键插入、键盘菜单焦点、边缘避让及收起；布局覆盖 80 组语言 × 主题 × 字号及最小窗口 20/80/42% 分栏；提示检查 560 个源码/PDF 按钮定位。先前本次新增的保存/另存/真实 PDF 导出、模板/刷新等基础检查结果保留；替换掉依赖旧底栏语法入口的中间脚本。只重测受后续修复影响的阶段，未运行旧测试全集或一键发布。执行 typecheck、生产构建及 diff 检查后，直接使用 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist`。随后执行新增 `node tests/scripts/release-2.1.3-interaction-fixes-packaged.cjs`，验证实际解包/便携 EXE、Unicode Markdown 参数、选区和右键工具栏、按钮对齐、提示、真实 PDF 和便携重启偏好。核对最终成品版本、包内资源、Authenticode 与 SHA-256，记录于 `tests/docs/VALIDATION-2.1.3.md` 及 release 清单。安装器资源沿用已验收配置，不重复旧安装测试，不修改本机安装或默认文件关联，不宣称 macOS 实机验收。

2.1.3 后续插入滚动/字号控件修复：快捷插入共享流程先恢复 textarea 插入选区，再以 preventScroll 返回焦点，避免受控值更新后临时末尾光标导致跳到底部。恢复原 A− / S·M·L / A＋ 选择器，保留唯一底栏和偏好。新增 `--checks=insertion,font` 验证 6 个插入位置/选区/同步场景及 80 组字号控件；只运行此新增阶段和必要类型/构建/diff 检查，不重复此前已通过项。重新打包后同一成品脚本用 `--checks=insertion,font` 检查实际解包/便携插入位置及字号控件、重启偏好，更新资源、版本、签名、SHA-256 和发布清单。

**2.1.2 Markdown 滚动、历史与紧凑字号（2026-10-05）**：清单和锁文件同步为 2.1.2，无新增依赖。源码与分栏把手取消焦点边框。双栏新增 36px 同步滚动开关，默认关闭；按阅读进度双向联动，兼容连续/单页、PDF 页码导航及预览重新生成，单栏时禁用但保留设置。源码 S/M/L 字号位于底部状态栏（界面正文字号的 90%/100%/120%），不单独占用工具栏行；窄于 420px 的栏隐藏保存快捷键说明，字符计数截断，字号控件始终可操作。字号与同步开关持久化，PDF 排版字号独立。

源码输入、粘贴和格式插入进入独立的每文档历史；相邻输入在 800ms 内合并为一步，保存及 PDF 自动更新不清除历史，关闭文档后释放。顶部撤销/重做按最近操作或激活的源码/PDF 区域执行；源码支持 Ctrl/⌘+Z、Shift+Z 和 Ctrl/⌘+Y，恢复选区，新编辑清除重做。历史最多保留 100 个快照/约 800 万字符，至少保留最近一步，历史不跨进程保存。PDF 原有撤销及编辑保护继续复用。

本轮只运行新增 5 项单元测试 `node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.1.2.test.ts`，新增 UI `node tests/scripts/release-2.1.2-ui-smoke.cjs`（支持 `--checks=history,scroll,navigation,layout,persistence`；已通过部分不重复，修复后只检查受影响部分），以及 typecheck、生产构建和 diff 检查。新 UI 检查真实键盘/按钮历史、独立 PDF 编辑历史、双向滚动/页码导航、80 组十语言 × 双主题 × 四字号、应用支持的最小窗宽下单行状态栏，以及跨文档/重启偏好。随后直接运行 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist`，不调用旧测试全集或一键完整发布。成品仅执行新 `tests/scripts/release-2.1.2-packaged-smoke.cjs`，实际启动解包、便携及便携重启并验证本次控件、源码撤销和偏好；安装器资源沿用 2.1.1 Logo/旧版本提示，仅执行 `powershell -NoProfile -ExecutionPolicy Bypass -File tests/scripts/windows-installer-check.ps1 -IconOnly` 核对最终 EXE 图标，未重复旧安装状态测试。记录成品版本、包内资源一致性、签名及 SHA-256 到 `tests/docs/VALIDATION-2.1.2.md` 与 release 清单。Windows 不构建或宣称 macOS 实机验收。

**2.1.1 Markdown 与 Windows 安装器（2026-10-05）**：本轮版本同步为 2.1.1，无新增依赖。快捷插入入口只显示 `+`，常用语法工具紧凑排列，窄栏按组换行；源码停止修改 1.5 秒后自动更新 PDF，输入法组字、正在渲染、已有 PDF 编辑及上次渲染失败时暂停自动刷新。过期结果不替换当前预览。源码快捷键为 Ctrl/⌘+B（加粗）、I（斜体）、U（下划线）、E（行内代码）、K（链接）及 Shift+X（删除线）；下划线仅解析无属性的成对 `<u>` 标记，其他原始 HTML 仍禁用。五种模板每页底部统一显示“当前页 / 总页数”，分栏拖拽比例继续在打开其他 Markdown 及重启后复用。另存为图标重绘，Markdown 按钮使用不受栏内裁切影响的应用内悬浮提示，兼容十语言、双主题和四档界面字号。

本次只执行新增测试与必要检查：`npm run typecheck`、`node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.1.1.test.tsx`、`npx --no-install electron-vite build`、`node tests/scripts/release-2.1.1-ui-smoke.cjs`、`git diff --check`。UI 脚本支持 `--checks=debounce,shortcuts,layout,footer,ratio`，失败后只重试受影响部分；旧测试全集和一键打包流程不在此次验收范围内。通过后直接运行 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist`。成品执行新增 `node tests/scripts/release-2.1.1-packaged-smoke.cjs`，检查解包/便携启动、Unicode Markdown 参数、实际 PDF 和便携重启比例恢复。安装器执行新增 `npm run test:windows-installer`。验收、签名与 SHA-256 记录于 `tests/docs/VALIDATION-2.1.1.md` 和 release 清单。Windows 本机可交付安装版、便携版和解包 EXE；macOS 成品仍需在 macOS 原生构建与验收。

**2.1.0 macOS 安装器升级（2026-10-05）**：版本仍为 2.1.0，不执行 `npm version`。应用、DMG 挂载卷和 DMG 文件均使用 `resources/icon.icns` 小纸鸭 Logo；Finder 背景采用蓝紫/奶油色渐变、云朵、纸鸭和铅笔，保留真实图标的可拖动区域与中英安装说明。背景矢量源为 `resources/dmg-background.svg`，通过既有 Electron 绘图脚本生成 760×520 普通 PNG 和 1520×1040 Retina PNG，无新增依赖。macOS 安装器及 Markdown 验证要求见第 6 节。本轮按当前用户要求测试 Markdown；下面“不重复测试”的说明属于此前 Windows 修正版的历史范围。

2.1.0 增加 Markdown 文件编辑、五种 PDF 模板、可拖动/隐藏的双栏及十语言界面。无需新增依赖。Windows 在 `build.win.fileAssociations` 注册 `.md` Editor；macOS 在 `CFBundleDocumentTypes` 与 `UTImportedTypeDeclarations` 声明 Markdown，保留现有原生 ICNS。

本轮仅运行 `npm run typecheck`、`npm run test:markdown`（新增 11 项单元测试、生产构建和 Markdown UI 冒烟）及 `git diff --check`；不运行旧测试全集或一键打包脚本。新增 UI 检查源码保存/另存、真实五模板 PDF、多语言双主题四字号、拖动/关闭/恢复分栏、已有 PDF 编辑保护与关闭提示。通过后直接使用 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist` 生成 Windows 安装版、便携版与解包 EXE。使用 `PDFUCK_SMOKE_EXECUTABLE` 指向解包程序，重跑同一新增 UI 脚本；便携程序实际启动并检查 `.md` 参数与偏好重启恢复。保存版本、资源、签名、SHA-256 和测试范围至 `tests/docs/VALIDATION-2.1.0.md` 与 release 清单。macOS 的 `.app`/DMG/ZIP 与 LaunchServices 默认程序行为需在 macOS 原生构建验收，不能将配置检查写成实机通过。

本次用户在 Markdown 测试通过后明确要求“修改后已经做过的测试别再重复做”，因此最终图标修改只执行新增 `tests/scripts/folder-button-ui-check.cjs`，不重跑上述已通过的单元或 Markdown UI 测试，也不在成品上重复同一套检查。更新生产构建后正常打包，保留此前结果；仅补做尚未执行过的 `tests/scripts/markdown-portable-smoke.cjs` 重启持久化检查和成品版本、资源、签名、哈希核验。PDF 排版和 14 类快捷插入使用可拖动浮窗，底部操作栏固定；语法图标尺寸随界面字号变化并禁止换行。

顶部等高修正版继续保留 2.1.0：操作按钮、撤销/重做组和页码框统一为 36px。仅执行新增 `tests/scripts/titlebar-height-ui-check.cjs`（启用/禁用、十语言、双主题、四字号、两种窗宽共 320 组），不重复已完成的测试；生产构建后直接打包，核对最终资源并更新安装版、便携版、解包 EXE 的签名/版本/SHA-256 及发布清单。

Markdown 紧凑标题与模板修正版仍为 2.1.0：PDF 排版/刷新/保存按钮及双栏面板标题统一 36px，单栏隐藏面板标题并保留保存入口；关闭按钮改用 SVG，与保存/另存为居中对齐。所选模板与每个模板的设置分别持久化，兼容旧偏好记录；五模板为标题、引用、代码、表格等区域提供不同样式。本轮仅执行新增 `tests/unit/renderer/src/lib/markdown-template-settings.test.ts`（3 项）、`tests/scripts/markdown-layout-template-check.cjs`（80 组紧凑布局、实际打印窗口区域样式、独立模板跨重启记忆）及其 `--dirty-source` 定向检查（8 组保存图标对比度），以及类型检查和生产构建。通过的旧测试及本轮已通过项目均不重复；随后直接打包并更新成品资源和哈希。打印窗口仍禁用 JavaScript；检查脚本通过 DevTools 读取 CSS，不修改应用安全设置。

2.0.56 修复 Finder 小图标、首页 Logo、首次 AI 警告框按钮留白及鼠标缩放锚点。electron-builder 26.15.3 自动转换 PNG 得到的 16/32px ICNS 条目不兼容原生小图标显示，因此应用和 DMG 均直接使用 `resources/icon.icns`；用 `npm run render:mac-icon` 从既有 SVG 经系统 `iconutil` 生成，16/32px 为原生 ARGB，包含全部十种标准/Retina 表示。PDF 文件关联继续使用同样完整的 `resources/pdf.icns`。不要再将 macOS 应用/卷图标配置退回 PNG。无需升级依赖。

本版仅运行新增回归：`npm run test:release-2.0.56`（7 项新单元测试、生产构建和新 UI 测试），另执行 `npm run typecheck` 与 `git diff --check`。新 UI 测试覆盖首页和 AI 警告框的十语言 × 双主题 × 四字号、隐私确认行为、工具栏/真实 Ctrl 滚轮/快速滚轮/页间空隙/400% 上限、连续/单页及 96 页混合尺寸虚拟化、LTR/RTL，以及系统解码 ICNS 全尺寸。不要调用会执行旧测试的 `npm run build` 或一键发布脚本。

通过后直接使用 `npx --no-install electron-builder --mac dir --config.electronDist=node_modules/electron/dist` 打包，签名后由 electron-builder 生成 DMG，使用 `ditto` 生成 ZIP。通过 `PDFUCK_SMOKE_EXECUTABLE` 指向 `.app/Contents/MacOS/PDFuck` 复测同一个新增 UI 测试（独立临时用户资料），并核对成品中的 ICNS 与源文件一致。结果和截图位于 `tests/output/playwright/release-2.0.56-*`；验收记录见 `tests/docs/VALIDATION-2.0.56.md`。系统默认 PDF 应用与 `/Applications` 既有安装不由测试替换。

2.0.55 修复 macOS 文件打开后窗口未创建/未激活、默认 PDF 文件图标及全屏 Logo 留白。原生 PDF 图标为 `resources/pdf.icns`，使用 `npm run render:pdf-icon` 在 macOS 上从现有矢量 Logo 重新生成；包含 16–1024 像素与 Retina 表示，无字体依赖。Windows 文件关联配置移至 `build.win.fileAssociations`；macOS 在 `build.mac.extendInfo.CFBundleDocumentTypes` 声明 `com.adobe.pdf`、Editor 和 `pdf.icns`，图标通过 macOS 专用 `extraResources` 放到 `Contents/Resources`。

本版只运行新增测试：`node tests/scripts/run-vitest.cjs run tests/unit/main/release-2.0.55.test.ts`、生产构建后的 `node tests/scripts/release-2.0.55-macos-smoke.cjs`，以及必要的 `npm run typecheck` 和 `git diff --check`。也可用 `npm run test:release-2.0.55` 合并新增单元测试、生产构建和 macOS 窗口测试。不要调用会执行全部旧测试的 `npm run build` 或一键发布脚本。

直接使用 `npx --no-install electron-builder --mac dir --config.electronDist=node_modules/electron/dist` 打包，再签名并生成 DMG、ZIP。以 `PDFUCK_SMOKE_EXECUTABLE` 指向最终 `.app/Contents/MacOS/PDFuck` 运行同一个新增窗口测试，并运行 `node tests/scripts/release-2.0.55-launchservices-smoke.cjs` 验证 Finder 使用的 LaunchServices 文档 Apple 事件冷启动。原生前台和全屏测试需要解锁桌面，不能在登录/锁屏窗口下宣称通过。测试只结束自己启动的进程，不替换 `/Applications` 中已安装的应用，也不修改系统默认 PDF 应用。结果、图标与窗口截图写入 `tests/output/playwright/release-2.0.55-*`，验收记录见 `tests/docs/VALIDATION-2.0.55.md`。

2.0.52 新增实验室 AI 报告 PDF 导出（Markdown 渲染、生成时原文快照、完整 Markdown 与原文 UTF-8 附件；全文评价另附原 PDF 页面）、持久化的 Markdown 展示和列表/文内模式、AI 来源徽标、单行预览修复及书签展开/收起 SVG。文内卡片含作者、三种状态选择、正文与回复，双击编辑；每页纸张左上方外侧显示四类状态统计，使用共享十语言和三档字体变量。

2.0.52 界面修正版仅复测这次关联项目：`npm run test:release-2.0.52-fixes`（3 项定向单元测试及五类界面问题），必要的 typecheck/字号静态审计；按上述直接打包方式生成成品，再用 `PDFUCK_SMOKE_EXECUTABLE` 指向解包 EXE 运行 `tests/scripts/release-2.0.52-fixes-ui-smoke.cjs`。不运行无关 AI 报告检查或旧测试全集，重写最终成品清单及 SHA-256。

紧凑 AI 图标修正版使用 `node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.0.52.test.tsx -t 'icon-only'` 和 `tests/scripts/release-2.0.52-ai-badge-ui-smoke.cjs` 定向复测，按相同方式生产构建、直接打包及成品复测；便携启动检查增加纯图标断言。最终清单和哈希对应这一轮成品，不重跑无关测试。

仅运行本次新增测试：`npm run typecheck`、`node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.0.52.test.tsx`、`npx --no-install electron-vite build`、`node tests/scripts/release-2.0.52-ui-smoke.cjs` 和 `git diff --check`；多语言和字号脚本只作为静态审计。直接调用 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist` 打包，不使用运行全部旧测试的 `npm run build` 或一键发布脚本。使用 `PDFUCK_SMOKE_EXECUTABLE` 指向解包成品重跑新增 UI，执行 `node tests/scripts/release-2.0.52-portable-smoke.cjs` 检查真实便携启动、模式与 Markdown 偏好跨重启。核对版本、资源、签名和 SHA-256，记录于 `tests/docs/VALIDATION-2.0.52.md`。AI 与保存路径只使用本机测试替身，报告生成与写盘使用实际 IPC。

2.0.51 将保护边界保存为共享本地偏好，跨页、跨文档、应用重启后复用，保持 0–50 mm 与小数语义。缩放采用 React 更新前快照读取原页面坐标，再在更新后恢复滚动位置，统一覆盖工具栏、适合宽度/页面、Ctrl＋滚轮及侧栏自动缩放；优先保留可见裁切框、图片/图形草稿或选区的焦点。禁用浏览器滚动锚定竞争，滚轮监听允许取消默认行为，避免默认滚动叠加。十语言原有控件继续复用。

仅执行本次新增测试：`npm run typecheck`、`node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.0.51.test.ts`、`npx --no-install electron-vite build`、`node tests/scripts/release-2.0.51-ui-smoke.cjs` 与 `git diff --check`（新增单元/UI 与构建可合并为 `npm run test:release-2.0.51`）。直接调用 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist` 打包；`PDFUCK_SMOKE_EXECUTABLE` 指向解包成品重跑新增 UI，并运行 `node tests/scripts/release-2.0.51-portable-smoke.cjs` 实际验证便携 EXE 的重启持久化和缩放。核对包内版本/资源、文件属性、签名与 SHA-256，记录于 `tests/docs/VALIDATION-2.0.51.md`。不执行全部旧测试与一键发布脚本。

2.0.50 在裁切框边增加“保护边界”：以毫米设置 0–50 mm 的四周留白，默认 0；识别后实时调整，始终以原始主体边界重新计算，重复智能裁切不叠加留白，页面边缘自动限制。手调框后重新识别才应用保护边界。操作条随视区、语言、字号和倍率调整位置，支持暗色主题与阿拉伯语。

本次按用户要求仅执行新增测试项：`npm run typecheck`、`node tests/scripts/run-vitest.cjs run tests/unit/renderer/src/lib/release-2.0.50.test.ts`、`npx --no-install electron-vite build`、`node tests/scripts/release-2.0.50-ui-smoke.cjs` 和 `git diff --check`（新增测试与构建也可合并执行 `npm run test:release-2.0.50`）。随后直接运行 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist` 生成 Windows 安装版、便携版和解包程序。通过 `PDFUCK_SMOKE_EXECUTABLE` 指向解包成品运行新增 UI 脚本，并执行 `node tests/scripts/release-2.0.50-portable-smoke.cjs` 实际验证便携 EXE 的保护边界。核对包内版本、原生资源、程序属性、签名和 SHA-256；验收见 `tests/docs/VALIDATION-2.0.50.md`。不运行包含全部旧测试的 `npm run build` 或一键发布脚本。

2.0.49 增加框选旁的智能裁切按钮，以独立高分辨率渲染识别当前选区可见像素边界，确认时仍沿用矢量 PDF 裁切。实验室新增“解释图片”、同风格图标、十语言的完整预设提示词和可最小化结果窗，仅发送所选 PNG，支持复制或写入原页便笺。图片与图形共用跨页拖放及目标页选择，保持确认、取消、保存重开和撤销语义；长文档只保留拖动源页和当前虚拟页窗口。

本次按用户要求仅执行新增测试项：`npm run typecheck`、`npm run test:release-2.0.49` 与 `git diff --check`，再直接调用 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist` 生成安装版和便携版。使用 `PDFUCK_SMOKE_EXECUTABLE` 指向成品运行 `node tests/scripts/release-2.0.49-ui-smoke.cjs`，检查包内版本、程序属性、签名、SHA-256 和本次功能。AI 请求及图片选择/保存 IPC 使用本地测试替身，不发送文档到外部模型。验收范围与交付记录见 `tests/docs/VALIDATION-2.0.49.md`；不调用包含全部旧测试的 `npm run build` 或一键发布脚本。

2.0.49 便携版另执行 `node tests/scripts/release-2.0.49-portable-smoke.cjs`：实际启动本轮便携 EXE，通过仅监听本机的 CDP 连接核对版本、PDF 打开、图片解释的框选/预设/最小化，以及已保存图片的跨页目标选择入口；退出该测试应用后关闭连接，不派发真实 AI 请求。

2.0.47 将打印从保存工具中移至独立的左侧模块，新增同风格矢量打印机图标；点击后直接打开原打印弹窗，不切换工具栏，快捷键和作业流程保持不变。PDF 视区缩窄且当前页超出可用宽度时自动适合宽度，并保留阅读位置；涵盖书签/批注列表展开、拖宽、工具栏展开和窗口缩小，以及首次打开文档自动出现书签栏的情形。侧栏收起和已经放得下的手动缩放不会被改动。`test:release-2.0.47` 使用混合宽度 PDF 验证打印入口、十语言、选页打印 IPC、无文档禁用，以及连续/单页模式下的侧栏缩放。验收记录见 `tests/docs/VALIDATION-2.0.47.md`。

本次按用户要求只执行新增测试：运行 `npm run typecheck`、`npm run test:release-2.0.47` 和 `git diff --check`，再直接调用 `npx --no-install electron-builder --win --config.electronDist=node_modules/electron/dist` 生成 Windows 安装版与便携版。通过 `PDFUCK_SMOKE_EXECUTABLE` 指向成品执行 `node tests/scripts/release-2.0.47-ui-smoke.cjs`，核对包内/可执行文件版本、签名和 SHA-256。不调用会执行全部旧测试的 `npm run build` 或一键发布脚本，不宣称完成全量发布回归。

2.0.46 修复长文档虚拟页与导航竞争：书签、页内链接和搜索结果先挂载目标页，按实际页位置定位，定位期间滚动监听不覆盖目标页；搜索高亮保留到下一次定位。搜索窗扩大并使用正文档字号、命中词高亮、明确的搜索中和空结果状态，支持窗口缩放、暗色主题及十种语言。`test:release-2.0.46` 使用 96 页混合尺寸 PDF 在真实窗口验证三类远距离跳转、搜索定位、空状态和多语言；本次按用户要求仅执行新增测试项。验收记录见 `tests/docs/VALIDATION-2.0.46.md`。

2.0.44 修复打印拼版遗漏 PDFuck 新增内容：打印前仅在临时副本中把新增文字、图片、图形、页码和水印的注释外观压入页面内容流，再进行单页或多页拼版；编辑中的原文档仍保持可编辑。页面管理新增原页码范围批量删除入口，支持逗号和连续范围，并与排序、旋转作为一次可撤销调整统一应用。`test:release-2.0.44` 覆盖三类新增对象进入打印任务、批量删除/撤销，以及真实窗口的打印 IPC 和 `2-4, 6` 批量删除；按用户要求仅执行该新增测试，并在源码与 Windows 成品上各运行一次。验收记录见 `tests/docs/VALIDATION-2.0.44.md`。

2.0.43 增加已添加文字框的四角拖拽缩放，栅格文字在拖动中按当前尺寸实时重新排版；临时目录判定在目录名任意位置匹配 `wechat/tmp/temp/qq/msg/chat/tencent/slack/feishu/dingding/linshi/deprecate/archi` 等提示词，Ctrl/⌘+S 自动改为“另存为”。同时修复页面管理弹窗滚轮、标签按空间自适应宽度及水印预览过小。打印改为小批次顺序排版和派发，默认 300 DPI，并把单页 PDFium BGRA 位图预算限制在 64 MiB，降低大文件在低内存 Windows 电脑上打印时闪退的风险。`test:release-2.0.43` 仅覆盖本次新增的模型与真实窗口检查，并在源码与 Windows 成品上各运行一次；验收记录见 `tests/docs/VALIDATION-2.0.43.md`。

2.0.42 支持空密码权限加密 PDF，并统一识别密码加密、打印/复制/修改/批注权限和数字签名。文档区明显提示受保护或已签名状态；签名入口验证 ByteRange、CMS 密码学完整性、整文件覆盖及证书信息，同时明确不代替操作系统信任链。编辑引擎无法安全写回时，可经二次确认生成不覆盖原件的高分辨率扁平化可编辑副本。`test:release-2.0.42-ui` 直接使用 `tests/fixtures/259aa43494a8a673ec4075bf6d13a191.pdf` 覆盖无底层错误打开、权限矩阵、实际签名验真、十语言提示、强制编辑副本与另存后移除加密/签名；按用户要求仅执行该新增测试，并在源码与 Windows 成品上各运行一次。验收记录见 `tests/docs/VALIDATION-2.0.42.md`。

2.0.41 修复混合页面尺寸文档的横向居中：连续阅读容器仍以最宽页面决定滚动宽度，但首次打开、普通缩放、跳页和工作区宽度变化时会按当前页中心校正横向滚动；Ctrl/⌘+滚轮继续保留鼠标锚点。`test:release-2.0.41-ui` 使用窄页、超宽页、窄页组合稳定复现旧问题，并覆盖打开、工具栏缩放、窗口缩放和跳页；按用户要求仅执行该新增测试，并在源码与 Windows 成品上各运行一次。验收记录见 `tests/docs/VALIDATION-2.0.41.md`。

2.0.40 修复水印实时预览：直接渲染当前 PDF 页面内容并按真实页面比例叠加水印；“实时预览”降为辅助字号，十语言功能说明同步精简。欢迎页与打开 PDF 弹窗新增最近记录清空入口，复用友好二次确认并明确不会删除本机文件。`test:release-2.0.40-ui` 覆盖真实页面预览、十语言、四档字号、两处清空入口、取消保护与确认清空；按用户要求仅执行该新增测试，并在源码与 Windows 成品上各运行一次。验收记录见 `tests/docs/VALIDATION-2.0.40.md`。

2.0.39 在编辑模块增加按页码范围添加文字水印的浮窗，支持字体、字号、角度、颜色、透明度、密度与实时平铺预览；水印严格裁切到页面范围，PDFuck 添加的水印可整体更新或一键删除，并随 PDF 保存。`test:watermark` 覆盖平铺、多语言目录、写回、重开、替换和删除；`test:watermark-ui` 覆盖入口、实时预览、页面范围、页边界裁切、添加和删除。本次按用户要求仅执行这两个新增测试，并在源码与 Windows 成品上运行 UI 测试；验收记录见 `tests/docs/VALIDATION-2.0.39.md`。

3.0.38 优化文本翻译设置窗和结果窗的间距、分区、主题色与底部操作栏；PDF 内置 Link 和关联引文覆盖按钮在普通、悬停、焦点及激活状态均保持完全透明，仅以描边/下划线提示交互，并移除原生 `title` 提示框；文档档案的改名、删除改为标题右侧的可访问矢量图标，删除确认才展开第二行。`test:lab-features-ui` 检查翻译设置按钮至少 14px 留白、原文/译文不同底色与内容/操作间距；`test:pdf-links-ui` 和 `test:reading-navigation-ui` 必须断言元素真实命中 `:hover`、计算背景 alpha 精确为 0 且无原生提示框；`test:document-archives-ui` 在十语言 × 双主题 × 四字号下检查操作与标题同行。源码和最终包均须执行，验收记录见 `tests/docs/VALIDATION-3.0.38.md`。

2.0.37 在实验室增加“文本翻译”开关与十种目标语言设置。启用后，所有模块的文字选区右键菜单均提供翻译；结果可一键写为 Highlight 高亮批注。单词选区会附带同栏少量上下文用于消歧，但提示词严格限制只输出选区译文；翻译使用独立请求，不取消其他 AI 任务。翻译复用既有 AI 自适应恢复链路，暂时性故障先自动重试，最终失败再显示手动重试。`test:lab-features-ui` 需覆盖第六个实验室按钮、开关与目标语言持久化、非批注模块右键入口、单词上下文与选区输出边界、首次 503 后自动恢复，以及翻译结果写回并在批注列表出现；源码和最终包均须执行。验收记录见 `tests/docs/VALIDATION-2.0.37.md`。

2.0.36 统一 OCR 缩小态与实验室窗口按钮的琥珀色提示；左侧“关于”入口固定以第二行外显版本号；重绘蓝色纸张小鸭 Logo，并以固定 30px 尺寸加入标题栏，同时更新 Windows/macOS 应用图标。PDF 导航新增页内 Link 注释覆盖层、命名/直接目标和精确纵向位置解析，长文档与单页模式等待目标页挂载后跳转；内置书签保留 URI 动作，外链仅允许 `http`、`https` 与 `mailto` 交给系统打开。`test:pdf-links-ui` 覆盖本地书签、外部书签、页内跳转和安全外链，源码与最终包均须执行；OCR、字号和发布 UI 回归分别检查缩小按钮颜色、两行版本入口及 Logo 固定尺寸。验收记录见 `tests/docs/VALIDATION-2.0.36.md`。

2.0.35 将版本信息移至左侧栏底部的“关于”弹窗，包含更新检查及官方 Releases 链接；OCR 支持缩小到工具栏并保留识别任务。发布、窗口标签和 EPS 测试从“关于”读取版本，另断言标题不含版本号、关于入口位于侧栏底部。OCR 源码/成品测试覆盖缩小恢复及十语言关于弹窗。验收记录见 `tests/docs/VALIDATION-2.0.35.md`。

2.0.34 修复打印左右滚动分区、移除模型设置最小化入口，将实验室窗口默认定位到右下角，新增文档标签档案。`test:document-archives-ui` 覆盖增改删、重启恢复、重复标签、缺失文件和 80 组多语言布局，已接入两平台常规源码/成品发布脚本；打印、模型设置、实验室、画板检查增加本次回归断言。本次沿用用户要求，执行构建与改动相关源码/成品测试，跳过 OCR、框选等无关大回归；范围详见 `tests/docs/VALIDATION-2.0.34.md`。

2.0.33 优化实验室窗口排版：当前模型摘要、说明和表单分层留白；共享 AI 过程卡片去除内部重复分隔线，取消按钮独立排列，统一结果与自动批注操作间距。`test:ai-settings-ui` 的 80 组检查增加摘要间距和文本边界断言；`test:lab-features-ui` 检查真实等待、自动批注和建议结果卡片在双主题、RTL、四字号和窄宽度下的分隔线、状态及取消按钮布局。验收记录见 `tests/docs/VALIDATION-2.0.33.md`。

2.0.33 本次交付按用户明确要求缩减为 UI 范围验收：保留已完成的源码检查，直接使用 `electron-builder` 生成 Windows 产物，成品复测模型设置与实验室窗口，并核验包内版本和文件哈希；不宣称完成全部 65 项发布检查。常规完整发布仍使用下文脚本。

2.0.32 升级 OCR 和实验室模型设置。OCR 继续使用锁定语言包，除日文保留 `4.0.0_best_int` 外采用 `4.0.0` 模型；资源体积增大，许可证随包复制。新增自动纠斜、低置信度复识别、CJK 伪空格整理与 RTL 文字层/框选修复。`test:ocr-ui` 记录 11 种语言各自原文的字符错误率，保留已知俄文大小写误判与韩英混排限制，增加正负倾斜坐标与中文/阿拉伯语原样复制断言。

OCR 宿主工作线程新增对 `pdf-lib` 的使用，`pdf-lib`、`@pdf-lib`、`pako`、`tslib` 及其嵌套依赖必须一并 `asarUnpack`；仅把引擎和工作线程解包会在成品出现 `Cannot find module 'pdf-lib'`，源码通过不能替代成品 OCR 检查。

`test:ai-settings-ui` 已接入源码和成品发布流程，覆盖旧配置迁移、保存/激活分离、取消、JSON 校验、重启及十语言 × 四字号 × 双主题 80 组布局。AI 单元测试覆盖服务商 Thinking、禁用降级、输出预算协商、截断恢复与长 SSE；`test:ai-smoke` 增加真实 52 秒首包等待及 35 秒 Thinking 间隔，运行时间约一分钟。默认请求 600 秒/65,536 Token；恢复总时限为配置超时两倍，最高 7,200 秒，每组请求最多尝试 24 次。完整验收记录见 `tests/docs/VALIDATION-2.0.32.md`。

2.0.31 增加原位 OCR。`npm ci` 安装锁定的 Tesseract.js 与 11 个语言数据包，构建复制 `4.0.0_best_int` 模型及许可证到 `out/ocr`。OCR 工作线程、引擎依赖与语言数据必须解包到 `app.asar.unpacked`，最终包不得依赖开发目录或运行时下载。`test:ocr-ui` 已接入 Windows/macOS 的源码与成品回归，验证中英扫描、混合原生文字、旋转裁剪、重复识别、取消、原位框选复制、保存及页面像素一致性，并覆盖十语言 × 四字号。模型层单元测试覆盖四种旋转、失败不部分写入与撤销重做；工作线程测试覆盖输入校验、取消、异常、超时与重试。

test3 与 Scheduling0826m 的长时间 CDP 拖拽回归使用关闭后台节流的隐藏 Electron 窗口，避免共享桌面鼠标移动混入拖选；selection-temporal-ui 记录异常帧的视口指针及页面几何。保留实时选区连续性与分栏断言。

2.0.30 的 annotation-dialog-interaction-ui-smoke 调用 annotation-layout-ui-checks，覆盖十语言 × 四字号的选项字重、编辑区随窗口增长、窄窗换行、同窗 AI 返回与取消草稿。lab-features-ui-smoke 检查同窗上下文选择、生成、填入回复草稿、确认及 PDF 保存重开。新脚本由现有源码/成品发布检查执行，不需新增依赖。

2.0.29 继续扩展 typography-ui-smoke：toolbar-ui-checks 检查阅读工具等高、批注人/单双行等高及四模块滚动条闲置/唤醒/原生拖动。ScrollWindow 单元测试覆盖计时重置、拖动保护、卸载清理和默认不启用。

2.0.28 的 typography-ui-smoke 额外执行 text-badge-ui-checks，对欢迎页/打开弹窗检查四字号 × 十语言 × 两主题，并验证密码 PDF、作者、计数、菜单和页面状态徽标样式标本。源码和成品均运行；需要保留这两个脚本。

2.0.27 将标准预设调整为 11/13/17px（存储标识保持 14），小标题降为正文档。字号回归增加十语言导航文字 Range 边界、展开/收起宽度、分组标题层级与单行/多行 SVG 切换，保留全部 160 组组合检查。

2.0.26 扩展现有字号检查为四档预设 × 十种语言 × 四个模块，共 160 组组合；检查当前设置显示、取消/保存同步、窗口控制按钮完整高度、标签上下留白与对齐、1/12/123 计数居中、14px 工具按钮间距，以及编辑入口无省略号。较小档为 10/12/16px，仍保持辅助/正文/标题三种角色。

2.0.25 新增 `test:typography` 与 `test:typography-ui`：前者接入 build，拒绝三档变量以外的 CSS 界面字号（保留不可见 PDF 文字映射）；后者接入源码和成品验证，覆盖字号全局预览/取消/确认/重启、PDF 缩放独立、四模块统一滚动、长译文/RTL/大字号、小窗口及父容器裁切。规范见 `docs/VI-TYPOGRAPHY.md`。批注和书签 S/M/L 只能引用统一的三档字号。

2.0.24 扩展 `test:annotation-editor-ui`：通过数字、英文和中文文字截图比较验证斜体实际显示与快捷键取消，检查颜色和格式按钮同排同尺寸、默认折叠回复、无多余图标/提示，以及颜色、正文与回复样式在折叠状态保存后重开。使用已有测试入口与成品回归，不增加依赖。

2.0.23 新增 `test:annotation-dialog-ui`，接入 Windows/macOS 的源码与最终包流程。真实窗口验证 AI 建议按钮横排、标题栏避让、拖动不移动原生窗口、窗口缩小后的定位、部分可见文字双击、正文/回复/说明入口，以及连续 12 次通过关闭按钮、背景和 Escape 关闭并重开。富文本内容不变时必须保留文字节点，避免第一次点击选中后第二次点击失去目标。

2.0.22 新增 `test:annotation-editor-ui`，与 `test:ai-smoke` 一起接入 Windows/macOS 的源码和最终包流程。验证双击统一编辑、移除旧列表入口、4550 字多行完整展开、标题下方滚动、四种局部样式与回复样式保存重开；AI 单元回归覆盖超过三次临时失败后成功、取消退避、预算扩充、结构修复、分批保全输入和重复引文位置。AI 恢复时限为配置超时的两倍，最低 30 秒、最高 5 分钟，不重放批注写回。未运行真实外部模型付费请求。


2.0.17 的矢量 EPS 导出使用 Poppler/Cairo 的 `pdftocairo`，发布机器和目标电脑均需安装 Poppler，或在应用资源 `poppler/bin` 中提供对应平台运行时。macOS 可用 `brew install poppler`。`test:eps-vector` 还需要 Ghostscript (`gs`) 和 `pdftoppm`，用于对 `tests/fixtures/01903a45ccc15b4efebb98107c40f42a.pdf` 的 EPS 结果回读、逐字和矢量路径检查。该可选样例缺失时，测试会自动生成含文字、矢量、透明度、旋转与编辑内容的 PDF；报告必须注明实际样例和字符数。不得回退到整页位图 EPS。透明度受 PostScript 格式限制，由 Cairo 在必要的局部区域处理。

新增 `npm run test:popups-ui` 与 `npm run test:eps-vector`，已接入两个平台的源码与最终包发布流程。前者覆盖 16 种菜单边缘情形、top layer、12 位批注人颜色、小屏幕拖动与缩小恢复、多文档画布隔离、自定义检查要求重启持久化；后者验证源范例全部非空白文字字符保留为文字、路径保留、修改后页面、旋转、分页命名与取消导出。功能回归只使用模拟 AI，不发送真实文档到外部服务。

2.0.20 的实验室 AI 请求会将 SSE 从主进程、预加载桥逐块送到对应文档的界面，显示服务商实际返回的思考与回答；默认最大输出为 16,384 Token，并可在 1,024–131,072 之间配置。2.0.22 起发布验证覆盖截断识别、预算调整和分批恢复；取消请求不得重放，自动批注 JSON 模式的安全兼容降级，以及四项 AI 功能共用的实时状态面板。`test:ai-smoke` 断言首个思考块在请求 Promise 完成前到达；`test:lab-features-ui` 在真实窗口检查思考面板。`test:window-tabs` 还须用相似文件名验证 Unicode 字素簇不会被拆开、共同开头用满剩余宽度并只在溢出时省略、差异被突出、共同结尾被折叠且完整名称仍可访问。

2.0.21 将实验室的首包等待拆分为“准备内容”和“请求已提交，等待模型首次输出”，不得继续用“正在连接模型”覆盖整个等待期。四项 AI 功能在首包前必须显示冻结的安全请求摘要，至少标明模型与输入范围，不得显示 API Key 或伪造推理。`test:lab-features-ui` 会让本地服务故意延迟首个 SSE 字节，先验证等待状态和摘要，再验证真实思考流。


- Node.js 22.4 或更高版本（测试命令会关闭 Node 自带的实验性 Web Storage，避免覆盖 jsdom 的 `localStorage`）。
- 使用仓库锁文件安装依赖：`npm ci`。
- macOS 的 `.app`、DMG、Apple 签名和公证应在 macOS 上完成。
- Windows 的 NSIS 安装包和 Windows 签名应在 Windows 上完成。不要把跨平台构建成功等同于已经在目标系统验证。
- Codex Desktop 中如果 `node` 或 `npm` 不在 `PATH`，先使用工作区依赖定位工具查找内置 Node.js，再用返回的绝对路径运行命令；不要把某台机器的缓存路径写入项目脚本。

开始前运行 `git status --short`。工作区可能包含用户尚未提交的修改，不要清理、覆盖或回滚无关文件。

## 3. 更新版本号

版本号现在只有一个来源：`package.json`。渲染界面在构建时直接读取该文件，electron-builder 与主进程也读取同一版本；不再需要手工同步 `APP_VERSION`。假设新版本为 `X.Y.Z`：

```bash
npm version X.Y.Z --no-git-tag-version
```

该命令会同步 `package.json` 和 `package-lock.json`。修改后检查两个版本来源：

```bash
node -p "require('./package.json').version"
node -p "require('./package-lock.json').version"
```

两处必须一致。最终的一键脚本还会核对 `app.asar`、Windows 可执行文件属性或 macOS `Info.plist`，并实际启动打包后的应用检查界面版本。

## 4. 一键打包（推荐）

Windows PowerShell：

```powershell
.\scripts\package-windows.ps1 2.0.46
```

macOS：

```bash
bash scripts/package-macos.sh 2.0.46
```

版本参数可省略；省略时脚本自动读取 `package.json`。传入版本时脚本先用 `npm version --no-git-tag-version` 同步清单和锁文件。两个脚本都会重新安装锁定依赖、执行生产构建和完整发布回归、复用 `npm ci` 已安装的相同版本 Electron 运行时生成目标平台产物、检查包内版本、实际启动打包应用验证未保存关闭弹窗，并生成带 SHA-256、签名状态和测试清单的发布 JSON。macOS 没有 Developer ID 时会明确使用 ad-hoc 签名；设置 `REQUIRE_NOTARIZATION=1` 可要求 Gatekeeper 验证必须通过。

## 5. 构建前检查

按顺序执行：

```bash
npm run typecheck
npm test
npm run build
npm run test:i18n-catalogue
npm run test:i18n-ui
npm run test:workflow-state-ui
npm run test:lab-features-ui
npm run test:creative-tools-ui
npm run test:print-native
npm run test:print-ui
npm run test:window-tabs
npm run test:bookmarks-ui
npm run test:pdf-links-ui
npm run test:bookmark-recognition-papers
npm run test:page-text-edit-ui
npm run test:page-manager-input-ui
git diff --check
```

多栏文字选择回归还应运行：

```bash
npm run test:selection-scheduling
npm run test:selection-scheduling-ui
npm run test:selection-scheduling-0826
npm run test:selection-scheduling-0826-ui
npm run test:selection-test2
npm run test:selection-test2-ui
npm run test:selection-test3
npm run test:selection-test3-ui
npm run test:citations-scheduling-0826
npm run test:reading-navigation-ui
npm run test:selection-chinese
npm run test:selection-chinese-ui
npm run test:selection-bc
npm run test:selection-bc-ui
```

前两项使用 `tests/fixtures/83de88429dff8585d63f1e444786c262.pdf`，验证内部对象顺序异常时当前行选区不会带入下一行项目符号。随后两项使用 `tests/fixtures/9b59c7fc46f519ed150735e0ab5e6ec4.pdf`，在第 5、10、11 页同时验证公式碎片保留、图表文字隔离、单双栏流域裁剪、正反向拖拽一致性，并在真实 Electron 窗口核对选区矩形与剪贴板文本。`test:selection-test2` 与 UI 版本固定复现 `tests/fixtures/b5502e6f57b5e83812b7f9ee0dfd2375.pdf` 第 6 页右栏跨行公式框选。`test:selection-bc` 与 UI 版本固定覆盖 `tests/fixtures/6430eebbbfb922be4d313dd85cccbd08.pdf` 第 1 页末位作者到跨栏标题的反向拖选，以及第 7、12、13 页；验证结构块跨栏时不会按栏序吸入正文、持续空白栏沟判定不会把公式/矩阵缩进误当栏目，跨栏图注和大公式仍是独立视觉块，同行和长距离同栏拖拽不会溢出；同时验证默认隐藏的页面校正入口、可拖动/增删的竖向栏界、跨栏公式或图片的上下横界、按 PDF 指纹与页码持久化，以及恢复自动识别。`test:citations-scheduling-0826` 要求跨页参考文献覆盖 `[1]`–`[38]`；`test:reading-navigation-ui` 在 900×700 小窗口和高缩放下验证页内滚动优先、页边界继续滚动才翻页、搜索命中矩形进入可视区，以及真实引文面板显示 40 个正文引用位置。最后两项使用 `tests/fixtures/c6bcff07d57312a4c5fe42a891c01e52.pdf` 第 3 页验证异常子集字体的纵向度量归一化。目标平台产物生成后，打包脚本还会用最终 `PDFuck` 可执行文件再次运行关键 UI 回归。缺少任一测试 PDF 时应先补齐样本，不要跳过回归。`test:i18n-catalogue` 必须覆盖 JSX 文案、`ui()` 文案和全部十种语言的可外显错误词条；`test:i18n-ui` 必须逐一切换十种界面语言，在 900×700 窗口审计长文本始终位于自适应按钮/提示边框内，并验证重启后的语言持久化、平台自适应快捷键、搜索 PDF 的单行同款按钮布局、八项编辑图标、批注人浮窗拖动与唯一外显开关、姓名和外显偏好持久化、新批注作者写入、作者标签位于正文上方且列表无新增列，以及主要工作区标签、打印设置、PDF 右键菜单与页面删除弹窗，且不允许在非中文界面残留中文控件，并核对非打印提示在十种语言中均不超过两行。

Windows 上的 `test:print-native` 会通过 CJS 实际枚举打印机、加载 PDFium、绑定系统默认设备，核对驱动接受的 150/300/600 DPI 质量枚举与有效最大份数，并让双面打印机驱动验证单面/短边/长边三个逐任务 DEVMODE 值，但不会发送纸张；非 Windows 平台安全跳过。`test:print-ui` 会自行生成七页横纵混排 PDF，在 900×760 的真实 Electron 窗口中注入测试打印机并拦截 IPC 作业，逐一验证十种语言、1–99 份、三档质量、所选设备首选项、25%–200% 缩放、清晰度，以及手动双面奇偶页、反向输出和每张一页/一次一份约束。两项测试都不会真正派发纸张或打开系统设置，以免自动化误触实体设备。

发布前仍需用实体打印机各抽检一次：四页文档按提示完成手动双面，若进纸方向相反则勾选反向输出；奇数页文档以自动双面打印两份，确认份与份之间没有共纸；同一页分别以 150 和 600 DPI 打印，确认质量设置已生效；点击“打印机首选项”，确认打开的是当前所选设备。驱动专属的介质、色彩和后处理选项以该系统窗口为准。

`test:workflow-state-ui` 使用真实 Electron 窗口验证无文档按钮矩阵、干净/已修改文档的保存状态、跨模块选区传递、双击批注自动激活批注模块但不重放已关闭的批注建议请求、智能润色快捷键同行布局与 5–3600 秒自定义超时持久化；发布脚本还会对最终可执行文件再次运行该项回归。Office 合并导入由单元测试分别模拟 Windows、macOS 与 Linux 的 LibreOffice 查找路径，以及 Windows/macOS 的 Microsoft Office 回退脚本；目标系统仍应至少用一个真实 DOCX 和 PPTX 做人工导入抽检。

`test:ai-smoke` 会启动本地 SSE 服务并确认真实 Electron 主进程代理完整转发流式事件；对应单元测试覆盖 OpenAI 与 Claude 流式解析、旧中转明确拒绝流式时的一次兼容回退、524 后禁止盲目重放、网关/鉴权/额度/输入错误分类及十种界面语言。`test:lab-features-ui` 会生成多份 PDF 并启动本地模拟 AI 服务，在真实 Electron 窗口验证实验室标题无上下分隔线、按钮字号与间距和标准批注工具一致、包含文本翻译在内的六个功能按钮及快捷键约束、免责声明复选框同行及卡片边距、逐页全文文字载荷、按自定义超时倒计时的全文评价进度、打开新 PDF 与手动往返切换时的按文档任务隔离、倒计时连续和结果恢复、GitHub 风格 Markdown 渲染和原始 Markdown 复制、第一页批注写回、批注建议与文本翻译开关、目标语言持久化、任意模块选区右键翻译、暂时失败自动恢复、一键写为 Highlight 高亮批注、1–5 级自动上下文滑动条、自由位置批注的谨慎回退、按文档持久化的跨页多段手动上下文、切换标签期间仍定向到原文档的 AI 回复写回、回复行与设置区可见性，以及保存重开后的回复持久化；同时保存视觉 QA 截图。发布脚本会对最终可执行文件再次运行该项回归。

2.0.13 自动批注 / Automatic Annotation：发布验证必须覆盖全文与当前选区两种范围，以及 12 类完整且可持久化的问题清单：错别字/格式、语法、清晰度与地道表达、术语一致性、句间衔接、段落主旨、事实/引证/论据、数学推理、跨段落/章节一致性、章节结构、段落/章节重组、论文贡献。每种勾选问题必须单独完成一轮逐页请求，并在新问题轮次开始时清空上一类的滚动摘要；进度须同时显示问题轮次、名称、页码和总检查量。文档开头、邻近段落、跨页文字及本轮持续更新的篇章提纲只能作为上下文，选区任务不得在范围外落注。结构问题须说明影响并给出移动、合并、拆分、补桥、重排或补证据等具体动作。六类结果（高亮、替换、删除、下划线、插入文字、自由批注）均须可保存、重开和一次撤销；“仅修订文本 / 简短说明 / 详细说明”必须直接写入批注内容。精确原文锚点必须覆盖完整命中范围。宽松、均衡（默认）、严格三档必须持久化且不得按配额凑批注。2.0.22 不再固定重试三次：按故障类型调整参数、预算或输入分批，在有界总时限内恢复，无法恢复再显示重试/跳过/结束；写回失败不可自动重放，重试中结束后迟到响应不可落注。还应验证暂停、继续、结束及首次隐私与版权确认。Release validation must cover all 12 persistent issue choices, one complete page pass per selected issue with a reset per-issue rolling summary, scope-safe context, concrete restructuring advice, exact-quote geometry, all six persisted annotation types, three persistent intensity levels without quotas, automatic retries, single writeback, pause/resume/end controls, and the one-time privacy and copyright confirmation.

`test:creative-tools-ui` 会在真实 Electron 窗口先验证自由画板三个控件分组等高对齐、操作提示可见、按浮窗自身宽度响应式重排且无溢出，再验证绘制、移动、缩放、画笔粗细/颜色、PNG 导出和加入当前页；同时遍历箭头、椭圆、方框及线宽、透明边框/填充、线型、箭头大小/样式，并拦截完全不可见图形。之后保存、重启并确认三个生成对象都恢复为可编辑图片。Windows/macOS 发布脚本会在源码态与最终打包程序上各执行一次，并把 PNG/PDF 视觉检查产物保存在 `tests/output/playwright/`。

2.0.14 界面布局 / UI Layout：最窄支持窗口下，滚动文档标题与 PDFuck Logo 之间至少保留 12px 间距，与居中工具栏之间至少保留 16px 间距；Logo 不得被压缩。自动批注的 12 类问题清单必须位于明暗主题均清晰可辨的完整外框内，左右内边距不得小于 12px，列表不得越出外框。The narrowest supported window must keep at least 12px between the scrolling title and the fixed brand and at least 16px before the centered toolbar. The 12 automatic-annotation issue choices must stay within a clearly framed group with at least 12px horizontal padding in both themes.

2.0.15 实验室浮窗 / Lab Windows：自动批注的问题类型标题、说明、操作按钮和 12 张选项卡不得重叠，通用工具面板的 `label` 外边距不得泄漏进卡片网格，标准窗口宽度下不得出现被裁切的半行。智能润色、全文评价、自动批注和批注建议在滚动到底部后，标题必须仍位于浮窗内并可拖动；自由画板标题必须固定在不可滚动的第一行。The issue title, explanation, actions, and 12 cards must not overlap or inherit generic tool-label margins. AI Polish, Full Review, Automatic Annotation, and Annotation Suggestions must keep a draggable title visible at the bottom of their scroll ranges; the Drawing Board title remains in its fixed first row.

打包脚本会以 `test:release-ui` 对最终可执行文件验证 2.0.21 桌面外壳：关闭临时文档后黄色提示必须消失，两处最近文件列表必须保存并滚动显示 50 项，Logo 对比色必须随主题切换，标题栏工具组在窗口缩放前后都保持几何居中；文档标题只有溢出时才往返滚动，宽窗口下必须完整静止显示，最窄支持窗口下不得贴近工具栏或与 Logo 重叠；Windows 最小化、最大化/还原和关闭按钮必须使用可辨识的矢量图标。

涉及文档标签页时，`test:window-tabs` 使用真实 Electron 窗口验证：打开两个标签、从操作系统关闭窗口时出现统一的深红确认/闪烁取消警告并可安全取消；存在未保存修改时必须同时出现“全部保存后关闭”，之后继续验证适合宽度继承、排序、拖出/拖回和独立窗口清理。`test:bookmarks-ui` 会生成含标准 Outlines 的测试 PDF，并验证边栏自动显示、随当前页/页内位置唯一高亮所属书签范围、自动展开父级、拖宽、搜索、字号、分级结构、双击改名、单项删除/撤销、窄窗口下与批注栏协调、五组识别规则、1–6 级深度、预览剔除/恢复、精确页内目标写入/读取、写入/清空/撤销以及“保存后关闭”后的实际落盘；`test:pdf-links-ui` 生成同时含本地/外部 Outlines 与本地/外部 Link 注释的 PDF，验证内部目标精确跳页、外链统一经过主进程安全入口且不在应用内导航；`test:bookmark-recognition-papers` 会直接读取 `tests/fixtures/3657778f5908b894acc031634ea41488.pdf` 与 `tests/fixtures/9b59c7fc46f519ed150735e0ab5e6ec4.pdf`，精确核对双栏阅读顺序、小型大写规范化、跨行标题、6/9 个罗马数字章节、Abstract/References 和图表/公式/正文误报排除。源码和最终包都必须执行。不要只以单元测试代替这些跨窗口回归。

涉及页面文字编辑时，`test:page-text-edit-ui` 会生成独立测试 PDF，并在真实 Electron 窗口验证：点击后输入层与原字形区域保持同一坐标和尺寸、光标落在点击字符附近、双重提交只生成一个替换对象、保存并重开后仍只有一个对象，以及删除替换对象后原文编辑区域立即恢复。发布脚本必须执行此项，不能只依赖模型层单元测试。

涉及页面方向、栅格 DPI 或文字输入时，`test:page-manager-input-ui` 会生成三页非对称 PDF，并在真实 Electron 窗口验证：对同一批注连续派发两次删除只能产生一次幂等删除，不能出现原生或应用错误弹窗，且随后新建批注仍可接收普通键盘输入和中文 IME composition；逐页左转、180° 翻转和右转的预览与写回角度一致；DPI 空值、任意正数和小数在编辑中不被预设值改写；窗口失焦/回焦后仍保持真实输入框。发布脚本必须在源码构建和最终打包程序上各执行一次。

2.0.7 的框选专项矩阵会在 `6430eebbbfb922be4d313dd85cccbd08.pdf`、`9b59c7fc46f519ed150735e0ab5e6ec4.pdf` 和 `b5502e6f57b5e83812b7f9ee0dfd2375.pdf` 上合计穷举 1,253 个自动/手工栏界位置，并以真实 Electron 鼠标验证正反向、行尾越界、普通缩放与适合宽度；每次都同时检查剪贴板文本和选区几何，防止“文本看似正确但高亮仍溢出”的假通过。三个 UI 回归会在五条拖动轨迹上连续采样数百个真实显示帧，逐帧检查选区不会消失、倒退、越过栏沟或逃出跨栏图题带，其中包括反向跨页并穿过页间空隙的拖动；同时验证低于 4 px 阈值的指针抖动不会生成选区。

其中 `npm run build` 会重新生成 `out/main`、`out/preload` 和 `out/renderer`。不要直接用旧的 `out` 目录打包，否则源码修复可能没有进入 `app.asar`。

涉及 PDF 渲染、搜索、批注、打印或密码逻辑时，还应使用 `tests/tmp/` 中的测试 PDF 做实际烟雾测试。至少检查：

- 普通 PDF 和加密 PDF 均能按预期打开。
- 搜索后跳转到正确页，并仅高亮命中文字而不是整页。
- 滚动到后页时搜索浮窗仍固定在应用窗口内。
- 保存、打印、关闭未保存文档等本次修改涉及的主流程可用。

2.0.17 公式框选：`test:selection-test3` 必须使用 `tests/fixtures/73f367c6872b8c9795b90321d30dd7be.pdf` 第 6、8 页，对 9,513 个范围逐一核对完整文本、每个字框覆盖和相邻栏隔离；包含正反向、75%/100%/216% 缩放及自动/手工栏界。UI 版本须检查正常/高缩放下真实鼠标双向拖选、逐字高亮覆盖、剪贴板和连续显示帧，保存截图至 `tests/output/playwright/`。无外部 PDF 的单元测试另覆盖公式碎片、长中间行、短末行、乱序文字对象、不同字体度量和半词选择。Windows/macOS 脚本均须在源码态和最终包运行 UI 回归；缺少 73f367c6872b8c9795b90321d30dd7be.pdf 时明确失败，不可跳过。

## 6. macOS 打包

### 6.1 标准构建

本次 2.1.0 安装器升级使用定向流程；依赖已按锁文件安装时，无需重复 `npm ci`。不调用旧测试全集或完整一键脚本：

```bash
npm run typecheck
node tests/scripts/run-vitest.cjs run tests/unit/main/markdown.test.ts tests/unit/renderer/src/lib/markdown-document.test.tsx tests/unit/renderer/src/lib/markdown-template-settings.test.ts
npm run render:dmg-background
npx --no-install electron-vite build
node tests/scripts/markdown-ui-smoke.cjs
git diff --check
npx --no-install electron-builder --mac dir --config.electronDist=node_modules/electron/dist
```

完成下述签名、DMG 和 ZIP 后，以 `PDFUCK_SMOKE_EXECUTABLE` 指向本轮 `.app/Contents/MacOS/PDFuck`，运行 `tests/scripts/markdown-ui-smoke.cjs` 与 `tests/scripts/markdown-layout-template-check.cjs`。前者验收实际 `.MD` 冷启动、UTF-8 源码保存/另存和 ⌘+S、五种真实多页 A4 PDF、PDF 编辑保护/刷新确认、十语言×双主题×四字号、分栏与关闭提示；后者验证紧凑标题、真实打印区域样式及独立模板设置跨重启恢复。运行 `npm run test:macos-installer` 检查镜像和图标，并实际打开 DMG 目视确认 Finder 布局。macOS Markdown LaunchServices 文档事件另用 `tests/scripts/markdown-macos-launch-smoke.cjs` 验证，不替换 `/Applications` 安装或更改默认应用。结果记录于 `tests/docs/VALIDATION-2.1.0-macOS.md` 与 release JSON/SHA-256 文件。

日常完整发布仍可使用：

```bash
npm run dist:mac
```

该命令执行检查、生产构建并调用 electron-builder 生成 `.app` 和 DMG。Apple Silicon 默认应用目录为：

```text
release/mac-arm64/PDFuck.app
```

### 6.2 签名策略

正式分发应配置 Apple Developer ID，并完成公证。electron-builder 可通过签名证书和 Apple 公证相关环境变量工作，证书和密码不得写入仓库。

如果当前机器没有 Developer ID，只能生成未公证的内部测试包。可对 `.app` 做 ad-hoc 签名：

```bash
codesign --force --deep --sign - release/mac-arm64/PDFuck.app
codesign --verify --deep --strict release/mac-arm64/PDFuck.app
```

ad-hoc 签名不等于 Apple 公证。其他机器首次运行时仍可能需要在 Finder 中右键应用并选择“打开”。

### 6.3 签名后重新生成 DMG

签名会修改 `.app`，因此必须用签名后的应用重新生成 DMG：

```bash
npx electron-builder --prepackaged release/mac-arm64/PDFuck.app --mac dmg
```

`--prepackaged` 必须指向具体的 `PDFuck.app`，不能指向 `release/mac-arm64`。错误示例：

```bash
npx electron-builder --prepackaged release/mac-arm64 --mac dmg
```

错误路径会造成 DMG 中出现 `PDFuck.app/PDFuck.app` 嵌套结构。

不要用 `hdiutil` 从临时目录手工重封装最终 DMG。手工封装会绕过 electron-builder 的 `.DS_Store`、卷图标、应用图标位置和 Applications 快捷入口，最终镜像会丢失 Finder 样式。

DMG 配置必须位于 `package.json` 的 `build.dmg`，不能放进 `build.mac`。当前配置包含：

- `resources/icon.icns` 原生应用/卷图标来源（`resources/icon.svg` 为绘图源）。
- `background: resources/dmg-background.png`，同目录的 `dmg-background@2x.png` 由 electron-builder 自动合成为双倍率 TIFF 并嵌入镜像；不得同时设置 `backgroundColor`。
- 760×520 Finder 窗口，108px 图标、12px 文件名；`PDFuck.app` 中心 (210, 280)，`/Applications` 中心 (550, 280)。背景卡片、箭头和说明按这些坐标设计，修改时必须一起调整；文字保留在 y≤450、主要插画在 y≤460 的安全区域，兼容系统标题、路径和状态栏，文件名不得与插画/说明重叠。
- `build.artifactBuildCompleted: scripts/macos-installer-icon.cjs`，通过系统 `NSWorkspace` 给输出 DMG 文件设置同一个 Logo。`dmg.icon` 只负责挂载卷，不能代替文件自定义图标；该 hook 跳过其他格式/平台，失败则终止打包。

编辑 SVG 或 Logo 后运行 `npm run render:dmg-background`，两份 PNG 都应提交。绘图脚本等待 SVG 解码再取图，防止首帧空白。不要只提交 SVG，也不要把 2x 图片直接作为唯一背景，否则窗口尺寸和图标定位会变化。DMG 文件自定义图标使用 macOS 扩展属性/资源叉；复制时须保留元数据，普通 HTTP 下载可能丢失文件图标。镜像内嵌的挂载卷 Logo 与安装背景不受影响。

electron-builder 的 dmgbuild 使用系统 `SetFile` 启用卷自定义图标；打包前必须确认 `/usr/bin/SetFile -h` 能运行，不能只检查 `.VolumeIcon.icns` 存在。Xcode 许可未完成时，若本机另有可用 Command Line Tools，可仅在当前构建命令前加 `DEVELOPER_DIR=/Library/Developer/CommandLineTools`；不要自动接受许可或永久修改系统开发目录。`test:macos-installer` 会验证卷的 Finder 自定义图标标志，防止静默漏设 Logo。

### 6.4 生成 `.app` ZIP

```bash
VERSION=$(node -p "require('./package.json').version")
ditto -c -k --keepParent release/mac-arm64/PDFuck.app "release/PDFuck-${VERSION}-macOS.zip"
```

### 6.5 macOS 验证

```bash
VERSION=$(node -p "require('./package.json').version")
codesign --verify --deep --strict release/mac-arm64/PDFuck.app
hdiutil verify "release/PDFuck-${VERSION}-macOS.dmg"
/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' release/mac-arm64/PDFuck.app/Contents/Info.plist
/usr/libexec/PlistBuddy -c 'Print :CFBundleIconFile' release/mac-arm64/PDFuck.app/Contents/Info.plist
shasum -a 256 "release/PDFuck-${VERSION}-macOS.dmg" "release/PDFuck-${VERSION}-macOS.zip"
```

挂载 DMG 后必须确认顶层直接包含：

```text
.VolumeIcon.icns
.background.tiff
.DS_Store
Applications -> /Applications
PDFuck.app
```

并确认不存在 `PDFuck.app/PDFuck.app`。还应直接启动 `release/mac-arm64/PDFuck.app`，检查界面显示的新版本号。若 `/Applications` 中已安装旧版，先完全退出旧进程，避免把旧安装误认为新产物。

必要时检查最终包内资源，而不只是源码：

```bash
npx asar list release/mac-arm64/PDFuck.app/Contents/Resources/app.asar
```

可将 `app.asar` 解包到 `mktemp -d` 创建的临时目录，再用 `rg` 检查新版本号和关键修复是否已经进入生产资源。

## 7. Windows 打包

### 7.1 标准构建

在 Windows PowerShell 中执行：

```powershell
npm ci
npm run dist:win
```

只生成某一种产物时：

```powershell
npm run dist:win:installer
npm run dist:win:portable
```

`dist:win` 会同时生成 NSIS 安装版和便携版。构建前仍必须完成第 3、5 节的版本同步、类型检查和测试。

### 7.2 Windows 签名

### Windows 安装器 Logo 与已有版本提示（2.1.1 起复用）

- 安装器/卸载器 EXE 使用 `build.nsis.installerIcon`、`uninstallerIcon` 指向 `resources/icon.ico`。应用 Logo 源为 `resources/icon.svg`；更新 Logo 后先运行 `npm run render:icon` 更新 PNG/ICO，再运行 `npm run render:windows-installer`。后者只使用既有 Electron `nativeImage` 和 Node 生成 24-bit BMP，不需要图像处理依赖。
- `installerHeader: resources/installer-header.bmp`（150×57，Logo 在右侧）替换安装页默认图案；`installerSidebar`、`uninstallerSidebar` 使用 `resources/installer-sidebar.bmp`（164×314）。BMP 与绘图脚本一起保留。标准 `scripts/package-windows.ps1` 已在构建前更新安装器 BMP；本次精简交付手动运行生成命令，不调用全量发布脚本。
- `build.nsis.include: resources/installer.nsh` 通过 electron-builder 的 `customWelcomePage` 和 `customHeader` 加入安装前状态页，不改 vendor 模板。复用稳定 `appId: cn.pdfuck.app` / GUID，先读 HKLM 再读 HKCU 的 InstallLocation 和 DisplayVersion，并确认安装目录内 EXE 存在。显示已有版本、路径和继续更新时保留用户设置的说明；无安装或失效记录则显示首次安装说明。状态页提供十种安装器语言，西班牙语常量须使用 NSIS 的 `LANG_SPANISHINTERNATIONAL`。
- 不要随版本升级修改 appId/GUID，不要将旧版本检测写成硬编码 `C:\\Program Files` 路径。64-bit 构建依赖 electron-builder 初始化的 64-bit 注册表视图；独立测试页也需 `SetRegView 64`。保留 electron-builder 既有更新、卸载和文件关联流程，状态页只读应用安装记录。
- `npm run test:windows-installer` 用同一生产 NSIS include 编译空安装测试页，检查无安装、HKCU 旧版本、失效记录，以及本机已有 HKLM 安装（如有）；仅创建唯一 HKCU 测试键并在结束后清理，实际 HKLM 安装只读，不执行真实安装。还从最终 Setup EXE 提取图标，与应用 ICO 逐像素比较。普通真实安装、UAC、更新与卸载仍需用户在目标环境手动抽检，不能将测试页验证写成真实系统更新已通过。

### Windows 签名策略

正式分发应使用可信代码签名证书。可按 electron-builder 的 Windows 签名方式配置 `CSC_LINK`、`CSC_KEY_PASSWORD` 或证书存储；敏感信息不得提交到仓库。

没有证书时可以生成内部测试包，但 Windows SmartScreen 可能显示未知发布者警告。应在交付说明中明确这一点。

### 7.3 Windows 验证

在 PowerShell 中检查产物：

```powershell
$version = (Get-Content package.json | ConvertFrom-Json).version
Get-ChildItem release -Filter "PDFuck-$version-Windows*.exe"
Get-FileHash release\*.exe -Algorithm SHA256
Get-AuthenticodeSignature release\*.exe
```

至少完成以下运行测试：

- 安装版可安装、启动和卸载，桌面及开始菜单快捷方式正确。
- 便携版无需安装即可启动。
- 安装后 `.pdf` 文件关联存在，双击 PDF 可传递真实文件路径并打开。
- 普通 PDF 不触发系统安全存储授权；只有用户选择保存加密 PDF 密码时才使用系统安全存储。
- “打开文件夹”、保存、打印和关闭未保存文档行为正常。
- 最近文件两处入口均可滚动查看 50 条记录；关闭文档后不再显示该文档的临时目录提示。
- 缩放窗口时标题栏工具始终居中，浅/深主题字标对比正确，Windows 最小化、最大化/还原和关闭图标清晰可辨。
- 自由画板可导出 PNG 或加入当前页；箭头、椭圆、方框及其样式可生成、定位、保存并重开编辑。
- 应用界面、文件属性和安装包名称显示同一个版本号。

## 8. 最终发布清单

- `package.json`、`package-lock.json`、包内 `app.asar` 和目标平台文件属性版本完全一致。
- `npm run typecheck`、`npm test`、`npm run build`、`npm run test:i18n-catalogue`、`npm run test:i18n-ui`、`npm run test:workflow-state-ui`、`npm run test:lab-features-ui`、`npm run test:creative-tools-ui`、`npm run test:print-native`、`npm run test:print-ui`、`npm run test:window-tabs`、`npm run test:bookmarks-ui`、`npm run test:pdf-links-ui`、`npm run test:bookmark-recognition-papers`、`npm run test:page-text-edit-ui`、`git diff --check` 全部通过。
- macOS 的 `.app`、DMG、ZIP 或 Windows 的安装版、便携版均为本轮源码重新生成。
- 最终包内的 `app.asar` 包含新版本和本次关键修改。
- DMG 保留软件 Logo 的文件/卷/应用图标、双倍率插画背景、Applications 快捷入口和正确 Finder 布局；运行 `npm run test:macos-installer` 并目视确认实际窗口。
- 签名状态、公证状态和目标 CPU 架构已经记录。
- 实际启动最终产物，而不是开发服务器或旧安装版本。
- 对每个交付文件生成 SHA-256，并在交付信息中给出绝对路径和校验值。

## 9. 常见故障

### 界面仍显示旧版本

检查 `package.json` 与 `package-lock.json` 是否一致，重新执行一键打包脚本。脚本会验证包内版本和启动界面；还要确认手工启动的是 `release` 中的新 `.app/.exe`，不是 `/Applications` 或 Program Files 中的旧安装。

### 源码修了但安装包行为没变化

通常是使用了旧 `out` 或旧 `app.asar`。重新运行生产构建，并直接检查最终应用的 `Contents/Resources/app.asar` 或 Windows `resources/app.asar`。

### DMG 没有图标、Applications 入口或布局很丑

检查是否使用了手工 `hdiutil` 封装、是否把 `build.dmg` 错放到 `build.mac`，以及 `--prepackaged` 是否错误地指向了父目录。应由 electron-builder 使用签名后的具体 `.app` 重建 DMG。

### electron-builder 找不到 npm

先确认 Node.js/npm 安装和 `PATH`。Codex Desktop 会话应使用工作区依赖定位工具返回的 Node/npm 路径；临时 PATH 兼容处理只能用于当前会话，不能写进仓库。

### macOS 构建提示找不到签名身份

表示当前 Keychain 没有有效 Developer ID。内部测试可使用 ad-hoc 签名；正式公开分发必须配置 Developer ID 并完成 Apple 公证。
