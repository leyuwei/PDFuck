# PDFuck 2.2.5 打印验收

## 变更

- 普通 PDF 与大 PDF 共用送印入口。应用每次准备少量完整的排版页，必要时写入临时目录，全部就绪后提交一份打印任务。打印范围、N 合一和印量在提交前确定。准备失败时清理临时页。
- Windows 使用一组 GDI StartDoc / EndDoc 发送所有排版页和逐份副本。合并打印驱动的公开设置和私有数据，并回读确认长边或短边双面。奇数页的双面文档在副本之间补一个空白背面。渲染或送印失败会中止该作业。依据 [Microsoft DEVMODEW](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/ns-wingdi-devmodew)、[DocumentProperties](https://learn.microsoft.com/en-us/windows/win32/printdocs/documentproperties) 和 [StartDocW](https://learn.microsoft.com/en-us/windows/win32/api/wingdi/nf-wingdi-startdocw)。
- macOS 用 QPDF 按顺序合成一个 PDF，AirPrint 队列使用整份 URF 文件，CUPS 的一次提交携带纸型、长边或短边双面、份数和逐份打印设置。双面多份的奇数页文档补齐背面。AirPrint 转换直接写文件，同一文档只转换一次。依据 [CUPS lp](https://openprinting.github.io/cups/doc/man-lp.html) 和 [cupsfilter](https://openprinting.github.io/cups/doc/man-cupsfilter.html)。
- Windows 把后续页面写入同一队列作业，macOS 在一次提交中传送整份文件。队列何时开始出纸由系统和驱动决定。手动双面仍按界面提示分正面和背面两次操作。

## 本轮验证

- 两个新增单元文件共 13 项通过。覆盖 N 合一和多批一次提交、准备失败清理、实际 QPDF 合并顺序、Windows 副本和空白背面、GDI 失败中止、双面参数回读、macOS 光栅化和 CUPS 一次提交。
- 源码构建与最终 Windows 包内的打印进程均通过虚拟打印测试。两批共五页打印两份，Windows 返回一个作业编号并生成一份十页 PDF。实装双面驱动的长边、短边回读均通过。未向实体设备提交打印任务。
- 类型检查、直接生产构建和差异检查通过。Windows x64 安装版和便携版均已检查内嵌应用、生产输出和打印资源，生成 SHA-256 和发布记录。程序包未签名，未执行安装与卸载。
- 当前机器运行 Windows。electron-builder 拒绝在此宿主构建 macOS 包。本轮 macOS 验收覆盖 QPDF 合并和模拟 CUPS，尚未验证 Mac 实机出纸、后背方向或生成 DMG。历史测试未重跑。

## 定向命令

```sh
node tests/scripts/run-vitest.cjs run tests/unit/main/print-document-job.test.ts tests/unit/renderer/src/lib/print-document-raster.test.ts
npm run typecheck
npx --no-install electron-vite build
```

Windows x64 交付检查

```powershell
node_modules/.bin/electron.cmd tests/scripts/print-document-windows-virtual.cjs
npx --no-install electron-builder --win --x64 --config.electronDist=node_modules/electron/dist --publish never
node tests/scripts/print-document-package-check.cjs
```

macOS 定向构建使用 macOS 主机。在运行上面的单元测试前，先运行 `node scripts/prepare-qpdf.cjs` 准备当前架构的 QPDF。用 `npx --no-install electron-builder --mac dir --config.electronDist=node_modules/electron/dist --publish never` 构建 APP，再按打包指引签名、构建与验证 DMG。实机验收用五面、两份分别检查长边和短边双面，核对队列只有一个作业、两份各从新纸开始以及背面方向。
