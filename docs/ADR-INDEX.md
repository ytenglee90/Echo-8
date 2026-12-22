# Echo-8 架构决策索引

本页是 ADR 的唯一导航入口。ADR 记录历史决策，不因后续调整而删除；后续 ADR 与早期 ADR 冲突时，以表中“状态／后续”列和较新的明确替代说明为准。

状态约定：

- **有效**：仍是当前架构的一部分；后续 ADR 可能补充细节。
- **部分被替代**：只有明确指出的决定失效，其余背景、协议或兼容字段继续有效。
- **历史**：不再指导当前实现，仅保留决策过程。被整体替代或取消的决定仅用于追溯。

| ADR | 决策 | 状态／后续 |
|---|---|---|
| [0292](ADR-0292-SCOPED-DELIVERY.md) | 执行输入闭包、逐文件结果复用、独立用例分片及完整交付进程 | 有效；替代0291文档白名单，保留完整覆盖、预算及保护 |
| [0291](ADR-0291-PARALLEL-VERIFICATION.md) | 完整覆盖分片并行、缓存、完成通知与保守增量 | 部分被替代；0292替代文档白名单及分片/复用编排，缓存、通知、覆盖和预算保持 |
| [0290](ADR-0290-VERIFIED-DELIVERY-REUSE.md) | 精确Git树验收复用、唯一成品发布及退避查询 | 有效；替代0288/0289的重复执行方式，完整标准及保护保持 |
| [0289](ADR-0289-CURRENT-CONTROL-RELEASE.md) | 当前控制库独立初始化、旧控制库删除及远程必需检查 | 有效；将0283当前云边界和0288统一门禁落实到生产发布及分支保护 |
| [0288](ADR-0288-DAILY-ARCHITECTURE-GATES.md) | 日常影响清单、统一验证入口、重复实现与证据完整性门禁 | 有效；补充0284/0286/0287，替代CI和脚本各自维护检查串的方式 |
| [0287](ADR-0287-SCOPED-SIMILARITY-REDUCTION.md) | 四组相似代码复核：三组参数化复用、一组保留独立部署 | 有效；部分替代0286关于全部四组保留的决定，不改变协议与交付边界 |
| [0286](ADR-0286-CURRENT-SOURCE-CLEANUP.md) | 清理选择/排列和助手旧检查字段、重复命令入口及外壳样式职责 | 部分被替代；0287合并三组相似代码，其余清理与当前版本约束保持 |
| [0285](ADR-0285-CURRENT-CONTRACTS-INPUT-AND-STARTUP.md) | 退役取色器/动作别名、长文本输入和14并发启动收尾 | 有效；补充0283/0284，替代旧取色入口与执行别名的保留决定 |
| [0284](ADR-0284-PER-MODULE-ARCHITECTURE-ACCEPTANCE.md) | 全部插件、细分内核和底层逐模块十大目标实测验收 | 有效；补充0281/0283，系统级与逐模块验收共同决定达标 |
| [0283](ADR-0283-CURRENT-ARCHITECTURE-CLEANUP.md) | 当前协议、未提交草稿持久恢复、模块拆分与大文本性能收口 | 有效；负责人明确退役旧资料和旧协议兼容，按当前范围验收 |
| [0282](ADR-0282-CHROMIUM-ONLY-DELIVERY.md) | 浏览器运行、交付与门禁仅保留 Chromium，删除其他引擎专属内容 | 有效；替代此前其他浏览器兼容要求，保留0281十项目标与 Chromium 全量门禁 |
| [0281](ADR-0281-EXECUTABLE-ARCHITECTURE-ACCEPTANCE.md) | 十项目标自动验收、通用检查点、分块导入导出与真实任务停止 | 有效；补充0276/0277，新增本机检查点v3并兼容读取v2，保留书籍及云格式 |
| [0280](ADR-0280-RETIRE-DESKTOP-HOST.md) | 删除桌面宿主、原生窗口桥及发行入口 | 有效；整体替代0278，仅保留托管和浏览器单 HTML 交付 |
| [0279](ADR-0279-INCREMENTAL-MARKDOWN-PROJECTION.md) | 编辑窗口 Markdown 增量 DOM 投影与折叠选区读取优化 | 有效；补充0270/0277，保留完整窗口语义规划、输入与数据协议 |
| [0278](ADR-0278-FRAMELESS-DESKTOP-EDITOR.md) | Windows 桌面宿主与无边框编辑浮窗 | 历史；已由0280整体取消，代码、依赖和发行入口已删除 |
| [0277](ADR-0277-ARCHITECTURE-GOAL-COMPLETION.md) | 十项目标的替换与恢复验收 | 有效；补充 0276，存储端口与真实适配器、外壳替换和关键正文类型约束 |
| [0276](ADR-0276-ARCHITECTURE-GOAL-HARDENING.md) | 十项目标增量优化：输入保护、文件身份、云安装租约、正文复用与统计、自动门禁 | 有效；补充 0009、0060、0126、0270，书籍格式兼容，控制库迁移 v3，数据 Worker 部署版本 10 |
| [0275](ADR-0275-V14-ENGINEERING-SKILL.md) | V1.4 工程技能替换旧架构技能，知识与 ADR 检查独立于技能目录 | 有效；仅替代 0126 的开发技能唯一维护源表述，产品协议与格式不变 |
| [0274](ADR-0274-DETACHED-EDITOR-WINDOW.md) | 独立纯正文编辑浮窗，受管跨窗口输入和原会话恢复 | 有效，补充 0025、0270、0271；置顶与应用内关闭已取消，临时 UI 协议 v2，无持久格式迁移 |
| [0273](ADR-0273-STEP-SCOPED-WORKFLOW-REQUESTS.md) | 创建流程按当前步骤替换工具定义，首轮仅状态和加载入口，专项规则延后 | 有效；补充0272，模型加载/读取协议v2兼容v1，应用指令及书籍格式不变 |
| [0272](ADR-0272-ON-DEMAND-WORKFLOW-REQUESTS.md) | 创建流程只发送相关规则与工具，目录分页、专项资料及工具定义按需加载 | 部分由0273替代：首轮目录及累积工具改为按步骤装配；其余按需发现和兼容约束有效 |
| [0271](ADR-0271-MARKDOWN-SHORTCUT-CENTER.md) | Markdown 格式可配置快捷键、普通与沉浸共用、旧排版偏好清理 | 有效；补充 0269/0270，新增版本化指令，旧排版协议与书籍格式兼容 |
| [0270](ADR-0270-LIVE-MARKDOWN-AND-READABLE-TEXT.md) | Markdown 统一即时编辑、纯正文沉浸、可读字数与纯文本导出 | 有效；补充 0269，新增指标能力，保留旧原文口径与书籍格式 |
| [0269](ADR-0269-MARKDOWN-WRITING-TOOLS.md) | Markdown 源文写作、快捷工具与只读预览 | 部分被 0270 替代，展示改为统一即时编辑。0271 补充快捷键，旧格式数据和指令保留兼容 |
| [0235](ADR-0235-NESTED-REWORK-AND-RESUME.md) | 嵌套返工保留上轮参考、未发送暂停保留改稿、自写校验与新页继续 | 有效，补充 0227/0232/0234；AI 数据 23、previousOutputs v1，容器与连接格式不变 |
| [0234](ADR-0234-MANUAL-REVISION-RERUN-CONTEXT.md) | 人工改稿作为重跑来源、明确重试保留来源、采用后重建循环轮数锁 | 有效，补充 0227/0232/0233；公开消息与持久格式不变 |
| [0233](ADR-0233-MANUAL-CHECKPOINT-PUBLICATION.md) | 待交接成果编辑、实际采用原文、明确重试诊断与原生格式提示 | 有效，补充 0226/0227/0232；公开消息与持久格式不变 |
| [0232](ADR-0232-WORKFLOW-WORKBENCH.md) | 实际发送请求、成果修订目录、本机流程模板与人工接管后继续 | 有效，补充 0225/0227/0230/0231；可选 artifact v1、模板 v1、requestTrace@2、recover@2 |
| [0231](ADR-0231-TOOL-ADMISSION-AND-BOUND-RECEIPTS.md) | 工具日志等待后复核暂停与来源，取消后文档绑定回执与原始数据隔离 | 有效，补充 0226/0230；tool.settle@3，持久格式不变 |
| [0230](ADR-0230-WORKFLOW-LIFECYCLE-SETTLEMENT.md) | 取消后绑定身份的用量结算、未发送证据保留、暂停未开始尝试与复杂流程恢复 | 有效，补充 0225/0229；request.settle@2，持久格式不变 |
| [0229](ADR-0229-BOUNDED-WORKFLOW-ADMISSION.md) | 大型结构原子事务、生成请求等待、发送前复核、实际执行容量与历史私有共享 | 有效，补充 0225/0228；execute@2、connectionsPlan@3、execution.capacity@1，持久格式不变 |
| [0228](ADR-0228-JOURNAL-BARRIER-CHECKPOINT-SCHEDULING.md) | 日志确认与自动恢复快照分离调度、无存储日志有界保留 | 有效；通用持久化协调，公开协议与持久格式不变 |
| [0227](ADR-0227-ASSISTANT-CONTEXT-ASSEMBLY-AND-PREFLIGHT.md) | 每张助手卡共享上下文装配、技能上下文契约、零模型预检和首次装配来源预算 | 有效，补充并局部替代 0178/0207/0225/0226；AI 数据 22，个人技能 payload 8，context v1 |
| [0226](ADR-0226-ASSISTANT-ENGINE-HARDENING.md) | 发布前统一校验、外部技能无损适配、结构交集预检、可取消准备与工具回执对账 | 有效，补充并局部替代 0225；AI 数据 21，个人技能库 payload 7，tool.settle@2 |
| [0225](ADR-0225-ASSISTANT-CARD-ENGINE.md) | 技能驱动的通用助手卡引擎、冻结计划、日志确认与执行租约 | 有效；替代固定业务审校；AI 数据 20，engine v1 |
| [0224](ADR-0224-ASSISTANT-MEMORY-ISOLATION.md) | 助手记忆身份隔离与明确共享权限 | 有效；AI 数据 19 的早期版本拒绝规则继续保留 |
| [0223](ADR-0223-MULTI-OUTPUT-LOOP-ACCEPTANCE.md) | 多成果与逐份循环验收、完整回执汇总 | 有效；替代 0213 的单报告与禁止逐份限制；AI 数据 18 |
| [0222](ADR-0222-ASSISTANT-CAPSULES-AND-MINIMAP.md) | 助手卡胶囊外形、只读概览 v2 与小地图导航 | 有效；兼容群组概览 v1，持久格式不变 |
| [0221](ADR-0221-DECLARATIVE-OPERATION-LOG-OWNERSHIP.md) | 所有者声明日志策略、阶段租约与统一取消等待 | 有效；可选运行时元数据 v1，既有日志消息与持久格式不变 |
| [0218](ADR-0218-ACCEPTANCE-CLOSURE-AND-WAIT-CYCLE-GUARDS.md) | 完整验收范围、循环放行依赖环检查与停滞诊断 | 有效；修复局部启动绕过验收和跨循环互等；AI 数据 16。组屏障由 0219 扩展 |
| [0217](ADR-0217-LOCAL-AND-NESTED-ASSISTANT-LOOPS.md) | 局部与嵌套循环、上游回线识别、按层执行与交互状态释放 | 有效；替代 0216 的先开关识别及禁止嵌套限制；AI 数据 15。交叉限制由 0219 替代 |
| [0216](ADR-0216-MANUAL-LOOP-CONNECTIONS-AND-HEIGHT.md) | 独立循环开关、手动回线、底边高度拖动与端点跟随宽度 | 有效；替代 0215 的自动选点及删线关开关；AI 数据 14、连接数据 18、剪贴板 11。高度扩展见 0219 |
| [0215](ADR-0215-NATIVE-LOOP-LINE-PROPERTIES.md) | 单条循环线、原生连线属性与重连、文本轮数和统一高亮总览 | 有效；补充 0206/0214，替代 0213 的重连限制；连接数据 17、剪贴板 10、AI 数据 13 |
| [0206](ADR-0206-FIXED-ASSISTANT-FLOW-PORTS.md) | 助手固定左输入右输出、反向拖线归一与有向中转路径箭头 | 有效；补充 0203/0205，仅助手关联连线，持久格式与版本不变 |
| [0205](ADR-0205-GROUP-WORKFLOW-AND-CONTENT-CAPABILITIES.md) | 群组输入输出与依赖等待、并发汇入、20 项完整流程资料能力及文本框原生写入 | 有效；替代 0204 的十项只读限制和 300 字符假设；已有绑定@1、AI 数据 6、文件格式不变 |
| [0204](ADR-0204-WORKFLOW-SCOPE-AND-VISIBLE-TEXTBOX-CONTENT.md) | 流程专用能力、助手默认实线、文本框可见文字及按需滚动条 | 部分被 0205 替代（能力范围与文本框长度）；AI 数据 6 迁移 5，来源 content@1；替代 0196 的隐式标题区和 0202 的通用画布选项 |
| [0203](ADR-0203-ASSISTANT-CONNECTION-SUMMARY-AND-MEMORY-NAMES.md) | 真实连接只读展示、记忆卡统一命名及技能图标状态 | 有效；新增 connections@1 查询，替代 0200/0201/0202 的设置改名与技能自动改名，格式不变 |
| [0202](ADR-0202-CONNECTION-DRIVEN-TASKS-AND-GRANULAR-SKILL-GRANTS.md) | 连线驱动任务、聊天赋值、自动命名及 34 项独立能力 | 部分被 0203 替代（设置改名与技能自动改名）；能力 v3、automation@2、本机载荷 5 和连线驱动执行保留；0205 调整为 20 项流程资料能力 |
| [0201](ADR-0201-UNIFIED-ASSISTANT-SETTINGS-AND-SKILL-EXCHANGE.md) | 助手设置合并、实际对象绑定、统一 Markdown 技能、标准文件交换及调色 | 部分被 0202 替代；原协议、对象绑定与标准交换保留，冗余任务字段及入口已移除 |
| [0200](ADR-0200-NATURAL-ROLE-AUTHORING-AND-AUTOMATION.md) | 中文角色配置、显式自动化能力、自定义角色工具准入及卡片双击 | 有效；个人技能载荷 3 兼容 1/2，新增 create/update@2 和 automation@1，书籍格式不变 |
| [0199](ADR-0199-EDITABLE-MANAGER-BUSINESS-RULES.md) | 经理业务规则统一到可编辑技能，额外系统消息仅保留工具协议 | 有效；补充 0195/0197，权限及执行校验保留，无持久格式变更 |
| [0198](ADR-0198-COMPACT-ASSISTANT-CARDS.md) | 紧凑助手卡、40% 状态与运行入口、统一 300×96 几何 | 有效；部分替代 0191/0192/0194/0196 的卡片展示，协议和文件格式不变 |
| [0197](ADR-0197-UNIFIED-EDITABLE-SKILLS-AND-CANVAS-FRAME.md) | 统一角色技能入口、完整规则编辑及跨插件公共高亮框 | 有效；个人技能载荷 2 兼容 1，书籍和记忆格式不变 |
| [0192](ADR-0192-ASSISTANT-CARD-RUN-LABELS-AND-LOD.md) | 卡片内运行、外部连线文字所有者、缩放分级与长文预算 | 有效，部分替代 0191，保留外层书籍和记忆格式，补充 0190、0191 |
| [0191](ADR-0191-ASSISTANT-CANVAS-INTERACTION-AND-UNIFIED-SKILLS.md) | 助手卡统一画布连线/删除、简化设置与统一技能入口 | 有效，部分替代 0190 的 UI 交互，保留执行与历史规则 |
| [0189](ADR-0189-CONNECTION-CREATION-LABELS-AND-GEMINI-CORRECTIONS.md) | 新连接保留原线、入向标注与 Gemini 有效纠错续轮 | 有效；补充 0138、0143、0147、0188，不改记忆和书籍格式 |
| [0188](ADR-0188-NODE-MENTIONS-AND-LOCAL-WORKSPACE-PHRASES.md) | 节点专用引用、编辑区别名、零模型连线与技能统一视觉 | 有效；补充 0162、0177、0185–0187，保留历史与书籍格式 |
| [0187](ADR-0187-GOAL-ACCEPTANCE-AND-BOUNDED-REPAIR.md) | 实际正文与关系验收、有界缺项修正及完整工具回执 | 有效；补充 0175、0177–0186，保留原文、索引和书籍格式 |
| [0186](ADR-0186-AGENT-RECOVERY-AND-SKILL-CONTINUITY.md) | Agent 恢复进度、结构化错误、技能持续遵循与流式终止 | 有效；补充 0175、0177–0185 |
| [0185](ADR-0185-STANDARD-SKILL-RESOURCES.md) | 标准 SKILL.md 与附属文本渐进读取 | 有效；补充 0178、0181，替代旧单文件格式限制 |
| [0184](ADR-0184-LONG-TASK-CONTEXT-AND-CURRENT-TURN.md) | 长任务工具对压缩、历史回读与当前轮要求 | 有效；补充 0177–0180 |
| [0183](ADR-0183-DOCUMENT-INDEPENDENT-CLOUD-BLOCK-STREAMS.md) | 云分块压缩流独立于文档 Blob，保留既有编码 | 有效；补充 0081、0129 |
| [0182](ADR-0182-CANVAS-POINTER-OWNERSHIP.md) | 指针归属、批量 SVG 命中与跨浏览器交互验证 | 有效；补充 0107、0109、0116 |
| [0181](ADR-0181-LOCAL-SKILL-PACKAGES.md) | 本地 SKILL.md 安装更新移除、修订固定和工作区存储 | 有效；补充 0178–0180 |
| [0180](ADR-0180-LIVE-EVALUATED-AUTONOMOUS-TOOLS.md) | 真实模型回归驱动的自主工具调度、正文锚点与命中范围 v2 | 部分被替代；0286退役旧评估脚本，工具调度与锚点规则保留 |
| [0179](ADR-0179-UNIFIED-AGENT-WORKFLOW-TOOLS.md) | 专用流程工具化、统一执行器和跨阶段运行记录 | 有效；补充 0162、0175–0178，替代旧 JSON-only 及独立流程执行限制 |
| [0178](ADR-0178-MAIN-AGENT-CONTEXT-SKILLS-AND-WORK-MODES.md) | 共享 Agent 上下文与工具循环、渐进技能、会话处理强度 | 有效；专用流程尚未工具化的阶段性限制由 0179 替代，其余预算、技能与配置继续有效 |
| [0177](ADR-0177-BOUNDED-AGENT-CONTINUATION.md) | 真实回执驱动的有界连续执行、共享预算与未完成状态 | 有效；补充 0175、0176，替代固定四次规划／八轮工具的提前退出策略 |
| [0165](ADR-0165-MEMBERSHIP-PREVIEW-CONFLICTS.md) | 群组成员预览的冲突范围 | 有效；仅成员加入/移出忽略正文修订，其他动作仍严格校验 |
| [0166](ADR-0166-SETTINGS-NAVIGATION-AND-LOCAL-CONTROLS.md) | 设置中心归属与本地控制 | 有效，补充 0159、0162、0163 |
| [0167](ADR-0167-LOCAL-SIMPLE-CONTROLS.md) | 简单界面控制的本地覆盖 | 有效，补充 0162、0166 |
| [0168](ADR-0168-SEMANTIC-FALLBACK-EXECUTION-BRIDGE.md) | 语义兜底与执行验证 | 有效，补充 0159、0162、0165、0167 |
| [0169](ADR-0169-COMPLETE-SEMANTIC-PLANS-AND-OBSERVATIONS.md) | 完整语义计划与受限观察 | 有效，补充 0159、0162、0167、0168 |
| [0170](ADR-0170-SEMANTIC-DECOMPOSITION-AND-TEXT-DEPENDENCIES.md) | 意图拆解与正文结果依赖 | 有效，补充 0162、0166、0167、0169 |
| [0171](ADR-0171-COMPOUND-REFERENCES-LAYOUT-AND-REVIEW.md) | 组合指令、指代与布局预览 | 有效，补充 0138、0147、0169、0170 |
| [0172](ADR-0172-LOCAL-GROUP-CONTROLS-AND-VISIBLE-TITLES.md) | 本地群组操作、真实名称与失败反馈 | 有效，补充 0165、0171 |
| [0173](ADR-0173-EVIDENCE-COVERAGE-AND-CONVERSATION-RECALL.md) | 以原文核对记忆、版本与覆盖范围 | 有效，原文计数见 0174 |
| [0174](ADR-0174-LITERAL-CONVERSATION-MENTION-COUNTS.md) | 按原始记录统计会话提及次数 | 有效，补充 0173 |
| [0175](ADR-0175-AI-CONVERSATION-CHECKPOINTS-AND-WORKFLOW-RECEIPTS.md) | 会话检查点、工具回执与接续 | 有效，补充 0148、0151、0155、0169、0173 |
| [0176](ADR-0176-TOKEN-BOUNDED-HISTORY-AND-CURRENT-TRANSCRIPT-READBACK.md) | 按预算保留历史与回查会话原文 | 有效，补充 0175 |
| [0164](ADR-0164-MODEL-CANCELLATION-LIFETIME.md) | 模型取消信号的完整生命周期 | 有效；补充 0050、0162、0163，不改公开协议或文件格式 |
| [0001](ADR-0001-MICROKERNEL.md) | Headless microkernel with governed plugin runtime | 有效 |
| [0002](ADR-0002-GROUPS-CLIPBOARD.md) | Flat groups and provider-planned internal clipboard | 有效；群组标题由 0022 补充 |
| [0003](ADR-0003-SEARCH-STATISTICS.md) | Revisioned literal search and explicit text measures | 有效；标题范围与导航由 0083 补充 |
| [0004](ADR-0004-EDITOR-FORMATTING-METRICS.md) | Three-pane editor, document typography and writing metrics | 部分被 0269 替代；排版工具栏改为 Markdown，历史、指标和旧格式兼容继续有效 |
| [0005](ADR-0005-PALETTE-THEMES.md) | Semantic themes and owner-planned appearance changes | 有效 |
| [0006](ADR-0006-FILES-RECOVERY.md) | Portable files, journal autosave and recovery boundaries | 有效；文件和检查点格式由 0030、0040、0060 补充 |
| [0007](ADR-0007-ACTIONS-SHORTCUTS-DIAGNOSTICS.md) | Action catalog, shortcut arbitration and sanitized diagnostics | 有效 |
| [0008](ADR-0008-AI-RETRIEVAL-PROPOSALS.md) | AI retrieval transparency and reviewable proposals | 有效 |
| [0009](ADR-0009-LARGE-CONTENT-PORTABLE-BUILD.md) | Independent text chunks, windowed editing and portable HTML | 有效 |
| [0010](ADR-0010-LONG-TASK-NOTICES.md) | Unified notices for long background tasks | 有效 |
| [0011](ADR-0011-INCREMENTAL-INVALIDATION-SPATIAL-INDEX.md) | Incremental invalidation, command availability and spatial indexes | 有效 |
| [0012](ADR-0012-AI-INLINE-COMMANDS-MULTI-PROVIDER.md) | AI inline commands, reference drops and multiple provider profiles | 有效 |
| [0013](ADR-0013-AI-CONVERSATION-MEMORY-INDEX.md) | Evidence-backed conversation memory nodes | 有效 |
| [0014](ADR-0014-AI-MEMORY-EXECUTION-PROTOCOL.md) | Versioned AI memory execution protocol | 有效 |
| [0015](ADR-0015-AI-MEMORY-GOVERNANCE.md) | Batched retrieval and user-governed memory center | 有效 |
| [0016](ADR-0016-HYBRID-RETRIEVAL-EVIDENCE-BLOCKS.md) | Hybrid retrieval and complete evidence blocks | 有效 |
| [0017](ADR-0017-ADAPTIVE-CONNECTION-RENDERING.md) | Adaptive dense-connection rendering | 有效 |
| [0018](ADR-0018-REMOTE-SEMANTIC-PROVIDER.md) | Independent remote semantic retrieval provider | 有效 |
| [0019](ADR-0019-INDEPENDENT-GROUP-MEMBER-SELECTION.md) | Independent group-container and member selection | 有效 |
| [0020](ADR-0020-STREAMING-AI-PROMPT-POLICY.md) | Streaming AI generation and prompt policy | 有效 |
| [0021](ADR-0021-CANVAS-NODE-DETAIL-LOD.md) | Canvas node level of detail | 有效 |
| [0022](ADR-0022-GROUP-SELECTION-SCOPES.md) | Titleless groups and spatial selection scopes | 有效 |
| [0023](ADR-0023-ONBOARDING-TEXT-NODES.md) | Fresh-canvas onboarding as ordinary explicit-only text nodes | 已被0268替代；不再内置或自动创建指南 |
| [0024](ADR-0024-MULTI-ASSISTANT-WINDOWS.md) | Independent AI assistant windows and session-scoped tasks | 有效 |
| [0025](ADR-0025-RIGHT-SURFACE-ARBITRATION.md) | Core arbitration for editor and right-side panels | 有效 |
| [0026](ADR-0026-SMART-GUIDES-GRID-LAYOUT.md) | Smart guides, snapping and selected-node grid layout | 有效 |
| [0027](ADR-0027-OVERFLOW-SHORTCUT-PRESENTATION.md) | Overflow strips and live shortcut presentation | 有效 |
| [0028](ADR-0028-SEARCH-NAVIGATION-QUEUE.md) | Search navigation command queue discipline | **部分被 0083 替代**；队列纪律保留，活动编辑区单一范围失效 |
| [0029](ADR-0029-MANAGED-BACKGROUND-WORKERS.md) | Background computation is owned by the kernel | 有效 |
| [0030](ADR-0030-DEDUPLICATED-LOCAL-CHECKPOINT-CHUNKS.md) | Local checkpoints deduplicate immutable text chunks | 有效 |
| [0031](ADR-0031-INCREMENTAL-SEMANTIC-BLOCK-FINGERPRINTS.md) | Remote semantic cache reuses unchanged sampled blocks | 有效 |
| [0032](ADR-0032-PLUGIN-DEPENDENCY-ORDER.md) | Plugin auto-start is dependency ordered | 有效 |
| [0033](ADR-0033-PORTABLE-STARTUP-AND-REACT-SCHEDULING-GATE.md) | Unified portable bundle and measured split boundary | 有效 |
| [0034](ADR-0034-READ-ONLY-AI-MEMORY-TOOL.md) | 只读本地记忆工具 | 有效；重复编号已整理，文本辅助为 0061 |
| [0035](ADR-0035-COMPOUND-COMMANDS-AND-ASYNC-OBSERVERS.md) | Compound commands and isolated committed observers | 有效 |
| [0036](ADR-0036-AI-MINIMIZATION-MEMORY-FILES-REASONING.md) | AI 最小化、严格记忆范围、本地双 TXT 与思考分离 | 有效 |
| [0037](ADR-0037-PROJECT-DROP-ANNOTATION-ANCHORS-AI-WEB.md) | 项目拖入、注释屏幕锚点与 AI 原生联网 | 有效 |
| [0038](ADR-0038-SAFE-OPEN-PERSONAL-TEXT-ASSETS.md) | 打开书籍裁决与大型个人文本资源 | 有效 |
| [0039](ADR-0039-AI-PERSONAL-CONNECTION-BACKUP.md) | AI 个人连接备份边界 | 有效 |
| [0040](ADR-0040-COMPACTED-HISTORY-AND-REFERENCE-CHECKPOINTS.md) | Compacted editing history and reference-based checkpoints | 有效 |
| [0041](ADR-0041-COMPRESSED-INVERTED-SEARCH-INDEX.md) | Bounded compressed inverted candidate index | 有效 |
| [0042](ADR-0042-PARAGRAPH-SEMANTIC-BLOCKS.md) | Stable paragraph-aware semantic blocks | 有效 |
| [0043](ADR-0043-MODEL-AWARE-AI-CONTEXT-BUDGET.md) | Model-aware AI evidence budgets | 有效 |
| [0044](ADR-0044-AI-MEMORY-ACCURACY-EVALUATION.md) | Declarative AI memory accuracy release evaluation | 有效 |
| [0045](ADR-0045-REAL-BROWSER-EXTREME-PERFORMANCE-GATE.md) | Real-browser large-canvas performance gate | 有效 |
| [0046](ADR-0046-UNIFIED-UI-ACTION-FAILURES.md) | Kernel-reported user command failures | 有效 |
| [0047](ADR-0047-EXPORT-AI-EDITOR-FILE-HANDLE-COMPATIBILITY.md) | 整画布导出绑定、AI 输出纪律与跨浏览器编辑同步 | 有效 |
| [0048](ADR-0048-CARET-ANCHORED-ASSISTANCE-AND-ESCAPE-ORDER.md) | 光标定位的文本辅助与分层 Escape 退出 | 有效 |
| [0049](ADR-0049-UNICODE-VISIBLE-CHARACTER-COUNT.md) | 统一 Unicode 可见字符统计 | 有效；0059 恢复主显示，0062 统一实现 |
| [0050](ADR-0050-TEXT-ASSIST-STATUS-AND-AI-COMPLETENESS.md) | 纠错资源状态与 AI 回答完整性控制 | 有效 |
| [0051](ADR-0051-EDITOR-WRITING-COUNT.md) | 编辑器写作字数与字符数分离 | **部分被 0059 替代**；写作单位仅作兼容字段 |
| [0052](ADR-0052-EXPLICIT-AI-CONTEXT-MODE.md) | Explicit-source-only AI context | 有效 |
| [0053](ADR-0053-CONFIRMED-AI-MEMORY-CANDIDATES.md) | Source-bound AI memory candidates | 有效 |
| [0054](ADR-0054-INTENT-ROUTED-AI-RETRIEVAL.md) | Intent-routed AI retrieval | 有效 |
| [0055](ADR-0055-CLAIM-AWARE-MEMORY-RETRIEVAL.md) | Confirmed claims as retrieval anchors | 有效 |
| [0056](ADR-0056-LOCAL-SEMANTIC-RETRIEVAL.md) | 本地 BGE 语义检索作为受控并列提供器 | 有效 |
| [0057](ADR-0057-BOUNDED-CLAIM-RELATION-RETRIEVAL.md) | 受限、可解释的确认事实关系检索 | 有效 |
| [0058](ADR-0058-STABLE-AI-PROMPT-PREFIX.md) | 稳定 AI 协议前缀与动态请求分离 | 有效 |
| [0059](ADR-0059-DAILY-EDITOR-CONSISTENCY.md) | 日常编辑一致性与会话恢复提示 | 有效；替代 0051 的编辑器主显示口径 |
| [0060](ADR-0060-PRODUCTION-BOUNDARIES-AND-PLUGIN-DATA-MIGRATIONS.md) | 生产输入边界、插件数据迁移与热停机 | 有效 |
| [0061](ADR-0061-TEXT-ASSISTANCE.md) | 可热插拔的文本纠错、节点引用与补全 | 有效；原重复编号 0034，仅重编号 |
| [0062](ADR-0062-TYPED-COMMANDS-AND-UNICODE-METRICS.md) | 统一命令类型表与 Unicode 统计实现 | **部分被 0074 替代**；统计语义保留，共享实现从 core 移至 services |
| [0063](ADR-0063-EDITOR-ANNOTATION-BOUNDARIES-AND-TRANSFER.md) | 编辑器注释边界、剪贴板传递与视图稳定性 | 有效 |
| [0064](ADR-0064-TITLE-BAR-CONNECTION-ENDPOINTS.md) | 标题栏连接端点与左侧绕线路径 | 有效；水平端点切线与文字由 0065 补充 |
| [0065](ADR-0065-CONNECTION-LABELS-AND-HORIZONTAL-TANGENTS.md) | 连线文字、水平端点切线与自适应箭头 | 有效；补充 0017、0064 |
| [0066](ADR-0066-TEXT-BOX-PRESENTATION-AND-SIZE-MEMORY.md) | 文本框形态与双尺寸记忆 | 有效；补充 0021、0060 |
| [0067](ADR-0067-CLOUDFLARE-BYOC-CROSS-DEVICE-SYNC.md) | 用户自有 Cloudflare 数据平面与跨设备单人同步 | 有效；R2 必选部分由 0068 替代 |
| [0068](ADR-0068-D1-FIRST-CLOUD-OBJECT-STORAGE.md) | D1 优先的云对象存储与 R2 升级路径 | 有效；部分替代 0067。长期日志与多版本检查点策略由 0124 替代 |
| [0069](ADR-0069-EXPLICIT-DATA-WORKER-UPGRADES.md) | 用户自有数据 Worker 的显式版本检测与原地升级 | 有效；补充 0067、0068 |
| [0070](ADR-0070-BOOK-LIBRARY-ENTRY-AND-PROJECT-SWITCHING.md) | 托管版书库首页与显式书籍切换 | **部分被 0076 替代**；书库与切换语义保留，便携版排除决定失效 |
| [0071](ADR-0071-CLOUD-FIRST-SAVE-AND-PERSONAL-AI-BOUNDARY.md) | 云端优先保存、另存本地副本与个人 AI 数据边界 | 有效；补充 0006、0039、0056、0067、0068、0070 |
| [0072](ADR-0072-COMMAND-PALETTE-PRIMARY-FILE-ACTIONS.md) | 命令面板承载首页、保存、另存与打开的主要入口 | 有效；补充 0038、0046、0070、0071 |
| [0073](ADR-0073-FIRST-SAVE-CREATES-CLOUD-BOOK.md) | 首次保存创建云端书籍 | **部分被 0077 替代**；手动保存兜底保留，新建书籍的自动检查点成为首选触发器 |
| [0074](ADR-0074-PLUGIN-BOUNDARIES-AND-CANVAS-COMPOSITION.md) | 插件边界、画布组合与运行时资源归属 | 有效；补充 0001、0025、0029、0032、0045、0060，部分替代 0062 的目录决定 |
| [0075](ADR-0075-CONFIRMED-CLOUD-BOOK-DELETION.md) | 首页与同步面板共用的云端书籍删除确认 | 有效；补充 0067、0070、0073 |
| [0076](ADR-0076-PORTABLE-LIBRARY-AND-CONDITIONAL-CLOUD-CONTROL.md) | 便携版书库入口与按来源启用的云控制面 | **部分被 0077 替代**；便携版边界保留，删除按钮的文字呈现要求失效 |
| [0077](ADR-0077-ICON-FIRST-CLOUD-STATUS-AND-AUTOSAVE-TARGETS.md) | 图标优先的云状态与按来源选择自动保存目标 | **部分被 0081 替代**；目标来源与图标语义保留，即时云端绑定/上传触发失效 |
| [0078](ADR-0078-SELECTION-SCOPED-APPEARANCE.md) | 选中对象与连接线部件的局部调色 | 有效；补充 0005、0017、0019、0060、0065 |
| [0079](ADR-0079-MIXED-APPEARANCE-CATALOG-AND-RESET.md) | 混合模块调色、全画布颜色记录与恢复初始颜色 | 有效；补充 0005、0078，替代 0078 的单一外观类型限制 |
| [0080](ADR-0080-GOVERNED-INPUT-COMPOSITION-AND-PUBLIC-STATE-PROTOCOLS.md) | 受治理文件输入、唯一插件组合清单与公共状态协议 | 有效；补充 0001、0035、0038、0060、0074 |
| [0081](ADR-0081-UNIFIED-AUTOSAVE-TARGET-SCHEDULING.md) | 统一自动保存目标调度、本机恢复与云端上传节拍 | 有效；补充 0006、0071，部分替代 0077 |
| [0082](ADR-0082-COMPACT-BUILTIN-TEXT-ASSIST-OVERLAYS.md) | 书籍仅保存内置纠错规则版本引用与自定义覆盖 | 有效；补充 0006、0038、0061 |
| [0083](ADR-0083-TITLE-SEARCH-AND-SELECTION-SCOPED-NAVIGATION.md) | 标题检索、画布选择联动与选中范围导航 | 有效；补充 0003，部分替代 0028 |
| [0084](ADR-0084-SESSION-ONLY-WORKSPACE-RESTORE-BOUNDARY.md) | 仅会话工作区恢复边界与只读云书籍接管入口 | 有效；补充 0006、0025、0060、0080 |
| [0085](ADR-0085-HOMEPAGE-CLOUD-CAPACITY-AND-ACCESS.md) | 首页云容量与当前书籍权限状态 | 有效；补充 0068、0069、0070 |
| [0086](ADR-0086-OVERVIEW-CONNECTION-LOD-AND-INDEXED-LASSO.md) | 低缩放连线 LOD、框选仲裁与增量选择索引 | 有效；补充 0011、0017、0021、0022、0045、0065、0074 |
| [0087](ADR-0087-STARTUP-RECOVERY-AND-INTERACTION-SESSIONS.md) | 启动恢复通道与交互会话令牌 | 有效；补充 0006、0035、0045、0046、0081、0086 |
| [0088](ADR-0088-EDITOR-FORMAT-PROJECTION-AND-HOVER.md) | 编辑器格式投影一致性与画布悬停反馈 | 部分被 0269 替代；Markdown 源文不叠加旧排版，锚点、兼容协议和画布悬停继续有效 |
| [0089](ADR-0089-CONNECTION-JUNCTIONS-AND-TITLE-DASHES.md) | 连接中转点、共享分支、智能吸附与标题虚线 | 有效；补充 0002、0017、0026、0060、0064、0065、0086、0087 |
| [0090](ADR-0090-MINIMAP-NAVIGATION.md) | 独立小地图插件、色块概览与保持缩放的视图导航 | 有效；补充 0007、0011、0084、0087 |
| [0091](ADR-0091-CONNECTION-STROKES-AND-GROUP-ENDPOINTS.md) | 独立箭头、平顺中转点、群组端点与焦点提示 | 有效；补充 0002、0064、0086、0089、0090，部分替代 0017 |
| [0092](ADR-0092-SEARCH-EMPTY-SELECTION-NAVIGATION.md) | 查找的未命中选区自动退回全画布导航 | 有效；补充、部分替代 0083 |
| [0093](ADR-0093-TITLE-CONNECTION-SIDES.md) | 标题连线的左右端口与自动相向几何 | 有效；部分替代 0064、0091 |
| [0094](ADR-0094-UNBOUNDED-NODE-WIDTH.md) | 节点与文本框取消宽度上限 | 有效；替代旧宽度上限 |
| [0095](ADR-0095-BATCH-GROUP-DROP.md) | Ctrl 拖拽批量加入和移出群组 | 有效；扩展原单节点成员操作 |
| [0096](ADR-0096-MINIMAP-ENTITY-SHAPES.md) | 小地图群组轮廓与文本框边框横杆 | 有效；部分替代 0090 |
| [0097](ADR-0097-CONNECTION-PRESENTATION-AND-TERMINAL-TANGENTS.md) | 形态转换的连接投影与水平箭头接入 | 有效；补充 0093，部分替代 0091 |
| [0098](ADR-0098-JUNCTION-BATCH-MOVEMENT-AND-FOLLOW.md) | 中转点批量移动与相连对象平均位移跟随 | 部分被 0109 替代，保留批量移动，取消跟随 |
| [0099](ADR-0099-GROUP-CONNECTION-PREVIEW.md) | 群组透明端口与成员变更锚点预览 | 有效；补充 0091、0095、0097 |
| [0100](ADR-0100-TITLE-SAME-SIDES-AND-MINIMAP-GROUP-FILLS.md) | 仅标题互连同侧端口与小地图群组底色 | 有效；部分替代 0093、0096 |
| [0101](ADR-0101-CONNECTION-RECONNECT-AND-LABEL-INTERACTIONS.md) | 箭头重接、标签缩放会话与统一描边和实体已用色 | 有效；补充 0089、0091、0097、0099 |
| [0102](ADR-0102-JUNCTION-HORIZONTAL-PORTS-AND-TITLE-SIDE-CORRECTION.md) | 中转点左入右出与标题互连选边方向修正 | 部分由 0105 取代固定端口；标题自动选边仍有效 |
| [0103](ADR-0103-TEXT-BOX-TARGET-REGIONS.md) | 文本框互连按目标上/下区判定线型，保持中点锚点 | 有效；由 0105 扩展群组/中转点来源 |
| [0104](ADR-0104-JUNCTION-LINE-TYPES-AND-GROUP-COPY.md) | 中转组件线型隔离与群组复制排除中转图 | 有效；部分替代 0091 群组复制规则 |
| [0105](ADR-0105-ADAPTIVE-JUNCTION-AND-TITLE-ORIGIN.md) | 中转点相向端口、标题起始侧与群组/点到文本框区域 | 有效；替代 0102 固定端口，扩展 0103 |
| [0106](ADR-0106-SEMANTIC-TITLE-PAIR-SIDES.md) | 标题对齐区、中转点相向端口与正文输入箭头 | 有效；部分替代 0100、0102、0105 |
| [0107](ADR-0107-GROUP-PORTS-AND-JUNCTION-DRAG-HANDOFF.md) | 群组固定屏幕命中区与中转点连续拖动交接 | 有效；补充 0087、0098、0099 |
| [0108](ADR-0108-TITLE-ORIGIN-REFERENCE-AND-AUTO-SIDES.md) | 标题创建参照与对齐区外按当前左右自动选边 | 有效；修正 0105、0106 区外翻边 |
| [0109](ADR-0109-FIXED-JUNCTIONS-AND-FLEXIBLE-ATTACHMENT.md) | 固定中转点、独立线型、内容复制边界与自适应接入 | 有效；取代 0098 跟随，补充 0104、0105、0107 |
| [0110](ADR-0110-MIXED-SELECTION-MOVEMENT.md) | 中转点、节点、文本框和群组混合选区原子移动 | 有效；补充 0109 固定点规则 |
| [0111](ADR-0111-JUNCTION-HANDLE-ROTATION.md) | 双击按 15° 循环旋转中转点手柄 | 已由 0120 取消 |
| [0112](ADR-0112-junction-common-flow-smoothing.md) | 中转点共用流向与切线 | 历史，几何实现由 0116 替代 |
| [0113](ADR-0113-fair-junction-curves-and-directional-drafts.md) | 中转曲线与左右拖线预览 | 历史，几何实现由 0116 替代 |
| [0114](ADR-0114-centre-relative-junction-draft.md) | 自由拖线方向判定 | 历史，几何实现由 0116 替代 |
| [0115](ADR-0115-post-deletion-junction-handle-feasibility.md) | 删除重连后的手柄方向 | 历史，几何实现由 0116 替代 |
| [0116](ADR-0116-physical-junction-network-splines.md) | 物理中转网络与连续样条 | 有效，替代 0112–0115 的几何算法，交互见 0119、0120 |
| [0117](ADR-0117-JUNCTION-CURVE-STEERING.md) | 拖动曲线调整方向；箭头尺寸与连接距离解耦 | 部分被 0118 替代；固定尺寸规则继续有效。曲线拖动调向最终由 0119 移除 |
| [0118](ADR-0118-SINGLE-CURVE-BENDS.md) | 单条曲线独立调整；共享切线不变，关联线完全不动 | 已由 0119 取代 |
| [0119](ADR-0119-REMOVE-CURVE-DRAG-STEERING.md) | 移除拖动曲线调向，保留自动平滑路由 | 有效；取代 0118，数据 13 兼容旧偏移数据 |
| [0120](ADR-0120-LAYOUT-SWITCHES-AND-EDGE-PAN.md) | 智能参考线/吸附开关、边缘自动平移、删除双击旋转 | 有效；补充 0119，取消 0111 手动旋转，连线数据 14 |
| [0121](ADR-0121-JUNCTION-COLOR-TITLE-SHORTCUT-AND-FOCUS.md) | 中转点全局颜色、配套主题、Shift+L 与全画布聚焦 | 有效；补充 0120，兼容连线数据 14 |
| [0122](ADR-0122-OVERVIEW-OVERLAP-AND-JUNCTION-CONTROLS.md) | 40% 选择关联概览、重叠循环选择、中转点命中区分离 | 有效；交互投影，文档/消息格式不变 |
| [0123](ADR-0123-EDITOR-PARAGRAPH-FORMATTING.md) | 独立段落排版与光标回显 | 部分被 0269、0270 替代，保留旧记录与协议 |
| [0124](ADR-0124-CLOUD-CURRENT-BOOK-AND-MAINTENANCE.md) | 云端当前书籍增量保存与维护 | 有效，替代 0067、0068 的长期日志与多版本策略，分块见 0129 |
| [0125](ADR-0125-LOCAL-RECOVERY-MANAGEMENT.md) | 本机恢复副本单条/批量清理、分页目录与可选数量限制 | 有效；补充 0124，文件格式与 IndexedDB v5 兼容 |
| [0126](ADR-0126-TRANSACTION-AUTHORITY-AND-CLEANUP.md) | 补丁来源授权、事务回退、特殊键兼容与重复实现清理 | 部分由 0275 替代开发技能唯一维护源表述；事务、权限、生命周期与数据决定仍有效 |
| [0127](ADR-0127-ACCOUNT-PERSISTENCE-PREFERENCES.md) | 自动保存间隔与恢复副本保留数量的个人账户同步 | 有效；数据 Worker 6、D1 迁移 4，文件与 IndexedDB 结构兼容 |
| [0128](ADR-0128-CLOUD-REAUTHORIZATION.md) | 授权失效时重新连接、导航前保存本机书籍与队列 | 有效；状态字段兼容扩展，书籍格式不变 |
| [0129](ADR-0129-PACKED-CLOUD-RECORDS.md) | 小记录共享分块、稳定分组增量保存与安全原地迁移 | 有效；云书籍格式 3、数据 Worker 7，兼容读取 2；.echo8 不变 |
| [0130](ADR-0130-COMMAND-PALETTE-CURATION.md) | 命令面板分组精简与本地书籍云端另存入口 | 有效；新增 requestSaveAs@1 兼容指令，文件与数据库不变 |
| [0131](ADR-0131-CONTEXTUAL-TOOLBAR-MENUS.md) | 选择相关图标、统一悬停菜单与批量群组操作 | 有效；新增版本化操作指令，替代旧工具栏交互，文件格式不变 |
| [0132](ADR-0132-FIXED-VERTICAL-TOOLBAR-ACTIONS.md) | 固定竖排连接菜单、批量中转点、群组直点与排列轮转 | 有效；替代 0131 对应交互约定，新增批量版本化指令，文件格式不变 |
| [0133](ADR-0133-UNIFIED-SETTINGS-CENTER.md) | 统一设置导航、页面视觉与命令偏好管理 | 有效；新增运行时 UI 元数据 v1，旧入口及持久格式兼容 |
| [0134](ADR-0134-SETTINGS-ENTRY-AND-RULE-IMPORT-CANCEL.md) | 设置入口、排序、规则 Esc 取消与本机恢复面板精简 | 有效；替代 0133 工具栏入口，新增取消指令 v1，持久格式不变 |
| [0135](ADR-0135-AI-VISUAL-SYSTEM.md) | AI 四视图统一视觉及账户容量/权限同行 | 有效；表现层调整，消息与持久格式不变 |
| [0136](ADR-0136-AI-TEXT-BOOK-INPUT.md) | AI 直接编写 TXT、改后缀即可打开的文本书籍输入 | 有效；新增 echo-8-ai-book v1 输入，保存迁移为原生 v2；原生 CRC 和数据库格式不变 |
| [0137](ADR-0137-E8-EXTENSION-AND-CONNECTION-HOVER.md) | 书籍改用 .e8，悬停高亮关联连线 | 有效；2026-11-24 移除关联列表提示框，保留高亮与显隐，书籍格式不变 |
| [0138](ADR-0138-AI-CANVAS-CONTROL.md) | AI 画布控制、范围快照与原子计划审查 | 有效；新增控制 v1 公共协议及临时工作区，书籍格式不变 |
| [0139](ADR-0139-BACKGROUND-QUEUE-AND-AI-FAILURE-RECOVERY.md) | 后台同步排队、Gemini 模型地址与画布计划失败恢复 | 有效；扩展非等待跟进至后台回调，补充 0138 的计划校验与重试，书籍格式不变 |
| [0140](ADR-0140-AI-ROUND-USAGE-AND-REQUEST-INSPECTION.md) | 全模型每轮 Token 实际/估算用量与临时请求查看 | 有效；请求查看 v1，回复增加可选元数据，书籍容器不变 |
| [0141](ADR-0141-DIRECT-CANVAS-GENERATION-AND-REVIEW-SCROLL.md) | 新增对象默认直接生成、固定应用栏与请求查看图标 | 有效；补充 0138 的默认执行方式，书籍格式不变 |
| [0142](ADR-0142-AI-TASK-USAGE-AND-DEMAND-CONTEXT.md) | 任务累计用量、按需上下文、本地操作和范围编辑 v2 | 有效；补充 0138–0141，新旧能力并存，书籍容器不变 |
| [0143](ADR-0143-NATURAL-CANVAS-OPERATIONS.md) | 自然语言定位、连续操作和本地筛选 | 有效；补充 0138、0141、0142，书籍容器不变 |
| [0144](ADR-0144-NATURAL-RULES-AND-RETRIEVAL-POLICY.md) | 自然语言规则扩展、正文约束接续和独立检索设置 | 有效，新增本地与远程分流能力及语义策略 v2，兼容 v1 |
| [0145](ADR-0145-REALTIME-OPERATION-LOG.md) | 实时操作日志 | 有效，新增会话内诊断查询与状态信号，不改变书籍格式 |
| [0146](ADR-0146-CANVAS-TARGET-BINDING-AND-DETAILED-LOG.md) | 画布正文目标绑定与详细操作日志 | 有效，新增正文目标绑定与恢复 v1、详细日志 v2，兼容日志 v1，书籍格式不变 |
| [0147](ADR-0147-CANVAS-SEMANTIC-TOOLS-AND-VERIFICATION.md) | 自然语言画布工具与执行核对 | 有效，新增画布工具 v1、就绪索引策略 v3 与提供者 v2、选区核对 v1；兼容旧协议，书籍与数据库格式不变 |
| [0148](ADR-0148-CANVAS-TOOL-WIRE-AND-LOCAL-RESOLUTION.md) | 画布工具的模型请求与本地定位 | 有效，补充 0147，兼容原工具与文件协议 |
| [0149](ADR-0149-CANVAS-RECENT-STATE-AND-RELATIVE-PLACEMENT.md) | 画布近期状态与相对摆放 | 有效，补充 0147、0148，沿用原画布计划和书籍格式 |
| [0150](ADR-0150-CANVAS-CONTENT-REQUEST-PACKING.md) | 按画布任务组装模型请求 | 有效，补充 0148、0149，沿用模型调用、应用计划和书籍格式 |
| [0151](ADR-0151-AI-TURN-ROUTING-AND-CANVAS-WORKFLOWS.md) | AI 意图分流、历史回查与画布工作流 | 有效，补充 0142、0147、0149、0150，新增相关范围 v3 与按项应用 v1，书籍格式沿用原版 |
| [0152](ADR-0152-SEMANTIC-CANVAS-INTENT-ENTRY.md) | 语义画布入口与短句上下文去重 | 部分被替代，云端语义入口由 0153 取代 |
| [0153](ADR-0153-LOCAL-CANVAS-INSTRUCTION-UNDERSTANDING.md) | 本地理解画布指令 | 部分被替代，云端操作兜底由 0157 禁止；设备内理解继续有效 |
| [0154](ADR-0154-ASSISTANT-CONVERSATION-AND-NATIVE-CANVAS-ACTIONS.md) | 对话草稿回查与本地画布指令 | 有效，补充 0142、0151 和 0153 |
| [0155](ADR-0155-ASSISTANT-TURN-CONSTRAINTS-AND-RECEIPTS.md) | 助手指令限制、回执与按需对话 | 有效，补充 0142、0151、0153 和 0154 |
| [0156](ADR-0156-LOCAL-NUMBERED-CONNECTIONS-AND-JUNCTIONS.md) | 编号连线与共用中转点的本地操作 | 有效，补充 0153、0154 和 0155，新增连接线所有者命令 v1 |
| [0157](ADR-0157-LOCAL-ONLY-CANVAS-CONTROL.md) | 画布控制只在本地执行，云端仅生成已绑定范围的正文 | 部分被 0162 替代，允许当前模型兜底解析；所有者执行及正文范围规则保留 |
| [0158](ADR-0158-ASSISTANT-COMPOUND-TURNS-AND-ACCOUNT-PREFERENCES.md) | 助手组合任务、账户用语与偏好 | 有效，补充 0127、0133、0155、0157 |
| [0159](ADR-0159-LOCAL-WORKSPACE-ACTION-PLANS.md) | 本地工作区动作目录与固定计划 | 有效，补充 0157、0158 |
| [0160](ADR-0160-ASSISTANT-INSTRUCTIONS-AND-PREFERENCES.md) | 指令与偏好、账户配置 v2 与独立新建分批 | 有效，补充 0157、0158、0159 |
| [0161](ADR-0161-ASSISTANT-COMPLETE-THEME-PRESETS.md) | 自然语言切换明调、暗调、护眼完整主题 | 有效，补充 0079、0157、0160 |
| [0162](ADR-0162-REVIEWED-SEMANTIC-WORKSPACE-CONTROLS.md) | 模型辅助解析、可核对计划与大批量新建 | 有效，部分替代 0157，补充 0159–0161，保留旧协议和书籍格式 |
| [0163](ADR-0163-LEARNING-RECORDS-AND-COMPACT-ASSISTANT.md) | 统一学习记录、紧凑输入区、群组编号与动作扩展 | 有效，补充 0160、0162，保留账户与书籍格式 |
| [0190](ADR-0190-ASSISTANT-COLLABORATION-AND-TEXT-OUTPUTS.md) | 助手协作卡片、文字成果绑定、并发与经理工具 | 有效，补充 0178、0181，保留外层书籍与记忆格式 |
| [0193](ADR-0193-COLLABORATION-CONTINUITY-CHECKS.md) | 发布前内容检查、上下文完整修订与版本兼容 | 有效，补充 0190、0192；AI 数据版本 2，外层书籍与记忆格式不变 |
| [0194](ADR-0194-SHARED-CANVAS-INTERACTION-AND-REUSABLE-ROLES.md) | 共用连线、拖动、吸附和外框；一个角色逐项产出多份成果 | 有效，部分替代 0191、0192，补充 0193；AI 数据版本 3，保留旧书迁移 |
| [0196](ADR-0196-COLLABORATION-THROUGH-CANVAS-COMMANDS.md) | 协作调用画布指令、普通连线中转点、实线流程与虚线插入 | 有效，替代 0192/0194 的依赖虚线和投影路径 |
| [0195](ADR-0195-MANAGER-CHAT-AND-TASK-COMMAND-INGRESS.md) | 经理对话配置与协调、后台指令隔离及完整来源分批审校 | 有效，补充 0190、0193、0194；保留书籍、记忆及 AI 数据版本 |
| [0207](ADR-0207-COLLABORATION-EXECUTION-RELIABILITY.md) | 流程预算、持久候选、来源失效与分段运行追踪 | 有效，补充 0193/0195/0196/0205/0206；AI 数据 7，任务工作单元指令 v2 |
| [0208](ADR-0208-UNIFIED-SKILL-BUNDLES-AND-EXECUTION-STATUS.md) | 统一多文件技能、本机画布授权与共享执行状态 | 部分被替代；0251替代固定文件模板，0252整合设置开关，其余本机授权与执行边界继续有效；设置栏目由0209调整 |
| [0209](ADR-0209-ASSISTANT-SETTINGS-MEMORY-AND-LOCAL-MODE.md) | 记忆库整合、顶部设置入口、本地指令与单主输入准入 | 部分被替代；开关交互见0252，上游限制见0211；其余栏目、标题及本地指令继续有效 |
| [0210](ADR-0210-ASSISTANT-LINK-RULES-V2.md) | 助手任务实线、资料读取与成果展示虚线，按对象自动归一 | 有效，替代 0196/0205/0209 的旧连线分类与群组隐式任务依赖；连接数据 16、AI 数据 9、剪贴板 9 |
| [0211](ADR-0211-MULTI-UPSTREAM-COLLABORATION-FAN-IN.md) | 自动编排、原生连线与执行调度统一支持多上游汇合 | 有效，替代 0209/0210 的单上游限制；沿用现有版本化多上游协议，无新增数据迁移 |
| [0212](ADR-0212-GROUP-OUTPUT-MEMBER-DESTINATIONS.md) | 群组输出展开现有成员，与独立节点分别写入且不更改成员 | 有效，替代 0205/0210 的成果自动入组；AI 数据 10、任务输出目标快照 v1 |
| [0213](ADR-0213-BOUNDED-ASSISTANT-LOOPS.md) | 有限轮次的助手循环、结构化验收、反馈与主动操作授权文案 | 有效，补充 0207/0210/0211/0212；AI 数据 11，循环定义与执行状态 v1 |
| [0214](ADR-0214-SKILL-DRIVEN-LOOP-DECISIONS.md) | 循环判断统一来自验收助手所选技能，移除手填条件 | 有效，替代 0213 的手填条件；AI 数据 12、循环定义 v2，原条件归档保留 |
| [0219](ADR-0219-COOPERATIVE-LOOPS-AND-SIGNED-RETURN-LANES.md) | 多回线共同验收、交叉组与居中双向回线 | 有效；AI 数据 17、连接数据 19、剪贴板 12 |
| [0220](ADR-0220-LOOP-CONNECTION-LISTS-AND-NO-NEW-JUNCTIONS.md) | 循环收发连接列表与禁止新增循环中转点 | 有效，替代 0215/0219 的新增中转点规则；格式不变 |
| [0236](ADR-0236-PROFESSIONAL-SKILL-LIBRARY.md) | 独立专业文字技能库、目录 v2 与搜索 | 有效；兼容目录 v1，存储和画布格式不变 |
| [0237](ADR-0237-SOURCE-MEASUREMENTS-AND-SKILL-QUALITY.md) | 来源范围测量、技能质量与内置修订 | 有效；业务仍由技能决定，持久格式不变 |
| [0238](ADR-0238-DECLARATIVE-SKILL-SCRIPTS.md) | 声明式技能脚本、专业手册与可追溯状态候选 | 有效；不执行任意代码，不改变画布存储格式 |
| [0239](ADR-0239-CHECKED-TEXT-PROJECTION-AND-QUALITY-EVALUATION.md) | 原样交付已检查文字、导出快照隔离与固定质量对照 | 有效；兼容脚本v1，存储格式不变 |
| [0240](ADR-0240-BUDGETED-OPTIONAL-SKILL-RESOURCES.md) | 按剩余预算补读技能资料，预留同批后续回执 | 有效；v1回执增加可选续读字段，持久格式不变 |
| [0241](ADR-0241-TRUNCATED-TOOL-BATCHES.md) | 截断工具响应整批不执行，禁止半批发布 | 有效；兼容普通回答续写，持久格式不变 |
| [0242](ADR-0242-STRUCTURED-ASSISTANT-RESULT-SUBMISSION.md) | 循环及多成果卡按原生工具提交完整结构 | 有效；工具参数v1，画布和持久格式不变 |
| [0243](ADR-0243-SUBMITTED-TEXT-ARRAYS.md) | 两份未保存文字的版本对照与明确来源标记 | 有效；可选参数扩展，持久格式不变 |
| [0244](ADR-0244-FAILED-TASK-INPUT-INVALIDATION.md) | 失败卡保留输入的人工修订与保存恢复 | 有效；重用受影响重跑，协议和持久格式不变 |
| [0245](ADR-0245-ATOMIC-SKILL-PARAMETER-BATCHES.md) | 长参数分片准备、一次原子计算与保存 | 部分被 0247 替代，保留 v3 临时批次，显式声明的 v4 纯计算可恢复 |
| [0246](ADR-0246-THREE-ASSISTANT-CONNECTION-CONTRACT.md) | 三类助手连线的统一强制校验与技能判定栅栏 | 有效；只读语义及诊断v1，持久格式不变 |
| [0247](ADR-0247-ASSISTANT-EXECUTION-FOUNDATION.md) | 模型配置冻结、统一预算时限、类型化故障与纯计算片段恢复 | 有效；AI 数据24、可选限额v1、脚本v4及检查点v1 |
| [0248](ADR-0248-LIVE-FOUNDATION-LIMITS-AND-RECOVERY.md) | 真实模型预算、超时、分片恢复与循环返工验证 | 有效；统一通用时限上限，既有持久协议不变 |
| [0249](ADR-0249-EVIDENCE-IMPACT-AND-WORKFLOW-DIAGNOSTICS.md) | 技能资料与证据验收、改稿影响及版本对照、整图诊断与无进展暂停 | 部分被 0250 替代，资料历史随书保存。AI 数据 25 无损暂停旧运行，外层书籍不变 |
| [0250](ADR-0250-PERSISTENT-SOURCE-VERSIONS-AND-EXTENDED-ACCEPTANCE.md) | 历史资料随书籍保存与持续验收 | 有效；AI 数据 26，补充 0249 资料历史保存边界；浏览器范围由 0282 统一 |
| [0251](ADR-0251-STANDARD-SKILL-FILE-TREE.md) | 标准 Skill 文件树与单文件新建、无损旧布局兼容 | 有效；部分替代0208固定编辑模板，个人技能载荷9，画布不变 |
| [0252](ADR-0252-UNIFIED-ASSISTANT-AUTOMATION-SWITCH.md) | 助手自动操作与成果交接统一开关 | 有效；部分替代0208、0209分离开关，保留本机授权与书籍边界。0259 的自动流程交接独立于工具授权 |
| [0253](ADR-0253-VERIFIED-TEXT-DELIVERY-AND-COMPUTATION-IDENTITY.md) | 精确文字交付、局部修订与计算身份 | 有效，补充 0237、0238、0245、0247、0249 |
| [0254](ADR-0254-EXECUTION-OVERVIEW-AND-ON-DEMAND-DIAGNOSTICS.md) | 执行概览与按需诊断 | 有效，补充 0225、0227、0232 |
| [0255](ADR-0255-OPERATION-REGISTRATION-AND-CENTER-CONSISTENCY.md) | 动作注册、插件分组与快捷键目录 | 有效，补充 0007、0130、0159，关闭入口由 0261 调整 |
| [0256](ADR-0256-OWNED-OPERATION-EXECUTION-AND-CONTINUATIONS.md) | 所有者校验与显式续接 | 有效，补充 0130、0159、0255 |
| [0257](ADR-0257-COMPOUND-CONFIRMATION-AND-ASYNC-RECOVERY.md) | 组合确认、取消与异步恢复 | 有效，补充 0035、0159、0256 |
| [0258](ADR-0258-ASSISTANT-COLOR-AND-UNIFIED-OPERATIONS.md) | 助手卡颜色、技能标题与统一操作 | 有效，补充 0079、0255–0257 |
| [0259](ADR-0259-AUTOMATIC-WORKFLOW-ENTRY-AND-RESULT-GROUPS.md) | 自动流程、连续交接与成果群组 | 有效，自动流程交接替代 0252 的联动限制，卡片控制见 0267 |
| [0260](ADR-0260-BOUNDED-AGENT-TOOL-RECEIPTS.md) | 工具回执整理与分段回读 | 有效，补充 0184、0186、0240 |
| [0261](ADR-0261-ESCAPE-CLOSE-AND-SHORTCUT-DEDUPLICATION.md) | Esc 关闭与快捷键去重 | 有效，调整 0255 关闭入口，补充 0258 |
| [0262](ADR-0262-WORKFLOW-RECEIPTS-AND-LIVE-FEEDBACK.md) | 流程实际回执与执行反馈 | 有效，补充 0259、0260 |
| [0263](ADR-0263-GEMINI-TOOL-FORMAT-RECOVERY.md) | Gemini 工具标记与有限格式纠正 | 有效，补充 0186、0260、0262 |
| [0264](ADR-0264-GEMINI-EMPTY-RESPONSE-DIAGNOSTICS.md) | Gemini 无正文诊断与失败用量 | 有效，补充 0263 |
| [0265](ADR-0265-CARD-TASK-FORWARD-ENTRY.md) | 当前助手卡提交与向后交接 | 有效，补充 0259、0262 |
| [0266](ADR-0266-LIVE-GEMINI-MANAGER-BOUNDARIES.md) | 协作经理拆分与模型服务故障边界 | 有效，补充 0260、0263、0264 |
| [0267](ADR-0267-CARD-STATE-AND-UNEXECUTED-TOOL-TEXT.md) | 卡片操作与未执行的工具文本 | 有效，调整 0259 的卡片暂停、继续和停止入口，单卡重试保留 |
| [0268](ADR-0268-EMPTY-CANVAS-WITHOUT-BUILTIN-GUIDES.md) | 移除内置指南，空画布启动 | 有效；替代0023，公开协议和文件格式不变 |

新增 ADR 时必须使用下一个未占用编号，同时在本表登记状态和明确的替代关系。不要通过删除旧文件来“解决”冲突。
