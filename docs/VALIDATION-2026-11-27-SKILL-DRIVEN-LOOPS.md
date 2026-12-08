# 技能驱动的循环判断验证记录

日期：2026-11-27。模块：AI 助手。决策：[ADR-0214](ADR-0214-SKILL-DRIVEN-LOOP-DECISIONS.md)。

循环设置已移除“循环验收条件”输入框，判断依据直接来自验收助手已选技能的执行步骤、输出要求与注意事项。开关、起点与轮数上限保留；未选技能或技能不可用时拒绝启动，技能资源未完整加载时拒绝模型调用。自动编排共用相同规则，不存另一份手填条件。

## 验证结果

| 检查 | 结果 |
| --- | --- |
| 类型检查、Lint | 通过 |
| 循环定向测试 | 13 项通过 |
| 全量单元测试 | 1049 项通过，0 失败 |
| Chromium 托管全量回归 | 353 项通过 |
| Chromium 真实 file:// 全量回归 | 142 项通过 |
| WebKit 循环场景 | 托管、file:// 各 1 项通过 |
| 单 HTML 构建、校验清单 | 通过 |

新增测试验证所选技能的 workflow/output/gotchas 全文实际进入验收请求，未选技能原文不参与；更新所选技能使整个循环及下游过期，明确重跑后使用新规则；没有可用技能时，在任何模型调用前拒绝启动；新循环定义拒绝手填 criteria。迁移测试验证旧条件归档、未完成旧循环及其消费者暂停、无关成果与候选保留、未知版本保留和幂等。浏览器通过真实设置界面确认条件框消失、技能来源说明可见，并执行两轮修改和最终交接。

Firefox 独立空白页探针仍在 `browser.newPage()` 阶段出现 `Cannot read properties of undefined (reading '_page')`，未加载产品代码。未将 Firefox 产品场景计为通过。托管全部场景完成后，测试开发服务器退出等待停滞；停止本次运行启动的服务器后，测试正常汇总 353 passed，命令退出码为 0。

## 兼容与成品

AI 数据版本由 11 升至 12，循环定义由 v1 升至 v2；旧条件保留在历史定义中，不再用于当前判断。未完成的旧循环需确认所选技能并明确重跑。不会自动改写个人技能。旧构建拒绝数据 12；外层书籍、连接、群组、记忆和技能包格式不变。

已重新生成 `artifacts/Echo-8.html`，3,189,027 字节。SHA-256：`40876fe07b3ab4c701ac46bc43cfa9986a7bc2e2d18bdf38b0f7552d60e10d19`，与 `artifacts/SHA256SUMS.txt` 一致。

日志：`local-data/skill-loop-targeted.log`、`local-data/skill-loop-full-unit.log`、`local-data/skill-loop-full-hosted.log`、`local-data/skill-loop-full-portable.log`、`local-data/skill-loop-webkit-hosted.log`、`local-data/skill-loop-webkit-portable.log`、`local-data/skill-loop-firefox-runtime.log`、`local-data/skill-loop-build.log`。
