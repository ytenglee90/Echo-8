# Echo-8

一个可直接携带的单 HTML 无限画布，同时保留可维护的微内核与内置插件源码。

专业文字技能库已内置 32 项角色与技能，其中新增 13 项任务技能和 7 个专业角色；可在助手设置中搜索、选择和修改。职责、方法和验收由技能定义，流程继续由画布连接决定。见 [技能清单与使用说明](docs/AI-PROFESSIONAL-SKILLS.zh-CN.md)。

AI 每轮回复底部显示输入/输出 Token，平台未返回的部分明确标为估算。用户气泡下的文件图标悬停提示“查看发送内容”，点击可查看实际请求正文与参数；密钥隐藏，点击空白或 Esc 关闭。请求记录仅保留在当前打开期间，不随书籍保存。见 [ADR-0140](docs/ADR-0140-AI-ROUND-USAGE-AND-REQUEST-INSPECTION.md)。

## 直接使用

从[正式Release](https://github.com/ytenglee90/Echo-8/releases/latest)下载 `Echo-8.html`、`Echo-8-text-assist-rules.txt` 和校验表，放在同一目录后打开HTML。源码仓库不携带生成成品；本机开发可运行 `pnpm run build:portable` 输出到artifacts。HTML不引用外部脚本、样式或字体。直接双击时按“纠错规则尚未导入”提示选择同目录规则文件；导入后保存在当前浏览器的本机资源库。换来源或清理站点数据后重新导入，命令面板的“从 TXT 更新纠错规则”可更新副本。

便携单 HTML 每次重新打开都从新的空画布开始，正式保存依赖带校验和的 `.e8` 书籍文件；托管版会恢复当前浏览器的 IndexedDB 副本，并可选择连接用户自己的 Cloudflare Worker、D1 与 R2，在其他设备继续编辑。也可以把 `.e8` 直接拖入画布打开。当前书籍有未保存修改时，“打开书籍”会先在顶部询问保存或不保存；拖入书籍文件时也使用同一裁决。

支持 AI 直接编写的文本书籍输入 `echo-8-ai-book` v1：让 AI 交付规定格式的成品 TXT，下载后将后缀改为 `.e8` 再打开，无需用户运行生成脚本。画布会自动生成类目分组、标题与排版，正常保存时写为原生带 CRC32 的 v2 书籍。普通小说正文 TXT 仍按普通文档导入；新输入协议见 [`docs/ADR-0136-AI-TEXT-BOOK-INPUT.md`](docs/ADR-0136-AI-TEXT-BOOK-INPUT.md)。

公开 BYOC 部署、OAuth 权限、数据库迁移与跨设备验收见 [`docs/CLOUDFLARE-BYOC-DEPLOYMENT.zh-CN.md`](docs/CLOUDFLARE-BYOC-DEPLOYMENT.zh-CN.md)。

画布内的 AI 可使用 `@画布操作` 创建节点、文本框、群组与实虚线。例如输入“@画布操作 新建三个人物节点，按类目分组并标注关系”，默认直接生成新增对象，可一次撤销整批生成。修改或删除已有内容仍需确认，也可在“画布控制”切换“先预览，再应用”；长计划支持滚动，应用按钮固定在底部。默认范围为选中及明确 @ 引用对象；面板可为下一次请求选择整个画布。旧修订不会覆盖新内容。协议见 [ADR-0138](docs/ADR-0138-AI-CANVAS-CONTROL.md) 与 [ADR-0141](docs/ADR-0141-DIRECT-CANVAS-GENERATION-AND-REVIEW-SCROLL.md)。

## 文本编辑器浮窗

编辑器标题栏的“打开浮窗”将当前窗格移到独立窗口。浮窗内仅显示正文，使用系统标题栏的 × 关闭后会恢复原画布编辑器。正文、选区和撤销记录共用同一编辑会话。主画布页面需保持打开。

浏览器拦截弹窗时请允许该站点弹出窗口。普通浮窗的浏览器原生标题栏和地址栏由浏览器控制。

## 架构纪律

- 用户操作只能发送公开指令，经过消息路由、权限校验和事务提交后再广播事件。
- 插件之间不导入实现；跨插件协作只通过带版本的能力、指令、事件和查询。
- 文档状态、个人工作区状态、临时预览和派生数据分域存储。
- 所有持久修改共享一条全局撤销时间线；拖动、缩放和连续输入只在边界提交正式事务。
- UI 通过统一插槽、主题、焦点、快捷键和独占表面栈注入。
- 长正文分成独立 64 KiB 块；编辑器只挂载窗口范围；节点、连线和群组都做可视区裁剪。
- AI 检索按预算提取相关片段并显示实际来源；普通回答只进入独立对话，明确编辑一个节点时才生成可审阅、可撤销的写回提案。

完整边界、协议和设计决策见 [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) 与 [`docs/ADR-INDEX.md`](docs/ADR-INDEX.md)。

## 功能与规则目录

[功能与规则总册](docs/FEATURE-MANUAL-2026-11-28.zh-CN.md) 按工具、对象与具体操作细分画布功能，包含选择、移动、编辑、保存、AI 技能、协作与循环验收。[完整指令索引](docs/FEATURE-REFERENCE-2026-11-28.zh-CN.md) 列出全部内置插件、命令、查询、能力、本地动作与快捷键；[JSON 目录](docs/FEATURE-CATALOG-2026-11-28.json) 保留参数与源码位置。运行 `node scripts/export-feature-catalog.mjs` 可重新提取源码目录；数量不代表逐项运行验收。

[覆盖审计与交互入口](docs/FEATURE-COVERAGE-2026-11-28.zh-CN.md) 另列条件入口、控件回调及动态注册未证明集合；运行 `node scripts/audit-feature-coverage.mjs` 可重新扫描源码位置。

[深度复核与对象字段索引](docs/FEATURE-DEEP-2026-11-28.zh-CN.md) 补充实际运行注册、对象字段与测试场景。`node scripts/verify-feature-runtime.mjs` 在禁止网络、隔离内存环境中核对全量及托管注册；`node scripts/export-feature-deep-reference.mjs` 生成字段与场景索引。

## 开发与验收

环境安装、源码交接和本机资料边界见 [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md)。日常提交、CI与成品发布统一见[交付流程](docs/DELIVERY.md)：先定向验证，冻结后PR完整验收一次；main严格复用同树证据，发布不重构建。

工程门禁需要可运行的 Python 3.12；普通测试会执行治理结构、失败停止负例和插件能力目录检查。CI 配置相同的 Python 环境。

外壳与本地存储替换契约见 [ADR-0277](docs/ADR-0277-ARCHITECTURE-GOAL-COMPLETION.md)。默认产品保持原界面与 IndexedDB；Node 宿主可以向 `ApplicationKernel` 注入磁盘 SQLite 适配器。相同存储契约和内核恢复场景分别在真实 IndexedDB 与 SQLite 上运行；测试外壳只在 `PLAYWRIGHT_TEST` 的开发服务提供，不进入生产路由。

```powershell
pnpm run dev
pnpm run typecheck
pnpm run lint
pnpm run test
pnpm exec playwright install chromium
pnpm run test:e2e
pnpm run test:performance-browser
pnpm run build:portable
pnpm run test:portable
pnpm run test:architecture:report
```

需要本机强制完整重验时运行 `pnpm run verify`；日常PR执行同一清单，main及发布按ADR-0290复用严格有效结果。浏览器运行、验收与发布范围统一为 Chromium。便携构建输出 `artifacts/Echo-8.html` 和同目录规则。架构测试继续阻止跨插件实现依赖、内核业务耦合、模型加载React、绕过受控任务及非托管持久化；完整浏览器回归保留关键命令、输入法、编辑器、浮窗、面板及真实file://成品检查。

## 暴力测试夹具

`npm run fixture:brutal` 会流式生成 `artifacts/Echo-8-Brutal-2000.e8`，包含2000个文本节点、2.199亿正文字符、8000条跨距连线和200个群组。生成器拒绝覆盖已有夹具；需要重建时请先明确移走旧文件。`npm run verify:brutal` 使用应用正式解析器复核CRC、正文分块、引用完整性和群组互斥关系。

十项目标的范围和判据见 [验收矩阵](docs/project/architecture-acceptance.json)。普通测试包含 `pnpm run test:architecture`；全量验证结束后 `pnpm run test:architecture:report` 根据本次源码、真实测试和单 HTML 摘要逐项输出 PASS/FAIL，CI 同样强制执行。规则负例与证据失效测试阻止仅凭文档勾选宣称达标。新增功能在已有边界内增量补测试，无需从头人工审查全部源码。
