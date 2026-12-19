# 当前契约优先级

ADR-0286 清退选择解析的 moveContainedItemsDirectly、排列计划的 direction，以及助手卡片的 qualityGate/legacyCheck。选择只读当前 items 结构；排列计划使用 nodeIds/mode；旧字段在准入阶段拒绝，不转换、不归档到新卡片。当前技能验收及成果回执保持。命令只保留 dev/start/deploy:cloudflare 等现行入口，三份重复 Vinext 脚本与八份依赖旧协议的历史评估脚本退役。清理门禁覆盖 src/app/cloud/scripts；基础外壳样式不再拥有编辑器和插件列表规则。

模型设置的动作和快捷键由ai-provider拥有，直接执行aiProvider.open@1。助手的ai.openProviderSettings、provider视图和ai.setView裸字符串请求退役；当前视图请求使用对象载荷，助手自身只处理chat/memory/prompt。动作目录和自然语言设置入口同步实际所有者，不保留转发别名。

执行步骤与账本不再暴露legacy展示字段，连接详情不再输出legacyMixedRouting。步骤来自当前实际记录，连接状态由现有connection contract统一判定；预算、取消、交付确认和缺失数据保护保持。

ADR-0285退役调色盘标题专用入口与工作区动作执行别名：仅保留统一外观/取色器和目录公开的规范动作名；旧指令、查询、能力不可调用。插件视图延迟加载由统一UI边界处理，不延迟命令和能力的就绪。书库开关由application.welcome受管表面表达，外壳不直接读取其私有状态。正文格式不变。

命令面板承担离线动作发现，随当前组合预先加载；其余24份插件视图入口按需加载。离线首次打开命令面板和调用原生动作受三个真实浏览器场景保护，不能以启动优化要求额外联网。

同一收尾还退役技能catalog/automation@1、import@1/@2和简化create/update/remove@1；使用当前目录@2、自动化@2、标准导入@3、角色编辑及saveBundle。个人技能载荷仅接纳版本9、记录format=2；纠错资源绑定仅版本4。没有新增转换、旧入口别名或旧词库自动删除路径。

ADR-0284 补齐生命周期准入：插件暂停、停用、清理或卸载期间，旧 SDK 上下文的新注册、定时器、任务、网络及能力调用在产生副作用前拒绝；旧 ViewClient 不再增加订阅或发起能力/查询。既有释放函数仍可清理资源。SDK 工厂由 core/plugin-context.ts 拥有，生命周期与依赖由 plugin-manager.ts 拥有，公共协议及持久格式未因此另起版本。

每次重新激活使用新上下文和激活代次，旧上下文/视图客户端不能因同所有者重新启动而恢复准入；迟到注销按原资源桶身份执行，不能删掉当前代次的新资源桶。此为生命周期约束修复，不提供旧代次回退入口。

ViewClient 的订阅属于 React 生命周期适配：关闭准入后返回不登记资源的空注销函数，临时信号直接丢弃；正式业务请求继续拒绝。避免正常卸载过渡抛出界面异常，不能借此恢复旧客户端权限。

内核与插件的并发 start 等待同一次完整初始化；暂停、停用、卸载清理尚未完成时不得重新启动。就绪回执必须在存储及所需插件初始化完成之后返回，不能仅因“启动已被请求”而提前成功。

cloud-sync的本机队列、偏好和路由属于该初始化边界；远端健康通过既有connecting/offline/ready状态独立更新，不阻塞本地书库和编辑。每次激活拥有可取消的请求及更新守卫，停用后迟到响应不能影响新激活；书库在账户迟到就绪时自动列书。

本文件的历史增量保留设计沿革。现行版本由 [ADR-0283](../ADR-0283-CURRENT-ARCHITECTURE-CLEANUP.md) 优先定义：普通命令、查询、能力均按键推导具体输入/结果；统计当前为 content.statistics@3 与 statistics.current@2，未消费词数及旧入口退役；不保留 requestContract 等第二套 SDK 或根弱类型豁免。书籍 v2、通用检查点 v3 及各插件当前 dataVersion 是唯一可读取版本，旧版本直接拒绝。IndexedDB schema 6 增加独立 buffers；PersistenceStoreV1 的 replace/removeWhere 均在同一原生事务内比较和写入/删除。

