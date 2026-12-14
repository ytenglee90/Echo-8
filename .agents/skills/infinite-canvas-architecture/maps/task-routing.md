# 按任务选择模式和主题

先选模式，再加主题。多主题合并去重。仅导航，不执行建议命令。无 Node 依赖时手动合并模式、默认主题与所选主题。改动另读[影响分析](../references/engineering/impact-analysis.md)与[验证](../references/engineering/testing.md)。

由 catalog.mjs 与项目登记生成。使用 pnpm run architecture:maps 更新。

| 模式 | 用途 | 模式参考 | 自动追加主题 |
| --- | --- | --- | --- |
| consult | 咨询，只读取证，不改文件 | — | — |
| review | 架构审查，按影响列证据与缺口 | [engineering/development](../references/engineering/development.md) | — |
| feature | 新增功能，复用现有所有者 | [engineering/development](../references/engineering/development.md) | — |
| fix | 故障复现与防回归 | [engineering/debugging](../references/engineering/debugging.md) | — |
| refactor | 重构，确认新旧行为等价 | [engineering/refactoring](../references/engineering/refactoring.md) | architecture |
| performance | 性能，记录可比较基线 | [engineering/performance](../references/engineering/performance.md) | scale |
| ui | 界面调整，验证真实渲染 | — | design、input |
| ai | AI 优化，核验请求与回执 | — | engine |
| release | 构建与发布，另核实外部操作授权 | [engineering/release](../references/engineering/release.md) | delivery |
| maintain | 维护本架构技能 | [engineering/maintenance](../references/engineering/maintenance.md) | governance |

| 主题 | 触及范围 | 必读参考 |
| --- | --- | --- |
| architecture | 放置、依赖、分域 | [foundation/architecture](../references/foundation/architecture.md) |
| plugins | 插件生命周期与注册 | [foundation/plugin-lifecycle](../references/foundation/plugin-lifecycle.md) |
| commands | 消息、事务、历史 | [foundation/messaging-transactions](../references/foundation/messaging-transactions.md) |
| protocol | 协议演化与兼容 | [foundation/protocol-evolution](../references/foundation/protocol-evolution.md) |
| canvas | 画布、群组、选择、复制与小地图 | [product/canvas](../references/product/canvas.md) |
| connections | 连线、中转、路由与端口 | [product/canvas](../references/product/canvas.md) |
| markdown | 编辑、Markdown、字数、批注与导出 | [product/editor-markdown](../references/product/editor-markdown.md) |
| design | 主题、组件、设置与状态展示 | [product/ui-design](../references/product/ui-design.md) |
| input | 快捷键、焦点、浮层、IME 与手势 | [product/interaction](../references/product/interaction.md) |
| scale | 长文、搜索、纠错、统计与性能 | [product/large-content](../references/product/large-content.md) |
| engine | 执行引擎、预算、暂停与恢复 | [ai/execution-engine](../references/ai/execution-engine.md) |
| tools | 工具装配、授权、回执与回读 | [ai/agent-tools](../references/ai/agent-tools.md) |
| workflow | 助手卡、建图、启动、循环与返工 | [ai/workflows](../references/ai/workflows.md) |
| skills | 产品内个人技能、脚本与参数 | [ai/skills](../references/ai/skills.md) |
| memory | 装配、记忆、检索与来源 | [ai/context-memory](../references/ai/context-memory.md) |
| results | 成果、证据、采纳和失效 | [ai/results-quality](../references/ai/results-quality.md) |
| model | 模型适配、流式响应与用量 | [ai/model-providers](../references/ai/model-providers.md) |
| language | 自然语言操作、确认与续接 | [ai/language-operations](../references/ai/language-operations.md) |
| files | 书库、.e8、导入导出和外部授权 | [data/persistence](../references/data/persistence.md) |
| recovery | 恢复日志、快照、插件迁移 | [data/recovery-migration](../references/data/recovery-migration.md) |
| cloud | 云同步、账户、冲突与重连 | [data/cloud-sync](../references/data/cloud-sync.md) |
| privacy | 权限、密钥、隐私和不可信输入 | [data/security-privacy](../references/data/security-privacy.md) |
| delivery | 托管、单 HTML 和服务发布 | [engineering/release](../references/engineering/release.md) |
| governance | 本开发技能、索引与审计 | [engineering/maintenance](../references/engineering/maintenance.md) |
