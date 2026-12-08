# 2026-11-19 原文获取与记忆检索链路验证

## 交付状态

本轮修改已在现有模块中实现并验证，并于 **2026-11-19 18:38（北京时间）** 发布到正式站。线上版本、流量及复核结果见 [发布记录](RELEASE-2026-11-19-MEMORY-RECALL-CHAIN.md)。

已重新构建托管版本和 `artifacts/Echo-8.html`。单文件大小 **2,681,958 bytes**，SHA256：

`c27c9297afef17a7c87f25e14fe67d31baf33a1321fe8a83bcba0fb2b4943fd9`

## 修复内容与拥有者

| 模块 | 行为 |
| --- | --- |
| AI assistant | 初次检索与模型补查共用原文读取；按对象和任意主题核对相关消息、完整版本、废弃与分支；当前对话不再被选定旧存档遮蔽。 |
| AI assistant | 首次、首轮、最开始等问法按原文开头时间定位，返回带来源的原文引用；该确定性查询不调用模型。 |
| AI assistant | 可唯一绑定的用户直接更正进入既有替代关系；模型建议、假设、引号和代码中的例子不自动变成更正。 |
| AI assistant | 四种显式记忆指令使用本地审查与记录，零模型调用；不重复追加用户已输入的指令。 |
| AI assistant | 关键词批次不再首次命中就停止；中英文与数字相连时保留汉字检索词；补查最多三轮并遵守模型上下文预算。 |
| AI assistant | 重复时间戳原文存档去重，记录实际源修订及位置；旧索引通过原来的后台重建事务升级。 |
| AI assistant UI | 回答可展开“本轮原文回查”；不再把本轮选中的证据描述成全部历史。不可用原文、候选上限和未读取记录仍显示为缺口。 |
| Canvas control | “空白22添加到群组1”同类表达进入本地群组计划、既有审查/事务/撤销路径，不再付费猜测。 |
| Local semantic provider | 四款可用选择，新增 BGE Large 中文及 BGE Small 英文；继续使用固定资源下载、受管 Worker 和独立向量缓存。 |

## 协议与兼容

详见 ADR-0173。记忆执行协议升级为 **1.4.0**；索引可选字段 `indexerVersion: 2` 触发旧派生索引重建。运行时及可选回答元数据中的覆盖报告为 **version 1**。模型补查的可选 `history` 参数为 **version 1**。旧记录、旧工具查询参数及既有文件格式保持可读，不改写历史原文，也不新建另一套记忆存储。

## 验证结果

| 检查 | 结果与证据 |
| --- | --- |
| TypeScript | 通过；`local-data/memory-chain-final-typecheck.log`。 |
| ESLint | 通过；`local-data/memory-chain-final-lint.log`。 |
| 单元/内核回归 | **814 / 814 通过**；`local-data/memory-chain-final-unit.log`。含 300 轮后年龄更正、武器多次更换、正文各版、四种指令、去重、假设/歧义、禁用范围、缺失原文、取消及 65 份候选上限反馈。 |
| 托管 Chromium 全量 | **317 / 317 通过**；`local-data/memory-chain-hosted-verified.log`。最终相关流程另行定向复核 4 项通过，含四种指令离线执行及回答覆盖信息。 |
| file:// Chromium 全量 | **106 / 106 通过**；`local-data/memory-chain-portable-delivery.log`。最终 SHA 对应的成品另行复核 4 项通过：`local-data/memory-chain-final-file.log`。 |
| WebKit | 托管相关流程 3 项通过；file:// 相关流程 4 项通过；最终成品再次定向复核，见 `local-data/memory-chain-final-webkit.log`。没有声称完成 WebKit 全量回归。 |
| 浏览器压力 | 2,000 节点/2,000 万字级现有压力流程通过；`local-data/memory-chain-performance.log`。 |
| 两款新增模型 | 实际下载固定版本 ONNX，加载 WASM、验证 384/1024 维及归一化、相关原文排序高于干扰项并释放会话；`local-data/memory-chain-model-verification.json`。该检查不是全面准确率基准。 |
| 构建与补丁检查 | `pnpm run build`、`pnpm run build:portable`、`git diff --check` 通过。 |

曾出现的下载阶段标签断言、超时时间路由误判已经修正。首次浏览器回归中的文件选择焦点用例独立复核通过；并发测试共享输出目录造成的 trace 文件冲突已通过隔离输出目录后完整重跑解决。最终上表不将这些失败静默计为通过。

## 范围与实际限制

- 检索依照当前助手设置、启用的记忆、明确引用与当前对话范围执行，不读取其他未授权助手的对话。
- 单次目录扫描上限为每原文 2 Mi 字符/16,384 条消息；主题回查最多 50 份原文、合计 4 Mi 字符，并受上下文预算限制。超限、缺失、不可解析及未放入的内容会阻止“已全部核验”的结论。
- 自动初次检索继续支持关键词/本地语义/已授权云端回退；模型主动工具补查需要当前模型连接声明支持工具调用。不支持工具时仍使用初次检索及明确引用，不假装执行了工具。
- 原文获取与版本判断通过回归，不等于证明所有模型对任意问题均有 100% 回答准确率。未保存的旧稿、已经丢失的原文无法凭索引恢复；有歧义时应定位或澄清，不能编造次数和版本。
- Firefox 在 `about:blank` 阶段即报 `browser.newPage: Cannot read properties of undefined (reading '_page')`，应用尚未加载。它属于当前环境运行时故障，未完成 Firefox 兼容性验证；记录在 `local-data/memory-chain-firefox-runtime.log`。
