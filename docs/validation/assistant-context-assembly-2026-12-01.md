# 助手卡上下文装配与试运行验收

日期：2026-12-01。范围：每张助手卡的资料来源、预算分配、采用范围、缺项冲突与零模型预检。设计：[ADR-0227](../ADR-0227-ASSISTANT-CONTEXT-ASSEMBLY-AND-PREFLIGHT.md)。使用入口：[助手卡引擎指南](../ASSISTANT-ENGINE-GUIDE.zh-CN.md)。

## 交付行为

助手设置 → 执行过程 → 上下文装配。点击“试运行预检”可查看本卡当前任务、完整必读规则、流程输入、参考资料、授权记忆、工具与消息封装的估算分配，以及输出预留、安全余量与剩余 Token。来源每页 20 项，显示身份、修订、UTF-16 字符范围、采用量、是否允许节选和未采用原因。

预检不调用模型、不执行工具、不取执行锁、不确认执行日志，不创建运行或写入文档。它由可取消任务完成，期间可继续编辑。结果最多缓存 10 张卡，关联来源、技能、群组、模型、连接或授权改变后过期；文档替换、插件停止会清理。正式运行重新装配，不把预检当作授权。

实际首次装配使用同一装配器，按 run/card/attempt/lease 登记只包含来源与预算元数据的回执。随书籍保存，原文、技能全文和请求正文不重复写进报告。界面可切换查看“实际首次装配”；工具后续轮次继续使用原有执行记录和费用账本。

技能通过 echo8-context-contract 声明 full/excerpt、最低资料份数、节选上限与权重、最低/期望输出预留。未声明时完整读取。必读规则不会被裁掉，不能满足要求时阻止模型调用。当前节选为明确显示的头部范围，不宣称自动语义选段或全文总结。

画布连接继续决定工作流和资料范围。未发布、已过期或尚未通过循环验收的上游保持等待，不能读其草稿。并行写同一目标会报告冲突，真实任务连接明确先后后才能解除。技能不授予外部工具或增加未连接来源。

模型窗口按配置计算，宿主上限 131072 Token；资料仍限 48000 字符、单轮输出最多 8192、安全余量 512。Token 估算包含实际首次工具协议封装，基于本机估算器，不等同于服务商计费。

## 定向测试

新增 tests/assistant-context.test.ts 的 29 项用例覆盖：

- 预检零模型、零执行锁/日志确认、零文档写入；采用资料与无关资料隔离。
- 预检输入估算与真实首次请求一致，必读规则只加载一份，附属资料明确按需。
- 真实上游发布与循环验收屏障；并行目标写入冲突及真实连线顺序。
- 技能必需份数、结构冲突、未知契约、缺失外部资料与模型配置。
- 超大全文在读正文前拒绝；显式节选有界，完整规则与最低输出保留。
- 节选上限落在 Unicode 代理对之间时，退到完整字符边界，不发送半个 emoji。
- 文本框节选不通过 title 元数据泄露未发送原文或隐藏正文。
- 来源修改、群组成员变更、授权撤销、慢任务取消、文档替换和插件热停启。
- 分页、实际回执来源/租约/预算验证、未知历史回执保留与保存往返。
- 21→22 迁移无损暂停旧运行，原候选与未知数据不丢失。

另有 tests/document-identity.test.ts 的 2 项核心协议测试：内容修订相同时，成功替换仍推进运行期身份；替换事务回滚不推进身份或发布替换事实。合计 31 项新增定向测试。文档身份 v1 是通用内核查询/事件扩展，运行期使用，不写入书籍格式。

新增 4 项共享浏览器场景，覆盖预检零调用、真实首次装配、缺项阻止生成、显式节选和上游等待。检查宽屏、390 像素窄屏与深色主题，底部操作可见。模型响应使用隔离夹具，验证调度、范围、事务和实际调用次数，没有调用收费模型，也不用于评定文稿质量。

## 验证记录

| 检查 | 结果 | 证据（均在 artifacts/） |
| --- | --- | --- |
| Typecheck / Lint | 通过 | assistant-context-typecheck.log；assistant-context-lint.log |
| 单元测试全量 | 1169/1169 通过，无跳过 | assistant-context-unit-verified.log |
| 新增上下文及文档身份定向单测 | 31/31 通过 | assistant-context-unit-targeted.log |
| Chromium 最终托管全量 | 372/372 通过 | assistant-context-release-hosted.log |
| WebKit 托管引擎及上下文定向 | 11/11 通过 | assistant-context-release-webkit.log |
| Chromium 最终 file:// 全量 | 161/161 通过 | assistant-context-release-portable.log |
| WebKit 最终 file:// 定向 | 11/11 通过 | assistant-context-release-webkit-file.log |
| 独立大画布压力测试 | 1/1 通过；2000 节点、1600 连线、2000 万字符 | assistant-context-performance.log；assistant-context-performance-results/ |
| 最终单 HTML 构建及哈希 | 成功，3290630 字节，与 SHA256SUMS 一致 | assistant-context-build.log；SHA256SUMS.txt |

压力测试在其他浏览器回归结束后单独运行。本机打开约 4.75 秒，小地图 176 毫秒，全选 185 毫秒，巨型编辑区打开 289 毫秒，输入并验证 528 毫秒，均通过既定预算。原始 performance-metrics.json 保存在压力测试结果目录。

最终 [Echo-8.html](../../artifacts/Echo-8.html) 仅由正式构建生成，未手工修改。SHA-256：465e3a79086b10ac30d1df23316d5d884073f0738e8c51cc89846b2b17c66f50。[机器可读验证摘要](../../artifacts/assistant-context-verification.json) 核对了通过数量、文件大小与哈希。本轮测试服务已停止。

界面证据：[窄屏预算](../../artifacts/assistant-context-release-portable-results/assistant-context-per-card-27438-shows-actual-first-assembly-chromium-file/context-budget-narrow.png)、[深色主题](../../artifacts/assistant-context-release-portable-results/assistant-context-per-card-27438-shows-actual-first-assembly-chromium-file/context-budget-dark.png)。均来自本次生成 HTML 的真实 file:// 入口。

Firefox 兼容门禁未记为通过。交叉浏览器配置中的 Firefox 在 newPage 处重复报 Cannot read properties of undefined (reading '_page')，达到 3 次失败后停止；其独立 about:blank 检查在应用加载前也复现同错。现有 Firefox/WebKit 安装命令无输出停滞后中止。证据：assistant-context-firefox-attempt.log、assistant-context-firefox-blank.log、assistant-context-browser-install.log。WebKit 使用已安装运行时另行验证。

## 格式与边界

AI 数据 22，个人技能 payload 8；原始技能、候选、历史与未知扩展保留。外层书籍容器、真实连接格式与部署边界不变。装配、预检和回执均属于 AI 助手插件；核心没有增加新闻、小说、代码、脚本或剧本业务规则。
