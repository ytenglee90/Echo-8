# Echo-8 · AI Engineering Kit V1.4

项目模式为 Brownfield。先读[仓库强制规则](../AGENTS.md)与[宪法](CONSTITUTION.md)，检查[档案](project/profile.json)、[接入记录](project/brownfield-adoption.json)及[交接](project/debt-handoff.md)。[V1.4 基线](project/decisions.md#bf-20261214-v14)已批准。后续增量对照现有行为、契约和[实测范围](project/verification.md#基线就绪检查)评估。

接入或升级走 [BOOTSTRAP](../BOOTSTRAP.md)，先做 S0a 指令与技能审查，再做 S0b 架构知识定位。日常任务先核对[指令来源及冲突](project/instruction-registry.json)、[技能来源及适用范围](project/skill-catalog.json)、[审查证据](project/skill-conflict-audit.md)。[Echo-8 工程技能](../.agents/skills/echo8-engineering/SKILL.md)按需引用本套 V1.4 规范，替换已退役的旧架构技能。范围与依据见[技能替换决定](project/decisions.md#engineering-skill-v1)。

## 架构设计从十项目标出发

[架构宪法](CONSTITUTION.md)确定软件设计的最高目标。[十项目标设计与验收指南](knowledge/references/architecture-goals.md)提供机制、反例和测试思路。结合[项目目标及证据](project/requirements.md#十项目标与验收证据)判断实际差距，在[过渡计划](project/transition-plan.md)比较方案与风险。工程治理、流程和技能服务于这些判断。

需要进一步研究时查[开源项目参考索引](knowledge/references/INDEX.md)或[来源目录](knowledge/references/sources.json)。其中查阅日期来自发行包。七个项目只供参考，链接可能变化，未在本项目固定版本、审计代码或批准引入。若实际采用，先核实来源和适用范围，记录版本、取舍及本项目验证证据。

## 按任务查找

| 任务 | 首读 | 需要时追溯 |
|---|---|---|
| 了解现状 | [架构审查与 As-Is](project/architecture-baseline.md)、[需求与非目标](project/requirements.md) | [开发交接](DEVELOPMENT.md)、[现有架构详述](ARCHITECTURE.md)、[性能预算](PERFORMANCE-BUDGETS.md) |
| 定位功能、评审或变更 | [工程技能](../.agents/skills/echo8-engineering/SKILL.md)、[模块](project/module-catalog.json)、[ADR 唯一状态索引](ADR-INDEX.md) | [公共能力与声明消费者](project/capability-catalog.json)、[接口契约](project/contracts.md)、[模块契约模板](templates/module-contract.md) |
| 行为、接口或数据 | [行为基线](project/behavior-baseline.md)、[接口契约与兼容矩阵](project/contracts.md) | [文件格式](FILE-FORMAT.md)、[状态机模板](templates/state-machine.md)、[云交付](CLOUDFLARE-BYOC-DEPLOYMENT.zh-CN.md) |
| 评估下一批次 | [目标、差距、过渡及队列](project/transition-plan.md)、[合并记录](project/decisions.md) | [演进提案模板](templates/evolution-adr.md)、[任务模板](templates/feature-task.md) |
| 执行及交付 | [验证记录与复现](project/verification.md)、[验证配置](project/verification.json) | [Kit 检查器](../tools/governance.py)、[目录比对](../tools/echo8-catalog.mjs)、[现有 CI](../.github/workflows/verify.yml) |

## 规范及知识分工

优先级：宪法 → 治理规范 → 经批准的项目专项规范/契约 → 任务。理论知识是选型参考，不是命令。实际代码和测试是当前行为的证据，不自动推翻批准的要求。

| 入口 | 内容 |
|---|---|
| [CONSTITUTION.md](CONSTITUTION.md) | 长期目标及不可绕过的约束 |
| [instruction-governance](governance/instruction-governance.md) | 指令实际加载、优先级、冲突及审批 |
| [skill-governance](governance/skill-governance.md) | 技能盘点、路由、调用范围及复审 |
| [context-governance](governance/context-governance.md) | 按需加载、信任边界和跨会话连续性 |
| [skill-conflict-audit](templates/skill-conflict-audit.md) | 复审与真实会话回归模板 |
| [brownfield-governance](governance/brownfield-governance.md) | 已有项目接入、审查、保护性测试与渐进重构 |
| [Brownfield templates](templates/brownfield/START-HERE.md) | Codex 指令与专项模板导航（同目录） |
| [brownfield-adoption.json](project/brownfield-adoption.json) | 已有项目接入审批及证据记录 |
| [workflow](governance/workflow.md) | 初始化、功能、修复、重构的执行流程 |
| [continuous-evolution](governance/continuous-evolution.md) | 持续演进、风险等级、基线、债务、退役 |
| [quality](governance/quality.md) | 质量门禁、测试和可执行架构规则 |
| [security-release](governance/security-release.md) | 安全、权限、发布、迁移、恢复 |
| [knowledge-collaboration](governance/knowledge-collaboration.md) | 项目事实、知识维护、多人/多 AI 协作 |
| [architecture](knowledge/architecture.md) | 核心、插件、能力、领域、命令、依赖设计 |
| [interaction-ui](knowledge/interaction-ui.md) | 交互、状态机、主题、组件及渲染 |
| [data-runtime](knowledge/data-runtime.md) | 数据、事务、一致性、并发及资源 |
| [project/profile.json](project/profile.json) | 当前项目档案与批准依据 |
| [project/architecture-baseline.md](project/architecture-baseline.md) | 现状、所有权和已批准的架构基线 |
| [project/module-catalog.json](project/module-catalog.json) | 模块所有权、公开接口和位置 |
| [project/capability-catalog.json](project/capability-catalog.json) | 能力目录及调用契约 |
| [project/verification.json](project/verification.json) | 检查配置和真实项目验证命令 |
| [project/requirements.md](project/requirements.md) | 产品目标、需求及验收追踪 |
| [project/decisions.md](project/decisions.md) | 架构决策、修订及演进记录 |
| [project/debt-handoff.md](project/debt-handoff.md) | 已知问题、债务、任务交接、经验 |
| [templates/](templates/) | 按需复制任务和设计模板 |

通用文档采用 V1.4 发行包，其中 C01–C18 按升级指南保留原 v1.0 标题。专项边界、ADR 和运行时声明各有维护位置，详见[合并记录](project/decisions.md)。历史功能快照只用于按日期追溯。新知识注明适用条件、来源、版本与验证状态，在影响范围内同步，避免维护两份独立规则。
