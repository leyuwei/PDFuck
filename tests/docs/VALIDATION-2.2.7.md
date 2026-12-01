# PDFuck 2.2.7 打印修复验收

## 修复

- 2.2.6 安装版在 Electron 打印进程内读取 PDFium 位图时退出。普通 Node 测试可以读取外部缓冲区，Electron 的 V8 沙箱禁止这种读取方式。现在通过 Koffi 解码，将位图复制到应用可访问的缓冲区，继续用同一 URF 作业送印。新增测试直接运行包内的 Electron 打印进程。见 [Koffi 外部缓冲区说明](https://koffi.dev/pointers#external-buffers-views)。
- 华为通用 IPP 队列实际返回的 Windows 设备位置为 `en-us`。检查地址和设备身份后才启用兼容路由。非地址、不可验证的设备和使用其他驱动的队列继续交给 Windows。无需型号白名单。
- 打印错误弹窗显示底层失败阶段或错误信息，并去掉 Electron 的 IPC 包装文字。macOS 继续使用原有 CUPS 路由。

## 验收

- 已安装的 2.2.6 在两页 A4 的本机虚拟 IPP 测试中退出，退出码 134。修复版的包内打印进程提交了一份完整 URF，两页、300 DPI、长边双面，并取得一个队列作业。新增复现覆盖了普通 Node 单测缺失的 Electron 环境。
- 用户授权的一次实体试打采用两页 A4、一份、长边双面。HP 返回作业 251，随后报告成功完成，用户确认只出一张纸，正面为 FRONT / 1，反面为 BACK / 2。加入 Windows 元数据防护后，最终包再次核对同一设备的长短边设置，实体试打未重送。
- 33 项打印专项通过。最终包另验证 Windows 虚拟 PDF 打印与五类队列的只读路由，包括华为厂商驱动、华为通用 IPP、旧款 PCL 6、远程桌面重定向和系统虚拟 PDF。只有上述 HP 进行了实体出纸验证。
- Windows x64 安装版、便携版、包内资源和 SHA-256 已验收。macOS 共用错误提示的修正，CUPS 路径覆盖模拟测试，本轮没有在 Mac 上打包或实机试打。README 保持原样。

```sh
node tests/scripts/run-vitest.cjs run tests/unit/main/print-ipp-compatibility.test.ts tests/unit/main/print-document-job.test.ts tests/unit/renderer/src/lib/print-document-raster.test.ts
npm run typecheck
npx --no-install electron-vite build
```

Windows 按打包指引直接构建并执行 `node tests/scripts/print-document-package-check.cjs`。成品检查默认只使用本机虚拟打印。设备检查由明确的队列名称触发，只读校验模式不会提交实体打印。
