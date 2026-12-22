# Echo-8 · AI Engineering Kit V1.4

项目模式为 Brownfield。先读[仓库强制规则](../AGENTS.md)与[宪法](CONSTITUTION.md)，检查[档案](project/profile.json)、[接入记录](project/brownfield-adoption.json)及[交接](project/debt-handoff.md)。[V1.4 基线](project/decisions.md#bf-20261214-v14)已批准。后续增量对照现有行为、契约和[实测范围](project/verification.md#基线就绪检查)评估。

接入或升级走 [BOOTSTRAP](../BOOTSTRAP.md)，先做 S0a 指令与技能审查，再做 S0b 架构知识定位。日常任务先核对[指令来源及冲突](project/instruction-registry.json)、[技能来源及适用范围](project/skill-catalog.json)、[审查证据](project/skill-conflict-audit.md)。[Echo-8 工程技能](../.agents/skills/echo8-engineering/SKILL.md)按需引用本套 V1.4 规范，替换已退役的旧架构技能。范围与依据见[技能替换决定](project/decisions.md#engineering-skill-v1)。

## 架构设计从十项目标出发

日常新增功能从[增量开发流程](../.agents/workflows/develop-echo-8.md)进入：自动列出影响模块及命名证据，按所属职责增量审查；普通测试和统一流水线持续保护全局边界。流程与门禁决定见[ADR-0288](ADR-0288-DAILY-ARCHITECTURE-GATES.md)。

[架构宪法](CONSTITUTION.md)确定软件设计的最高目标。[十项目标设计与验收指南](knowledge/references/architecture-goals.md)提供机制、反例和测试思路。结合[项目目标及证据](project/requirements.md#十项目标与验收证据)判断实际差距，在[过渡计划](project/transition-plan.md)比较方案与风险。工程治理、流程和技能服务于这些判断。

需要进一步研究时查[开源项目参考索引](knowledge/references/INDEX.md)或[来源目录](knowledge/references/sources.json)。其中查阅日期来自发行包。七个项目只供参考，链接可能变化，未在本项目固定版本、审计代码或批准引入。若实际采用，先核实来源和适用范围，记录版本、取舍及本项目验证证据。

## 按任务查找

完整提交到发布、代码增量输入证明和v2成品复用见[ADR-0292](ADR-0292-SCOPED-DELIVERY.md)及[交付流程](DELIVERY.md)。

日常提交、并行CI、保守增量、完成通知、成品和发布见[交付流程](DELIVERY.md)、[ADR-0290](ADR-0290-VERIFIED-DELIVERY-REUSE.md)及[ADR-0291](ADR-0291-PARALLEL-VERIFICATION.md)。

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
| [project/architecture-acceptance.json](project/architecture-acceptance.json) | 十项目标判据、必需场景及同源码自动验收 |
| [逐模块验收](project/module-acceptance.md)、[唯一矩阵](project/module-acceptance.json)、[原129项不适用复核](project/module-na-review.md) | 每个插件、细分内核与底层的十项目标判据、不适用原因及命名证据 |
| [当前架构收口](ADR-0283-CURRENT-ARCHITECTURE-CLEANUP.md) | 全部公共协议使用具体类型；仅维护当前格式及 Chromium |
| [当前控制库发布](ADR-0289-CURRENT-CONTROL-RELEASE.md) | 当前schema 4生产绑定、明确授权删除旧控制库及远程必需检查 |
| [当前遗留收尾](ADR-0285-CURRENT-CONTRACTS-INPUT-AND-STARTUP.md) | 退役调色盘/动作兼容入口、长文本输入和14并发书库启动 |
| [当前源码复核](ADR-0286-CURRENT-SOURCE-CLEANUP.md) | 选择/排列和助手旧字段、重复命令脚本、外壳样式职责及同源码复验 |
| [相似代码逐项复核](ADR-0287-SCOPED-SIMILARITY-REDUCTION.md) | 四组保留项中三组参数化复用，表单/事务/面板状态独立，一组保留部署边界 |
| [project/requirements.md](project/requirements.md) | 产品目标、需求及验收追踪 |
| [project/decisions.md](project/decisions.md) | 架构决策、修订及演进记录 |
| [project/debt-handoff.md](project/debt-handoff.md) | 已知问题、债务、任务交接、经验 |
| [templates/](templates/) | 按需复制任务和设计模板 |

通用文档采用 V1.4 发行包，其中 C01–C18 按升级指南保留原 v1.0 标题。专项边界、ADR 和运行时声明各有维护位置，详见[合并记录](project/decisions.md)。历史功能快照只用于按日期追溯。新知识注明适用条件、来源、版本与验证状态，在影响范围内同步，避免维护两份独立规则。
