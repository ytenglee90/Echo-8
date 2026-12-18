# ADR-0286：当前源码入口、协议残留和样式职责清理

状态：有效。日期：2026-12-18。

## 授权与范围

负责人要求再次核查整个项目的重复、冗余、旧入口和职责越界，发现问题直接清理；仅维护 Chromium 和当前版本。本轮沿用项目内 echo8-engineering 1.0.0 / Engineering Kit V1.4，属于已有授权内的 E2 结构及退役清理，不初始化项目、不恢复旧资料支持、不修改个人文件或执行部署。

## 实际发现

- selection.resolve@1 仍声明并由拖动调用方发送无作用的 moveContainedItemsDirectly；选择读取还会把旧字符串数组转换成当前项列表。
- layout.gridPlan@1 同时接受 mode 与旧 direction 字段。旧字段不属于当前调用方需求，且其 horizontal 分支与现行横排语义不一致。
- 助手卡片的旧 qualityGate/legacyCheck 仍参与类型、解析、快照与复制，执行器随后才拒绝。它们不属于当前技能验收流程。
- dev:vinext/start:vinext/deploy:vinext 与现行 dev/start/deploy:cloudflare 并存，没有当前文档调用方。
- shell-base.css 保留被当前外壳覆盖的旧网格布局和按钮声明，并拥有编辑器标题、格式条和插件列表的基础样式。
- 八份历史评估脚本仍生成旧 qualityGate，或调用已退役的技能指令；它们只有历史记录或彼此引用，不属于当前验证命令。整树扫描补查维护脚本，不能只检查 src。
- 模型设置仍通过助手的 ai.openProviderSettings 和 ai.setView('provider') 转发。相关动作/快捷键由助手插件拥有，职责和命令所有者不一致。
- 执行投影、账本和连接详情还含旧运行展示标记，以及重复的旧混合连线提示。它们没有当前写入流程需求，连接契约已负责报告实际连线问题。

## 决定与取舍

选择只读当前 items 结构，解析入口拒绝未知字段；拖动继续使用当前 preserveIfSelected 语义。排列计划只接受 nodeIds/mode，保留省略 mode 时的当前网格默认值，拒绝未知或无效模式。助手卡片在准入校验阶段拒绝两个退役配置，不归档、不复制、不提供转换路径；当前技能规则、成果验收及质量回执不变。

只保留现行命令入口；需要指定开发端口时使用 dev 的参数。基础样式只保留当前仍生效的共享规则，布局由当前外壳拥有，编辑器和插件列表拥有自身规则。样式导入次序不变，不更新截图基线。

退役 evaluate-collaboration-manager、evaluate-collaboration-novel、evaluate-manager-quality-controls、novel-collaboration-plan、lib/review-skill-evaluation、evaluate-agent-tasks、evaluate-state-batching-live、evaluate-writing-quality 八份旧脚本；历史 ADR 和报告保留，不能再作为可执行入口。现行技能考试、工作流可靠性和 soak 命令保留。

将连线与群组图层的滚轮转发归入已有画布图层适配器；正文和格式动作共享节点参数映射；助手启动共享实时位置投影；搜索任务共享失败报告和节点索引失效处理。均留在当前所有者或已有公共 UI 适配器内，不建立通用巨型工具模块。

模型设置动作与快捷键移交 ai-provider，直接调用 aiProvider.open@1；自然语言动作目录使用新的实际所有者。删除助手旧转发命令、provider视图及裸字符串视图参数，保留当前对象请求。原设置用例改为验证规范入口、旧入口拒绝、助手状态不变、快捷键所有权和停用释放；原功能及数量保留，命名证据同步更新。

删除AIExecutionView/CollaborationLedger的legacy展示标记、legacyMixedRouting及专用旧运行说明。当前步骤按实际记录显示，连接问题由现有connection contract统一显示，当前待确认交付仍保留其任务状态。未改变任务控制、预算、取消或缺失数据的安全检查；删除的是旧格式专用展示和冗余诊断分支。

当前导入对话归档仍会生成 transcriptSourceId，标准 SKILL.md 导入仍保留原文，模型原生工具与 JSON 传输也均为当前能力。它们有真实写入和读取调用方，不能仅因注释或变量含 legacy 一词删除。更正会话注释以说明当前归档用途。Chromium 使用的带前缀 CSS 仍按实际功能保留。

整树 AST 函数体扫描、导出引用及动态入口检查辅助定位候选；框架路由和动态导入不按无静态引用删除。最终以调用链、行为及边界验证决定，检查工具不能证明任意语义重复绝对为零。

少量相同的短闭包保留在独立表单、独立内容暂存事务及两种独立交付的令牌实现内；它们绑定不同生命周期或部署边界。无需为了消除行级相似而新增状态耦合或打包转换层。

35-token函数体相似扫描中保留四组：控制面crypto.ts与数据Worker各自的4行base64解码；AIProviderPanel与SemanticProviderSettings的独立表单提交状态闭包；content-storage中替换/移动各自的暂存块读取闭包；AIAssistantWindowActions与AIMemoryViews各自绑定错误展示的类型化指令转发。它们不包含第二份业务规则或持久写入实现。80-token以上的相同函数体未检出；扫描阈值只辅助审查，不作为语义等价或“绝对没有重复”的证明。

## 验证要求

扩展现有清理 AST 门禁，拒绝退役字段声明、生产和访问，以及重复命令脚本。允许使用退役字段字符串拒绝不可信输入；负例逐项验证门禁。新增选择/排列退役请求拒绝且文档历史不变的契约场景；原助手旧检查拒绝场景同时覆盖两个字段，原业务断言保持。样式职责检查覆盖基础外壳文件。

最终运行类型、lint、完整单元、Chromium 托管、真实 file://、原性能及14会话预算、两个构建和同源码系统/逐模块报告。适用性分类和116条不适用理由保持。实际结果见[本轮验证](project/verification.md#code-cleanup-20261218)；完成前不沿用上一源码的通过结果。
