# 助手卡底座：第二轮项目对比与边界测试

日期：2026-12-01。继续前轮复杂流程与中断恢复验证；本轮聚焦工具操作边界，不修改小说、新闻或其他技能的业务规则。

## 对比来源与结论

本轮重新读取以下公开源码，均仅作设计参考，没有运行外部脚本，也没有移植外部实现。它们不都是通用画布工作流引擎，因此按职责比较，不能以功能数量或测试数量直接排名。

| 参考 | 实际设计 | 对我们的适用点与边界 |
|---|---|---|
| [Humanizer SKILL.md](https://github.com/blader/humanizer/blob/main/SKILL.md)，metadata 4.0.0，读取时最近修改 2026-11-19 | 编辑规则、事实保留复核、不同交付模式；待编辑文本作为资料处理 | 完整规则与附件应可加载、可追溯。修改风格和事实质量仍由技能承担；引擎不内置去 AI 味禁词或自动审校业务。现有无损导入和必读资源是基础，本轮不另写业务技能。 |
| [SillyTavern PromptManager](https://github.com/SillyTavern/SillyTavern/blob/release/public/scripts/PromptManager.js)；[group-chats](https://github.com/SillyTavern/SillyTavern/blob/release/public/scripts/group-chats.js) | 提示顺序、dry-run token 计数与 inspect；群组生成传播中止信号 | 保留装配来源、预算与真实状态；组聊天激活方式不能替代画布的显式依赖。借鉴可检查性，不能把“收到停止信号”当作外部动作一定没发生。 |
| [Oh Story 长篇技能](https://github.com/zenstory-ai/oh-story-claudecode/blob/main/skills/story-long-write/SKILL.md)；[追踪事务协议](https://github.com/zenstory-ai/oh-story-claudecode/blob/main/skills/story-long-write/references/tracking-protocol.md)，读取时最近修改 2026-11-28 | 分阶段必读与条件读取，事务脚本维护权威状态和派生视图，使用 expected_state_revision 与正文散列 | 可借鉴修订检查、权威状态与派生视图分离。章节、人物和伏笔状态属于业务技能；浏览器缺少其 Node 文件工具时必须报告不兼容，不能声称可直接执行整个包。 |

这里“适用点”为本项目的设计推论，不代表外部项目承诺了我们的执行与持久化边界。

## 新增测试实际发现

三项先失败后修复：

1. 工具日志确认期间暂停，旧入口依然返回可执行准入。
2. 用户取消后，真实执行器的迟到完成回执被任务取消入口拒绝，无法对账。
3. 重新打开含相同运行和操作 ID 的副本后，旧执行器仍能完成该副本的 unknown 工具记录。

修复属于 AI 所有者的通用工具准入和回执层：新增文档身份绑定的 `tool.settle@3`，在日志等待后重新核对运行/暂停、租约、资料修订及原生连接。取消后仅允许身份匹配的元数据结算；旧文档回执不能更新新副本。重复完成幂等、冲突摘要拒绝、迟到失败不降级完成，存储回执显式投影为身份、摘要与计数，不保存原始返回内容。

方案和兼容边界见 [ADR-0231](../ADR-0231-TOOL-ADMISSION-AND-BOUND-RECEIPTS.md)。旧命令保留，新自动执行器使用 v3；持久数据和技能、连接、书籍格式不变。

## 接下来值得精进的通用能力

以下是本轮对比后的后续设计建议，不宣称已经实现：

- **实际发送内容的按需检查**：在现有卡片预检来源和预算之外，把本次完整请求分段呈现为规则、资料、上游成果和工具回执，带修订与发送身份；默认不复制敏感正文到日志。优先复用提供方现有请求检查，避免再造装配器。
- **成果修订目录**：按 run/card/attempt/item 展示当前与历史成果、替代关系和失效原因，继续引用原生节点与修订，不复制第二份业务状态。全局撤销不能代替可检查的成果谱系。
- **可复用流程模板**：保存通用助手、技能引用和原生连接，实例化时重映射身份并校验缺失技能、资源与输出冲突；模板不能成为第二套调度器，不能把 Oh Story 的章节阶段写入核心。

在这些扩展前，先把本轮复现的工具执行漏洞及所有者停启、回执兼容测试关严。

## 证据与验收

证据目录：[artifacts/assistant-comparison](../../artifacts/assistant-comparison)。单元失败复现、修复后回归、真实 HTTP 工具调用、正常交付与取消后的导出/重开、全量测试及最终 HTML 散列由目录内 `verification.json` 汇总。模型为确定性夹具，不评价真实模型的内容质量。浏览器环境故障单独列出，不计入产品通过。

托管全量首次运行另遇旧测试夹具的时序错误：账号偏好测试直接将尚不存在的异步写入记录解析为 JSON，报 `"undefined" is not valid JSON`。测试补上等待服务端记录存在的条件，再保留原字段和学习结果断言；产品偏好逻辑未变。首次日志保留为 `hosted-before`，最终托管全量另行重跑。

## 最终结果

| 检查 | 结果 |
|---|---|
| 类型检查、ESLint、单 HTML 构建 | 通过 |
| 全量单元 | 1,206 / 1,206 |
| 工具边界与既有强化定向 | 23 / 23 |
| 托管 Chromium 全量重跑 | 381 / 381 |
| file:// Chromium 全量 | 170 / 170 |
| WebKit 托管、file:// 新工具场景 | 各 2 / 2 |

当前 HTML 为 3,303,220 字节，SHA-256：`4cbf6f5f14a4dda734b808cc3ed335a84a5c6f6a15484b24684f04f3d2234842`。生成后完成文件模式全量和 WebKit 文件模式检查。没有向真实收费模型发送请求。

Firefox 再次在访问产品之前的 `about:blank/newPage` 阶段报 `Cannot read properties of undefined (reading '_page')`，属于环境启动失败，未计作通过。WebKit 本轮验证的是新工具场景，未宣称全量跨浏览器通过。

完整日志和散列见 [机器汇总](../../artifacts/assistant-comparison/verification.json)，交付说明见 [README](../../artifacts/assistant-comparison/README.zh-CN.md)。前轮 100 卡暂停、取消、重试与恢复记录仍保留，本轮新增工具链路测试与其分开计数。
