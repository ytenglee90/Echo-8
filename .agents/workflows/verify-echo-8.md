# 验证并构建 Echo-8

用于修改完成后的统一验收。任何一步失败都停止构建，分析并修复真实原因，不得删除测试或降低断言来换取通过。

日常从[增量开发流程](develop-echo-8.md)定位影响，先做定向检查，冻结后完整验收。检查清单唯一位于verification.json。本机`pnpm run verify:current`严格复用有效完整结果，`--force`重跑；PR的`pnpm run verify`强制完整CI。同一源码不要求本机、push、PR、main各跑一次；main和发布按[ADR-0290](../../docs/ADR-0290-VERIFIED-DELIVERY-REUSE.md)核对可信CI、精确Git树、环境、时效和成品后复用，任何条件不符重验。下文描述职责，不是另一份命令清单；失败或证据不全均终止达标。

1. 阅读 `AGENTS.md` 和与修改相关的架构协议。
2. 检查改动是否仍由正确插件或系统服务拥有，是否存在跨插件实现导入、UI直接持久写入或未托管资源。
3. 运行 `pnpm run typecheck`。
4. 运行 `pnpm run lint`。
5. 运行与改动直接相关的定向测试。
6. 运行 `pnpm run test`，包含 V1.4 项目知识与工程技能检查、检查器负例回归、单元测试及注册审计。
7. 运行 `pnpm run test:e2e`，确认真实 Chromium 中没有插件隔离错误、未捕获异常或关键指令超时。
8. 运行 `pnpm run build:portable`，重新生成 `artifacts/Echo-8.html`。
9. 运行 `pnpm run test:portable`，核对真实 `file://` 便携入口。浏览器验收及发布仅支持 Chromium；按影响补充性能、恢复与热停用验证。完成后运行 `pnpm run test:architecture:report`，十项均通过才可报告达标。
10. 报告改动摘要、协议/文件格式影响、测试数量、构建结果和仍存在的限制。
