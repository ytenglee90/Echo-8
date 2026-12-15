---
name: echo8-engineering
description: "依据已接入的 AI Engineering Kit V1.4 处理 Echo-8 的代码审查、开发、排错、重构与交付。适用于 echo-8-infinite-canvas 项目；从现有模块、能力、契约和验证证据开展 Brownfield 工作。"
metadata:
  version: "1.0.0"
  engineering-kit: "1.4"
---

# Echo-8 工程技能

本技能将 AI Engineering Kit V1.4 接到现有 Echo-8 项目。项目规范、事实和测试继续在各自的权威位置维护；技能负责按任务读取，不复制规范或建立第二套流程。所有相对链接以本文件为基准，命令从产品仓库根目录执行。

## 进入当前任务

确认所选 checkout 的 package.json 名为 `echo-8-infinite-canvas`。工作区容器中的产品路径为 `Canvas-App/infinite-canvas/`；遵守沿途及目标目录的 AGENTS.md。

读取[仓库规则](../../../AGENTS.md)、[知识导航](../../../docs/INDEX.md)、[项目档案](../../../docs/project/profile.json)、[指令注册表](../../../docs/project/instruction-registry.json)、[技能目录](../../../docs/project/skill-catalog.json)和[交接](../../../docs/project/debt-handoff.md)，检查 Git 变更与本次授权。项目已有业务，日常任务不重复初始化。只有接入或升级才进入 [BOOTSTRAP](../../../BOOTSTRAP.md) 的 S0a、S0b。

## 按任务读取

| 任务 | 依据与具体取证 |
|---|---|
| 全面审查或咨询 | 读[现状基线](../../../docs/project/architecture-baseline.md)、[行为基线](../../../docs/project/behavior-baseline.md)与[契约](../../../docs/project/contracts.md)，再查实际实现、调用方及测试。只问意见时保持只读，按影响列出文件位置、触发条件、证据、建议及未知项。 |
| 功能、修复、重构 | 按[工作流](../../../docs/governance/workflow.md)和[持续演进](../../../docs/governance/continuous-evolution.md)确定范围、风险、保护性证据及最小批次。已获授权的工作直接推进；新增重大范围按实际授权处理。 |
| 架构、协议或数据 | 以[宪法](../../../docs/CONSTITUTION.md)和[十项目标](../../../docs/knowledge/references/architecture-goals.md)评估取舍；从[ADR 索引](../../../docs/ADR-INDEX.md)查现行决定与明确替代范围。涉及文件时读[文件格式](../../../docs/FILE-FORMAT.md)，涉及迁移、权限、恢复时读[安全与发布](../../../docs/governance/security-release.md)。 |
| 验证与交付 | 读[质量规范](../../../docs/governance/quality.md)、[验证配置](../../../docs/project/verification.json)、[实际验证记录](../../../docs/project/verification.md)和[验收流程](../../workflows/verify-echo-8.md)。按项目门禁执行，失败即停，分别报告已执行、失败和未执行。 |
| 规范或技能维护 | 读[指令治理](../../../docs/governance/instruction-governance.md)、[技能治理](../../../docs/governance/skill-governance.md)、[上下文治理](../../../docs/governance/context-governance.md)及[审查记录](../../../docs/project/skill-conflict-audit.md)。记录真实来源、授权、变化和验证，静态检查不冒充宿主新会话验证。 |

## 从所有者追到行为

用[模块目录](../../../docs/project/module-catalog.json)定位唯一所有者，以[能力目录](../../../docs/project/capability-catalog.json)、manifest、公开协议、真实调用链和测试确认可复用入口。目录是导航，源码和运行结果是证据；历史决定不能代替当前契约。

保留项目的插件隔离、单一事务、正反补丁历史、状态分域、受管资源、长文分块与修订校验边界。权限、格式、恢复和外部操作依仓库规则及本次用户授权处理；技能不增加权限。

只加载本次任务需要的知识和有效 ADR。可从[架构](../../../docs/knowledge/architecture.md)、[交互与 UI](../../../docs/knowledge/interaction-ui.md)、[数据与运行时](../../../docs/knowledge/data-runtime.md)按需深入，外部项目索引仅作参考。

交付时说明实际结果、受影响模块、协议或数据影响、检查结果和剩余风险。在已有[决策](../../../docs/project/decisions.md)、[验证](../../../docs/project/verification.md)及交接中更新必要证据；不为每个小任务生成重复档案。
