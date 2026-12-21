# ADR-0287：四组保留相似代码逐项复核

状态：有效。日期：2026-12-18。

## 授权与范围

负责人要求逐项列出ADR-0286保留的四组相似代码，说明位置、理由及能否进一步合并；有冗余直接清理。仅维护Chromium和当前版本。沿用项目内echo8-engineering及V1.4流程，本轮为授权内E2内部复用，不改变公开指令、文件格式、权限和部署边界。

## 逐项判断

| 原相似位置 | 原保留理由 | 复核结论及处理 |
|---|---|---|
| src/server/cloud/crypto.ts 与 cloud/data-worker/worker.js 的 base64UrlBytes | 控制面和数据Worker独立交付 | 保留4行解码实现。技术上可共享，但需要新增公共模块、Worker源码资产及provision上传登记；只删除4行会增加跨部署打包约束。不能将其并入JSON请求体模块而混合职责。本轮不为这4行扩大交付边界 |
| AIProviderPanel.tsx 与 SemanticProviderSettings.tsx 的 run | 每个表单有独立状态和刷新目标 | 原理由不足以要求复制实现。新增ai-provider内的createProviderFormOperation；每个调用方注入独立反馈回调和refresh，保留busy/error/message及目标隔离，不引入共享状态或通用异步框架 |
| text-node/content-storage.ts 两处 readChunk | 替换与移动事务各有暂存Map | 独立Map可以作为参数传入同一个私有工厂。合并为createStagedChunkReader，每次操作仍创建自己的Map，工厂只读对应Map；分块读取、修订、计划和提交语义保持 |
| AIAssistantWindowActions.tsx 与 AIMemoryViews.tsx 的 dispatch | 面板错误回调独立 | 独立错误通道可以参数化。合并到已有公共UI适配器runtime-hooks.ts中的createViewCommandDispatcher，每次调用独立捕获client/onError，保留按命令键推导的参数类型及错误处理。窗口独有且已无调用方的errorMessage删除；记忆面板其他文件操作仍使用其局部格式化函数 |

本轮将四组中的三组合并，一组明确保留。参数化复用不等于共享状态；先前四组全部保留的决定由本ADR部分替代。不得把保留组列为缺证据或新的目标不适用，也不以改变扫描阈值宣称已消除重复。

## 验证要求

新增表单并行成功/失败/刷新失败的隔离验证，以及面板指令参数、错误通道和重试验证；类型负例约束旧裸字符串不能通过共享转发器。正文替换、范围移动、撤销、保存及大文本预算沿用完整真实行为测试。执行类型、lint、单元、Chromium托管、真实file://、性能、两个构建和同源码系统/逐模块报告。

精确当前位置和本轮实测见[验证记录](project/verification.md#similarity-cleanup-20261218)。不执行真实账户操作、付费模型调用、部署、提交或推送。
