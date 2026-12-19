# Echo-8 现状审查与架构基线

2026-12-17 当前逐模块依据为 [ADR-0284](../ADR-0284-PER-MODULE-ARCHITECTURE-ACCEPTANCE.md) 与 [唯一矩阵](module-acceptance.json)：全部插件、细分内核和底层单独映射十项目标，按职责说明不适用并绑定实际命名用例。插件 SDK 端口工厂已从生命周期管理器拆出；上下文和视图客户端在所有者停用后拒绝新副作用。实际通过状态查[本轮验证](verification.md#module-acceptance-20261217)，下文保留历史基线。

**BF-20261214 · 2026-12-15 [基线已批准](decisions.md#bf-20261214-v14)**。Codex 于 2026-12-14 对 Windows 工作区执行 B0–B2。源版本为 [package.json](../../package.json) 的 `echo-8-infinite-canvas` 0.4.0，Git `main`，HEAD `54755c033a7ea6fff18858fadf2f8dd14b4dc78a`。首次接入前工作树干净，本地跟踪指针与 HEAD 一致，未拉取远端。V1.4 复核时 HEAD 未变，已有未提交的 V1.3 接入与 T0、T1 修改，详见[升级记录](decisions.md)。正式接入时的[档案](profile.json)与[接入记录](brownfield-adoption.json)覆盖同一 HEAD 上含 T0、T1 和 T2-F1 等未提交改动的工作树。复核时须同时比对[受测文件摘要](verification.md#基线就绪检查)。

选 Brownfield 的依据是两种可运行入口、正式文件读写、迁移、测试、发布物和既有开发资料均存在。首次接入前的检出及当时可见历史未找到 Kit 的 profile 或治理脚本。接入时保留的旧架构技能已按 [ADR-0275](../ADR-0275-V14-ENGINEERING-SKILL.md)退役，当前由 echo8-engineering 按需引用 V1.4 规范。原有产品架构及有效 ADR 继续约束实现；合并冲突见[决策记录](decisions.md)。

## 业务入口与所有权

下图为源码调用关系。实测范围见[验证记录](verification.md)。[原架构详述](../ARCHITECTURE.md)含不同时间的设计增量，查现行决定须结合 [ADR 状态](../ADR-INDEX.md)。

```text
app/page.tsx → HostedInfiniteCanvasApplication → createHostedApplication → hosted-lazy
src/portable-entry.tsx → InfiniteCanvasApplication → createApplication → plugins/index
                                      ↓ 共享 composeBuiltInPlugins
                       ApplicationKernel ← InfiniteCanvasRuntime
                    ↙                  ↓                     ↘
          PluginManager        MessageRouter          UIRuntime → shell/slots
           能力、资源           权限 / 冲突 / 修订          输入适配与渲染
                                      ↓
        所有者返回计划 → TransactionManager → StateStore + History + 日志接纳
                                      ↓ 提交后事件
                          重绘、索引、统计、保存调度
```

- **启动与交付**。TypeScript 严格模式、React 19、Vite 8、Vinext、pnpm。托管 [create-hosted-application.ts](../../src/app/create-hosted-application.ts) 默认恢复本机会话，远程语义插件延迟启动。便携 [create-application.ts](../../src/app/create-application.ts) 默认新会话，内联 Worker。[组合表](../../src/plugins/composition.ts) 是唯一启动顺序来源，实际激活还需满足依赖。[构建脚本](../../scripts/build-portable.mjs) 生成 HTML、纠错规则和校验表，成品不可手改。
- **协调与扩展**。[内核](../../src/core/kernel.ts) 组装消息、存储、资源、交互、任务、网络、受管 Worker 和 UI 服务。[插件管理器](../../src/core/plugin-manager.ts) 校验 manifest、声明和所有权，其 `quiesceOwner` 关闭准入，发出取消信号，取消所属任务和 Worker，再等待在途调用结束。之后清理并释放登记资源。顺序见 ADR-0126 和[搜索停用回归](../../tests/audit-boundaries.test.ts)。启用、停用、卸载与删除持久数据分开。插件通过 SDK、协议和共享算法协作，禁止跨插件实现导入。内置插件共享 JS 环境，无恶意代码隔离承诺。
- **输入与展示**。React 外壳展示插槽，视图使用受限客户端。手势按 owner 和 sessionId 仲裁，预览不写文档，结束才请求正式提交。IME、焦点、浮层和快捷键归统一管理。普通与沉浸编辑共享 Markdown 投影，正文偏移以原始 UTF-16 为准。ADR-0277 已验证两套完整布局在同一活内核切换，焦点、正文、历史与保存接续；其他宿主按具体目标另验。
- **正文与结构**。文本节点拥有原文块、格式和修订，编辑器拥有编辑会话。选择插件收集文本、群组、连线、批注等所有者计划后统一提交。删除与撤销须同时维护引用和端点。搜索和统计走范围与任务接口。复用 [共享服务](../../src/services/) 的投影、计量与索引算法，不为单个视图新增插件。
- **智能操作**。原生连线表达材料、依赖和回路，助手拥有卡片、技能、协作执行及成果验收，模型连接拥有发送与用量，工作区动作路由到已有所有者。请求、执行、发布和最终验收分开取证。参见[关系校验](../../src/plugins/ai-assistant/engine/connection-contract.ts)、[执行入口](../../src/plugins/ai-assistant/collaboration-execution.ts)及 ADR-0246、0262、0273。模型输出和导入资料不授予权限。

## 状态、数据与失败边界

| 状态或介质 | 权威来源、写入与恢复 | 失效或拒绝条件 |
|---|---|---|
| document | 插件命名空间，核心唯一写入口。标准正反补丁进入全局线性历史，按协议合并连续输入 | 外部补丁必须有未消费的所有者授权。同步持久化接纳失败共同回退，异步日志失败需另处理 |
| workspace | 个人偏好与本次 UI 会话按所有者声明分域，单独事务，不入文档撤销 | [工作区策略](../../src/core/workspace-persistence.ts) 在记录及恢复时过滤仅会话界面 |
| 临时与派生 | 拖动、悬停、焦点、预览由交互所有者释放。目录、索引、统计和几何按修订重建 | 过期任务结果不得写回，切书身份独立于可能重复的修订号 |
| 本机恢复 | [持久化服务](../../src/core/persistence.ts) 协调 IndexedDB 日志、检查点、恢复点和正文块。安全启动可选 memory-only | 无库仅确认会话。显式清理须确认，不能当作常规启动或文件备份 |
| 书籍 | [导入导出](../../src/plugins/import-export/model.ts) 校验当前格式，核心以[当前插件数据检查](../../src/core/project-data.ts)预检后换书 | 当前文件名用 `.e8`。未知所有者数据保留；损坏、退役格式、非当前插件版本拒绝替换，当前文档和历史不变 |
| 可选云端 | [控制面](../../src/server/cloud/) 处理站点会话与授权，[用户 Worker](../../cloud/data-worker/) 处理书籍块、租约与远端修订。[云同步](../../src/plugins/cloud-sync/model.ts) 协调本机队列 | 权限、租约、根修订冲突先对账。个人连接及密钥不进入书籍、日志或诊断。未接触实际账户 |

## 证据范围与维护

[模块目录](module-catalog.json) 的 15 个系统条目是职责视图，包含内核子职责，并非独立部署单元。另有 30 个插件条目，path 指向 manifest，列出自身命令与查询；动作入口、事件、信号、权限和数据归属以 manifest 为准。[能力目录](capability-catalog.json) 记录 192 条内置插件声明及 4 条内核注册，按提供者区分同名能力。能力名、插件 dataVersion 与文件格式版本独立。

`implemented` 表示找到实现或声明。运行时注册抽查与业务行为的 `verified` 证据仅限[具体用例](behavior-baseline.md)。`now` 表示当前采用的机制，具体保障范围以实测为准。Kit 的导入扫描补充现有 TypeScript AST、真实注册和浏览器门禁。尚未证实的边界、成本与退出条件见[过渡提案](transition-plan.md)。

## 2026-12-15 编辑器增量

按本会话功能授权与 ADR-0274 增加独立浮窗和打开后可选置顶。editor 保留会话与正文操作，共享 UI 管理窗口资源，shell 复用统一键盘和主题。临时 UI 契约 v1 不改变书籍、正文能力或部署边界。Chromium 托管 445/445、file:// 236/236 和压力测试已通过，实测限制见 verification.md。原 BF-20261214 接入记录保持原范围。

浮窗反馈修订已在 Chromium 托管 448/448、file:// 239/239 及压力场景验证。UI 仅保留正文和两个控制，原生置顶由主画布创建。覆盖与限制以 verification.md 的“浮窗问题修复与极简界面”为准，前一轮结果保留为历史证据。

2026-12-15 纯正文修订按负责人要求退役置顶及应用内重复关闭，仅保留普通浮窗，使用系统标题栏关闭。临时意图 v2 仅 float、dock，正文及书籍格式未变。最新验证为 1574 项单元、446 项托管、237 项便携和压力场景通过，见 verification.md。

## 2026-12-16 十项目标增量

当前改动依据 ADR-0276：editor 拥有临时失败草稿，核心通过版本化换书 guard 聚合阻止覆盖；正文读取和指标采用键推导 SDK，所有者复用修改规划；精确计数接入受管 Worker/协作回退；文件写入按身份排队；云控制库 v3 认领和有期限租约保护部署，数据 Worker 版本 10 按实际字节限流。当前目录为 30 个插件、196 条能力声明。实际完成范围以本轮 verification.md 为准，不自动将未验证的旧数据、UI 或基础设施替换登记为达标。

## 2026-12-16 替换与恢复补齐

按 ADR-0277 延续上述未提交基线。ApplicationShellV1 将布局与共享运行时分开，两套布局已在相同内核验证；PersistenceStoreV1 将数据库事务移出恢复算法，IndexedDB 与磁盘 SQLite 通过同一契约和内核恢复场景。原默认外壳、库名/schema、插件与 .e8 保持兼容。新增本地日志序号/检查点水位修复同毫秒和回拨时钟重放。24 个关键正文键与 155 处新增 SDK 请求统一类型推导；非正文旧能力仍按领域迁移。最终门禁状态见本轮 verification.md，生产供应商迁移与系统输入法不在本地验收结论中。

## 2026-12-16 交付入口收敛

[ADR-0280](../ADR-0280-RETIRE-DESKTOP-HOST.md) 按负责人明确要求取消 ADR-0278：宿主、依赖、原生桥、专用命令、测试和本机发行目录全部删除。当前仅维护托管网页与浏览器单 HTML；普通浮窗、书籍格式和持久化边界继续兼容。

## 2026-12-16 编辑窗口增量投影

[ADR-0279](../ADR-0279-INCREMENTAL-MARKDOWN-PROJECTION.md) 以根元素 WeakMap 持有有界 Markdown 派生投影，完整窗口规划保证围栏上下文，未变化的前后段落复用 DOM，变化的语义或装饰重建对应行。光标活动行按范围查找，折叠选区避免重复整窗读取。缓存不进入文件、历史或第二份权威正文；完整回归和旧/新成品输入响应对照见本轮验证记录。

## 2026-12-16 十项目标持续保护

[ADR-0281](../ADR-0281-EXECUTABLE-ARCHITECTURE-ACCEPTANCE.md) 将语义边界和逐项目标写成 [可执行验收](architecture-acceptance.json)。核心通过插件声明外置不可变记录，不再认识具体业务命名空间；本地检查点 v3 兼容读旧 v2。Worker 按 owner 隔离并在停用时终止真实工作。Unicode 范围导出、分块导入、流式 DOCX 和公共 ZIP 替代原缺陷/重复路径。普通测试、CI 与最终报告使用同一源码摘要核对证据。实际结果见 verification.md，本节描述实现，不提前声称全量验收通过。

## 2026-12-16 Chromium 唯一浏览器范围

按 [ADR-0282](../ADR-0282-CHROMIUM-ONLY-DELIVERY.md) 清除其他浏览器专属工程内容和旧规范要求。当前浏览器门禁只包含 Chromium 托管、压力与单 HTML；工作区语言仍使用 Chromium。标准历史、恢复、UI/存储替换和十项目标报告继续保留。

最终十项目标 **10/10 PASS**。同源码单元 1618、托管 453、单 HTML 240、压力 1 项全部通过；类型、lint、治理、目录、注册及生产/便携构建通过，真实 file:// 无条件跳过。当前基线与剩余验收范围以 [本轮记录](verification.md#architecture-acceptance-20261216) 为准。普通测试和 CI 持续执行约束与负例，最终报告拒绝失效证据，新增功能按其行为补测试并复用门禁。