LocalBufferPortV1 按插件隔离，输入结构与大小有界，令牌控制原子替换和删除；合并掉的写入标记 superseded，只有真正持久提交的令牌返回 durable。恢复经普通所有者计划与全局历史，失败或冲突保留输入。persistence.barrier@1 返回 restoresSession，区分可恢复会话与每次空白启动；file.document.written@1 只在原生文件关闭后发布身份/修订，下载候选文件不构成确认。

---

# 已实现接口与兼容矩阵

**BF-20261214 · 2026-12-15 [基线已批准](decisions.md#bf-20261214-v14)**。按[项目源码版本](architecture-baseline.md)审查。此页解释高风险协作点。精确类型分别查 [commands.ts](../../src/protocols/commands.ts)、[messages.ts](../../src/protocols/messages.ts)、各领域声明合并、运行时 validator 与 manifest。旧消息未带后缀时保留实际名称，不推定为 v1。目录中的 `provider:名称:v数字` 是治理 ID，调用使用 `contract` 中带 @ 的原名。

## 调用与失败语义

1. [路由](../../src/core/message-router.ts)串行处理正式命令。处理器需子结果时用已声明的 invoke，稍后执行用不可等待的 defer，嵌套排队等待会被拒绝。查询只读，临时信号可合并，事件只描述已提交事实。[插件管理器](../../src/core/plugin-manager.ts)为未声明校验器的插件命令及查询补上仅接受 undefined 的校验。
2. [能力注册表](../../src/core/capability-registry.ts)按优先级降序、同级按 owner 排序。request 取首个可用提供者，缺失报错。requestAll 收集全部可用者，无提供者返回空集合。同步调用拒绝异步返回。异步调用合并调用方与生命周期取消信号。发现能力不赋予权限。
3. 跨域组合先向各所有者索取计划。跨插件补丁的对象、内容、签发代次及一次性授权由内核核验，`schemaOwner` 单独无效。[事务](../../src/core/transaction-manager.ts)拒绝文档与个人工作区混写、嵌套提交及越权命名空间。文档历史只存标准补丁，不能把多次 invoke 当作单次原子提交。
4. 交互式调用不得假定自动重试。长任务核对取消、文档身份和来源修订，未知外部结果先对账。各协议未统一规定超时、幂等键或重试次数，按实现及具体 ADR 核验。

| ID 与实际入口 | 提供方 → 使用方 | 输入、返回与兼容要求 | 证据和退出条件 |
|---|---|---|---|
| C1 · `system.action.execute`、`system.action.invoke@1` | [核心](../../src/core/kernel.ts) → 命令面板、本地动作 | 前者接 owner/id，查可用性及无参授权，只返回 queued；后者仅对授权本地工具传 owner/id/arguments，等待目标结果 | ADR-0255、注册审计；保留两种完成语义，调用方迁移前不合并 |
| C2 · `content.catalog@2`、`content.read@1` | [文本节点](../../src/plugins/text-node/capability-runtime.ts) → 画布等目录消费者，以及编辑器、纠错等读取方 | sinceVersion 缺失或超出日志窗口时返回完整 reset；多提供者组合取全量。读取传 nodeId 和可选 start/length，缺省 65536、上限 262144 个 UTF-16 单元，返回 text、totalLength、revision 等；缺节点拒绝 | K 1056、1092，B04；保留范围、修订和多提供者语义 |
| C3 · `content.deltaPlan@1`、`entity.deletePlan@1` | 文本、连线等所有者 → AI、纠错、选择插件 | delta 按 nodeId、expectedRevision、start、deleteCount、insert 检查修订和范围；删除聚合所有受影响提供者。得到补丁计划后才可请求提交 | B03、B05；禁止以裸补丁替代签发计划，换版需旧调用及失败回退测试 |
| C4 · `content.metrics@1…@4`、`statistics.selected@1/@2`、`editor.markdown@1` | 文本节点、统计、编辑器 → 编辑视图与画布 | 原指标 1–3 与选区 v1 保留原文口径，指标 v4、选区 v2 使用可读投影；Markdown 意图指向单一视图，书籍保留源码 | B04、[快捷键](../../tests/markdown-shortcuts.test.ts)、[B20 格式与首字顺序](behavior-baseline.md#b20)；旧格式与未知快捷键偏好保留，未定退役日 |
| C5 · `file.openProject`、`system.document.replace` 与 `.e8` | 文件插件 → 核心，书库另走 `file.openProjectFromLibrary` | 文件、可选目标与授权先裁决。文件名统一 .e8，原生 v1 非压缩兼容读，v2 写 gzip/NDJSON、CRC32、仅文档。AI 文本 v1 是另一种输入。旧扩展名保留原件并改副本名 | [格式](../FILE-FORMAT.md)、[读写器](../../src/plugins/import-export/codec.ts)、B06–B08；保留旧读，拒绝损坏或未知新版本，不覆盖原件 |
| C6 · 插件 `apiVersion` / `dataVersion` | manifest 和迁移链 → 核心恢复、导入 | SDK apiVersion 为 1。旧描述缺 dataVersion 按 1，已知插件逐级迁移副本，未知插件不透明保留。停用不删除数据 | B07、B11；未证实旧数据及调用方都已迁移前不退役 |
| C7 · `persistence.barrier@1` | 核心 → 助手执行 | 无参，回传 version 1、模式 journal 或 session 和接纳序号 revision。失败或确认不完整时报错，会话确认不能推断为落盘、生成检查点或云同步 | [实现](../../src/core/persistence.ts)、B09、ADR-0228；长期保留两种模式区分 |
| C8 · 原生工作流与模型工具 | 连线、助手、模型连接 → 卡片和协作经理 | 校验端点、连线语义及修订；load_tools 与 read_collaboration v2 按步骤提供工具和概览，v1 兼容。定义发现、授权、执行与发布分别取证 | B12、ADR-0246、0273；模型工具版本不能代替应用或存储版本 |
| C9 · 云控制与书籍格式 2/3 | [站点 API](../../app/api/cloud/) 和用户数据 Worker → cloud-sync | HTTP(S) 同源控制，file:// 不发起控制面请求。校验账户、项目、租约、根修订和块完整性，旧格式按协商兼容，个人凭据不进书 | B13、B14；未验证真实旧服务混部，升级与回收须另行审批并验证恢复 |

## C2 范围读取复核 · V1.4

[能力目录](capability-catalog.json)中 `content.read@1` 只有 text-node 声明提供。以下五个插件均能在源码中找到调用。仅列本次核对的用法，不推定所有调用会在同一配置下执行。

| 消费方 | 现有语义 | 变更前要保护的行为 |
|---|---|---|
| 必需 · [editor](../../src/plugins/editor/editor-runtime.ts) | 两处大正文窗口及 readWholeDocument 取 text。刷新另核对 authorityEpoch | 区分编辑会话与正文修订，重读后不能用旧输入覆盖新内容 |
| 必需 · [text-assist](../../src/plugins/text-assist/plugin.ts) | 读取资源时取 totalLength、revision、text | 限制资源大小，检测修订变化和无进展读取 |
| 必需 · [ai-assistant](../../src/plugins/ai-assistant/collaboration-sources.ts) | 协作资料按最多 8192 个 UTF-16 单元读取，核对长度和修订 | 支持取消，拒绝混合修订 |
| 可选 · [import-export](../../src/plugins/import-export/file-operations.ts) | TXT 和 DOCX 按窗口投影，核对修订 | 源文变化时报告失败，保留 Markdown 源文 |
| 可选 · [workspace-actions](../../src/plugins/workspace-actions/actions.ts) | content.read 动作限制起点非负，长度 1–32768，可校验预期修订 | 操作层限制独立于提供者上限，发现能力不扩大权限 |

[提供者](../../src/plugins/text-node/capability-runtime.ts)回传请求起点，[存储读取](../../src/plugins/text-node/content-storage.ts)将实际起点限制在正文范围内。[内存实验](verification.md)证实二者在越界输入下可不同。ADR-0009 要求有界读取，未规定越界时回传哪个起点。此处仅记录观察值，尚无正常调用者受损证据。不要把回显当作有效偏移，亦不擅自改变 v1。

### T3

2026-12-15，按 TypeScript 语法树统计 src/plugins 中以字面量直接请求 `content.read@1` 的位置。排除 manifest 和自动生成的动作说明。下列 13 处属于 5 个插件，不含动态构造的请求及外部调用。

| 使用方 | 请求点 | 本次覆盖 |
|---|---|---|
| editor | [加载、刷新和 readWholeDocument](../../src/plugins/editor/editor-runtime.ts) 共 3 处 | 3 处均使用共享类型，保留大正文窗口和分段上限 |
| text-assist | [规则与词库](../../src/plugins/text-assist/plugin.ts) 1 处 | 保留修订、长度和读取进度判断 |
| ai-assistant | [协作来源](../../src/plugins/ai-assistant/collaboration-sources.ts) 1 处、[工作区指令](../../src/plugins/ai-assistant/workspace-language-runtime.ts) 1 处、[成果目录](../../src/plugins/ai-assistant/engine/artifact-directory.ts) 2 处 | 保留分段、任务取消和来源检查，成果目录仍按需取 text |
| import-export | [TXT、DOCX](../../src/plugins/import-export/file-operations.ts) 2 处 | 保留导出期间的修订校验 |
| workspace-actions | [读取、比较和摘录预览](../../src/plugins/workspace-actions/actions.ts) 3 处 | 动作校验通过后确认起点和长度为数字，比较时缺省起点为 0。长度上限仍为 32,768 |

[ContentReadRequest 和 ContentReadResult](../../src/protocols/content.ts)描述已有 v1。输入 nodeId 是字符串，start、length 为可选数字。返回 nodeId、start、text、totalLength、revision。起点及长度以原文 UTF-16 单元计。提供者以泛型核对返回结构。[全部 13 处](verification.md#t3-callers)使用 `satisfies ContentReadRequest` 检查请求，并通过 `request<ContentReadResult>` 读取结果。通用 [ViewClient](../../src/core/contracts.ts) 和[消息表](../../src/protocols/messages.ts)保持原状，类型检查只覆盖显式使用这些声明的代码。行为与已知越界差异见 [B21](behavior-baseline.md#b21)。

## 证据限制

[能力目录](capability-catalog.json) 的 required_by / optional_for 仅源于插件清单。空数组不证明无人调用，也不证明已注册提供者实际活跃。外部调用者及旧数据分布未知。变更上述边界时须复查动态调用、版本、迁移、兼容测试、失败恢复和明确退出条件，按[原决策索引](../ADR-INDEX.md)登记。

## 编辑器外部窗口运行时协议 v1

ADR-0274 的 WindowHostV1 由壳层向共享 UI 提供主题与统一键盘绑定。DetachedWindowIntentV1 只接受 version 1，动作 float、pin、unpin、dock。pin 仅在普通浮窗存在时生效，关闭父窗口或卸载后丢弃迟到请求。该协议属于临时 UI，已有正文、Markdown、历史和书籍契约保持兼容。

ADR-0274 的实现修订将原生画中画创建方改为主画布，同源浮窗点击仍直接触发同一临时意图 v1。取消置顶恢复普通浮窗，关闭浮窗收回画布。无需持久迁移。

编辑器临时窗口意图按 ADR-0274 退役修订升级为 DetachedWindowIntentV2，只接纳 float、dock，拒绝旧版本及未知动作。v1 未被持久化或供外部 SDK 使用，所有实际 UI 调用方已迁移。WindowHostV1、正文和书籍契约不变。

## 十项目标增量契约 · 2026-12-16

依据 ADR-0276。C2 的 read@1、metrics@2/@3/@4 全部直接 SDK 请求改用 requestContract，以同一消息表推导输入和结果；普通 request 类型入口排除这四项，动态操作目录通过显式 requestDynamic 保留运行时校验。旧运行时 request、能力名称和提供者行为兼容，其余旧能力尚未全部收紧。原 T3 的 13 处读取及 4 处指标请求受类型负例和 AST 门禁共同保护。

新增 document.replaceGuard@1（DocumentReplaceGuardV1）：无输入，返回 version 1、blocked 和可选 message；仅报告临时未提交输入，不包含正文。editor 提供，核心在唯一文档替换边界聚合；任一拒绝或无效结果均不替换文档和历史。所有者消失时无提供者，不删除其既有文档数据。

FileSaveTarget 兼容增加可选 isSameEntry：文件写入协调器在串行准入内解析同一文件的不同句柄，再预约写入队列；相同文件名不证明身份。取消身份查询或排队不会越过正在执行的写入。

精确统计的 text-node.measure-chunk@1 是受管内部 Worker 作业：有界分块、顺序索引、最终结果和释放，不把整个正文作为作业输入。协作回退由 WorkerService 管理取消及资源，不占用父任务的调度槽。按源修订缓存，换书取消，单个读者取消不影响仍在等待的其他读者。控制库 v3 和数据 Worker 10 的兼容、升级及退出边界见 ADR-0276。

## 替换契约 v1 · 2026-12-16

ADR-0277 新增 PersistenceStoreV1（src/core/persistence-store.ts）：键为有限数字或字符串，值按 structured clone 隔离；原子 write 在持久提交后确认，失败或提交前取消整批回退；scan 支持有界、UTF-16 键序和独占上界；close 完成已接纳工作后拒绝新工作。IndexedDB 保持原库名、版本 5、keyPath 和记录，SQLite 端口 schema 1 存储序列化值。数据库原生授权对象不承诺跨适配器序列化。核心算法通过可注入 factory 接入，memory-only 仍不声称持久确认。

ApplicationShellV1（src/shell/contracts.ts）由可信应用装配传入，提供 View、主题和公共插槽；共享 Host 拥有键盘、焦点仲裁、外部窗口主题与插件边界。切换布局不新建内核；editor 用公开焦点键恢复 DOM 选区。书库视图重建从所属插件查询当前 open 状态，不再以视图默认值重置。

正文契约范围扩至 24 个关键键，155 处新增调用和原 17 处直接调用共用 requestContract/requestAllContract；createPlan 明确返回必需 resolvedTitle。普通 SDK 排除这些键，AST 门禁复用同一清单；运行时名称、权限、计划与文件格式不变。动态操作目录仍在运行时参数校验后调用。其他非正文旧协议继续逐域迁移。

本机恢复元数据兼容增加 journalPosition v1 与 persistenceSequence：重放以接纳序号为准，检查点水位排除已捕获的记录；无序号旧数据仍按历史兼容路径读取。同毫秒和时钟回拨不得丢失或颠倒新编辑。降级前须先生成当前版本检查点，.e8 和云协议不包含该元数据。

## 编辑视图投影 · 2026-12-16

ADR-0279 不改变公开消息、持久字段、正文 UTF-16 坐标或语法口径。editor 的 Markdown DOM 缓存限当前挂载窗口，未改变节点可复用；完整窗口语义规划仍处理代码围栏，装饰/原生 DOM 变化须核对后重建。主画布与浏览器浮窗共用同一实现。折叠选区返回空字符串，非折叠 Unicode 选区、正文、撤销和保存仍按原协议。

## 交付入口退役 · 2026-12-16

[ADR-0280](../ADR-0280-RETIRE-DESKTOP-HOST.md) 整体取消 ADR-0278 的可选原生桥及运行时实现，不保留无调用者的兼容接口。浏览器 DetachedWindowIntentV2、WindowHostV1、正文能力、书籍格式和历史不变；无持久迁移。

## 架构持续验收与通用记录 · 2026-12-16

[ADR-0281](../ADR-0281-EXECUTABLE-ARCHITECTURE-ACCEPTANCE.md) 的 PluginDefinition.checkpointRecords v1 由拥有文档命名空间的插件声明不可变记录。本地检查点 v3 按 namespace/key 存储并恢复，旧 v2 由所有者声明读取，旧内联格式保留，过新版本拒绝；.e8/云端不变。新程序的 .e8 导出读回是降级恢复路径，旧程序不能直接读 v3 本机数据库。content.createPlan@1 兼容增加与 body 互斥的 bodyChunks，单块最多 262144、合计最多 33554432 个 UTF-16 单元。节点创建指令共享参数声明和 validator；七项关键查询按键推导结果。旧协议兼容面见 历史清单（已由 [ADR-0283](../ADR-0283-CURRENT-ARCHITECTURE-CLEANUP.md) 退役），新增根 unknown/any 被自动拒绝。Worker 按所有者隔离，停用终止实际工作；单个同步有界作业取消仍以丢弃结果及作业边界检查为准。
