# 助手循环执行验证记录

日期：2026-11-27。决策：[ADR-0213](ADR-0213-BOUNDED-ASSISTANT-LOOPS.md)。模块：AI 助手协作编排、设置与执行。

验收助手的设置中新增“循环执行”，可选起点、验收条件、最多轮数（默认 3，范围 1–10）。参与范围按任务路径自动确定，支持分支和汇合；未通过时保存修改意见并重跑参与助手，通过后才放行循环外消费者。经理工具支持相同配置，普通任务回边仍会被拒绝，画布自动展示“下一轮”反馈线。

原“允许操控画布”已改为“允许 AI 自主操作与编排”，说明主动查找画布资料、编辑对象、配置与启动流程的作用，以及关闭后仍可对话和运行已配置任务。授权范围和原有本机设置不变。

## 检查结果

| 检查 | 结果 |
| --- | --- |
| TypeScript 类型检查 | 通过 |
| ESLint | 通过 |
| 全量单元测试 | 1045 项通过，0 失败 |
| 最终循环定向测试 | 8 项通过，包含全量测试后新增的逐份生成用例 |
| Chromium 托管全量回归 | 353 项通过 |
| Chromium 真实 file:// 全量回归 | 142 项通过 |
| 最终构建后的 Chromium 循环场景 | 托管、file:// 各 1 项通过 |
| WebKit 循环场景 | 托管、file:// 各 1 项通过 |
| 单 HTML 构建及 SHA-256 清单 | 通过 |

覆盖实际反馈和上轮稿件读取、验收后向外部下游交付最终正文、分支汇合、轮数上限不可绕过、手动发布、共享请求预算、暂停与刷新恢复、自动经理 ref 转换、关闭循环与撤销重做、逐份生成的上轮同序号稿件隔离、非法闭环和重叠循环拒绝、旧数据迁移及未来协议保留。

全量回归通过后补充了逐份生成的来源隔离处理；该处理及最终成品重新完成类型检查、Lint、8 项循环定向测试和 Chromium 托管/file:// 循环场景。未再次重复全量回归。WebKit 定向通过发生在该局部处理之前。

Firefox 在独立空白页探针调用 `browser.newPage()` 时复现 `Cannot read properties of undefined (reading '_page')`，未加载应用。该运行时故障记录在 `local-data/loop-firefox-runtime.log`，Firefox 产品场景不能计为已验证。

## 兼容与成品

AI 插件数据由 10 升至 11，新增独立 v1 的循环配置、结构化验收和轮次状态。旧书籍迁移只声明循环规则，不建立循环或发起请求；旧正文、候选、账本和未知字段保留。旧构建会拒绝数据 11，避免忽略循环并提前执行下游。外层书籍、连接、群组、记忆和技能包格式不变。当前不支持嵌套循环或共享参与助手。

已从源码重新生成 `artifacts/Echo-8.html`，3,185,581 字节。SHA-256：`97caaa0291f1be0f6df100d6d6ff809d0821f477e1923f8a8afdab029dc9da31`，与 `artifacts/SHA256SUMS.txt` 一致。构建只有既有单文件体积提示。

输出日志：`local-data/loop-full-unit.log`、`local-data/loop-full-hosted.log`、`local-data/loop-full-portable.log`、`local-data/loop-final-targeted.log`、`local-data/loop-final-hosted.log`、`local-data/loop-final-portable.log`、`local-data/loop-webkit-hosted.log`、`local-data/loop-webkit-portable.log`、`local-data/loop-build-final.log`。
