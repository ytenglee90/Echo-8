# 助手记忆隔离验证

日期：2026-11-29。实现规则见 ADR-0224-ASSISTANT-MEMORY-ISOLATION.md。

已实现持久会话身份隔离、逐卡只读授权、空授权不检索他人记忆、目录与正文权限校验、词法及语义来源限制、协作成果显式传递、生成及提案成果归属、取消授权时停止旧请求，以及新建干净助手入口。保存自己的记忆不再修改授权列表。没有修改工作区根目录中的产品实现。

AI 插件数据版本为 19，按用户要求拒绝旧 AI 数据；旧数据替换当前文档的失败保持原文档不变。assistantOrigin 是独立 v1 扩展；context.access@1 只返回最多 100 个来源的归属元数据，不读取正文。外层书籍容器不变。

| 检查 | 结果 |
| --- | --- |
| pnpm run typecheck | 通过 |
| pnpm run lint | 通过 |
| pnpm run test | 1115 / 1115 通过 |
| Chromium hosted 全量 | 361 / 361 通过 |
| Chromium file:// 全量 | 150 / 150 通过 |
| 收尾性能及提案归属修改后的 Chromium hosted / file:// 定向复验 | 各 6 / 6 通过 |
| WebKit hosted / file:// 定向复验 | 各 6 / 6 通过 |
| Firefox hosted / file:// 定向复验 | 测试环境故障，均未能创建页面；不能记为产品测试通过 |
| pnpm run build:portable | 已从源码重新生成单 HTML |
| 修改文件 git diff --check | 通过，仅有 Git 换行风格提示 |

隔离测试检查应用实际提供者请求，覆盖不勾选、逐卡勾选、同属一个助手的其他卡、内部 transcript ID、索引别名、并发检索、恶意超范围搜索结果、只读授权、暂停或删除已读记忆、撤销待发送请求、独立新身份与归属保存恢复。另验证原文中的应用样式标签保持逐字不变，以及 2000 项目录检查只读取一次记忆索引命名空间，不读取会话和提案正文。

Firefox 的独立空白页探针也在 `browserContext.newPage()` 报 `Cannot read properties of undefined (reading '_page')`，发生于加载应用之前。Chromium 与 WebKit 均能启动并完成相同场景；本次不为此环境故障修改产品逻辑。

最终产物：`artifacts/Echo-8.html`，3,242,403 字节。

SHA-256：`32D2113FE36F0AFEB18F2048D97C5A9F51F64B5B933002192D753ED697098813`。

验证日志位于 `artifacts/assistant-isolation-*.log`；最终范围较小的 Chromium 复验日志为 `assistant-isolation-final-smoke.log`、`assistant-isolation-final-file.log`。截图和失败现场位于同名前缀的 results 目录；初次运行的失败日志保留以供追溯，不代表最终结果。
