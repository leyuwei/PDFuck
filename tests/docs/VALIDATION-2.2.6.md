# PDFuck 2.2.6 打印兼容性验收

## 现场证据

Windows 队列中的四页作业同时带有 Complete 和 Error 标志。之前的版本把入队当作送达提示，漏掉了后续错误。现场打印机为 HP Laser MFP 323sdnw，队列使用 Microsoft IPP Class Driver。只读请求确认当前固件公开声明 PCLm、URF、300 DPI、长边及短边双面，打印机同时报告了卡纸。Windows 的 Complete 状态只代表作业已经交给下一环节。见 [Microsoft JOB_INFO_1](https://learn.microsoft.com/en-us/windows/win32/printdocs/job-info-1) 和 [打印机规格](https://support.hp.com/au-en/product/product-specs/hp-laser-mfp-300-printer-series/model/2102707253)。

## 处理

- **Windows**。仅当通用 IPP 队列可以通过 Windows 的设备绑定找到对应的本地打印机，且打印机 UUID 和其公布的 PCLm、URF 能力匹配时，才走 URF 兼容路径。使用设备支持的分辨率、介质和背面变换，先发送无内容的 IPP Validate-Job，再把所有页和副本提交为打印机队列中的一个作业。检测到当前卡纸、机盖打开或格式设置被拒绝时会在上传前停下。其他队列继续使用已选厂商或系统驱动。兼容队列返回的解码失败会显示错误，应用不会改用其他格式再次提交该作业。参见 [IPP 操作及作业状态](https://www.rfc-editor.org/rfc/rfc8011.html) 和 [CUPS URF 读写实现](https://github.com/OpenPrinting/cups/blob/master/cups/raster-stream.c)。
- **macOS**。保留原有 CUPS 和 AirPrint 入口。AirPrint 转换交给队列选择分辨率，检查生成文件的光栅页头和双面标记，正常队列仍提交 PDF。明确指定文档格式，禁止在转换失败后自动重送，检查本次作业的 CUPS 错误状态。参见 [Apple CUPS lp](https://github.com/apple/cups/blob/master/systemv/lp.c) 和 [lpstat](https://github.com/apple/cups/blob/master/systemv/lpstat.c)。
- **状态**。成功提示为加入队列。Windows 同时读回作业错误位，IPP 和 CUPS 检查已提交的作业是否报告解码或过滤错误。设备之后发生的状态仍由队列管理。

## 验收

- 3 个打印专项文件共 32 项通过。覆盖实装 PDFium 到本机虚拟 IPP 队列、长短边及四种背面变换、横向彩色、奇数页多份、IPP 格式拒绝和解码错误、卡纸时不上送文档、普通队列回退路径，以及 CUPS 格式、错误和截断过滤输出。
- Windows 安装版和便携版已打包并检查内嵌资源。解包成品用 Microsoft Print to PDF 把五页打印两份，得到一个作业和一份十页 PDF。最终成品对报错设备执行了长边和短边的 IPP Validate-Job，均返回成功。此次设备验证只读，未上传任何文档，也未确认实体出纸。
- 当前环境为 Windows。macOS 路径覆盖模拟 CUPS 验收，DMG 和实际 Mac 出纸需在 macOS 宿主验证。README 保持原样。

```sh
node tests/scripts/run-vitest.cjs run tests/unit/main/print-ipp-compatibility.test.ts tests/unit/main/print-document-job.test.ts tests/unit/renderer/src/lib/print-document-raster.test.ts
npm run typecheck
npx --no-install electron-vite build
```

Windows 使用打包指引的直接构建命令。打包后执行 `node tests/scripts/print-document-package-check.cjs`。在本地设置 `PDFUCK_IPP_PROBE_PRINTER` 为目标 Windows 队列全名可同时执行只读验证。macOS 的 QPDF 准备与逐步打包命令沿用 [整份送印验收](VALIDATION-2.2.5.md#定向命令)。
