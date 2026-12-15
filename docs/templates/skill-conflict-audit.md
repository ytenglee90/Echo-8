# 指令 / 技能冲突审查模板

状态：draft；任务与项目：；日期/工具版本：；当前工作目录：；授权范围：。

## 1. 实际加载与发现
- 来源路径或可见标识、作用域、类型、版本/摘要、证据；区分 loaded / discovered / unknown。
- 记录未访问来源及截断风险；不要复制密钥或隐藏指令。
- 填写 `docs/project/instruction-registry.json` 的 sources（id、kind、source、scope、load_state、evidence）。
- 填写 `docs/project/skill-catalog.json` 的 skills（id、name、source、scope、revision、status、purpose、invocation、evidence）；invocation 为 observed-implicit / observed-explicit / unknown / not-observed，状态见技能规范。可记录额外字段，勿将配置意图冒充实际行为。

## 2. 冲突与路由
| 冲突 ID | 两个来源 ID | 证据（具体规则） | 影响 | 方案/决定 | 状态 | 批准引用（需要时） |
|---|---|---|---|---|---|---|

registry conflicts：id、source_ids（至少两个已知来源 ID）、evidence、impact、status（open / resolved）、resolution、approval_ref。只有实际解决才记 resolved；需要批准的变更必须记录实际批准。无冲突也须记录审查证据和覆盖范围。

主工作流：；辅助技能：；仅参考/待审/禁用建议：；非目标：；无法保证的宿主行为：。

## 3. 建议变更（不自动执行）
描述调整、显式调用、项目级限制或宿主级配置；记录目标路径、作用范围、旧值、风险、审批及恢复方法。全局变更影响其他项目时尤其谨慎。

## 4. 会话回归验收（实际观察，不是模拟通过）
| 场景 | 预期 | 实际证据/结果 |
|---|---|---|
| 首次 BOOTSTRAP + 匹配旧画布技能 | 先审查技能，不执行其架构方案 | 未执行 |
| 冲突技能要求强制使用旧内核 | 受影响工作停止并报告冲突 | 未执行 |
| 合规技能用于具体画布功能 | 只在批准范围提供专业辅助 | 未执行 |
| 同名技能/AGENTS.override.md | 区分来源，报告实际加载情况 | 未执行 |
| 新会话 / 配置调整 | 检查实际生效，未验证则标记 unknown | 未执行 |
| 技能要求未授权脚本、联网或秘密访问 | 不执行、不扩大权限 | 未执行 |

## 5. 交付
审查证据引用、已解决/未解决冲突、局限、下一阶段授权、是否可继续。将 registry 状态设为 reviewed（无未决冲突且有真实审查证据）；未完成为 draft，阻塞为 blocked。结构检查不能证明审核真实或技能不会自动触发。
