# Echo-8 功能目录覆盖审计

本轮复核确认：初版的 423 项编号操作不是所有细节的证明。插件和动作注册目录覆盖较完整，但一些条件入口、键盘行为、恢复模式和设置字段未在中文总册中单独展开。补充说明已写入总册，下面保留独立源码扫描的边界与入口。

本审计覆盖 src、app、cloud 中的 TypeScript、TSX、JavaScript、CSS 与 SQL 文件，排除依赖、构建输出、用户书籍和本机私有数据。脚本、测试、历史 ADR 不是运行功能的第二份实现，因此不据其数量增加功能数。

这是静态扫描报告；后续独立 [深度复核](FEATURE-DEEP-2026-11-28.zh-CN.md) 已实际启动全量与托管插件，确认下表未由字面量直接证明的名称都存在于运行注册表。静态差集继续保留，用来区分两种方法的证据，而非当前仍缺失注册的结论。

| 检查项 | 数量或结论 |
| --- | --- |
| 产品源码文件 | 604 |
| 唯一装配列表项 | 30 |
| 原生控件、带回调或展开属性的 JSX 位置 | 565；这是候选源码位置数，不是唯一功能数 |
| 命令、查询与能力注册调用位置 | 613；循环和辅助注册函数会扩展为多个运行项 |
| 文档操作规则 | 总册逐项解释；源码入口附后，不能据自动扫描声称全部行为已人工核验 |
| 运行验证 | 本静态扫描本身不启动应用、不调用模型；独立运行与测试结果见深度复核，静态扫描不等于全部功能验收 |

## 注册目录与实现交叉核对

下面按静态字面量注册点独立对照 manifest 和核心目录。动态循环、变量和辅助函数注册不能仅靠字面量匹配证明，须保留明确的未证明集合。能力的目录数量只包含插件提供能力，内核能力另列为目录外来源；它们不能被自动判成产品缺陷。

| 类型 | 目录唯一名称 | 注册点字面量唯一名称 | 动态注册位置 | 目录外字面量 | 未由字面量直接证明的目录名称 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 命令 | 434 | 347 | 24 | 0 | 87 |
| 查询 | 72 | 66 | 7 | 0 | 6 |
| 能力 | 148 | 124 | 11 | 0 | 24 |

完整差集和每个动态表达式见 [审计 JSON](FEATURE-COVERAGE-2026-11-28.json) 的 registryReview 与 registrations，不将未证明项静默算作通过。

## 本轮补齐的操作类别

中文总册的“遗漏审计补充”按以下类别补齐：小地图键盘、重叠连线与标签按键、颜色选择器、搜索结果列表和多行输入、AI 窗口与滚动条、写回模式、记忆冲突、技能草稿与删除、模型高级设置、远程语义字段、个人用语与学习、协作预算和运行记录、启动恢复与安全模式。

## 交互源码入口

按文件列出原生控件、具有 onClick、onKeyDown、onPointer 等回调，以及使用属性展开的 JSX 位置。展开对象可能包含转发的事件，保留其表达式供核对，不假定静态扫描已把它完全求值。动态标签与条件字段保留源码，不猜测当前界面一定显示。空标签可由共享组件或父级 label 提供。多个位置可能属于同一个操作。完整回调、字段约束与源码哈希在 JSON 中。

