# Gemini 工具模式与格式纠正验证

日期：2026-12-10。决定见 [ADR-0263](../ADR-0263-GEMINI-TOOL-FORMAT-RECOVERY.md)。实现归属：AI 助手、AI 供应商插件。

## 修复

用户截图为 Gemini 3.5 Flash Lite 返回 MALFORMED_FUNCTION_CALL，当前流程尚未创建。渐进技能装配在提供 JSON 工具协议时漏设已有 agentToolTransport=json，实际 Gemini 请求没有进入明确禁用原生函数调用的适配路径。修复标记后，JSON 工具上下文、传输与请求预算使用同一模式。

供应商仍拒绝整份无效回复，不执行任何其中的调用、参数或部分正文；宿主类型化错误让共同 Agent 在原预算内最多补充一次 JSON 格式纠正。已经成功的配置和工具回执保留，不由恢复器重新提交。连续同类错误明确停止，保留重试入口。没有静默更换模型、扩大权限或关闭用户启用的独立联网搜索。

没有新增公开命令、持久字段或文件格式；错误代码扩展现有 AssistantFailure v1，AI 数据仍为 27。经理的业务规则继续由已加载技能决定。用户已有修改保留，未部署或提交远端。

## 最终验证

- `pnpm run typecheck`、`pnpm run lint`：通过。
- `pnpm run test`：1462 项通过，0 失败；注册边界审计通过。
- `pnpm run build:portable`：通过，源码重新生成 HTML 与校验和。
- `pnpm run test:portable --workers=2`：最终成品全量 205 项通过、1 项按项目条件跳过，0 失败。
- Firefox/WebKit 定向单 HTML：各 9 项，合计 18 项通过；包含经理六卡场景、JSON 回退、JSON/SSE 无效终止的纠正及持续失败。默认沙箱选项。
- `git diff --check`：通过。

`pnpm run test:e2e` 和 `pnpm run test:cross-browser` 均在托管开发服务器启动阶段等待 120 秒超时，未进入用例；没有计为产品通过。跨浏览器单 HTML 通过独立命令实际运行。

单元检查最初发现既有技能脚本 JSON 场景仍返回原生调用并期待原生 tool 消息。将该夹具改为真实 JSON 信封和 JSON 回执检查后，完整单元套件复跑通过；技能脚本计算和最终提交仍实际执行。

## 定向证据与限制

`tests/gemini-tool-format-recovery.test.ts` 的 6 项检查覆盖 JSON/SSE 宿主错误、丢弃无效内容、原生/JSON 保留真实历史且只写一次、最多纠正一次、联网配置、取消、原请求预算和伪造错误文字。技能装配回归验证返回的 JSON 模式标记。

`e2e/helpers/gemini-tool-format-scenario.ts` 通过正常 Gemini 连接配置、真实 Gemini wire 构造和生产解析器注入固定响应：

1. 配置前的 JSON 响应返回 MALFORMED_FUNCTION_CALL，纠正后实际创建并运行两级流程。
2. 已配置后收到流式部分正文和无效终止，整份回复拒绝；下一轮保留真实卡片身份，不重新创建，实际启动并交付成果。
3. 连续两次无效终止显示一次兼容纠正后的明确错误，未产生虚构任务。

浏览器检查确认 Gemini 发送 JSON 工具时 functionCallingConfig.mode=NONE，未发送本地函数声明，错误文字与部分正文未成为最终成果。响应为固定夹具，证明故障恢复与执行链路；没有使用用户密钥请求真实付费 Gemini，也不代表小说质量评测。

## 成品

- `artifacts/Echo-8.html`：3666951 字节。
- SHA-256：`6604729ef201da0c8e4bf7d58cb3c89a1e5ada9fd9d732de0f13e5c6d1cb7876`，与 `artifacts/SHA256SUMS.txt` 一致。

使用新版 HTML 才会加载本修复。保留当前画布后再重新打开新版；已经打开的旧页面不会自动切换代码。
