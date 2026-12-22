# 日常增量开发与架构保护

适用于当前Chromium托管和单HTML版本。使用项目内echo8-engineering及V1.4流程，不重新初始化项目，不恢复旧格式、旧入口或其他浏览器。

1. 开始时运行 `pnpm run architecture:impact`。有明确比较提交时使用 `pnpm run architecture:impact -- --base <commit>`；CI使用PR基线或推送前提交。报告在本机test-results/architecture/impact.md及impact.json，列出改动、直接所有者、依赖消费者、十项目标、命名用例与profile。默认HEAD会包含现有未提交修改，不能把这些修改抹掉或假称本轮独有。
2. 从唯一模块矩阵定位所有者及已有公开能力，先选择复用/组合/扩展。只人工审查本次行为和影响模块；跨能力动态协作可能无法由静态导入图识别，相关契约与完整回归继续保护。该报告是定位工具，不是测试通过证明。
3. 新功能补有实际行为断言的测试。新插件需补manifest、模块/能力目录、十项目标判据、领域证据及生命周期证据；未登记的插件、新源码无归属、缺测试名称都会阻止验收。现有模块新增UI/持久化职责时必须撤销对应N/A并补证据；不得将原适用项改成N/A来消化未完成或缺证据。真实职责移交需另立明确决定并专门复核约束，不在普通功能改动中豁免。
4. 写代码期间运行 `pnpm run test:architecture` 和相应定向测试。静态门禁包括唯一归属、依赖与公开协议、当前版本退役内容及相同函数体检查。旧入口清退时同步退役名称/字段和负例；新重复实现先合并，确有部署隔离理由时例外必须绑定精确成员、函数体摘要和ADR，禁止目录通配或“以后再改”。TypeScript继续检查未使用声明。
5. 开发先修定向失败，冻结后按[验收流程](verify-echo-8.md)完成唯一11项职责。本机`pnpm run verify:current`可严格复用，`--force`重跑；PR按[ADR-0291](../../docs/ADR-0291-PARALLEL-VERIFICATION.md)分片并行汇总完整清单及成品，只有执行输入精确不变的文档修改允许保守增量。main和发布按[ADR-0290](../../docs/ADR-0290-VERIFIED-DELIVERY-REUSE.md)核对可信来源、精确Git树和同一成品后复用，任一失败或缺证据均重验；预算、零重试、覆盖及保护保持。
6. 将本轮实际结果补到verification、必要契约/ADR和交接。未完成、失败、跳过、过期或成品摘要不符不能报达标。不以每次新增功能重新人工审查全库；自动全量约束和回归仍按门禁执行。不得手写“通过”覆盖机器报告。

十项目标、每模块职责、N/A理由及命名证据只维护在docs/project/architecture-acceptance.json和module-acceptance.json。检查顺序只维护在docs/project/verification.json，重复代码的精确例外只维护在code-cleanup.json。本流程不增加提交、推送、部署、真实账户或删除个人数据的权限。