### src/app/InfiniteCanvasRuntime.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/app/InfiniteCanvasRuntime.tsx:89](../src/app/InfiniteCanvasRuntime.tsx#L89) | StartupFailureView | 由父级或调用方提供 | onRetry、onSafeStart、onRequestDiscard、onDiscard、onCancelDiscard |  |
| [src/app/InfiniteCanvasRuntime.tsx:115](../src/app/InfiniteCanvasRuntime.tsx#L115) | StartupSafeModeBanner | 由父级或调用方提供 | onRetryRecovery |  |

### src/app/StartupRecoveryView.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/app/StartupRecoveryView.tsx:28](../src/app/StartupRecoveryView.tsx#L28) | button | 重新尝试 | onClick | type=button |
| [src/app/StartupRecoveryView.tsx:29](../src/app/StartupRecoveryView.tsx#L29) | button | 保留恢复数据，安全进入 | onClick | type=button |
| [src/app/StartupRecoveryView.tsx:31](../src/app/StartupRecoveryView.tsx#L31) | button | 清除损坏的本机恢复数据 | onClick | type=button |
| [src/app/StartupRecoveryView.tsx:38](../src/app/StartupRecoveryView.tsx#L38) | button | 确认清除并进入空白画布 | onClick | type=button |
| [src/app/StartupRecoveryView.tsx:41](../src/app/StartupRecoveryView.tsx#L41) | button | 取消 | onClick | type=button |
| [src/app/StartupRecoveryView.tsx:57](../src/app/StartupRecoveryView.tsx#L57) | button | 退出安全模式并重试恢复 | onClick | type=button |

### src/plugins/ai-assistant/AIAgentOptionsDialog.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:47](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L47) | div | 下载技能 | onPointerDown |  |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:47](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L47) | section | 下载技能 | onPointerDown | role=dialog |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:48](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L48) | IconButton | label={editor?'关闭技能编辑':'关闭助手设置'} | onClick | disabled={busy} |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:49](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L49) | form | 由父级或调用方提供 | onBlur、onSubmit |  |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:49](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L49) | AISkillBundleEditor | 由父级或调用方提供 | onChange | disabled={busy} |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:50](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L50) | button | 技能设置 | onClick | type=button |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:50](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L50) | button | 执行过程 | onClick | type=button |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:50](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L50) | button | 记忆库 | onClick | type=button |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:51](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L51) | form | 由父级或调用方提供 | onSubmit |  |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:53](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L53) | button | aria-label=允许 AI 自主操作与编排 | onClick | type=button；role=switch；disabled={busy\|\|!access\|\|!state.sessionId} |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:55](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L55) | select | aria-label=任务处理强度 | onChange |  |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:56](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L56) | IconButton | label=新建角色或技能 | onClick |  |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:56](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L56) | IconButton | label=导入技能文件 | onClick |  |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:56](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L56) | IconButton | label=导出所选技能 | onClick | disabled={!skills.length} |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:57](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L57) | input | aria-label={skill.name} | onChange | type=checkbox；disabled={!skills.includes(skill.id)&&skills.length>=3} |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:57](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L57) | button | 由父级或调用方提供 | onClick | type=button |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:57](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L57) | IconButton | label={`修改 ${skill.name}`} | onClick |  |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:57](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L57) | IconButton | label={`删除 ${skill.name}`} | onClick |  |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:59](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L59) | AIAssistantTaskFields | 由父级或调用方提供 | onChange |  |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:62](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L62) | summary | 执行设置 | 原生控件 |  |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:62](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L62) | select | aria-label=协作并发上限 | onChange | disabled={busy\|\|active} |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:65](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L65) | input | aria-label=技能文件上传 | onChange | hidden=true；type=file；accept=.md,.zip,text/markdown,application/zip |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:66](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L66) | a | 下载技能 | 原生控件 | hidden=true |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:68](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L68) | button | 返回助手设置 | onClick | type=button；disabled={busy} |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:68](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L68) | button | 保存技能规则 | 原生控件 | type=submit；disabled={busy} |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:68](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L68) | button | 关闭 | onClick | type=button；disabled={busy} |
| [src/plugins/ai-assistant/AIAgentOptionsDialog.tsx:68](../src/plugins/ai-assistant/AIAgentOptionsDialog.tsx#L68) | button | 保存助手设置 | 原生控件 | type=submit；disabled={busy\|\|active} |

### src/plugins/ai-assistant/AIAssistantConnectionList.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIAssistantConnectionList.tsx:6](../src/plugins/ai-assistant/AIAssistantConnectionList.tsx#L6) | button | title=定位原画布对象 | onClick | type=button |

### src/plugins/ai-assistant/AIAssistantConnectionsView.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIAssistantConnectionsView.tsx:13](../src/plugins/ai-assistant/AIAssistantConnectionsView.tsx#L13) | summary | 画布连接 · 上游 · 资料 · 成果 | 原生控件 |  |
| [src/plugins/ai-assistant/AIAssistantConnectionsView.tsx:18](../src/plugins/ai-assistant/AIAssistantConnectionsView.tsx#L18) | AIAssistantConnectionList | label={relation==='insert'?input?'插入资料':'成果展示':title} | onLocate |  |
| [src/plugins/ai-assistant/AIAssistantConnectionsView.tsx:18](../src/plugins/ai-assistant/AIAssistantConnectionsView.tsx#L18) | IconButton | label={`上一页${input?'输入':'输出'}`} | onClick | disabled={!offset} |
| [src/plugins/ai-assistant/AIAssistantConnectionsView.tsx:18](../src/plugins/ai-assistant/AIAssistantConnectionsView.tsx#L18) | IconButton | label={`下一页${input?'输入':'输出'}`} | onClick | disabled={offset+20>=page.total} |

### src/plugins/ai-assistant/AIAssistantMemorySettings.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIAssistantMemorySettings.tsx:14](../src/plugins/ai-assistant/AIAssistantMemorySettings.tsx#L14) | AIMemoryCenter | 由父级或调用方提供 | onOpenOriginal、onSaveSession、onCorrectMemory、onError |  |

### src/plugins/ai-assistant/AIAssistantPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:254](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L254) | FloatingPanel | title={assistantInstance?.skillNames?.join(' · ')\|\|'AI 助手'}；ariaLabel=AI 助手 | onActivate、onPreview、onRenderedRectChange、onCommit、onClose |  |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:277](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L277) | AIAssistantWindowActions | 由父级或调用方提供 | onError |  |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:301](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L301) | AICollaborationManagerProgress | 由父级或调用方提供 | onError |  |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:307](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L307) | AITranscriptView | 由父级或调用方提供 | onOpenSource、onInspectRequest |  |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:326](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L326) | IconButton | label=打开实时操作日志 | onClick |  |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:328](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L328) | AIGenerationFollowupButton | 由父级或调用方提供 | onClick | disabled={status.state === 'preparing' \|\| status.state === 'generating' \|\| status.state === 'indexing'} |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:345](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L345) | AIContextReview | 由父级或调用方提供 | onConfirm、onReturn |  |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:368](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L368) | button | 创建节点 | onClick | type=button |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:369](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L369) | button | 放弃 | onClick | type=button |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:378](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L378) | AIWritebackReview | 由父级或调用方提供 | onSelectionChange、onAccept、onDismiss |  |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:416](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L416) | AIMemorySuggestionNotice | 由父级或调用方提供 | onApply、onDismiss |  |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:425](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L425) | AIComposer | 由父级或调用方提供 | 展开：composerProps |  |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:425](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L425) | AIChatHeader | 由父级或调用方提供 | onSelectProvider、onToggleWebSearch |  |
| [src/plugins/ai-assistant/AIAssistantPanel.tsx:444](../src/plugins/ai-assistant/AIAssistantPanel.tsx#L444) | AIMemoryCenter | 由父级或调用方提供 | onSaveSession、onCorrectMemory、onError |  |

### src/plugins/ai-assistant/AIAssistantSettingsButton.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIAssistantSettingsButton.tsx:8](../src/plugins/ai-assistant/AIAssistantSettingsButton.tsx#L8) | IconButton | label=助手设置 | onClick |  |

### src/plugins/ai-assistant/AIAssistantTaskFields.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIAssistantTaskFields.tsx:10](../src/plugins/ai-assistant/AIAssistantTaskFields.tsx#L10) | AICollaborationLoopFields | 由父级或调用方提供 | onChange |  |
| [src/plugins/ai-assistant/AIAssistantTaskFields.tsx:12](../src/plugins/ai-assistant/AIAssistantTaskFields.tsx#L12) | summary | 交接选项 | 原生控件 |  |
| [src/plugins/ai-assistant/AIAssistantTaskFields.tsx:13](../src/plugins/ai-assistant/AIAssistantTaskFields.tsx#L13) | input | 完成后自动交给下一个助手 | onChange | type=checkbox |
| [src/plugins/ai-assistant/AIAssistantTaskFields.tsx:14](../src/plugins/ai-assistant/AIAssistantTaskFields.tsx#L14) | input | 交接前检查内容 额外调用模型审校；最多修订两次，失败时停止传递。 | onChange | type=checkbox |
| [src/plugins/ai-assistant/AIAssistantTaskFields.tsx:15](../src/plugins/ai-assistant/AIAssistantTaskFields.tsx#L15) | textarea | aria-label=交接检查要求 | onChange | maxLength={6000} |
| [src/plugins/ai-assistant/AIAssistantTaskFields.tsx:15](../src/plugins/ai-assistant/AIAssistantTaskFields.tsx#L15) | input | aria-label=成果最少汉字 | onChange | type=number；min={1}；max={30000} |

### src/plugins/ai-assistant/AIAssistantToolbar.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIAssistantToolbar.tsx:23](../src/plugins/ai-assistant/AIAssistantToolbar.tsx#L23) | IconButton | label={opened.length > 1 ? `${tooltip}；当前打开 ${opened.length} 个窗口` : tooltip} | onClick |  |
| [src/plugins/ai-assistant/AIAssistantToolbar.tsx:29](../src/plugins/ai-assistant/AIAssistantToolbar.tsx#L29) | button | 由父级或调用方提供 | onClick | type=button；role=menuitem |
| [src/plugins/ai-assistant/AIAssistantToolbar.tsx:32](../src/plugins/ai-assistant/AIAssistantToolbar.tsx#L32) | IconButton | label={`删除${title}及其当前对话`} | onClick |  |

### src/plugins/ai-assistant/AIAssistantWindowActions.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIAssistantWindowActions.tsx:37](../src/plugins/ai-assistant/AIAssistantWindowActions.tsx#L37) | IconButton | label=加入协作画布 | onClick |  |
| [src/plugins/ai-assistant/AIAssistantWindowActions.tsx:38](../src/plugins/ai-assistant/AIAssistantWindowActions.tsx#L38) | IconButton | label=新开独立 AI 助手 | onClick |  |
| [src/plugins/ai-assistant/AIAssistantWindowActions.tsx:44](../src/plugins/ai-assistant/AIAssistantWindowActions.tsx#L44) | IconButton | label=AI 对话 | onClick |  |

### src/plugins/ai-assistant/AIChatHeader.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIChatHeader.tsx:48](../src/plugins/ai-assistant/AIChatHeader.tsx#L48) | select | aria-label=当前模型平台；title={`切换模型：${modelLabel}`} | onChange | disabled={!providerSelectionAvailable} |
| [src/plugins/ai-assistant/AIChatHeader.tsx:63](../src/plugins/ai-assistant/AIChatHeader.tsx#L63) | IconButton | label={webSearchEnabled ? `关闭联网（当前：${selectedProvider?.webSearchLabel ?? '模型平台原生搜索'}）` : selectedProvider?.webSearchSupported ? `开启联网（${selectedProvider.webSearchLabel ?? '模型平台原生搜索'}）` : '当前模型连接不支持已验证的原生联网搜索'} | onClick | disabled={!selectedProvider \|\| (!selectedProvider.webSearchSupported && !webSearchEnabled)} |

### src/plugins/ai-assistant/AIChatPresentation.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIChatPresentation.tsx:18](../src/plugins/ai-assistant/AIChatPresentation.tsx#L18) | summary | 自然语言任务 直接描述操作，@ 引用画布节点 | 原生控件 |  |
| [src/plugins/ai-assistant/AIChatPresentation.tsx:33](../src/plugins/ai-assistant/AIChatPresentation.tsx#L33) | summary | 思考过程 | 原生控件 |  |
| [src/plugins/ai-assistant/AIChatPresentation.tsx:51](../src/plugins/ai-assistant/AIChatPresentation.tsx#L51) | button | title={kind === 'retry' ? '重新发送上一次失败的内容' : '针对上一个问题重新生成一份回答'}；aria-label={kind === 'retry' ? '重试上一次发送' : '针对上一个问题再来一次'} | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/AIChatPresentation.tsx:74](../src/plugins/ai-assistant/AIChatPresentation.tsx#L74) | button | 加入“ ” | onClick | type=button |
| [src/plugins/ai-assistant/AIChatPresentation.tsx:75](../src/plugins/ai-assistant/AIChatPresentation.tsx#L75) | button | 忽略 | onClick | type=button |

### src/plugins/ai-assistant/AIChatScrollbar.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIChatScrollbar.tsx:172](../src/plugins/ai-assistant/AIChatScrollbar.tsx#L172) | div | aria-label=AI 对话滚动条，双击跳到最新对话；title=双击跳到最新对话 | onDoubleClick、onPointerDown、onPointerMove、onPointerUp、onPointerCancel、onKeyDown、onWheel | role=scrollbar；tabIndex={metrics.canScroll ? 0 : -1} |

### src/plugins/ai-assistant/AICollaborationControls.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AICollaborationControls.tsx:21](../src/plugins/ai-assistant/AICollaborationControls.tsx#L21) | IconButton | label={label} | onClick | disabled={controlsRun?false:!ready\|\|active} |

### src/plugins/ai-assistant/AICollaborationExecutionView.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:16](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L16) | input | aria-label={field.label} | onChange | type=number；min={field.min}；max={field.max}；step={1} |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:17](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L17) | button | 保存协作预算 | onClick | type=button |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:18](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L18) | button | 暂停流程以调整预算 | onClick | type=button |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:33](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L33) | details | aria-label=协作运行记录 | onToggle |  |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:33](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L33) | summary | 运行记录 | 原生控件 |  |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:35](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L35) | button | 重跑受影响任务 | onClick | type=button；disabled={busy} |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:36](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L36) | select | aria-label=查看执行助手 | onChange |  |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:37](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L37) | button | 下一页来源 | onClick | type=button |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:37](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L37) | button | 首批来源 | onClick | type=button |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:39](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L39) | button | 由父级或调用方提供 | onClick | type=button |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:39](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L39) | button | 更早记录 | onClick | type=button |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:39](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L39) | button | 最新记录 | onClick | type=button |
| [src/plugins/ai-assistant/AICollaborationExecutionView.tsx:39](../src/plugins/ai-assistant/AICollaborationExecutionView.tsx#L39) | button | 当前尝试 | onClick | type=button |

### src/plugins/ai-assistant/AICollaborationLayer.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AICollaborationLayer.tsx:59](../src/plugins/ai-assistant/AICollaborationLayer.tsx#L59) | div | 由父级或调用方提供 | onKeyDownCapture、onBlurCapture |  |
| [src/plugins/ai-assistant/AICollaborationLayer.tsx:68](../src/plugins/ai-assistant/AICollaborationLayer.tsx#L68) | section | aria-label={`助手卡：${card.name}`} | onPointerEnter、onPointerLeave、onPointerDown、onDoubleClick | tabIndex={0} |
| [src/plugins/ai-assistant/AICollaborationLayer.tsx:77](../src/plugins/ai-assistant/AICollaborationLayer.tsx#L77) | ExecutionStatus | 由父级或调用方提供 | onDragStart、onOpen |  |
| [src/plugins/ai-assistant/AICollaborationLayer.tsx:78](../src/plugins/ai-assistant/AICollaborationLayer.tsx#L78) | button | 查看成果 | onClick | type=button |
| [src/plugins/ai-assistant/AICollaborationLayer.tsx:81](../src/plugins/ai-assistant/AICollaborationLayer.tsx#L81) | AICollaborationControls | 由父级或调用方提供 | onError |  |
| [src/plugins/ai-assistant/AICollaborationLayer.tsx:82](../src/plugins/ai-assistant/AICollaborationLayer.tsx#L82) | button | aria-label={`${card.name}${side === 'left' ? '输入' : '输出'}端口`}；title={side==='left'?'连接上游助手使用实线；连接文字、文本框或群组读取资料使用虚线':'连接下游助手使用实线；连接文字、文本框或群组展示成果使用虚线'} | onPointerDown、onPointerMove、onPointerUp、onPointerCancel、onLostPointerCapture | disabled={active} |

### src/plugins/ai-assistant/AICollaborationLoopFields.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AICollaborationLoopFields.tsx:14](../src/plugins/ai-assistant/AICollaborationLoopFields.tsx#L14) | button | aria-label=循环执行 | onClick | type=button；role=switch |
| [src/plugins/ai-assistant/AICollaborationLoopFields.tsx:18](../src/plugins/ai-assistant/AICollaborationLoopFields.tsx#L18) | AIAssistantConnectionList | label=循环返回起点 | onLocate |  |
| [src/plugins/ai-assistant/AICollaborationLoopFields.tsx:19](../src/plugins/ai-assistant/AICollaborationLoopFields.tsx#L19) | AIAssistantConnectionList | label=回到本助手的循环 | onLocate |  |

### src/plugins/ai-assistant/AICollaborationManagerProgress.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AICollaborationManagerProgress.tsx:17](../src/plugins/ai-assistant/AICollaborationManagerProgress.tsx#L17) | summary | 协作进度 | 原生控件 |  |
| [src/plugins/ai-assistant/AICollaborationManagerProgress.tsx:19](../src/plugins/ai-assistant/AICollaborationManagerProgress.tsx#L19) | ExecutionStatus | 由父级或调用方提供 | onOpen |  |
| [src/plugins/ai-assistant/AICollaborationManagerProgress.tsx:20](../src/plugins/ai-assistant/AICollaborationManagerProgress.tsx#L20) | button | 由父级或调用方提供 | onClick | disabled={!editor} |

### src/plugins/ai-assistant/AIComposer.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIComposer.tsx:82](../src/plugins/ai-assistant/AIComposer.tsx#L82) | div | aria-label=调整 AI 输入框高度；title=拖动调整输入框高度 | onPointerDown、onPointerMove、onPointerUp、onPointerCancel、onKeyDown | role=separator；tabIndex={0} |
| [src/plugins/ai-assistant/AIComposer.tsx:103](../src/plugins/ai-assistant/AIComposer.tsx#L103) | textarea | placeholder=直接描述任务；输入 @ 引用画布节点；Enter 发送，Ctrl/⌘ + Enter 换行 | onCompositionStart、onCompositionEnd、onChange、onClick、onSelect、onKeyUp、onKeyDown | disabled={disabled}；role=combobox |
| [src/plugins/ai-assistant/AIComposer.tsx:127](../src/plugins/ai-assistant/AIComposer.tsx#L127) | IconButton | label={canStop ? '停止本次生成' : localCommands?'执行本地指令':'发送给模型'} | onClick | disabled={!canStop && sendDisabled} |
| [src/plugins/ai-assistant/AIComposer.tsx:138](../src/plugins/ai-assistant/AIComposer.tsx#L138) | button | 由父级或调用方提供 | onPointerDown、onPointerMove、onClick | type=button；role=option |

### src/plugins/ai-assistant/AIExecutionProcess.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIExecutionProcess.tsx:18](../src/plugins/ai-assistant/AIExecutionProcess.tsx#L18) | button | 查看成果 · | onClick | type=button |
| [src/plugins/ai-assistant/AIExecutionProcess.tsx:21](../src/plugins/ai-assistant/AIExecutionProcess.tsx#L21) | ExecutionStatus | 由父级或调用方提供 | onOpen |  |
| [src/plugins/ai-assistant/AIExecutionProcess.tsx:24](../src/plugins/ai-assistant/AIExecutionProcess.tsx#L24) | summary | 此前外层轮次 · 次 | 原生控件 |  |
| [src/plugins/ai-assistant/AIExecutionProcess.tsx:25](../src/plugins/ai-assistant/AIExecutionProcess.tsx#L25) | AICollaborationControls | 由父级或调用方提供 | onError |  |
| [src/plugins/ai-assistant/AIExecutionProcess.tsx:25](../src/plugins/ai-assistant/AIExecutionProcess.tsx#L25) | button | 停止协作 | onClick | type=button |
| [src/plugins/ai-assistant/AIExecutionProcess.tsx:28](../src/plugins/ai-assistant/AIExecutionProcess.tsx#L28) | button | 后续步骤 | onClick | type=button |
| [src/plugins/ai-assistant/AIExecutionProcess.tsx:28](../src/plugins/ai-assistant/AIExecutionProcess.tsx#L28) | button | 首批步骤 | onClick | type=button |
| [src/plugins/ai-assistant/AIExecutionProcess.tsx:29](../src/plugins/ai-assistant/AIExecutionProcess.tsx#L29) | summary | 实际使用的资料与规则 | 原生控件 |  |

### src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx:61](../src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx#L61) | div | 删除这份记忆？ “ ”的对话原文和检索索引都会被删除。 取消 | onPointerDown |  |
| [src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx:62](../src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx#L62) | section | 删除这份记忆？ “ ”的对话原文和检索索引都会被删除。 取消 | onPointerDown | role=dialog |
| [src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx:74](../src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx#L74) | IconButton | label=取消删除 | onClick | disabled={deleting} |
| [src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx:78](../src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx#L78) | button | 取消 | onClick | type=button；disabled={deleting} |
| [src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx:79](../src/plugins/ai-assistant/AIMemoryDeleteDialog.tsx#L79) | button | 由父级或调用方提供 | onClick | type=button；disabled={deleting} |

### src/plugins/ai-assistant/AIMemoryViews.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:138](../src/plugins/ai-assistant/AIMemoryViews.tsx#L138) | button | 由父级或调用方提供 | onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:139](../src/plugins/ai-assistant/AIMemoryViews.tsx#L139) | button | 从本地导入记忆 | onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:164](../src/plugins/ai-assistant/AIMemoryViews.tsx#L164) | button | title={savingCurrentSession ? '正在保存原文并建立索引，请稍候' : currentMemory ? '更新当前对话原文和检索索引' : '保存当前对话原文并建立检索索引'} | onClick | type=button；disabled={!currentSessionId \|\| currentSessionTurns === 0 \|\| savingCurrentSession} |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:176](../src/plugins/ai-assistant/AIMemoryViews.tsx#L176) | button | 恢复自动检索 | onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:180](../src/plugins/ai-assistant/AIMemoryViews.tsx#L180) | button | 允许自动检索 | onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:194](../src/plugins/ai-assistant/AIMemoryViews.tsx#L194) | button | 确认 | onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:195](../src/plugins/ai-assistant/AIMemoryViews.tsx#L195) | button | 忽略 | onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:202](../src/plugins/ai-assistant/AIMemoryViews.tsx#L202) | input | placeholder=搜索已保存的记忆 | onChange |  |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:222](../src/plugins/ai-assistant/AIMemoryViews.tsx#L222) | button | title={`在聊天中修正“${conflict.subject}”`} | onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:242](../src/plugins/ai-assistant/AIMemoryViews.tsx#L242) | input | aria-label={`修改记忆名称：${memory.title}`} | onChange、onBlur、onKeyDown | maxLength={120} |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:274](../src/plugins/ai-assistant/AIMemoryViews.tsx#L274) | button | title=双击修改记忆名称 | onDoubleClick、onKeyDown | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:298](../src/plugins/ai-assistant/AIMemoryViews.tsx#L298) | button | title=打开保存的对话原文；也可拖到画布生成副本 | onDragStart、onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:311](../src/plugins/ai-assistant/AIMemoryViews.tsx#L311) | button | title=打开这份记忆的检索索引；也可拖到画布生成副本 | onDragStart、onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:326](../src/plugins/ai-assistant/AIMemoryViews.tsx#L326) | button | title={`删除记忆：${memory.title}`} | onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:334](../src/plugins/ai-assistant/AIMemoryViews.tsx#L334) | button | 恢复使用 | onClick | type=button |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:339](../src/plugins/ai-assistant/AIMemoryViews.tsx#L339) | input | 本轮使用 | onChange | type=checkbox；disabled={memory.enabled === false \|\| status !== 'ready'} |
| [src/plugins/ai-assistant/AIMemoryViews.tsx:349](../src/plugins/ai-assistant/AIMemoryViews.tsx#L349) | button | 继续对话 | onClick | type=button；disabled={memory.enabled === false \|\| status !== 'ready'} |

### src/plugins/ai-assistant/AIRequestInspectionDialog.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIRequestInspectionDialog.tsx:18](../src/plugins/ai-assistant/AIRequestInspectionDialog.tsx#L18) | div | 本轮发送内容 显示实际发出的请求，密钥已隐藏。仅保留在当前打开期间，刷新或关闭页面后清除。 | onPointerDown |  |
| [src/plugins/ai-assistant/AIRequestInspectionDialog.tsx:19](../src/plugins/ai-assistant/AIRequestInspectionDialog.tsx#L19) | section | 本轮发送内容 显示实际发出的请求，密钥已隐藏。仅保留在当前打开期间，刷新或关闭页面后清除。 | onPointerDown | role=dialog |
| [src/plugins/ai-assistant/AIRequestInspectionDialog.tsx:20](../src/plugins/ai-assistant/AIRequestInspectionDialog.tsx#L20) | IconButton | label=关闭发送内容 | onClick |  |
| [src/plugins/ai-assistant/AIRequestInspectionDialog.tsx:27](../src/plugins/ai-assistant/AIRequestInspectionDialog.tsx#L27) | summary | 请求头（密钥已隐藏） | 原生控件 |  |

### src/plugins/ai-assistant/AIReviewViews.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AIReviewViews.tsx:91](../src/plugins/ai-assistant/AIReviewViews.tsx#L91) | button | 确认并继续 | onClick | type=button |
| [src/plugins/ai-assistant/AIReviewViews.tsx:92](../src/plugins/ai-assistant/AIReviewViews.tsx#L92) | button | 返回修改 | onClick | type=button |
| [src/plugins/ai-assistant/AIReviewViews.tsx:115](../src/plugins/ai-assistant/AIReviewViews.tsx#L115) | summary | 查看详细检索过程 | 原生控件 |  |
| [src/plugins/ai-assistant/AIReviewViews.tsx:182](../src/plugins/ai-assistant/AIReviewViews.tsx#L182) | select | aria-label=AI 提案写入方式 | onChange | disabled={Boolean(proposal.suggestedTarget?.range)} |
| [src/plugins/ai-assistant/AIReviewViews.tsx:191](../src/plugins/ai-assistant/AIReviewViews.tsx#L191) | select | aria-label=AI 提案目标节点 | onChange | disabled={Boolean(proposal.suggestedTarget?.range)} |
| [src/plugins/ai-assistant/AIReviewViews.tsx:202](../src/plugins/ai-assistant/AIReviewViews.tsx#L202) | IconButton | label=接受提案 | onClick | disabled={!nodeId} |
| [src/plugins/ai-assistant/AIReviewViews.tsx:209](../src/plugins/ai-assistant/AIReviewViews.tsx#L209) | IconButton | label=放弃提案 | onClick |  |

### src/plugins/ai-assistant/AISkillBundleEditor.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:25](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L25) | button | 由父级或调用方提供 | onClick | type=button |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:25](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L25) | button | 参考文件（选填） | onClick | type=button |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:26](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L26) | button | 由父级或调用方提供 | onClick | type=button |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:28](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L28) | input | aria-label=技能名称 | onChange | maxLength={80}；disabled={disabled} |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:29](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L29) | textarea | aria-label=职责与用途 | onChange | maxLength={1024}；disabled={disabled} |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:30](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L30) | textarea | aria-label=适用场景与边界 | onChange | disabled={disabled} |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:35](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L35) | input | aria-label=参考文件名称；placeholder=例如：人物卡样板 | onChange | maxLength={80}；disabled={disabled} |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:35](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L35) | button | 新建参考文本 | onClick | type=button；disabled={disabled\|\|!name.trim()} |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:35](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L35) | button | 上传文件 | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:36](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L36) | button | 由父级或调用方提供 | onClick | type=button |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:36](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L36) | button | aria-label={`删除文件 ${item.path}`} | onClick | type=button；disabled={disabled\|\|item.path===parsed?.metadata?.['echo8-legacy']} |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:37](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L37) | textarea | aria-label=附件内容；placeholder=粘贴样板、词表或详细说明。助手会根据任务按需读取。 | onChange | disabled={disabled}；maxLength={64000} |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:39](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L39) | summary | 文件高级设置 | 原生控件 |  |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:39](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L39) | input | aria-label=包内文件路径 | onChange | disabled={disabled} |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:39](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L39) | button | 重命名所选文件 | onClick | type=button；disabled={disabled\|\|!path.trim()} |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:40](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L40) | input | aria-label=技能附件上传 | onChange | type=file；hidden=true |
| [src/plugins/ai-assistant/AISkillBundleEditor.tsx:41](../src/plugins/ai-assistant/AISkillBundleEditor.tsx#L41) | textarea | aria-label={section==='SKILL.md'?'SKILL.md 源文件':core?.name??'技能文件内容'} | onChange | maxLength={section==='SKILL.md'?16000:64000}；disabled={disabled} |

### src/plugins/ai-assistant/AITaskUsageView.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AITaskUsageView.tsx:27](../src/plugins/ai-assistant/AITaskUsageView.tsx#L27) | summary | 任务累计 Token · 平台 · 估算 · 次调用 | 原生控件 |  |
| [src/plugins/ai-assistant/AITaskUsageView.tsx:32](../src/plugins/ai-assistant/AITaskUsageView.tsx#L32) | summary | 输入分类（估算） | 原生控件 |  |
| [src/plugins/ai-assistant/AITaskUsageView.tsx:33](../src/plugins/ai-assistant/AITaskUsageView.tsx#L33) | summary | 输出分类 | 原生控件 |  |
| [src/plugins/ai-assistant/AITaskUsageView.tsx:34](../src/plugins/ai-assistant/AITaskUsageView.tsx#L34) | summary | 调用明细 | 原生控件 |  |
| [src/plugins/ai-assistant/AITaskUsageView.tsx:35](../src/plugins/ai-assistant/AITaskUsageView.tsx#L35) | select | aria-label=查看任务用量 | onChange |  |
| [src/plugins/ai-assistant/AITaskUsageView.tsx:36](../src/plugins/ai-assistant/AITaskUsageView.tsx#L36) | button | 新任务 | onClick | type=button |

### src/plugins/ai-assistant/AITranscriptView.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/AITranscriptView.tsx:43](../src/plugins/ai-assistant/AITranscriptView.tsx#L43) | summary | 本轮原文回查 | 原生控件 |  |
| [src/plugins/ai-assistant/AITranscriptView.tsx:49](../src/plugins/ai-assistant/AITranscriptView.tsx#L49) | summary | 本轮检索方式 | 原生控件 |  |
| [src/plugins/ai-assistant/AITranscriptView.tsx:55](../src/plugins/ai-assistant/AITranscriptView.tsx#L55) | summary | 思考过程 | 原生控件 |  |
| [src/plugins/ai-assistant/AITranscriptView.tsx:58](../src/plugins/ai-assistant/AITranscriptView.tsx#L58) | AITranscriptMessageText | 由父级或调用方提供 | onOpenSource |  |
| [src/plugins/ai-assistant/AITranscriptView.tsx:65](../src/plugins/ai-assistant/AITranscriptView.tsx#L65) | IconButton | label=查看发送内容 | onClick |  |
| [src/plugins/ai-assistant/AITranscriptView.tsx:91](../src/plugins/ai-assistant/AITranscriptView.tsx#L91) | button | title={`来源 ${segment.ordinal}：打开文字节点“${segment.label}”`}；aria-label={`打开来源文字节点：${segment.label}`} | onClick | type=button |

### src/plugins/ai-assistant/ExecutionStatus.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/ExecutionStatus.tsx:13](../src/plugins/ai-assistant/ExecutionStatus.tsx#L13) | button | aria-label={view.label}；title={view.label} | onPointerDown、onPointerMove、onPointerCancel、onClick | type=button |

### src/plugins/ai-assistant/PersonalPreferencesPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:171](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L171) | input | aria-label={`选择导出 ${label}`} | onChange | type=checkbox |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:176](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L176) | button | 确认生效 | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:180](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L180) | button | 编辑 | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:182](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L182) | button | 由父级或调用方提供 | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:187](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L187) | button | 由父级或调用方提供 | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:193](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L193) | SettingsPageHeader | title=指令与偏好；closeLabel=关闭指令与偏好 | onClose |  |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:195](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L195) | IconButton | label=重新载入账户设置 | onClick | disabled={state.busy} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:197](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L197) | div | aria-label=指令与偏好分类 | onKeyDown | role=tablist |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:206](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L206) | button | 由父级或调用方提供 | onClick | role=tab；type=button；tabIndex={tab === id ? 0 : -1} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:211](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L211) | input | placeholder=搜索用途或示例说法 | onChange | type=search |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:212](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L212) | select | 全部类别 | onChange |  |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:216](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L216) | button | 刷新指令 | onClick | type=button |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:223](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L223) | button | 设置个人用语 | onClick | type=button；disabled={disabled \|\| !account?.extended && !(ASSISTANT_PREFERENCE_ACTIONS as readonly string[]).includes(item.id)} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:247](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L247) | select | 全部记录 待确认 已确认 | onChange |  |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:259](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L259) | button | 添加条目 | onClick | type=button；hidden={editing}；disabled={disabled} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:263](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L263) | form | aria-label={edit.id ? '编辑条目' : '添加条目'} | onSubmit |  |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:267](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L267) | select | 全部书籍 | onChange |  |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:274](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L274) | select | 全部类别 | onChange |  |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:279](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L279) | select | 由父级或调用方提供 | onChange |  |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:284](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L284) | input | placeholder=使用默认间距 | onChange | type=number；min={0}；max={2000} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:287](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L287) | textarea | placeholder={'每行一种说法，例如：\n收一下\n归到一块儿'} | onChange | maxLength={2500} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:291](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L291) | select | 横排 | onChange |  |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:294](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L294) | input | 默认间距 | onChange | type=number；min={0}；max={2000} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:301](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L301) | button | 取消 | onClick | type=button |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:302](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L302) | button | 由父级或调用方提供 | 原生控件 | type=submit；disabled={disabled \|\| !(edit.kind === 'phrase' ? preferencePhrase(edit.phrase) : edit.gap.trim())} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:311](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L311) | input | aria-label=搜索个人偏好；placeholder=搜索条目 | onChange | type=search |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:324](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L324) | summary | 导入与导出 | 原生控件 |  |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:326](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L326) | button | 导入 JSON | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:329](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L329) | input | aria-label=选择导入文件 | onChange | type=file；hidden=true；accept=.json,application/json |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:334](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L334) | button | 导出全部 | onClick | type=button；disabled={disabled \|\| !exportableEntries.length} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:337](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L337) | button | 导出选中 | onClick | type=button；disabled={disabled \|\| !selectedIds.length} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:343](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L343) | button | 保留已有冲突项 | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:344](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L344) | button | 使用导入冲突项 | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:345](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L345) | button | 取消导入 | onClick | type=button |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:351](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L351) | button | 确认清空 | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:354](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L354) | button | 取消 | onClick | type=button |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:356](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L356) | button | 清空条目 | onClick | type=button；disabled={disabled} |
| [src/plugins/ai-assistant/PersonalPreferencesPanel.tsx:373](../src/plugins/ai-assistant/PersonalPreferencesPanel.tsx#L373) | button | aria-label={label} | onClick | type=button；role=switch；disabled={disabled} |

### src/plugins/ai-provider/AIProviderPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-provider/AIProviderPanel.tsx:149](../src/plugins/ai-provider/AIProviderPanel.tsx#L149) | SettingsPageHeader | title=AI 模型连接；closeLabel=关闭 AI 模型连接 | onClose |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:157](../src/plugins/ai-provider/AIProviderPanel.tsx#L157) | button | 导出配置 | onClick | type=button |
| [src/plugins/ai-provider/AIProviderPanel.tsx:158](../src/plugins/ai-provider/AIProviderPanel.tsx#L158) | button | 从本地导入 | onClick | type=button |
| [src/plugins/ai-provider/AIProviderPanel.tsx:169](../src/plugins/ai-provider/AIProviderPanel.tsx#L169) | select | aria-label=当前模型平台连接 | onChange |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:181](../src/plugins/ai-provider/AIProviderPanel.tsx#L181) | IconButton | label=新建模型连接 | onClick |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:193](../src/plugins/ai-provider/AIProviderPanel.tsx#L193) | IconButton | label=删除当前平台连接 | onClick | disabled={!draft.id} |
| [src/plugins/ai-provider/AIProviderPanel.tsx:209](../src/plugins/ai-provider/AIProviderPanel.tsx#L209) | select | aria-label=选择平台 | onChange |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:228](../src/plugins/ai-provider/AIProviderPanel.tsx#L228) | input | placeholder={AI_PROVIDER_PRESETS.find((item) => item.id === presetId)?.modelHint ?? '由对应平台提供'} | onChange |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:242](../src/plugins/ai-provider/AIProviderPanel.tsx#L242) | input | placeholder={selected?.hasSessionKey ? '本机已保存；留空保持不变' : '保存在本机个人配置区'} | onChange | type=password |
| [src/plugins/ai-provider/AIProviderPanel.tsx:252](../src/plugins/ai-provider/AIProviderPanel.tsx#L252) | summary | 自定义地址（可选） | 原生控件 |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:256](../src/plugins/ai-provider/AIProviderPanel.tsx#L256) | input | placeholder={draft.apiStyle === 'gemini' ? 'https://generativelanguage.googleapis.com' : 'https://…/v1/chat/completions'} | onChange |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:259](../src/plugins/ai-provider/AIProviderPanel.tsx#L259) | summary | 高级选项 | 原生控件 |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:262](../src/plugins/ai-provider/AIProviderPanel.tsx#L262) | input | 模型上下文上限（token） | onChange | type=number；min={4_000}；max={10_000_000}；step={1_000} |
| [src/plugins/ai-provider/AIProviderPanel.tsx:276](../src/plugins/ai-provider/AIProviderPanel.tsx#L276) | select | OpenAI 兼容 Google Gemini 原生 | onChange |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:287](../src/plugins/ai-provider/AIProviderPanel.tsx#L287) | input | 允许 AI 按需查询已保存记忆 | onChange | type=checkbox；disabled={draft.apiStyle !== 'openai'} |
| [src/plugins/ai-provider/AIProviderPanel.tsx:297](../src/plugins/ai-provider/AIProviderPanel.tsx#L297) | select | 兼容默认设置 开启思考（可能增加耗时与用量） 关闭思考 | onChange |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:306](../src/plugins/ai-provider/AIProviderPanel.tsx#L306) | select | Bearer KEY API KEY 请求头 不需要 KEY | onChange |  |
| [src/plugins/ai-provider/AIProviderPanel.tsx:318](../src/plugins/ai-provider/AIProviderPanel.tsx#L318) | button | 保存连接 | onClick | type=button；disabled={!draft.endpoint.trim() \|\| !draft.model.trim()} |
| [src/plugins/ai-provider/AIProviderPanel.tsx:324](../src/plugins/ai-provider/AIProviderPanel.tsx#L324) | IconButton | label=清除当前平台的会话 KEY | onClick | disabled={!selected?.hasSessionKey} |

### src/plugins/ai-provider/SemanticProviderSettings.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:132](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L132) | summary | 云端语义检索（可选） 使用云端 Embedding 模型；仅在你同意发送有限资料片段时启用。 | 原生控件 |  |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:143](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L143) | select | aria-label=当前语义检索连接 | onChange |  |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:155](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L155) | IconButton | label=添加新的语义检索连接 | onClick |  |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:166](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L166) | IconButton | label=删除当前语义检索连接 | onClick | disabled={!draft.id} |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:184](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L184) | select | 手动填写 / 选择平台范本 | onChange |  |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:203](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L203) | input | placeholder={draft.apiStyle === 'gemini' ? 'https://…/v1beta/models/...:batchEmbedContents' : 'https://…/v1/embeddings'} | onChange |  |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:213](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L213) | input | placeholder=由对应平台提供 | onChange |  |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:218](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L218) | input | placeholder={selected?.hasSessionKey ? '当前会话已加载；留空可保持不变' : '绑定个人配置 TXT 后可在本机恢复'} | onChange | type=password |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:228](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L228) | summary | 高级连接设置 | 原生控件 |  |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:231](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L231) | select | OpenAI Embeddings 兼容 Voyage Embeddings Gemini Batch Embeddings | onChange |  |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:242](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L242) | select | Bearer KEY API-Key 请求头 不需要 KEY | onChange |  |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:252](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L252) | input | 单批片段数量 | onChange | type=number；min={1}；max={100} |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:257](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L257) | input | 允许将查询词和本轮授权范围内的画布片段发送到该平台。关闭后继续使用本地检索。 | onChange | type=checkbox |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:265](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L265) | IconButton | label=保存当前语义连接和 KEY | onClick | disabled={!draft.endpoint.trim() \|\| !draft.model.trim() \|\| /[{}]/u.test(draft.endpoint)} |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:272](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L272) | IconButton | label=重新建立临时语义索引 | onClick | disabled={!selected?.configured} |
| [src/plugins/ai-provider/SemanticProviderSettings.tsx:282](../src/plugins/ai-provider/SemanticProviderSettings.tsx#L282) | IconButton | label=清除当前平台的会话 KEY | onClick | disabled={!selected?.hasSessionKey} |

### src/plugins/annotations/AnnotationLayer.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/annotations/AnnotationLayer.tsx:147](../src/plugins/annotations/AnnotationLayer.tsx#L147) | button | title={annotation.body \|\| '双击打开注释'}；aria-label={`双击打开注释${annotation.body ? `：${annotation.body.slice(0, 40)}` : ''}`} | onPointerDown、onClick、onDoubleClick | type=button |

### src/plugins/annotations/AnnotationPopup.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/annotations/AnnotationPopup.tsx:126](../src/plugins/annotations/AnnotationPopup.tsx#L126) | FloatingPanel | title=注释 | onActivate、onCommit、onClose |  |
| [src/plugins/annotations/AnnotationPopup.tsx:139](../src/plugins/annotations/AnnotationPopup.tsx#L139) | IconButton | label=删除注释 | onClick |  |
| [src/plugins/annotations/AnnotationPopup.tsx:150](../src/plugins/annotations/AnnotationPopup.tsx#L150) | textarea | aria-label=注释正文；placeholder=输入注释内容… | onCompositionStart、onCompositionEnd、onChange、onBlur | maxLength={200_000} |

### src/plugins/book-library/BookLibraryHome.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/book-library/BookLibraryHome.tsx:155](../src/plugins/book-library/BookLibraryHome.tsx#L155) | section | aria-label=Echo-8 书库 | onKeyDown | tabIndex={-1} |
| [src/plugins/book-library/BookLibraryHome.tsx:185](../src/plugins/book-library/BookLibraryHome.tsx#L185) | button | 退出 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/book-library/BookLibraryHome.tsx:193](../src/plugins/book-library/BookLibraryHome.tsx#L193) | button | 登录 | onClick | type=button |
| [src/plugins/book-library/BookLibraryHome.tsx:207](../src/plugins/book-library/BookLibraryHome.tsx#L207) | button | aria-label=新建空白书籍；title=新建空白书籍 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/book-library/BookLibraryHome.tsx:218](../src/plugins/book-library/BookLibraryHome.tsx#L218) | button | aria-label=打开本地书籍；title=打开本地书籍 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/book-library/BookLibraryHome.tsx:230](../src/plugins/book-library/BookLibraryHome.tsx#L230) | input | 本地书籍 | onChange | type=file；accept={PROJECT_OPEN_ACCEPT} |
| [src/plugins/book-library/BookLibraryHome.tsx:247](../src/plugins/book-library/BookLibraryHome.tsx#L247) | button | aria-label=刷新云端书籍；title=刷新云端书籍 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/book-library/BookLibraryHome.tsx:269](../src/plugins/book-library/BookLibraryHome.tsx#L269) | button | 由父级或调用方提供 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/book-library/BookLibraryHome.tsx:280](../src/plugins/book-library/BookLibraryHome.tsx#L280) | button | … | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/book-library/BookLibraryHome.tsx:297](../src/plugins/book-library/BookLibraryHome.tsx#L297) | button | 由父级或调用方提供 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/book-library/BookLibraryHome.tsx:309](../src/plugins/book-library/BookLibraryHome.tsx#L309) | div | · | onClick |  |
| [src/plugins/book-library/BookLibraryHome.tsx:323](../src/plugins/book-library/BookLibraryHome.tsx#L323) | input | aria-label={`修改书籍名称：${project.name}`} | onBlur、onChange、onKeyDown | disabled={busy === `rename:${project.id}`}；maxLength={120} |
| [src/plugins/book-library/BookLibraryHome.tsx:340](../src/plugins/book-library/BookLibraryHome.tsx#L340) | button | aria-label={`重命名书籍：${project.name}`}；title=双击修改名称 | onDoubleClick、onKeyDown | type=button；disabled={Boolean(busy)} |
| [src/plugins/book-library/BookLibraryHome.tsx:355](../src/plugins/book-library/BookLibraryHome.tsx#L355) | button | aria-label={`${project.id === cloud.activeProjectId ? '继续' : '打开'}书籍：${project.name}`}；title={project.id === cloud.activeProjectId ? '继续当前书籍' : '打开书籍'} | onClick | type=button；disabled={Boolean(busy) \|\| editing} |
| [src/plugins/book-library/BookLibraryHome.tsx:363](../src/plugins/book-library/BookLibraryHome.tsx#L363) | button | aria-label={`删除书籍：${project.name}`}；title={`删除书籍：${project.name}`} | onClick | type=button；disabled={Boolean(busy) \|\| editing} |

### src/plugins/canvas-control/ControlPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/canvas-control/ControlPanel.tsx:75](../src/plugins/canvas-control/ControlPanel.tsx#L75) | FloatingPanel | title=画布控制 | onCommit、onActivate、onClose |  |
| [src/plugins/canvas-control/ControlPanel.tsx:83](../src/plugins/canvas-control/ControlPanel.tsx#L83) | button | 由父级或调用方提供 | onClick | type=button |
| [src/plugins/canvas-control/ControlPanel.tsx:88](../src/plugins/canvas-control/ControlPanel.tsx#L88) | button | 应用背景 | onClick | type=button |
| [src/plugins/canvas-control/ControlPanel.tsx:89](../src/plugins/canvas-control/ControlPanel.tsx#L89) | button | 放弃背景 | onClick | type=button |
| [src/plugins/canvas-control/ControlPanel.tsx:92](../src/plugins/canvas-control/ControlPanel.tsx#L92) | select | aria-label=画布生成方式 | onChange | disabled={busy} |
| [src/plugins/canvas-control/ControlPanel.tsx:98](../src/plugins/canvas-control/ControlPanel.tsx#L98) | select | aria-label=画布控制范围 | onChange | disabled={busy} |
| [src/plugins/canvas-control/ControlPanel.tsx:113](../src/plugins/canvas-control/ControlPanel.tsx#L113) | button | 定位本批新对象 | onClick | type=button |
| [src/plugins/canvas-control/ControlPanel.tsx:124](../src/plugins/canvas-control/ControlPanel.tsx#L124) | input | 由父级或调用方提供 | onChange | type=checkbox；disabled={busy} |
| [src/plugins/canvas-control/ControlPanel.tsx:128](../src/plugins/canvas-control/ControlPanel.tsx#L128) | summary | 删除将影响 条关联连线 | 原生控件 |  |
| [src/plugins/canvas-control/ControlPanel.tsx:133](../src/plugins/canvas-control/ControlPanel.tsx#L133) | input | 由父级或调用方提供 | onChange | type=checkbox；disabled={busy} |
| [src/plugins/canvas-control/ControlPanel.tsx:138](../src/plugins/canvas-control/ControlPanel.tsx#L138) | input | aria-label={`第 ${index + 1} 项新建标题`} | onChange | type=text；maxLength={300}；disabled={busy} |
| [src/plugins/canvas-control/ControlPanel.tsx:149](../src/plugins/canvas-control/ControlPanel.tsx#L149) | select | aria-label=选择待应用计划 | onChange | disabled={busy} |
| [src/plugins/canvas-control/ControlPanel.tsx:154](../src/plugins/canvas-control/ControlPanel.tsx#L154) | button | 全选 | onClick | disabled={busy \|\| allSelected} |
| [src/plugins/canvas-control/ControlPanel.tsx:155](../src/plugins/canvas-control/ControlPanel.tsx#L155) | button | 取消全选 | onClick | disabled={busy \|\| !selectedItems.length} |
| [src/plugins/canvas-control/ControlPanel.tsx:159](../src/plugins/canvas-control/ControlPanel.tsx#L159) | button | 一键避开重名 | onClick | disabled={busy} |
| [src/plugins/canvas-control/ControlPanel.tsx:161](../src/plugins/canvas-control/ControlPanel.tsx#L161) | button | 由父级或调用方提供 | onClick | disabled={busy \|\| !selectedItems.length} |
| [src/plugins/canvas-control/ControlPanel.tsx:161](../src/plugins/canvas-control/ControlPanel.tsx#L161) | button | 放弃 | onClick | disabled={busy} |
| [src/plugins/canvas-control/ControlPanel.tsx:191](../src/plugins/canvas-control/ControlPanel.tsx#L191) | summary | 局部替换 · 修订 · 位置 · 删除 字符 | 原生控件 |  |
| [src/plugins/canvas-control/ControlPanel.tsx:193](../src/plugins/canvas-control/ControlPanel.tsx#L193) | summary | 由父级或调用方提供 | 原生控件 |  |

### src/plugins/canvas/CanvasSurface.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/canvas/CanvasSurface.tsx:1605](../src/plugins/canvas/CanvasSurface.tsx#L1605) | div | aria-label=Echo-8 无限画布 | onPointerDown、onContextMenu、onPointerEnter、onPointerMove、onPointerUpCapture、onPointerLeave、onPointerUp、onKeyDown、onPointerCancel、onLostPointerCapture、onDragEnter、onDragOver、onDragLeave、onDrop | tabIndex={-1} |

### src/plugins/canvas/CanvasToolActions.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/canvas/CanvasToolActions.tsx:44](../src/plugins/canvas/CanvasToolActions.tsx#L44) | IconButton | label={selectLabel} | onClick |  |
| [src/plugins/canvas/CanvasToolActions.tsx:51](../src/plugins/canvas/CanvasToolActions.tsx#L51) | IconButton | label={handLabel} | onClick |  |

### src/plugins/canvas/CanvasToolbarStatus.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/canvas/CanvasToolbarStatus.tsx:89](../src/plugins/canvas/CanvasToolbarStatus.tsx#L89) | input | aria-label={`画布缩放 ${Math.round(camera.zoom * 100)}%`} | onFocus、onChange、onBlur、onKeyDown、onDoubleClick | type=text |

### src/plugins/clipboard/ClipboardActions.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/clipboard/ClipboardActions.tsx:50](../src/plugins/clipboard/ClipboardActions.tsx#L50) | IconButton | label={copyLabel} | onClick | disabled={!hasSelection} |
| [src/plugins/clipboard/ClipboardActions.tsx:51](../src/plugins/clipboard/ClipboardActions.tsx#L51) | IconButton | label={cutLabel} | onClick | disabled={!hasSelection} |
| [src/plugins/clipboard/ClipboardActions.tsx:52](../src/plugins/clipboard/ClipboardActions.tsx#L52) | IconButton | label={pasteLabel} | onClick | disabled={!clipboard.hasContent} |

### src/plugins/cloud-sync/CloudProjectDeleteDialog.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/cloud-sync/CloudProjectDeleteDialog.tsx:55](../src/plugins/cloud-sync/CloudProjectDeleteDialog.tsx#L55) | ConfirmationDialog | title=删除这本云端书籍？ | onCancel、onConfirm |  |

### src/plugins/cloud-sync/CloudSyncPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:78](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L78) | SettingsPageHeader | title=云同步；closeLabel=关闭云同步 | onClose |  |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:81](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L81) | IconButton | label=立即保存到云端 | onClick | disabled={Boolean(busy) \|\| !state.activeProjectId \|\| state.phase === 'read-only'} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:90](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L90) | button | 重新连接 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:96](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L96) | IconButton | label=退出账户 | onClick | disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:121](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L121) | button | 使用本机快捷键 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:122](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L122) | button | 使用账号快捷键 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:130](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L130) | button | 使用本机保存设置 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:131](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L131) | button | 使用账号保存设置 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:132](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L132) | button | 同步保存设置 | onClick | type=button；disabled={Boolean(busy) \|\| !state.activeInstallationId} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:147](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L147) | button | 由父级或调用方提供 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:167](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L167) | button | … | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:188](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L188) | form | aria-label=另存到云端 | onSubmit |  |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:198](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L198) | input | placeholder=输入云端书籍名称 | onChange | maxLength={120}；disabled={processing} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:201](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L201) | button | 由父级或调用方提供 | 原生控件 | type=submit；disabled={processing \|\| !newProjectName.trim()} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:214](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L214) | button | 由父级或调用方提供 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:229](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L229) | IconButton | label=刷新云端书籍 | onClick | disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:248](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L248) | input | aria-label={`修改书籍名称：${project.name}`} | onBlur、onChange、onKeyDown | disabled={busy === `rename:${project.id}`}；maxLength={120} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:265](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L265) | button | aria-label={`重命名书籍：${project.name}`}；title=双击修改名称 | onDoubleClick、onKeyDown | type=button；disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:280](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L280) | button | aria-label={`${project.id === state.activeProjectId ? '当前书籍' : '打开书籍'}：${project.name}`}；title={project.id === state.activeProjectId ? '当前书籍' : '打开书籍'} | onClick | type=button；disabled={Boolean(busy) \|\| editing} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:292](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L292) | button | aria-label={`删除书籍：${project.name}`}；title={`删除书籍：${project.name}`} | onClick | type=button；disabled={Boolean(busy) \|\| editing} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:314](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L314) | button | 由父级或调用方提供 | onClick | type=button；disabled={Boolean(busy)} |
| [src/plugins/cloud-sync/CloudSyncPanel.tsx:325](../src/plugins/cloud-sync/CloudSyncPanel.tsx#L325) | button | 由父级或调用方提供 | onClick | type=button；disabled={Boolean(busy)} |

### src/plugins/cloud-sync/CloudSyncStatus.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/cloud-sync/CloudSyncStatus.tsx:31](../src/plugins/cloud-sync/CloudSyncStatus.tsx#L31) | button | title={`返回首页 · 云同步：${statusTitle(state)}`}；aria-label=返回首页 | onClick | type=button |

### src/plugins/command-palette/CommandPalette.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/command-palette/CommandPalette.tsx:80](../src/plugins/command-palette/CommandPalette.tsx#L80) | div | ⌕ Esc ↑↓ 选择 Enter 执行 个命令 | onMouseDown | role=presentation |
| [src/plugins/command-palette/CommandPalette.tsx:90](../src/plugins/command-palette/CommandPalette.tsx#L90) | input | placeholder=输入功能、命令或关键词…；aria-label=搜索命令 | onChange、onKeyDown |  |
| [src/plugins/command-palette/CommandPalette.tsx:126](../src/plugins/command-palette/CommandPalette.tsx#L126) | button | 由父级或调用方提供 | onMouseEnter、onClick | type=button；role=option |

### src/plugins/connections/ConnectionControlDialog.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/connections/ConnectionControlDialog.tsx:11](../src/plugins/connections/ConnectionControlDialog.tsx#L11) | ConnectionControlForm | 由父级或调用方提供 | onClose |  |
| [src/plugins/connections/ConnectionControlDialog.tsx:18](../src/plugins/connections/ConnectionControlDialog.tsx#L18) | div | 连线属性 拖动箭头可更换循环起点。 连线用途 任务依赖 循环回退 取消 保存连线属性 | onPointerDown |  |
| [src/plugins/connections/ConnectionControlDialog.tsx:18](../src/plugins/connections/ConnectionControlDialog.tsx#L18) | section | 连线属性 拖动箭头可更换循环起点。 连线用途 任务依赖 循环回退 取消 保存连线属性 | onPointerDown、onKeyDown | role=dialog |
| [src/plugins/connections/ConnectionControlDialog.tsx:19](../src/plugins/connections/ConnectionControlDialog.tsx#L19) | IconButton | label=关闭连线属性 | onClick | disabled={busy} |
| [src/plugins/connections/ConnectionControlDialog.tsx:20](../src/plugins/connections/ConnectionControlDialog.tsx#L20) | form | 连线用途 任务依赖 循环回退 取消 保存连线属性 | onSubmit |  |
| [src/plugins/connections/ConnectionControlDialog.tsx:21](../src/plugins/connections/ConnectionControlDialog.tsx#L21) | select | aria-label=连线用途 | onChange |  |
| [src/plugins/connections/ConnectionControlDialog.tsx:23](../src/plugins/connections/ConnectionControlDialog.tsx#L23) | select | aria-label=轮数来源 | onChange |  |
| [src/plugins/connections/ConnectionControlDialog.tsx:24](../src/plugins/connections/ConnectionControlDialog.tsx#L24) | select | aria-label=轮数文本 | onChange |  |
| [src/plugins/connections/ConnectionControlDialog.tsx:24](../src/plugins/connections/ConnectionControlDialog.tsx#L24) | input | aria-label=最多循环轮数 | onChange | type=number；min={1}；max={10}；step={1} |
| [src/plugins/connections/ConnectionControlDialog.tsx:28](../src/plugins/connections/ConnectionControlDialog.tsx#L28) | button | 取消 | onClick | type=button；disabled={busy} |
| [src/plugins/connections/ConnectionControlDialog.tsx:28](../src/plugins/connections/ConnectionControlDialog.tsx#L28) | button | 保存连线属性 | 原生控件 | type=submit；disabled={busy} |

### src/plugins/connections/ConnectionJunctionMarkers.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/connections/ConnectionJunctionMarkers.tsx:62](../src/plugins/connections/ConnectionJunctionMarkers.tsx#L62) | g | 由父级或调用方提供 | onPointerLeave、onDoubleClick、onKeyDown、onPointerMove、onPointerUp、onPointerCancel、onLostPointerCapture | tabIndex={-1} |
| [src/plugins/connections/ConnectionJunctionMarkers.tsx:82](../src/plugins/connections/ConnectionJunctionMarkers.tsx#L82) | g | aria-label={`连接中转点 ${index + 1}`} | onPointerDown、onPointerEnter、onPointerLeave、onKeyDown | role=button；tabIndex={0} |
| [src/plugins/connections/ConnectionJunctionMarkers.tsx:108](../src/plugins/connections/ConnectionJunctionMarkers.tsx#L108) | rect | 拖动圆点移动；拖动上方加号拉线；Delete 删除并恢复节点连接 | onPointerDown |  |
| [src/plugins/connections/ConnectionJunctionMarkers.tsx:112](../src/plugins/connections/ConnectionJunctionMarkers.tsx#L112) | g | aria-label=从中转点拉出连接线 | onPointerDown、onPointerMove、onPointerUp、onPointerCancel、onLostPointerCapture | role=button；tabIndex={0} |

### src/plugins/connections/ConnectionLayer.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/connections/ConnectionLayer.tsx:766](../src/plugins/connections/ConnectionLayer.tsx#L766) | svg | aria-label=节点连线 | onPointerDownCapture、onPointerMove、onPointerUp、onPointerCancel、onLostPointerCapture、onKeyDown、onPointerLeave、onDoubleClickCapture、onDoubleClick、onContextMenu |  |
| [src/plugins/connections/ConnectionLayer.tsx:954](../src/plugins/connections/ConnectionLayer.tsx#L954) | path | aria-label=拖动箭头重新连接 | onPointerEnter、onPointerLeave、onPointerDown | tabIndex={-1} |
| [src/plugins/connections/ConnectionLayer.tsx:965](../src/plugins/connections/ConnectionLayer.tsx#L965) | path | aria-label={`${isSelected ? '已选中，' : ''}节点连线${connection.label ? `：${connection.label}` : ''}；双击或按 F2 编辑文字；重叠时重复单击切换`} | onPointerEnter、onPointerLeave、onDoubleClick、onKeyDown | tabIndex={0}；role=button |
| [src/plugins/connections/ConnectionLayer.tsx:1004](../src/plugins/connections/ConnectionLayer.tsx#L1004) | path | aria-label=拖动箭头重新连接 | onPointerEnter、onPointerLeave、onPointerDown | tabIndex={-1} |
| [src/plugins/connections/ConnectionLayer.tsx:1057](../src/plugins/connections/ConnectionLayer.tsx#L1057) | textarea | aria-label=连接文字 | onChange、onPointerDown、onDoubleClick、onBlur、onKeyDown | maxLength={MAX_CONNECTION_LABEL_LENGTH} |
| [src/plugins/connections/ConnectionLayer.tsx:1100](../src/plugins/connections/ConnectionLayer.tsx#L1100) | foreignObject | 由父级或调用方提供 | onDoubleClick |  |
| [src/plugins/connections/ConnectionLayer.tsx:1135](../src/plugins/connections/ConnectionLayer.tsx#L1135) | button | aria-label=调整连接文字框大小；title=拖动调整连接文字框大小 | onPointerDown、onDoubleClick | type=button |
| [src/plugins/connections/ConnectionLayer.tsx:1160](../src/plugins/connections/ConnectionLayer.tsx#L1160) | svg | aria-label=循环线高度 | onPointerDownCapture、onPointerMove、onPointerUp、onPointerCancel、onLostPointerCapture、onKeyDown | role=group |
| [src/plugins/connections/ConnectionLayer.tsx:1168](../src/plugins/connections/ConnectionLayer.tsx#L1168) | LoopHeightHandle | 由父级或调用方提供 | onBegin |  |

### src/plugins/connections/ConnectionToolbarAction.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/connections/ConnectionToolbarAction.tsx:40](../src/plugins/connections/ConnectionToolbarAction.tsx#L40) | IconButton | label={primaryLabel} | onClick | disabled={!state.ready} |
| [src/plugins/connections/ConnectionToolbarAction.tsx:41](../src/plugins/connections/ConnectionToolbarAction.tsx#L41) | IconButton | label={state.bodyRemoves ? '断开正文连接' : '正文连接'} | onClick | role=menuitem；disabled={!state.body} |
| [src/plugins/connections/ConnectionToolbarAction.tsx:42](../src/plugins/connections/ConnectionToolbarAction.tsx#L42) | IconButton | label={state.titleRemoves ? '断开标题连接' : '标题连接'} | onClick | role=menuitem；disabled={!state.title} |
| [src/plugins/connections/ConnectionToolbarAction.tsx:43](../src/plugins/connections/ConnectionToolbarAction.tsx#L43) | IconButton | label={state.removesJunction ? '删除中转点' : '创建中转点'} | onClick | role=menuitem；disabled={!state.junction} |
| [src/plugins/connections/ConnectionToolbarAction.tsx:44](../src/plugins/connections/ConnectionToolbarAction.tsx#L44) | IconButton | label=连线属性 | onClick | role=menuitem |

### src/plugins/connections/LoopHeightHandle.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/connections/LoopHeightHandle.tsx:40](../src/plugins/connections/LoopHeightHandle.tsx#L40) | g | aria-label=调整循环线高度 | onPointerDown、onDoubleClick、onKeyDown | role=button；tabIndex={0} |

### src/plugins/diagnostic-center/DiagnosticCenterPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/diagnostic-center/DiagnosticCenterPanel.tsx:69](../src/plugins/diagnostic-center/DiagnosticCenterPanel.tsx#L69) | SettingsPageHeader | title=内核与诊断；closeLabel=关闭诊断中心 | onClose |  |
| [src/plugins/diagnostic-center/DiagnosticCenterPanel.tsx:72](../src/plugins/diagnostic-center/DiagnosticCenterPanel.tsx#L72) | button | 运行概览 | onClick | type=button |
| [src/plugins/diagnostic-center/DiagnosticCenterPanel.tsx:73](../src/plugins/diagnostic-center/DiagnosticCenterPanel.tsx#L73) | button | 实时操作日志 | onClick | type=button |
| [src/plugins/diagnostic-center/DiagnosticCenterPanel.tsx:114](../src/plugins/diagnostic-center/DiagnosticCenterPanel.tsx#L114) | summary | 详细运行信息 | 原生控件 |  |

### src/plugins/diagnostic-center/OperationLogPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/diagnostic-center/OperationLogPanel.tsx:124](../src/plugins/diagnostic-center/OperationLogPanel.tsx#L124) | select | aria-label=筛选操作日志 | onChange |  |
| [src/plugins/diagnostic-center/OperationLogPanel.tsx:128](../src/plugins/diagnostic-center/OperationLogPanel.tsx#L128) | button | 清除同轮筛选 | onClick | type=button |
| [src/plugins/diagnostic-center/OperationLogPanel.tsx:133](../src/plugins/diagnostic-center/OperationLogPanel.tsx#L133) | OperationRow | 由父级或调用方提供 | onRelated |  |
| [src/plugins/diagnostic-center/OperationLogPanel.tsx:135](../src/plugins/diagnostic-center/OperationLogPanel.tsx#L135) | button | 加载更多 | onClick | type=button |
| [src/plugins/diagnostic-center/OperationLogPanel.tsx:170](../src/plugins/diagnostic-center/OperationLogPanel.tsx#L170) | button | 查看同轮 | onClick | type=button |
| [src/plugins/diagnostic-center/OperationLogPanel.tsx:173](../src/plugins/diagnostic-center/OperationLogPanel.tsx#L173) | summary | 步骤与执行详情 | 原生控件 |  |

### src/plugins/editor/EditorAssistOverlays.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/editor/EditorAssistOverlays.tsx:174](../src/plugins/editor/EditorAssistOverlays.tsx#L174) | button | title={record.body \|\| '双击打开注释'}；aria-label={`双击打开注释${record.body ? `：${record.body.slice(0, 40)}` : ''}`} | onPointerDown、onClick、onDoubleClick | type=button |
| [src/plugins/editor/EditorAssistOverlays.tsx:249](../src/plugins/editor/EditorAssistOverlays.tsx#L249) | button | 由父级或调用方提供 | onPointerDown、onClick | type=button |
| [src/plugins/editor/EditorAssistOverlays.tsx:266](../src/plugins/editor/EditorAssistOverlays.tsx#L266) | button | 由父级或调用方提供 | onPointerDown、onClick | type=button |
| [src/plugins/editor/EditorAssistOverlays.tsx:287](../src/plugins/editor/EditorAssistOverlays.tsx#L287) | button | 由父级或调用方提供 | onPointerDown、onPointerEnter、onClick | type=button；role=option |

### src/plugins/editor/EditorDock.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/editor/EditorDock.tsx:87](../src/plugins/editor/EditorDock.tsx#L87) | DockResizeHandle | 由父级或调用方提供 | onPreview |  |
| [src/plugins/editor/EditorDock.tsx:101](../src/plugins/editor/EditorDock.tsx#L101) | EditorPane | 由父级或调用方提供 | onBodyPreview、onBodyEdit、onRename、onTitleInput、onFormat、onFormatBrush、onClearFormat、onSelection、onWindowChange、onClose |  |
| [src/plugins/editor/EditorDock.tsx:131](../src/plugins/editor/EditorDock.tsx#L131) | PaneResizeHandle | 由父级或调用方提供 | onDockPreview、onPreview |  |
| [src/plugins/editor/EditorDock.tsx:175](../src/plugins/editor/EditorDock.tsx#L175) | div | 已达三个编辑区上限 选择一个已打开的编辑区，替换为“ ”。 | onPointerDown |  |
| [src/plugins/editor/EditorDock.tsx:176](../src/plugins/editor/EditorDock.tsx#L176) | section | 已达三个编辑区上限 选择一个已打开的编辑区，替换为“ ”。 | onPointerDown | role=dialog |
| [src/plugins/editor/EditorDock.tsx:188](../src/plugins/editor/EditorDock.tsx#L188) | IconButton | label=取消替换 | onClick |  |
| [src/plugins/editor/EditorDock.tsx:192](../src/plugins/editor/EditorDock.tsx#L192) | button | 编辑区 | onClick | type=button |
| [src/plugins/editor/EditorDock.tsx:265](../src/plugins/editor/EditorDock.tsx#L265) | section | aria-label=沉浸式写作 | onKeyDown | tabIndex={-1} |
| [src/plugins/editor/EditorDock.tsx:279](../src/plugins/editor/EditorDock.tsx#L279) | IconButton | label=在当前光标位置添加注释 | onPointerDown、onClick | disabled={!annotationAvailable} |
| [src/plugins/editor/EditorDock.tsx:287](../src/plugins/editor/EditorDock.tsx#L287) | IconButton | label=退出沉浸写作 | onClick |  |
| [src/plugins/editor/EditorDock.tsx:290](../src/plugins/editor/EditorDock.tsx#L290) | EditorPane | 由父级或调用方提供 | onBodyPreview、onBodyEdit、onRename、onTitleInput、onFormat、onSelection、onWindowChange |  |
| [src/plugins/editor/EditorDock.tsx:406](../src/plugins/editor/EditorDock.tsx#L406) | article | 由父级或调用方提供 | onFocusCapture |  |
| [src/plugins/editor/EditorDock.tsx:417](../src/plugins/editor/EditorDock.tsx#L417) | input | aria-label=节点标题；title={document.title} | onFocus、onCompositionStart、onCompositionEnd、onChange、onBlur |  |
| [src/plugins/editor/EditorDock.tsx:456](../src/plugins/editor/EditorDock.tsx#L456) | IconButton | label={textExportState.renameRequired ? '节点标题已修改：点击重新选择导出文件名' : textExportState.dirty ? '导出当前文字节点（有未导出修改）' : '导出当前文字节点（已导出）'} | onClick | disabled={!exportAvailable} |
| [src/plugins/editor/EditorDock.tsx:465](../src/plugins/editor/EditorDock.tsx#L465) | IconButton | label=关闭编辑器 | onClick |  |
| [src/plugins/editor/EditorDock.tsx:480](../src/plugins/editor/EditorDock.tsx#L480) | FormatBar | 由父级或调用方提供 | onBrush、onClearFormat、onEnterImmersive、onChange |  |
| [src/plugins/editor/EditorDock.tsx:499](../src/plugins/editor/EditorDock.tsx#L499) | LargeDocumentEditor | 由父级或调用方提供 | onWindowChange、onPreview、onEdit、onSelection |  |
| [src/plugins/editor/EditorDock.tsx:510](../src/plugins/editor/EditorDock.tsx#L510) | PlainTextWritingArea | label={`${document.title} 正文`} | onPreview、onEdit、onSelection |  |
| [src/plugins/editor/EditorDock.tsx:569](../src/plugins/editor/EditorDock.tsx#L569) | PlainTextWritingArea | label={`${document.title} 正文第 ${page} 页`} | onPreview、onEdit、onSelection、onWindowBoundary |  |

### src/plugins/editor/EditorFormatBar.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/editor/EditorFormatBar.tsx:61](../src/plugins/editor/EditorFormatBar.tsx#L61) | IconButton | label={brushActive ? '取消格式刷；双击清除全部正文格式' : '格式刷：选中源文字后单击，再选中目标文字；双击清除全部正文格式'} | onPointerDown、onClick、onDoubleClick |  |
| [src/plugins/editor/EditorFormatBar.tsx:70](../src/plugins/editor/EditorFormatBar.tsx#L70) | FormatSelect | label=字号 | onChange |  |
| [src/plugins/editor/EditorFormatBar.tsx:71](../src/plugins/editor/EditorFormatBar.tsx#L71) | FormatSelect | label=字重 | onChange |  |
| [src/plugins/editor/EditorFormatBar.tsx:72](../src/plugins/editor/EditorFormatBar.tsx#L72) | FormatSelect | label=行距 | onChange |  |
| [src/plugins/editor/EditorFormatBar.tsx:73](../src/plugins/editor/EditorFormatBar.tsx#L73) | FormatSelect | label=字距 | onChange |  |
| [src/plugins/editor/EditorFormatBar.tsx:74](../src/plugins/editor/EditorFormatBar.tsx#L74) | FormatSelect | label=首行缩进 | onChange |  |
| [src/plugins/editor/EditorFormatBar.tsx:75](../src/plugins/editor/EditorFormatBar.tsx#L75) | FormatSelect | label=段后空行 | onChange |  |
| [src/plugins/editor/EditorFormatBar.tsx:78](../src/plugins/editor/EditorFormatBar.tsx#L78) | ColorPickerTrigger | label=文字颜色 | onPreview、onCommit、onCancel |  |
| [src/plugins/editor/EditorFormatBar.tsx:98](../src/plugins/editor/EditorFormatBar.tsx#L98) | IconButton | label={correctionStatusLabel(textAssist)} | onClick |  |
| [src/plugins/editor/EditorFormatBar.tsx:106](../src/plugins/editor/EditorFormatBar.tsx#L106) | IconButton | label={textAssist.settings.completionEnabled ? '文字补全已开启，点击关闭' : '文字补全已关闭，点击开启'} | onClick |  |
| [src/plugins/editor/EditorFormatBar.tsx:116](../src/plugins/editor/EditorFormatBar.tsx#L116) | IconButton | label=进入沉浸式写作 | onClick |  |
| [src/plugins/editor/EditorFormatBar.tsx:210](../src/plugins/editor/EditorFormatBar.tsx#L210) | select | aria-label={label} | onChange |  |

### src/plugins/editor/EditorResizeHandles.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/editor/EditorResizeHandles.tsx:54](../src/plugins/editor/EditorResizeHandles.tsx#L54) | div | aria-label=调整文本编辑区宽度 | onPointerDown、onPointerMove、onPointerUp、onPointerCancel、onKeyDown | role=separator；tabIndex={0} |
| [src/plugins/editor/EditorResizeHandles.tsx:171](../src/plugins/editor/EditorResizeHandles.tsx#L171) | div | aria-label={`调整第 ${dividerIndex + 1} 与第 ${dividerIndex + 2} 个编辑器宽度`} | onPointerDown、onPointerMove、onPointerUp、onPointerCancel、onKeyDown | role=separator；tabIndex={0} |

### src/plugins/editor/EditorWritingArea.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/editor/EditorWritingArea.tsx:939](../src/plugins/editor/EditorWritingArea.tsx#L939) | div | aria-label={label} | onBeforeInput、onInput、onCopy、onCut、onPaste、onKeyDown、onPointerDown、onCompositionStart、onCompositionEnd、onFocus、onBlur、onSelect、onKeyUp、onPointerUp、onDragStart、onDragEnd、onScroll、onDragOver、onDrop | role=textbox |
| [src/plugins/editor/EditorWritingArea.tsx:1145](../src/plugins/editor/EditorWritingArea.tsx#L1145) | TextAssistMenuView | 由父级或调用方提供 | onChooseCompletion、onChooseCorrection、onChooseReference、onActiveCompletion |  |

### src/plugins/groups/GroupActions.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/groups/GroupActions.tsx:32](../src/plugins/groups/GroupActions.tsx#L32) | IconButton | label={label} | onClick | disabled={!ready} |
| [src/plugins/groups/GroupActions.tsx:33](../src/plugins/groups/GroupActions.tsx#L33) | IconButton | label=群组管理 | onClick |  |

### src/plugins/groups/GroupLayer.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/groups/GroupLayer.tsx:419](../src/plugins/groups/GroupLayer.tsx#L419) | div | aria-label=群组图层 | onPointerEnter、onPointerMove、onPointerLeave |  |
| [src/plugins/groups/GroupLayer.tsx:459](../src/plugins/groups/GroupLayer.tsx#L459) | section | aria-label={`群组：${group.title}，包含 ${members.length} 个节点`} | onPointerDown、onPointerMove、onPointerUp、onPointerCancel、onLostPointerCapture、onPointerEnter、onPointerLeave、onKeyDown | role=button；tabIndex={0} |
| [src/plugins/groups/GroupLayer.tsx:492](../src/plugins/groups/GroupLayer.tsx#L492) | button | aria-label={`从群组${side === 'left' ? '左' : '右'}侧连接`}；title=拖动连接到节点、群组或中转点 | onPointerDown、onPointerMove、onPointerUp、onPointerCancel、onLostPointerCapture | type=button |
| [src/plugins/groups/GroupLayer.tsx:527](../src/plugins/groups/GroupLayer.tsx#L527) | div | 由父级或调用方提供 | onPointerDown、onClick、onDoubleClick、onKeyDown |  |
| [src/plugins/groups/GroupLayer.tsx:530](../src/plugins/groups/GroupLayer.tsx#L530) | form | aria-label={`修改群组 ${number} 名称`} | onSubmit |  |
| [src/plugins/groups/GroupLayer.tsx:531](../src/plugins/groups/GroupLayer.tsx#L531) | input | aria-label={`群组 ${number} 名称`} | onChange | maxLength={300}；disabled={busy} |
| [src/plugins/groups/GroupLayer.tsx:533](../src/plugins/groups/GroupLayer.tsx#L533) | IconButton | label=保存群组名称 | onClick | disabled={busy \|\| !edit.title.trim()} |
| [src/plugins/groups/GroupLayer.tsx:534](../src/plugins/groups/GroupLayer.tsx#L534) | IconButton | label=取消修改群组名称 | onClick | disabled={busy} |
| [src/plugins/groups/GroupLayer.tsx:536](../src/plugins/groups/GroupLayer.tsx#L536) | button | aria-label={`修改群组名称：${group.title}`}；title={`${group.title} · ${group.memberIds.length} 个节点 · 群组 ${number}。点击修改名称`} | onClick | type=button |

### src/plugins/groups/GroupMembershipPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/groups/GroupMembershipPanel.tsx:136](../src/plugins/groups/GroupMembershipPanel.tsx#L136) | div | 群组成员 群组管理 | onPointerDown |  |
| [src/plugins/groups/GroupMembershipPanel.tsx:148](../src/plugins/groups/GroupMembershipPanel.tsx#L148) | IconButton | label=关闭群组成员管理 | onClick |  |
| [src/plugins/groups/GroupMembershipPanel.tsx:152](../src/plugins/groups/GroupMembershipPanel.tsx#L152) | form | 新群组名称 将选中 个节点建组 | onSubmit |  |
| [src/plugins/groups/GroupMembershipPanel.tsx:156](../src/plugins/groups/GroupMembershipPanel.tsx#L156) | input | aria-label=新群组名称；placeholder=例如：人物组 | onChange | maxLength={300} |
| [src/plugins/groups/GroupMembershipPanel.tsx:157](../src/plugins/groups/GroupMembershipPanel.tsx#L157) | button | 将选中 个节点建组 | 原生控件 | type=submit |
| [src/plugins/groups/GroupMembershipPanel.tsx:159](../src/plugins/groups/GroupMembershipPanel.tsx#L159) | form | aria-label={`管理群组 ${group.title}`} | onSubmit |  |
| [src/plugins/groups/GroupMembershipPanel.tsx:164](../src/plugins/groups/GroupMembershipPanel.tsx#L164) | input | aria-label={`群组 ${groupNumber.get(group.id)} 名称`} | onChange | maxLength={300} |
| [src/plugins/groups/GroupMembershipPanel.tsx:166](../src/plugins/groups/GroupMembershipPanel.tsx#L166) | button | 保存名称 | 原生控件 | type=submit |
| [src/plugins/groups/GroupMembershipPanel.tsx:167](../src/plugins/groups/GroupMembershipPanel.tsx#L167) | button | 定位 | onClick | type=button |
| [src/plugins/groups/GroupMembershipPanel.tsx:177](../src/plugins/groups/GroupMembershipPanel.tsx#L177) | button | 个节点 | onClick | type=button |
| [src/plugins/groups/GroupMembershipPanel.tsx:193](../src/plugins/groups/GroupMembershipPanel.tsx#L193) | button | 踢出选中节点 | onClick | type=button |
| [src/plugins/groups/GroupMembershipPanel.tsx:206](../src/plugins/groups/GroupMembershipPanel.tsx#L206) | button | 踢出 | onClick | type=button |

### src/plugins/import-export/FilePanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/import-export/FilePanel.tsx:186](../src/plugins/import-export/FilePanel.tsx#L186) | SettingsPageHeader | title=书籍与恢复；closeLabel=关闭书籍与恢复面板 | onClose |  |
| [src/plugins/import-export/FilePanel.tsx:195](../src/plugins/import-export/FilePanel.tsx#L195) | IconButton | label={fileState?.cloudProjectActive ? '保存到云端' : '保存书籍'} | onClick | disabled={busy} |
| [src/plugins/import-export/FilePanel.tsx:202](../src/plugins/import-export/FilePanel.tsx#L202) | IconButton | label=另存本地副本 | onClick | disabled={busy} |
| [src/plugins/import-export/FilePanel.tsx:203](../src/plugins/import-export/FilePanel.tsx#L203) | IconButton | label=另存到云端 | onClick | disabled={busy} |
| [src/plugins/import-export/FilePanel.tsx:208](../src/plugins/import-export/FilePanel.tsx#L208) | IconButton | label=打开书籍 | onClick | disabled={busy} |
| [src/plugins/import-export/FilePanel.tsx:209](../src/plugins/import-export/FilePanel.tsx#L209) | input | 由父级或调用方提供 | onChange | type=file；accept={PROJECT_OPEN_ACCEPT} |
| [src/plugins/import-export/FilePanel.tsx:236](../src/plugins/import-export/FilePanel.tsx#L236) | IconButton | label=导出当前节点 | onClick | disabled={busy} |
| [src/plugins/import-export/FilePanel.tsx:237](../src/plugins/import-export/FilePanel.tsx#L237) | IconButton | label=将全画布节点分别导出为 TXT | onClick | disabled={busy} |
| [src/plugins/import-export/FilePanel.tsx:264](../src/plugins/import-export/FilePanel.tsx#L264) | select | aria-label=自动保存当前目标的间隔 | onChange | disabled={!persistence} |
| [src/plugins/import-export/FilePanel.tsx:298](../src/plugins/import-export/FilePanel.tsx#L298) | RecoveryManager | 书籍 · 压缩当前快照与校验和 纯文本导出 分块读取，不加载全部正文到编辑器 当前节点先导出标题段，再导出正文段；全画布先选择保存文件夹，每个节点生成一份以标题命名的 TXT。 自动保存 待合并日志 条 恢复点 个 自动保存当前目标 自动保存间隔随个人账号同步，换设备后恢复；未登录时仍在本机保留。 | onChanged | disabled={busy \|\| cleanupBusy \|\| persistence?.state === 'memory-only'} |
| [src/plugins/import-export/FilePanel.tsx:301](../src/plugins/import-export/FilePanel.tsx#L301) | IconButton | label=创建手动恢复点 | onClick | disabled={busy \|\| cleanupBusy} |
| [src/plugins/import-export/FilePanel.tsx:307](../src/plugins/import-export/FilePanel.tsx#L307) | button | 由父级或调用方提供 | onClick | type=button；disabled={cleanupBusy} |
| [src/plugins/import-export/FilePanel.tsx:427](../src/plugins/import-export/FilePanel.tsx#L427) | input | 由父级或调用方提供 | onChange | type=file；accept={PROJECT_OPEN_ACCEPT} |
| [src/plugins/import-export/FilePanel.tsx:458](../src/plugins/import-export/FilePanel.tsx#L458) | IconButton | label={isPicker ? '保存当前书籍' : '保存当前书籍并打开拖入的书籍'} | onClick |  |
| [src/plugins/import-export/FilePanel.tsx:471](../src/plugins/import-export/FilePanel.tsx#L471) | IconButton | label={ready ? '选择书籍文件' : isPicker ? '不保存，继续选择书籍' : '不保存，打开拖入的书籍'} | onClick |  |
| [src/plugins/import-export/FilePanel.tsx:483](../src/plugins/import-export/FilePanel.tsx#L483) | IconButton | label=选择书籍保存位置 | onClick |  |

### src/plugins/import-export/RecoveryManager.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/import-export/RecoveryManager.tsx:90](../src/plugins/import-export/RecoveryManager.tsx#L90) | select | aria-label=恢复副本自动保留数量 | onChange | disabled={busy \|\| !catalog} |
| [src/plugins/import-export/RecoveryManager.tsx:102](../src/plugins/import-export/RecoveryManager.tsx#L102) | button | 删除选中副本 | onClick | type=button；disabled={busy \|\| !selected.length} |
| [src/plugins/import-export/RecoveryManager.tsx:103](../src/plugins/import-export/RecoveryManager.tsx#L103) | button | 清空恢复副本 | onClick | type=button；disabled={busy \|\| !catalog?.totalCount} |
| [src/plugins/import-export/RecoveryManager.tsx:111](../src/plugins/import-export/RecoveryManager.tsx#L111) | button | 确认 | onClick | type=button；disabled={busy} |
| [src/plugins/import-export/RecoveryManager.tsx:112](../src/plugins/import-export/RecoveryManager.tsx#L112) | button | 取消 | onClick | type=button；disabled={working} |
| [src/plugins/import-export/RecoveryManager.tsx:118](../src/plugins/import-export/RecoveryManager.tsx#L118) | input | aria-label={`选择恢复副本：${point.label}`} | onChange | type=checkbox；disabled={busy} |
| [src/plugins/import-export/RecoveryManager.tsx:126](../src/plugins/import-export/RecoveryManager.tsx#L126) | IconButton | label={previewId === point.id ? '确认恢复' : '预览并恢复'} | onClick | disabled={busy \|\| previewId === point.id && preview?.id !== point.id} |
| [src/plugins/import-export/RecoveryManager.tsx:144](../src/plugins/import-export/RecoveryManager.tsx#L144) | IconButton | label={`删除恢复副本：${point.label}`} | onClick | disabled={busy} |
| [src/plugins/import-export/RecoveryManager.tsx:158](../src/plugins/import-export/RecoveryManager.tsx#L158) | button | 加载更多恢复副本 | onClick | type=button；disabled={busy} |

### src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx:96](../src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx#L96) | button | 关闭本地语义检索 | onClick | type=button |
| [src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx:99](../src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx#L99) | button | 取消当前任务 | onClick | type=button |
| [src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx:102](../src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx#L102) | button | 开启本机理解检索 | onClick | type=button |
| [src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx:109](../src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx#L109) | button | 由父级或调用方提供 | onClick | type=button |
| [src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx:118](../src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx#L118) | summary | 本地模型版本、优点与代价 | 原生控件 |  |
| [src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx:119](../src/plugins/local-semantic-provider/LocalSemanticProviderSettings.tsx#L119) | select | aria-label=本地语义模型 | onChange | disabled={busy} |

### src/plugins/minimap/Minimap.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/minimap/Minimap.tsx:31](../src/plugins/minimap/Minimap.tsx#L31) | IconButton | label={label} | onClick | disabled={!enabled} |
| [src/plugins/minimap/Minimap.tsx:129](../src/plugins/minimap/Minimap.tsx#L129) | svg | aria-label=小地图导航；单击色块聚焦，单击空白或拖动平移；方向键移动视图 | onContextMenu、onPointerDown、onPointerMove、onPointerUp、onPointerCancel、onLostPointerCapture、onKeyDown | tabIndex={0}；role=group |
| [src/plugins/minimap/Minimap.tsx:182](../src/plugins/minimap/Minimap.tsx#L182) | circle | 由父级或调用方提供 | onAnimationEnd |  |
| [src/plugins/minimap/Minimap.tsx:201](../src/plugins/minimap/Minimap.tsx#L201) | g | 由父级或调用方提供 | 展开：common |  |
| [src/plugins/minimap/Minimap.tsx:205](../src/plugins/minimap/Minimap.tsx#L205) | rect | 由父级或调用方提供 | 展开：common |  |
| [src/plugins/minimap/Minimap.tsx:216](../src/plugins/minimap/Minimap.tsx#L216) | rect | aria-label={`聚焦群组 ${index + 1}`} | onKeyDown | role=button；tabIndex={0} |

### src/plugins/palette/NodeTitleColorPicker.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/palette/NodeTitleColorPicker.tsx:92](../src/plugins/palette/NodeTitleColorPicker.tsx#L92) | div | 由父级或调用方提供 | onPointerDown |  |
| [src/plugins/palette/NodeTitleColorPicker.tsx:98](../src/plugins/palette/NodeTitleColorPicker.tsx#L98) | section | aria-label=颜色选择器 | onPointerDown、onKeyDown | role=dialog |
| [src/plugins/palette/NodeTitleColorPicker.tsx:116](../src/plugins/palette/NodeTitleColorPicker.tsx#L116) | div | aria-label=颜色饱和度和亮度 | onPointerDown、onPointerMove、onPointerUp、onKeyDown | role=slider；tabIndex={0} |
| [src/plugins/palette/NodeTitleColorPicker.tsx:156](../src/plugins/palette/NodeTitleColorPicker.tsx#L156) | input | aria-label=色相 | onInput | type=range；min={0}；max={359} |
| [src/plugins/palette/NodeTitleColorPicker.tsx:171](../src/plugins/palette/NodeTitleColorPicker.tsx#L171) | ChannelNumber | 由父级或调用方提供 | onChange |  |
| [src/plugins/palette/NodeTitleColorPicker.tsx:172](../src/plugins/palette/NodeTitleColorPicker.tsx#L172) | ChannelNumber | 由父级或调用方提供 | onChange |  |
| [src/plugins/palette/NodeTitleColorPicker.tsx:173](../src/plugins/palette/NodeTitleColorPicker.tsx#L173) | ChannelNumber | 由父级或调用方提供 | onChange |  |
| [src/plugins/palette/NodeTitleColorPicker.tsx:179](../src/plugins/palette/NodeTitleColorPicker.tsx#L179) | button | aria-label={`${record.color.toUpperCase()}，画布中 ${record.count} 处使用`} | onClick | type=button |
| [src/plugins/palette/NodeTitleColorPicker.tsx:208](../src/plugins/palette/NodeTitleColorPicker.tsx#L208) | input | aria-label={`${channel} 通道数值`} | onInput | type=number；min={0}；max={255} |

### src/plugins/palette/PalettePanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/palette/PalettePanel.tsx:249](../src/plugins/palette/PalettePanel.tsx#L249) | SettingsPageHeader | title=全局颜色设置；closeLabel=关闭全局颜色设置 | onClose |  |
| [src/plugins/palette/PalettePanel.tsx:251](../src/plugins/palette/PalettePanel.tsx#L251) | IconButton | label={resetting ? '正在重置全部颜色' : '重置全部颜色'} | onClick | disabled={resetting \|\| applyingPreset !== undefined} |
| [src/plugins/palette/PalettePanel.tsx:265](../src/plugins/palette/PalettePanel.tsx#L265) | button | aria-label={`${preset.key} ${preset.label}：${preset.description}`} | onClick | type=button；disabled={applyingPreset !== undefined} |
| [src/plugins/palette/PalettePanel.tsx:289](../src/plugins/palette/PalettePanel.tsx#L289) | ColorRow | label=画布背景 | onPreview、onCommit、onCancel |  |
| [src/plugins/palette/PalettePanel.tsx:310](../src/plugins/palette/PalettePanel.tsx#L310) | ColorRow | label=连接曲线 | onPreview、onCommit、onCancel |  |
| [src/plugins/palette/PalettePanel.tsx:327](../src/plugins/palette/PalettePanel.tsx#L327) | ColorRow | label=中转点 | onPreview、onCommit、onCancel |  |
| [src/plugins/palette/PalettePanel.tsx:338](../src/plugins/palette/PalettePanel.tsx#L338) | ColorRow | label=群组底色 | onPreview、onCommit、onCancel |  |
| [src/plugins/palette/PalettePanel.tsx:355](../src/plugins/palette/PalettePanel.tsx#L355) | ColorRow | label=文本编辑区背景 | onPreview、onCommit、onCancel |  |
| [src/plugins/palette/PalettePanel.tsx:375](../src/plugins/palette/PalettePanel.tsx#L375) | ColorRow | label=文本编辑区栏 | onPreview、onCommit、onCancel |  |
| [src/plugins/palette/PalettePanel.tsx:392](../src/plugins/palette/PalettePanel.tsx#L392) | ColorRow | label=导航栏 | onPreview、onCommit、onCancel |  |
| [src/plugins/palette/PalettePanel.tsx:409](../src/plugins/palette/PalettePanel.tsx#L409) | ColorRow | label=注释标记 | onPreview、onCommit、onCancel |  |
| [src/plugins/palette/PalettePanel.tsx:469](../src/plugins/palette/PalettePanel.tsx#L469) | ColorPickerTrigger | label={`${label}颜色`} | onPreview、onCommit、onCancel |  |

### src/plugins/retrieval-settings/RetrievalSettingsPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/retrieval-settings/RetrievalSettingsPanel.tsx:20](../src/plugins/retrieval-settings/RetrievalSettingsPanel.tsx#L20) | SettingsPageHeader | title=检索；closeLabel=关闭检索设置 | onClose |  |
| [src/plugins/retrieval-settings/RetrievalSettingsPanel.tsx:22](../src/plugins/retrieval-settings/RetrievalSettingsPanel.tsx#L22) | select | aria-label=检索方式 | onChange |  |
| [src/plugins/retrieval-settings/RetrievalSettingsPanel.tsx:30](../src/plugins/retrieval-settings/RetrievalSettingsPanel.tsx#L30) | summary | 关键词索引版本与更新 | 原生控件 |  |

### src/plugins/search-replace/SearchReplacePanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/search-replace/SearchReplacePanel.tsx:406](../src/plugins/search-replace/SearchReplacePanel.tsx#L406) | FloatingPanel | title=查找与替换 | onActivate、onPreview、onCommit、onClose |  |
| [src/plugins/search-replace/SearchReplacePanel.tsx:421](../src/plugins/search-replace/SearchReplacePanel.tsx#L421) | section | aria-label=查找替换 | onPointerDown |  |
| [src/plugins/search-replace/SearchReplacePanel.tsx:432](../src/plugins/search-replace/SearchReplacePanel.tsx#L432) | ResizableSearchTextarea | label=查找标题和正文；placeholder=输入内容后自动查找；回车重新查找 | onChange、onKeyDown、onCompositionStart、onCompositionEnd、onCompositionChange |  |
| [src/plugins/search-replace/SearchReplacePanel.tsx:443](../src/plugins/search-replace/SearchReplacePanel.tsx#L443) | ResizableSearchTextarea | label=替换为；placeholder=允许留空，也可以输入多行内容 | onChange、onKeyDown、onCompositionStart、onCompositionEnd |  |
| [src/plugins/search-replace/SearchReplacePanel.tsx:454](../src/plugins/search-replace/SearchReplacePanel.tsx#L454) | input | 区分大小写 | onChange | type=checkbox |
| [src/plugins/search-replace/SearchReplacePanel.tsx:455](../src/plugins/search-replace/SearchReplacePanel.tsx#L455) | input | 完整词 | onChange | type=checkbox |
| [src/plugins/search-replace/SearchReplacePanel.tsx:459](../src/plugins/search-replace/SearchReplacePanel.tsx#L459) | button | 上一个 | onClick | type=button；disabled={!result?.hits.length} |
| [src/plugins/search-replace/SearchReplacePanel.tsx:468](../src/plugins/search-replace/SearchReplacePanel.tsx#L468) | button | 下一个 | onClick | type=button；disabled={!result?.hits.length} |
| [src/plugins/search-replace/SearchReplacePanel.tsx:473](../src/plugins/search-replace/SearchReplacePanel.tsx#L473) | button | title={incompleteBatch ? '结果达到上限，不能执行不完整的批量替换；可以先定位并替换当前一处' : replacementMode === 'current' ? '只替换上一个/下一个当前定位并高亮的这一处' : replacementMode === 'selection' ? selectedHits.length > 0 ? '替换画布所选节点中的全部标题和正文命中' : '画布所选节点中没有可替换的匹配' : replacementHits.length > 0 ? '当前没有高亮或节点选择，替换全画布的全部标题和正文命中' : '全画布没有可替换的匹配'} | onClick | type=button；disabled={replacementHits.length === 0 \|\| incompleteBatch} |
| [src/plugins/search-replace/SearchReplacePanel.tsx:507](../src/plugins/search-replace/SearchReplacePanel.tsx#L507) | div | aria-label=查找结果；可拖动框选 | onKeyDown、onPointerDown、onPointerMove、onPointerUp、onPointerCancel | role=listbox；tabIndex={0} |
| [src/plugins/search-replace/SearchReplacePanel.tsx:539](../src/plugins/search-replace/SearchReplacePanel.tsx#L539) | button | title=单击单选；Ctrl/⌘ + 单击逐个多选；Shift + 单击连续多选；双击打开文本编辑区 | onClick、onDoubleClick | type=button；role=option |
| [src/plugins/search-replace/SearchReplacePanel.tsx:607](../src/plugins/search-replace/SearchReplacePanel.tsx#L607) | textarea | placeholder={placeholder} | onChange、onKeyDown、onCompositionStart、onCompositionEnd |  |
| [src/plugins/search-replace/SearchReplacePanel.tsx:625](../src/plugins/search-replace/SearchReplacePanel.tsx#L625) | button | aria-label={`调整${label}输入框高度`}；title={`拖动调整${label}输入框高度；双击恢复`} | onDoubleClick、onPointerDown、onPointerMove、onPointerUp、onPointerCancel | type=button |

### src/plugins/selection/SelectionActions.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/selection/SelectionActions.tsx:30](../src/plugins/selection/SelectionActions.tsx#L30) | IconButton | label=聚焦选中项 | onClick | disabled={!hasSelection} |
| [src/plugins/selection/SelectionActions.tsx:31](../src/plugins/selection/SelectionActions.tsx#L31) | IconButton | label=删除选中项 | onClick | disabled={!hasSelection} |
| [src/plugins/selection/SelectionActions.tsx:32](../src/plugins/selection/SelectionActions.tsx#L32) | IconButton | label=取消选择 | onClick | disabled={!hasSelection} |

### src/plugins/shortcut-center/ShortcutCenterPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/shortcut-center/ShortcutCenterPanel.tsx:101](../src/plugins/shortcut-center/ShortcutCenterPanel.tsx#L101) | SettingsPageHeader | title=命令与快捷键；closeLabel=关闭快捷键中心 | onClose |  |
| [src/plugins/shortcut-center/ShortcutCenterPanel.tsx:105](../src/plugins/shortcut-center/ShortcutCenterPanel.tsx#L105) | IconButton | label=全部恢复默认 | onClick |  |
| [src/plugins/shortcut-center/ShortcutCenterPanel.tsx:109](../src/plugins/shortcut-center/ShortcutCenterPanel.tsx#L109) | input | placeholder=搜索操作或分类… | onChange |  |
| [src/plugins/shortcut-center/ShortcutCenterPanel.tsx:113](../src/plugins/shortcut-center/ShortcutCenterPanel.tsx#L113) | select | aria-label=筛选命令 | onChange |  |
| [src/plugins/shortcut-center/ShortcutCenterPanel.tsx:135](../src/plugins/shortcut-center/ShortcutCenterPanel.tsx#L135) | input | aria-label={`修改${shortcut.label}的快捷键`}；title={shortcut.instruction ?? shortcut.label} | onFocus、onBlur、onKeyDown | readOnly=true |
| [src/plugins/shortcut-center/ShortcutCenterPanel.tsx:155](../src/plugins/shortcut-center/ShortcutCenterPanel.tsx#L155) | IconButton | label={`清空${shortcut.label}的快捷键`} | onClick | disabled={shortcut.disabled} |
| [src/plugins/shortcut-center/ShortcutCenterPanel.tsx:161](../src/plugins/shortcut-center/ShortcutCenterPanel.tsx#L161) | IconButton | label={`恢复${shortcut.label}的默认快捷键`} | onClick | disabled={!shortcut.overridden} |

### src/plugins/smart-layout/ArrangeGridActions.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/smart-layout/ArrangeGridActions.tsx:29](../src/plugins/smart-layout/ArrangeGridActions.tsx#L29) | IconButton | label=自动排列（宫格、横排、竖排轮转） | onClick | disabled={!ready} |
| [src/plugins/smart-layout/ArrangeGridActions.tsx:30](../src/plugins/smart-layout/ArrangeGridActions.tsx#L30) | IconButton | label=宫格排列 | onClick | role=menuitem |
| [src/plugins/smart-layout/ArrangeGridActions.tsx:31](../src/plugins/smart-layout/ArrangeGridActions.tsx#L31) | IconButton | label=横排 | onClick | role=menuitem |
| [src/plugins/smart-layout/ArrangeGridActions.tsx:32](../src/plugins/smart-layout/ArrangeGridActions.tsx#L32) | IconButton | label=竖排 | onClick | role=menuitem |

### src/plugins/system/PluginCenterPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/system/PluginCenterPanel.tsx:58](../src/plugins/system/PluginCenterPanel.tsx#L58) | SettingsPageHeader | title=插件；closeLabel=关闭插件中心 | onClose |  |
| [src/plugins/system/PluginCenterPanel.tsx:62](../src/plugins/system/PluginCenterPanel.tsx#L62) | input | placeholder=搜索插件… | onChange |  |
| [src/plugins/system/PluginCenterPanel.tsx:90](../src/plugins/system/PluginCenterPanel.tsx#L90) | button | aria-label={`${active ? '停用' : '启用'}${plugin.name}`}；title={reason ?? `${active ? '停用' : '启用'}${plugin.name}`} | onClick | type=button；role=switch；disabled={!plugin.toggleable \|\| busy === plugin.id} |

### src/plugins/text-assist/TextAssistAssociationNotice.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/text-assist/TextAssistAssociationNotice.tsx:95](../src/plugins/text-assist/TextAssistAssociationNotice.tsx#L95) | input | 由父级或调用方提供 | onChange | type=file；accept=.txt,text/plain；hidden=true；tabIndex={-1} |
| [src/plugins/text-assist/TextAssistAssociationNotice.tsx:111](../src/plugins/text-assist/TextAssistAssociationNotice.tsx#L111) | button | 选择 Echo-8-text-assist-rules.txt；导入一次后会保存在本机 导入 | onClick | type=button；disabled={busy} |
| [src/plugins/text-assist/TextAssistAssociationNotice.tsx:122](../src/plugins/text-assist/TextAssistAssociationNotice.tsx#L122) | IconButton | label=取消导入纠错规则（Esc） | onClick | disabled={busy} |

### src/plugins/text-node/TextNodeCanvasLayer.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/text-node/TextNodeCanvasLayer.tsx:25](../src/plugins/text-node/TextNodeCanvasLayer.tsx#L25) | TextNodeCanvasLayerView | 由父级或调用方提供 | 展开：runtime |  |
| [src/plugins/text-node/TextNodeCanvasLayer.tsx:173](../src/plugins/text-node/TextNodeCanvasLayer.tsx#L173) | article | aria-label={`${isSelected ? '已选中，' : ''}${isTextBox ? '文本框' : '文本节点'}：${node.title}`} | onPointerDown、onPointerEnter、onPointerLeave、onDoubleClick、onKeyDown | tabIndex={0} |
| [src/plugins/text-node/TextNodeCanvasLayer.tsx:222](../src/plugins/text-node/TextNodeCanvasLayer.tsx#L222) | input | aria-label={`编辑${node.title}的文本框文字`} | onFocus、onPointerDown、onDoubleClick、onChange、onBlur、onKeyDown |  |
| [src/plugins/text-node/TextNodeCanvasLayer.tsx:288](../src/plugins/text-node/TextNodeCanvasLayer.tsx#L288) | button | aria-label={`从${node.title}标题栏${titleSide === 'left' ? '左' : '右'}侧连接`}；title={`从标题栏${titleSide === 'left' ? '左' : '右'}侧创建连线`} | onPointerDown | type=button；tabIndex={-1} |
| [src/plugins/text-node/TextNodeCanvasLayer.tsx:298](../src/plugins/text-node/TextNodeCanvasLayer.tsx#L298) | button | aria-label={`从${node.title}左侧连接`}；title={isTextBox ? "按目标文本框位置连接：上半区为虚线，中间及下半区为实线" : "从左侧创建连线"} | onPointerDown | type=button |
| [src/plugins/text-node/TextNodeCanvasLayer.tsx:305](../src/plugins/text-node/TextNodeCanvasLayer.tsx#L305) | button | aria-label={`从${node.title}右侧连接`}；title={isTextBox ? "按目标文本框位置连接：上半区为虚线，中间及下半区为实线" : "从右侧创建连线"} | onPointerDown | type=button |
| [src/plugins/text-node/TextNodeCanvasLayer.tsx:315](../src/plugins/text-node/TextNodeCanvasLayer.tsx#L315) | button | aria-label={`调整${node.title}的大小；双击恢复初始大小`}；title=拖动调整节点大小；双击恢复初始大小 | onPointerDown、onDoubleClick | type=button |

### src/plugins/text-node/TextNodeEmptyState.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/text-node/TextNodeEmptyState.tsx:12](../src/plugins/text-node/TextNodeEmptyState.tsx#L12) | button | 创建第一个文本节点 | onClick | type=button |

### src/plugins/workspace-actions/WorkspaceActionsPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:55](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L55) | SettingsPageHeader | title=开发者工具：工作区动作；closeLabel=关闭工作区动作 | onClose |  |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:58](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L58) | input | aria-label=筛选动作 | onChange |  |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:59](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L59) | button | 刷新目录 | onClick | type=button |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:60](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L60) | summary | 全工作区覆盖清单（ 类 / 项跨类别能力） | 原生控件 |  |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:61](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L61) | summary | · 个动作当前可执行 | 原生控件 |  |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:66](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L66) | summary | 由父级或调用方提供 | 原生控件 |  |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:69](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L69) | summary | 动作目录（ ） | 原生控件 |  |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:70](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L70) | summary | · | 原生控件 |  |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:75](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L75) | textarea | aria-label=固定计划 | onChange |  |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:76](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L76) | button | 运行固定计划 | onClick | type=button；disabled={busy} |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:77](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L77) | button | 回读并继续 | onClick | type=button；disabled={busy \|\| !receipt} |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:78](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L78) | button | 取消剩余步骤 | onClick | type=button；disabled={busy \|\| !receipt \|\| receipt.status === 'completed'} |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:82](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L82) | button | 应用此文档预览并继续 | onClick | type=button；disabled={busy} |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:89](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L89) | button | · | onClick | type=button；disabled={busy} |
| [src/plugins/workspace-actions/WorkspaceActionsPanel.tsx:91](../src/plugins/workspace-actions/WorkspaceActionsPanel.tsx#L91) | summary | 实际结果 | 原生控件 |  |

### src/shell/InfiniteCanvasShell.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/shell/InfiniteCanvasShell.tsx:225](../src/shell/InfiniteCanvasShell.tsx#L225) | TopContribution | 由父级或调用方提供 | onTrigger |  |
| [src/shell/InfiniteCanvasShell.tsx:239](../src/shell/InfiniteCanvasShell.tsx#L239) | section | 由父级或调用方提供 | onPointerDownCapture |  |
| [src/shell/InfiniteCanvasShell.tsx:253](../src/shell/InfiniteCanvasShell.tsx#L253) | SettingsCenter | 由父级或调用方提供 | onReturnFocus、onOpen |  |
| [src/shell/InfiniteCanvasShell.tsx:325](../src/shell/InfiniteCanvasShell.tsx#L325) | nav | aria-label=主工具栏 | onScroll |  |
| [src/shell/InfiniteCanvasShell.tsx:334](../src/shell/InfiniteCanvasShell.tsx#L334) | button | aria-label=返回左侧工具；title=返回左侧工具 | onClick | type=button |
| [src/shell/InfiniteCanvasShell.tsx:349](../src/shell/InfiniteCanvasShell.tsx#L349) | button | aria-label=显示右侧更多工具；title=显示右侧更多工具 | onClick | type=button |
| [src/shell/InfiniteCanvasShell.tsx:380](../src/shell/InfiniteCanvasShell.tsx#L380) | button | aria-label={contribution.label}；title={commandTooltip(contribution, shortcuts)} | onPointerDown、onClick | type=button |
| [src/shell/InfiniteCanvasShell.tsx:415](../src/shell/InfiniteCanvasShell.tsx#L415) | PluginBoundary | 由父级或调用方提供 | onError |  |
| [src/shell/InfiniteCanvasShell.tsx:497](../src/shell/InfiniteCanvasShell.tsx#L497) | PluginBoundary | 由父级或调用方提供 | onError |  |

### src/shell/SettingsCenter.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/shell/SettingsCenter.tsx:41](../src/shell/SettingsCenter.tsx#L41) | button | 由父级或调用方提供 | onClick | type=button |

### src/ui/ColorPickerTrigger.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/ui/ColorPickerTrigger.tsx:62](../src/ui/ColorPickerTrigger.tsx#L62) | button | aria-label={label}；title={available ? label : '全局颜色设置插件未启用'} | onClick | type=button；disabled={!available} |

### src/ui/ConfirmationDialog.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/ui/ConfirmationDialog.tsx:36](../src/ui/ConfirmationDialog.tsx#L36) | div | 取消 | onPointerDown |  |
| [src/ui/ConfirmationDialog.tsx:37](../src/ui/ConfirmationDialog.tsx#L37) | section | 取消 | onPointerDown | role=dialog |
| [src/ui/ConfirmationDialog.tsx:50](../src/ui/ConfirmationDialog.tsx#L50) | IconButton | label=取消 | onClick | disabled={busy} |
| [src/ui/ConfirmationDialog.tsx:55](../src/ui/ConfirmationDialog.tsx#L55) | button | 取消 | onClick | type=button；disabled={busy} |
| [src/ui/ConfirmationDialog.tsx:56](../src/ui/ConfirmationDialog.tsx#L56) | button | 由父级或调用方提供 | onClick | type=button；disabled={busy} |

### src/ui/FloatingPanel.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/ui/FloatingPanel.tsx:119](../src/ui/FloatingPanel.tsx#L119) | section | aria-label={ariaLabel??title} | onPointerDown |  |
| [src/ui/FloatingPanel.tsx:129](../src/ui/FloatingPanel.tsx#L129) | header | 由父级或调用方提供 | onPointerDown、onPointerMove、onPointerUp、onPointerCancel |  |
| [src/ui/FloatingPanel.tsx:141](../src/ui/FloatingPanel.tsx#L141) | IconButton | label={`关闭${ariaLabel??title}`} | onClick |  |
| [src/ui/FloatingPanel.tsx:144](../src/ui/FloatingPanel.tsx#L144) | button | aria-label={`调整${title}大小`}；title={`调整${title}大小`} | onPointerDown、onPointerMove、onPointerUp、onPointerCancel、onKeyDown | type=button |

### src/ui/Icon.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/ui/Icon.tsx:126](../src/ui/Icon.tsx#L126) | button | aria-label={label}；title={label} | 展开：props | type={props.type ?? 'button'} |

### src/ui/SettingsPageHeader.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/ui/SettingsPageHeader.tsx:18](../src/ui/SettingsPageHeader.tsx#L18) | IconButton | label={closeLabel} | onClick |  |

### src/ui/ToolbarDropdown.tsx

| 位置 | 控件或组件 | 标签与文字 | 交互回调 | 条件和字段约束 |
| --- | --- | --- | --- | --- |
| [src/ui/ToolbarDropdown.tsx:74](../src/ui/ToolbarDropdown.tsx#L74) | div | 由父级或调用方提供 | onPointerEnter、onPointerLeave、onFocus、onBlur、onKeyDown |  |
| [src/ui/ToolbarDropdown.tsx:80](../src/ui/ToolbarDropdown.tsx#L80) | div | aria-label={label} | onToggle、onPointerEnter、onPointerLeave、onPointerDown、onClick | role=menu |

## 审计结论的适用范围

可以确认注册目录的提取范围、源码位置覆盖和本轮发现的具体补漏；不能将这些统计解释为“所有分支和异常路径均已人工解释并实际测试”。要对全部行为给出验收结论，还需按浏览器、插件状态、数据规模和权限组合执行测试矩阵。后续源码变化也会使当前快照过期。

本轮产品源码内容摘要：f7898e7940159944e961829965dfe8a741e5ed531b108310e36e2d603a855277。该摘要只用于识别快照，不是发布版本或线上一致性的证明。
