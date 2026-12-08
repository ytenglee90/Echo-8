# 验收范围与循环互等修复验证

日期：2026-11-27。决定：[ADR-0218](ADR-0218-ACCEPTANCE-CLOSURE-AND-WAIT-CYCLE-GUARDS.md)。对应 [原检查记录](REVIEW-2026-11-27-AUTOMATIC-WORKFLOW.md) 的两项 P1。

## 修复及复现结果

1. A→B 并由 B 回到 A，另有 A→X。由 X 启动时，现在纳入 A、B、X，执行 A、B；B 不通过且耗尽轮数时，流程暂停，X 保持 waiting。通过第二轮的用例实际执行 A、B、A、B、X；等待人工发布时也不会触发下游。
2. A→B/回到A、C→D/回到C，同时存在 C→B 和 A→D 时，计划或原生连线在提交前明确拒绝“相互等待”；不创建部分卡片或连线，不改变原配置或历史，不调用模型。合法单向依赖仍实际执行 A、C、D、B 并正常完成。

生产复现脚本：`artifacts/workflow-gates-audit.ts`，结果：`artifacts/workflow-gates-audit.log`。使用独立内存内核和确定性模型，没有付费模型请求。

运行时增加共享可执行条件与停滞检查。构造已恢复但无法推进的验收记录，继续后会明确暂停并显示错误，不保持无提示的 running。人工发布、单项失败、主动暂停、在途工作和可推进验收都不会被误判为死锁。

旧版不完整运行不能通过继续或重试越过验收；旧版互等图保留四张卡片及连线、原稿和候选数据并暂停。停止后删除造成互等的连接，重新运行的两个循环均通过。增强定向日志：`artifacts/workflow-gates-recovery.log`、`artifacts/workflow-gates-stall-fallback.log`、`artifacts/workflow-gates-legacy-repair.log`。

## 检查范围

- 枚举四节点有向无环图与循环选项的 1536 个候选组合；409 个通过原结构规则，其中 407 个可执行配置全部能推进，2 个放行互等配置均被拒绝。407 个配置的 1628 个局部启动范围全部保留完整验收并可推进。日志：`artifacts/workflow-gates-property.log`。
- 使用 100 张任务卡、96 个嵌套循环进行 100 次检查与范围计算，本机 p50 约 3.12ms，p95 约 4.43ms，最大约 6.31ms；这是观测值，不是跨机器保证。日志：`artifacts/workflow-gates-load.log`。
- 原有多上游等待、局部及三层嵌套、技能判断、文本轮数、预算、历史、重连、暂停与保存恢复纳入相关回归。

## 最终验证状态

- typecheck、lint：通过。
- 单元全量 1075/1075 通过。日志：`artifacts/workflow-gates-unit-final.log`。
- Chromium 托管全量 357/357 通过。日志：`artifacts/workflow-gates-full-hosted.log`。
- Chromium 单 HTML file:// 全量 146/146 通过。日志：`artifacts/workflow-gates-full-portable.log`。
- WebKit 单 HTML file:// 定向 5/5 通过：单层、嵌套、下游启动等待验收、验收耗尽、互等连线拒绝后合法流程继续。日志：`artifacts/workflow-gates-webkit.log`。
- Firefox 尝试在产品页面打开前失败：`browserContext.newPage: Cannot read properties of undefined (reading '_page')`，属于浏览器运行时故障，不能视为产品用例失败或获得兼容结论。日志：`artifacts/workflow-gates-firefox.log`。

## 模块与兼容

修复属于 AI 协作插件及公开协议层的只读调度计算；没有修改微内核、原生连接数据或 UI 持久写入路径。配置、恢复诊断和运行变更继续走原有指令与标准补丁。

AI 数据 15→16 无损迁移，保留旧图、运行、成果、未知及未来记录，阻止旧构建重新使用不安全调度。无新增持久字段；Loop@2、Control@1、连接数据 18、剪贴板 11、外层书籍、技能及记忆格式不变。

## 单 HTML 成品

通过 `pnpm run build:portable` 从源码生成 `artifacts/Echo-8.html`，没有手工编辑成品。

大小：3,217,596 bytes。

SHA-256：`5dc7400fa0f07ee26168740975e21b705daaffa004395eedccd51dd549a7c115`，与 `artifacts/SHA256SUMS.txt` 一致。
