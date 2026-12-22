# 验证并构建 Echo-8

用于修改完成后的统一验收。任何一步失败都停止构建，分析并修复真实原因，不得删除测试或降低断言来换取通过。

日常从[增量开发流程](develop-echo-8.md)定位影响，先做定向检查，冻结后完整验收。检查清单唯一位于verification.json。本机`pnpm run verify:current`严格复用有效完整结果，`--force`重跑；PR按[ADR-0292](../../docs/ADR-0292-SCOPED-DELIVERY.md)分片并行执行全部职责，逐ID和文件清单核对完整覆盖，保留预算、零重试及必需检查。治理/类型/lint/审计仍新跑，单元按文件依赖闭包，构建/浏览器按完整输入判断；便携额外核对HTML原字节，不明依赖继续执行，原接受时间和来源保持。main和发布继续按[ADR-0290](../../docs/ADR-0290-VERIFIED-DELIVERY-REUSE.md)核对精确Git树和原包。正常等待使用GitHub完成通知，失败时才读取日志。下文描述职责，不是另一份命令清单；失败或证据不全均终止达标。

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
