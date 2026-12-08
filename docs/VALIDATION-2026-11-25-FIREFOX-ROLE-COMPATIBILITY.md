# Firefox 角色与卡片兼容验证补充

日期：2026-11-25。补充 ADR-0200 与 2026-11-24 自定义角色验证。

## 环境诊断

受限执行环境中的默认 Firefox 1543 / Firefox 155.0 在创建空白页时失败。协议日志先出现 `Failed to launch tab subprocess @SB::LA::SpawnTarget (Error:-2147024809)`，随后页面崩溃、目标分离，最后才返回页面标识，产生 Playwright 的 `_page` 访问异常。应用尚未加载，不能据此判为产品功能失败。

同一项目、同一 Playwright 1.63.0 与同一浏览器二进制，采用默认浏览器配置在标准系统进程环境运行，空白页诊断通过。随后以相同环境补跑正式测试，期间没有修改产品代码、工具权限、角色规则或浏览器安全配置。

## 结果

- Firefox 托管版：3/3 通过。
- Firefox 真实 file:// 单 HTML：3/3 通过。
- 用例为 `work options share…`、`a user creates…`、`assistant hover keeps…`，覆盖角色规则编辑和保存、选择保持、窄屏与暗调、中文表单、示例、复制、新角色实际配置并启动协作、生成普通文字节点，以及 100%/40% 高亮及双击对应助手。
- 自动化响应均由本地测试替身提供，未调用真实模型。

本次为专项兼容检查，不代表完整 Firefox 全量测试套件。此前 Chromium 的 973 项单元、339 项托管、128 项单 HTML 全量结果以及 WebKit 专项结果保持原记录。

## 成品与证据

`artifacts/Echo-8.html` SHA-256 仍为 `24f5740fcb7723a43f4cf19a590f19cff6738139839e47088daec9573e9a2c8f`，与 `SHA256SUMS.txt` 一致；本次没有重建或手改成品。公开协议、书籍及个人角色格式均无新变化。

本机证据位于 `local-data/firefox-protocol-2026-11-25.log`、`firefox-standard-runtime-2026-11-25.log`、`firefox-role-hosted-2026-11-25.log`、`firefox-role-portable-2026-11-25.log` 及各测试输出目录。
