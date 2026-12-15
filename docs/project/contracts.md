# 已实现接口与兼容矩阵

**BF-20261214 · 2026-12-15 [基线已批准](decisions.md#bf-20261214-v14)**。按[项目源码版本](architecture-baseline.md)审查。此页解释高风险协作点。精确类型分别查 [commands.ts](../../src/protocols/commands.ts)、[messages.ts](../../src/protocols/messages.ts)、各领域声明合并、运行时 validator 与 manifest。旧消息未带后缀时保留实际名称，不推定为 v1。目录中的 `provider:名称:v数字` 是治理 ID，调用使用 `contract` 中带 @ 的原名。

## 调用与失败语义

1. [路由](../../src/core/message-router.ts)串行处理正式命令。处理器需子结果时用已声明的 invoke，稍后执行用不可等待的 defer，嵌套排队等待会被拒绝。查询只读，临时信号可合并，事件只描述已提交事实。[插件管理器](../../src/core/plugin-manager.ts)为未声明校验器的插件命令及查询补上仅接受 undefined 的校验。
2. [能力注册表](../../src/core/capability-registry.ts)按优先级降序、同级按 owner 排序。request 取首个可用提供者，缺失报错。requestAll 收集全部可用者，无提供者返回空集合。同步调用拒绝异步返回。异步调用合并调用方与生命周期取消信号。发现能力不赋予权限。
3. 跨域组合先向各所有者索取计划。跨插件补丁的对象、内容、签发代次及一次性授权由内核核验，`schemaOwner` 单独无效。[事务](../../src/core/transaction-manager.ts)拒绝文档与个人工作区混写、嵌套提交及越权命名空间。文档历史只存标准补丁，不能把多次 invoke 当作单次原子提交。
4. 交互式调用不得假定自动重试。长任务核对取消、文档身份和来源修订，未知外部结果先对账。各协议未统一规定超时、幂等键或重试次数，按实现及具体 ADR 核验。

| ID 与实际入口 | 提供方 → 使用方 | 输入、返回与兼容要求 | 证据和退出条件 |
|---|---|---|---|
| C1 · `system.action.execute`、`system.action.invoke@1` | [核心](../../src/core/kernel.ts) → 命令面板、本地动作 | 前者接 owner/id，查可用性及无参授权，只返回 queued；后者仅对授权本地工具传 owner/id/arguments，等待目标结果 | ADR-0255、注册审计；保留两种完成语义，调用方迁移前不合并 |
| C2 · `content.catalog@2`、`content.read@1` | [文本节点](../../src/plugins/text-node/capability-runtime.ts) → 画布等目录消费者，以及编辑器、纠错等读取方 | sinceVersion 缺失或超出日志窗口时返回完整 reset；多提供者组合取全量。读取传 nodeId 和可选 start/length，缺省 65536、上限 262144 个 UTF-16 单元，返回 text、totalLength、revision 等；缺节点拒绝 | K 1056、1092，B04；保留范围、修订和多提供者语义 |
| C3 · `content.deltaPlan@1`、`entity.deletePlan@1` | 文本、连线等所有者 → AI、纠错、选择插件 | delta 按 nodeId、expectedRevision、start、deleteCount、insert 检查修订和范围；删除聚合所有受影响提供者。得到补丁计划后才可请求提交 | B03、B05；禁止以裸补丁替代签发计划，换版需旧调用及失败回退测试 |
| C4 · `content.metrics@1…@4`、`statistics.selected@1/@2`、`editor.markdown@1` | 文本节点、统计、编辑器 → 编辑视图与画布 | 原指标 1–3 与选区 v1 保留原文口径，指标 v4、选区 v2 使用可读投影；Markdown 意图指向单一视图，书籍保留源码 | B04、[快捷键](../../tests/markdown-shortcuts.test.ts)、[B20 格式与首字顺序](behavior-baseline.md#b20)；旧格式与未知快捷键偏好保留，未定退役日 |
| C5 · `file.openProject`、`system.document.replace` 与 `.e8` | 文件插件 → 核心，书库另走 `file.openProjectFromLibrary` | 文件、可选目标与授权先裁决。文件名统一 .e8，原生 v1 非压缩兼容读，v2 写 gzip/NDJSON、CRC32、仅文档。AI 文本 v1 是另一种输入。旧扩展名保留原件并改副本名 | [格式](../FILE-FORMAT.md)、[读写器](../../src/plugins/import-export/codec.ts)、B06–B08；保留旧读，拒绝损坏或未知新版本，不覆盖原件 |
| C6 · 插件 `apiVersion` / `dataVersion` | manifest 和迁移链 → 核心恢复、导入 | SDK apiVersion 为 1。旧描述缺 dataVersion 按 1，已知插件逐级迁移副本，未知插件不透明保留。停用不删除数据 | B07、B11；未证实旧数据及调用方都已迁移前不退役 |
| C7 · `persistence.barrier@1` | 核心 → 助手执行 | 无参，回传 version 1、模式 journal 或 session 和接纳序号 revision。失败或确认不完整时报错，会话确认不能推断为落盘、生成检查点或云同步 | [实现](../../src/core/persistence.ts)、B09、ADR-0228；长期保留两种模式区分 |
| C8 · 原生工作流与模型工具 | 连线、助手、模型连接 → 卡片和协作经理 | 校验端点、连线语义及修订；load_tools 与 read_collaboration v2 按步骤提供工具和概览，v1 兼容。定义发现、授权、执行与发布分别取证 | B12、ADR-0246、0273；模型工具版本不能代替应用或存储版本 |
| C9 · 云控制与书籍格式 2/3 | [站点 API](../../app/api/cloud/) 和用户数据 Worker → cloud-sync | HTTP(S) 同源控制，file:// 不发起控制面请求。校验账户、项目、租约、根修订和块完整性，旧格式按协商兼容，个人凭据不进书 | B13、B14；未验证真实旧服务混部，升级与回收须另行审批并验证恢复 |

## C2 范围读取复核 · V1.4

[能力目录](capability-catalog.json)中 `content.read@1` 只有 text-node 声明提供。以下五个插件均能在源码中找到调用。仅列本次核对的用法，不推定所有调用会在同一配置下执行。

| 消费方 | 现有语义 | 变更前要保护的行为 |
|---|---|---|
| 必需 · [editor](../../src/plugins/editor/editor-runtime.ts) | 两处大正文窗口及 readWholeDocument 取 text。刷新另核对 authorityEpoch | 区分编辑会话与正文修订，重读后不能用旧输入覆盖新内容 |
| 必需 · [text-assist](../../src/plugins/text-assist/plugin.ts) | 读取资源时取 totalLength、revision、text | 限制资源大小，检测修订变化和无进展读取 |
| 必需 · [ai-assistant](../../src/plugins/ai-assistant/collaboration-sources.ts) | 协作资料按最多 8192 个 UTF-16 单元读取，核对长度和修订 | 支持取消，拒绝混合修订 |
| 可选 · [import-export](../../src/plugins/import-export/file-operations.ts) | TXT 和 DOCX 按窗口投影，核对修订 | 源文变化时报告失败，保留 Markdown 源文 |
| 可选 · [workspace-actions](../../src/plugins/workspace-actions/actions.ts) | content.read 动作限制起点非负，长度 1–32768，可校验预期修订 | 操作层限制独立于提供者上限，发现能力不扩大权限 |

[提供者](../../src/plugins/text-node/capability-runtime.ts)回传请求起点，[存储读取](../../src/plugins/text-node/content-storage.ts)将实际起点限制在正文范围内。[内存实验](verification.md)证实二者在越界输入下可不同。ADR-0009 要求有界读取，未规定越界时回传哪个起点。此处仅记录观察值，尚无正常调用者受损证据。不要把回显当作有效偏移，亦不擅自改变 v1。

### T3

2026-12-15，按 TypeScript 语法树统计 src/plugins 中以字面量直接请求 `content.read@1` 的位置。排除 manifest 和自动生成的动作说明。下列 13 处属于 5 个插件，不含动态构造的请求及外部调用。

| 使用方 | 请求点 | 本次覆盖 |
|---|---|---|
| editor | [加载、刷新和 readWholeDocument](../../src/plugins/editor/editor-runtime.ts) 共 3 处 | 3 处均使用共享类型，保留大正文窗口和分段上限 |
| text-assist | [规则与词库](../../src/plugins/text-assist/plugin.ts) 1 处 | 保留修订、长度和读取进度判断 |
| ai-assistant | [协作来源](../../src/plugins/ai-assistant/collaboration-sources.ts) 1 处、[工作区指令](../../src/plugins/ai-assistant/workspace-language-runtime.ts) 1 处、[成果目录](../../src/plugins/ai-assistant/engine/artifact-directory.ts) 2 处 | 保留分段、任务取消和来源检查，成果目录仍按需取 text |
| import-export | [TXT、DOCX](../../src/plugins/import-export/file-operations.ts) 2 处 | 保留导出期间的修订校验 |
| workspace-actions | [读取、比较和摘录预览](../../src/plugins/workspace-actions/actions.ts) 3 处 | 动作校验通过后确认起点和长度为数字，比较时缺省起点为 0。长度上限仍为 32,768 |

[ContentReadRequest 和 ContentReadResult](../../src/protocols/content.ts)描述已有 v1。输入 nodeId 是字符串，start、length 为可选数字。返回 nodeId、start、text、totalLength、revision。起点及长度以原文 UTF-16 单元计。提供者以泛型核对返回结构。[全部 13 处](verification.md#t3-callers)使用 `satisfies ContentReadRequest` 检查请求，并通过 `request<ContentReadResult>` 读取结果。通用 [ViewClient](../../src/core/contracts.ts) 和[消息表](../../src/protocols/messages.ts)保持原状，类型检查只覆盖显式使用这些声明的代码。行为与已知越界差异见 [B21](behavior-baseline.md#b21)。

## 证据限制

[能力目录](capability-catalog.json) 的 required_by / optional_for 仅源于插件清单。空数组不证明无人调用，也不证明已注册提供者实际活跃。外部调用者及旧数据分布未知。变更上述边界时须复查动态调用、版本、迁移、兼容测试、失败恢复和明确退出条件，按[原决策索引](../ADR-INDEX.md)登记。

## 编辑器外部窗口运行时协议 v1

ADR-0274 的 WindowHostV1 由壳层向共享 UI 提供主题与统一键盘绑定。DetachedWindowIntentV1 只接受 version 1，动作 float、pin、unpin、dock。pin 仅在普通浮窗存在时生效，关闭父窗口或卸载后丢弃迟到请求。该协议属于临时 UI，已有正文、Markdown、历史和书籍契约保持兼容。

ADR-0274 的实现修订将原生画中画创建方改为主画布，同源浮窗点击仍直接触发同一临时意图 v1。取消置顶恢复普通浮窗，关闭浮窗收回画布。无需持久迁移。

编辑器临时窗口意图按 ADR-0274 退役修订升级为 DetachedWindowIntentV2，只接纳 float、dock，拒绝旧版本及未知动作。v1 未被持久化或供外部 SDK 使用，所有实际 UI 调用方已迁移。WindowHostV1、正文和书籍契约不变。
