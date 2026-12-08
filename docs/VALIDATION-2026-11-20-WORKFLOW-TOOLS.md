# 2026-11-20：专用流程工具化验证

对应 ADR-0179。所有者为 ai-assistant；实际读写继续使用原所有者的版本化能力和正式指令，没有修改微内核、画布渲染或记忆原文/索引格式。

## 本轮变化

- 普通生成的首轮和续轮均进入主 Agent 执行器；阶段工具替代专用模型循环和直接调用。工作区的观察循环实际使用 observe_workspace / submit_workspace_plan，并允许先加载技能。
- 拆解、动作选择、绑定/组合正文、搜索条件、全文分段、检查点、续写、修正、失败续行、结果核验和记忆候选使用同一工具处理框架。确定性本地动作不增加模型路由请求。
- 原生调用与 JSON/旧回答共用校验；正文工具只能提交 text/texts，不能提交目标 ID 或 actions。绑定源变化拒绝继续，不进行部分写入。
- 同一生成任务共享预算与私有运行身份。运行记录最多 128 项，跨阶段只发送最多 16 项工具名和状态，不放正文/参数/密钥；accepted 不表示画布已经应用。
- 重建保留处理强度和运行身份。单独后台核验不会把前台状态留成“正在回答”。计划提交不能与查询夹在同一批执行。

## 核心行为证据

| 行为 | 验证 |
| --- | --- |
| 原生拆解→技能→真实尺寸观察→提交计划 | 真实内核检查四项工具属于同一运行；工具回执进入下一轮，实际编辑器打开目标，未发送正文。 |
| 模型自主先观察再选较宽对象 | 浏览器使用实际对象 ID、尺寸查询和原生 tool_calls，打开乙卡真实正文；规划请求没有私有正文标记。 |
| 原生正文提交与兼容降级 | 原生 submit_generated_content 创建一份实际正文；HTTP 400 tools unsupported 后 JSON 信封使用同一执行器，各一次撤销恢复。 |
| 额外目标与旧源 | 正文工具带额外 ID/actions 被拒绝；并发 content.applyDelta 后，来源已修改使提交失败，原文不被覆盖。 |
| 跨阶段日志与取消 | 同一 prepared 共享运行身份，阶段接受与实际写入区别；取消后的本地工具不执行，错误工具名拒绝。 |
| 原有能力 | 原文回查、索引、检查点、计划续行、审查、保存/重开、撤销由既有回归验证。 |

模型使用固定响应夹具，执行器、内核、浏览器和所有者能力为真实实现。本轮没有实时模型正确率成绩，也不是与 Codex/Claude 同模型、同工具的能力对照。

## 检查记录

| 检查 | 结果 |
| --- | --- |
| TypeScript | 通过，local-data/workflow-tools-typecheck-final.log。 |
| ESLint | 通过，local-data/workflow-tools-lint-final.log。 |
| 完整单元/内核 | 最终 862/862，通过，local-data/workflow-tools-unit-final.log；修正格式与截断续写回归已计入。 |
| 新增定向内核 | 60/60，通过，workflow-tools-journal-tests.log；覆盖原生工作区、绑定正文与旧画布行为。 |
| 新增原生浏览器场景 | 2/2，通过，workflow-tools-native-browser.log。六项观察/正文/批量范围/兼容定向 6/6，workflow-tools-browser-third.log。 |
| 前期完整托管 | 323/323，通过，workflow-tools-hosted.log；最终全量另外记录，不能与最后新增两项混计。 |
| 最终托管 Chromium | 325/325，通过，workflow-tools-hosted-final.log，包含两项新增原生工具浏览器场景。 |
| 最终 file:// Chromium | 最后成品复核 114/114，通过，workflow-tools-file-delivery.log；在续写边界修正和最后构建后重新实际打开 HTML。此前同样有一次 114/114（workflow-tools-file-final.log），不混用成品身份。 |
| 大画布压力 | 1/1，通过，workflow-tools-performance.log；2,000 节点、1,600 连线、2,000 万字符正文，小地图/全选/平移/编辑/统计沿用原门槛。没有更改小地图或阈值，不据单次通过宣称性能波动已经消失。 |
| Firefox / WebKit 托管全量 | 639/650，11 项失败，workflow-tools-cross-hosted.log；新增原生工作区与正文场景在两个浏览器共 4/4 通过。不能称全量通过。 |
| Firefox / WebKit file:// 全量 | 最终成品 228/228，通过，workflow-tools-cross-file.log。正常结束退出；本轮没有沿用上轮挂起后的部分统计。 |

托管全量的 11 项未通过中，10 项与上轮同名：Firefox 节点接入连接点后再拉线、40% 群组端口命中、连接点出视口回返、100%/40%/240% 连接点控件间隙；WebKit 拆分/删除/重连、自由点拖动、选中点方向与 601 重合曲线轮换。另有 WebKit `resizing solid labels repeatedly, cancelling and dragging nodes leaves interaction usable` 首轮失败，独立单 worker 复测 1/1 通过（workflow-tools-label-recheck.log）。首轮失败仍保留，不把整轮改写为全绿；仍有上述 10 项已知未通过检查。本轮没有修改这些画布交互实现，但也不因此将失败忽略或一概归为环境问题。

## 协议与产物

新增阶段函数工具和私有运行状态，不增加跨插件任意执行能力。既有正式消息、书籍顶层格式、数据库、部署及记忆格式没有改变；保留旧 JSON/文本模型响应兼容。原生字段仅发送到声明支持的连接；没有伪造 reasoning_effort，也没有改变用户个人连接。

最后增加并修复了“旧 JSON 出错后使用原生工具提交修正”的错误状态遗留场景，定向 14/14 通过（workflow-tools-repair-regression.log）。

随后补充“第二次回答仍被平台截断，保留已返回的续写文字”边界；正文、提要、结构化调用仍严格要求完整结果。相关生成/Agent 回归 25/25 通过（workflow-tools-continuation-regression.log）。完整浏览器首轮的普通路径结果不作为该边界的单独证据。

artifacts/Echo-8.html 由源码生成，2,750,698 bytes；SHA-256 `0cfb1f9e39cbaf1d3f96c85ab450132f210f7473aed13e9f5e249588ef2cbe78`。部署未执行，未提交或重置已有工作区改动。
