# Echo-8 深度复核与对象字段索引

本轮把源码声明与实际插件启动分开核对，并收录对象类型字段、自然语言指令、测试定义和应用边界入口。使用当前工作树，不读取真实书籍、不请求模型、不访问云端服务。

## 运行时注册闭合

实际导入唯一插件装配并启动未替换的插件实现。隔离环境使用 memory-only 持久化；通过测试专用资源提供者读取正式附带的纠错规则 TXT；TSX 仅作 JSX 编译，没有改写插件函数。没有挂载浏览器 DOM，也没有把注册检查当作手势或真实模型验收。

| 形态 | 活动插件 | 命令 | 查询 | 插件能力种类 | 能力声明 | 动作 | 快捷键 | 实际独立 UI 贡献 | 设置页 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 全量装配 | 30 | 434 | 72 | 148 | 183 | 43 | 95 | 60 | 9 |
| 托管默认懒加载 | 29 | 426 | 70 | 146 | 180 | 43 | 95 | 60 | 9 |
| 托管启用远程语义后 | 30 | 434 | 72 | 148 | 183 | 43 | 95 | 60 | 9 |

全部活动插件的命令、查询、提供能力、动作和快捷键都与源码 manifest 逐所有者比对，缺失与额外注册均为零。上一轮静态扫描的 87 条命令、6 条查询和24 种能力“未由字面量直接证明”，在全量运行注册表中均已找到。网络请求为 0，启动诊断无 error；内存模式提示按预期保留。原始证据见 [运行时报告](FEATURE-RUNTIME-2026-11-28.json)。

UI 贡献存在一项明确差异：manifest 保留 ai.collaboration.controls，但没有把它注册为独立插槽贡献。协作控制实际嵌入助手卡片与执行过程，不能把保留 ID 再算成第 61 个独立界面，也不能误称运行控制不存在。

## 本轮实际检查

单元、类型和 lint 基于当前工作树；托管、单 HTML 构建与 file:// 回归基于同一产品源码的隔离副本。模型资源使用现有本地缓存，服务响应使用受控测试夹具；没有覆盖真实线上服务、真实模型质量或 Firefox/WebKit。正式 artifacts/Echo-8.html 未重新生成。

| 检查 | 实际结果 | 日志或证据 |
| --- | --- | --- |
| 类型检查 | 通过 | [artifacts/feature-deep-typecheck-2026-11-28.log](../artifacts/feature-deep-typecheck-2026-11-28.log) |
| ESLint | 通过；新增脚本修改后另行复查 | [artifacts/feature-deep-lint-2026-11-28.log](../artifacts/feature-deep-lint-2026-11-28.log) |
| 单元测试 | 1095/1095 通过，0 失败、0 跳过 | [artifacts/feature-deep-unit-2026-11-28.log](../artifacts/feature-deep-unit-2026-11-28.log) |
| 托管 Chromium | 358/358 通过；用例结束后停止本次测试开发服务器，CLI 退出 0 | [artifacts/feature-deep-hosted-2026-11-28.log](../artifacts/feature-deep-hosted-2026-11-28.log) |
| 单 HTML 构建 | 隔离副本构建通过；3,222,627 字节；正式成品未重新生成 | [artifacts/feature-deep-build-2026-11-28.log](../artifacts/feature-deep-build-2026-11-28.log) |
| 单 HTML Chromium file:// | 147/147 通过，0 失败、0 跳过 | [artifacts/feature-deep-portable-2026-11-28.log](../artifacts/feature-deep-portable-2026-11-28.log) |
| 运行注册逐所有者核对 | 3 种装配形态通过；命令、查询、能力、动作、快捷键差集为零 | [docs/FEATURE-RUNTIME-2026-11-28.json](../docs/FEATURE-RUNTIME-2026-11-28.json) |

这些是当前源码快照与本轮 Chromium 环境的结果；不扩大为线上服务、真实模型质量、其他浏览器或任意状态组合的验收。

## 深查范围计数

| 检查项 | 数量 |
| --- | ---: |
| typeDeclarations | 1208 |
| protocolTypeDeclarations | 648 |
| unitTestDeclarations | 1073 |
| browserTestDeclarations | 306 |
| discoveredHostedCases | 358 |
| discoveredPortableCases | 147 |
| naturalOperationKinds | 41 |
| mappedNaturalOperationKinds | 41 |
| directDomListenerSites | 33 |
| controlApiRoutes | 7 |
| dataWorkerRouteGuards | 36 |
| sqlObjects | 29 |

类型包含公开协议与实现中的本地类型，UI Props 也是类型声明，并非全部都是画布对象。测试定义在循环中可扩展成多个用例，不能把静态定义数量和运行测试数量混用。Markdown 目录保留原始测试标题；中文产品规则在功能总册中解释。

## 正式记忆指令

| 指令 | 用途与格式 |
| --- | --- |
| @确认 | 把信息标为正式内容；格式：@确认 [可选范围｜]主题：值 |
| @修改 | 保留旧版本并声明新版本；格式：@修改 [可选范围｜]主题：旧值 -> 新值 |
| @废弃 | 声明内容不再适用；格式：@废弃 [可选范围｜]主题：值 |
| @分支 | 区分项目、环境、方案或版本；格式：@分支 范围｜主题：值 |

## 自然画布操作逐类型覆盖

从 NaturalCanvasOperation 与 ExtendedCanvasOperation 提取全部 kind，再与手册编号对照。脚本对额外或遗漏类型及不存在的编号直接报错；类型收录不等于任意自然语言变体都能解析。

| 类型 | 功能总册编号 | 类型来源 |
| --- | --- | --- |
| align | DEEP016 | [src/services/natural-canvas-rules.ts:68](../src/services/natural-canvas-rules.ts#L68) |
| append | CTRL10 | [src/services/ai-task-route.ts:76](../src/services/ai-task-route.ts#L76) |
| arrange | LAY08、LAY09、LAY10 | [src/services/ai-task-route.ts:81](../src/services/ai-task-route.ts#L81) |
| arrange-followup | DEEP054 | [src/services/ai-task-route.ts:82](../src/services/ai-task-route.ts#L82) |
| audit-names | DEEP019 | [src/services/ai-task-route.ts:66](../src/services/ai-task-route.ts#L66) |
| background | COLOR06 | [src/services/ai-task-route.ts:72](../src/services/ai-task-route.ts#L72) |
| batch | CTRL13 | [src/services/ai-task-route.ts:55](../src/services/ai-task-route.ts#L55) |
| choose-color | COLOR02 | [src/services/ai-task-route.ts:59](../src/services/ai-task-route.ts#L59) |
| choose-theme | COLOR01 | [src/services/ai-task-route.ts:60](../src/services/ai-task-route.ts#L60) |
| color | COLOR02 | [src/services/ai-task-route.ts:71](../src/services/ai-task-route.ts#L71) |
| connect | EDGE03、DEEP024 | [src/services/ai-task-route.ts:69](../src/services/ai-task-route.ts#L69) |
| connect-many | DEEP055 | [src/services/natural-canvas-rules.ts:70](../src/services/natural-canvas-rules.ts#L70) |
| content | CHAT17 | [src/services/ai-task-route.ts:56](../src/services/ai-task-route.ts#L56) |
| create | NODE01、DEEP027 | [src/services/natural-canvas-rules.ts:69](../src/services/natural-canvas-rules.ts#L69) |
| filter | DEEP014 | [src/services/ai-task-route.ts:78](../src/services/ai-task-route.ts#L78) |
| find | CTRL06 | [src/services/ai-task-route.ts:61](../src/services/ai-task-route.ts#L61) |
| group | GROUP01 | [src/services/ai-task-route.ts:75](../src/services/ai-task-route.ts#L75) |
| group-add | GROUP09 | [src/services/ai-task-route.ts:75](../src/services/ai-task-route.ts#L75) |
| group-columns | DEEP022 | [src/services/ai-task-route.ts:67](../src/services/ai-task-route.ts#L67) |
| group-remove | GROUP10 | [src/services/ai-task-route.ts:75](../src/services/ai-task-route.ts#L75) |
| group-rename | GROUP05 | [src/services/ai-task-route.ts:75](../src/services/ai-task-route.ts#L75) |
| line | EDGE11 | [src/services/ai-task-route.ts:70](../src/services/ai-task-route.ts#L70) |
| line-update | DEEP056 | [src/services/natural-canvas-rules.ts:67](../src/services/natural-canvas-rules.ts#L67) |
| move | NAV06 | [src/services/ai-task-route.ts:80](../src/services/ai-task-route.ts#L80) |
| narrow | CTRL05 | [src/services/ai-task-route.ts:57](../src/services/ai-task-route.ts#L57) |
| place-relative | LAY14 | [src/services/ai-task-route.ts:83](../src/services/ai-task-route.ts#L83) |
| placement-gap | DEEP054 | [src/services/ai-task-route.ts:84](../src/services/ai-task-route.ts#L84) |
| presentation | NODE07、NODE08 | [src/services/ai-task-route.ts:68](../src/services/ai-task-route.ts#L68) |
| preset | COLOR03、COLOR04、COLOR05 | [src/services/ai-task-route.ts:74](../src/services/ai-task-route.ts#L74) |
| relations | DEEP018 | [src/services/ai-task-route.ts:63](../src/services/ai-task-route.ts#L63) |
| relative-color | DEEP023 | [src/services/ai-task-route.ts:58](../src/services/ai-task-route.ts#L58) |
| remove | SEL13 | [src/services/natural-canvas-rules.ts:66](../src/services/natural-canvas-rules.ts#L66) |
| rename | NODE02 | [src/services/natural-canvas-rules.ts:65](../src/services/natural-canvas-rules.ts#L65) |
| replace | FIND12、CTRL11 | [src/services/ai-task-route.ts:76](../src/services/ai-task-route.ts#L76) |
| search | FIND03 | [src/services/ai-task-route.ts:79](../src/services/ai-task-route.ts#L79) |
| select | SEL01、SEL02 | [src/services/natural-canvas-rules.ts:64](../src/services/natural-canvas-rules.ts#L64) |
| set-body | NODE03 | [src/services/ai-task-route.ts:77](../src/services/ai-task-route.ts#L77) |
| shortest-path | DEEP017 | [src/services/ai-task-route.ts:64](../src/services/ai-task-route.ts#L64) |
| sync-text | DEEP020、DEEP021 | [src/services/ai-task-route.ts:65](../src/services/ai-task-route.ts#L65) |
| theme | COLOR03、COLOR04 | [src/services/ai-task-route.ts:73](../src/services/ai-task-route.ts#L73) |
| ungroup | GROUP04 | [src/services/ai-task-route.ts:62](../src/services/ai-task-route.ts#L62) |

## 本地颜色名称

这些是当前本地解析字典的固定色值，可直接指定六位十六进制色值；它不等于任意颜色描述都能离线解释。

| 名称 | 色值 |
| --- | --- |
| 墨绿 | #235347 |
| 浅蓝 | #add8e6 |
| 深蓝 | #244b85 |
| 暖灰 | #b8afa4 |
| 黑 | #202124 |
| 白 | #ffffff |
| 红 | #c43d49 |
| 蓝 | #3568a8 |
| 绿 | #387453 |
| 灰 | #888888 |
| 紫 | #7455a1 |
| 黄 | #e5b945 |
| 橙 | #d8803c |
| 粉 | #d78ca4 |
| 浅绿 | #b4d6bd |
| 深绿 | #235347 |
| 浅灰 | #d7d7d7 |
| 深灰 | #555555 |

## 应用控制 API

| 方法 | 路径 | 来源 |
| --- | --- | --- |
| POST | /api/cloud/install | [app/api/cloud/install/route.ts:6](../app/api/cloud/install/route.ts#L6) |
| POST | /api/cloud/logout | [app/api/cloud/logout/route.ts:5](../app/api/cloud/logout/route.ts#L5) |
| GET | /api/cloud/oauth/callback | [app/api/cloud/oauth/callback/route.ts:6](../app/api/cloud/oauth/callback/route.ts#L6) |
| GET | /api/cloud/oauth/start | [app/api/cloud/oauth/start/route.ts:6](../app/api/cloud/oauth/start/route.ts#L6) |
| GET | /api/cloud/status | [app/api/cloud/status/route.ts:6](../app/api/cloud/status/route.ts#L6) |
| POST | /api/cloud/token | [app/api/cloud/token/route.ts:6](../app/api/cloud/token/route.ts#L6) |
| POST | /api/cloud/upgrade | [app/api/cloud/upgrade/route.ts:6](../app/api/cloud/upgrade/route.ts#L6) |

这些是应用连接账户和安装个人服务所使用的后端入口，不是用户可以在 AI 输入框中直接调用的自然语言命令。

## 个人数据服务路由规则

保留当前 Worker 的路径匹配、动作及 HTTP 方法判断；URL 模式不授权访问，身份认证、版本、租约与请求体校验仍在各所有者中执行。

| 判断表达式 | 来源 |
| --- | --- |
| url.pathname === '/v2/assistant-preferences' \|\| url.pathname === '/v3/assistant-preferences' | [cloud/data-worker/book-service.js:191](../cloud/data-worker/book-service.js#L191) |
| request.method === 'GET' | [cloud/data-worker/book-service.js:194](../cloud/data-worker/book-service.js#L194) |
| request.method !== 'PUT' | [cloud/data-worker/book-service.js:202](../cloud/data-worker/book-service.js#L202) |
| url.pathname === '/v2/preferences' | [cloud/data-worker/book-service.js:222](../cloud/data-worker/book-service.js#L222) |
| request.method === 'GET' | [cloud/data-worker/book-service.js:224](../cloud/data-worker/book-service.js#L224) |
| request.method !== 'PUT' | [cloud/data-worker/book-service.js:225](../cloud/data-worker/book-service.js#L225) |
| url.pathname === '/v2/shortcuts' | [cloud/data-worker/book-service.js:242](../cloud/data-worker/book-service.js#L242) |
| request.method === 'GET' | [cloud/data-worker/book-service.js:244](../cloud/data-worker/book-service.js#L244) |
| request.method !== 'PUT' | [cloud/data-worker/book-service.js:245](../cloud/data-worker/book-service.js#L245) |
| /^\/v2\/projects\/([a-zA-Z0-9:_-]{6,160})\/(head\|blocks\|uploads\|commit\|reads\|baseline-blocks)$/.exec(url.pathname) | [cloud/data-worker/book-service.js:261](../cloud/data-worker/book-service.js#L261) |
| action === 'head' && request.method === 'GET' | [cloud/data-worker/book-service.js:265](../cloud/data-worker/book-service.js#L265) |
| action === 'baseline-blocks' && request.method === 'POST' | [cloud/data-worker/book-service.js:287](../cloud/data-worker/book-service.js#L287) |
| action === 'reads' && request.method === 'DELETE' | [cloud/data-worker/book-service.js:298](../cloud/data-worker/book-service.js#L298) |
| action === 'blocks' && request.method === 'POST' && !body.saveId | [cloud/data-worker/book-service.js:302](../cloud/data-worker/book-service.js#L302) |
| action === 'uploads' && request.method === 'POST' | [cloud/data-worker/book-service.js:307](../cloud/data-worker/book-service.js#L307) |
| action === 'blocks' && request.method === 'PUT' | [cloud/data-worker/book-service.js:308](../cloud/data-worker/book-service.js#L308) |
| action === 'commit' && request.method === 'POST' | [cloud/data-worker/book-service.js:309](../cloud/data-worker/book-service.js#L309) |
| entry.kind === 'phrase' && typeof entry.phrase === 'string' && entry.phrase.length <= 80 && !/[\r\n]/u.test(entry.phrase) && (value.schemaVersion === 1 ? ['group', 'horizontal', 'vertical'].includes(entry.action) : typeof entry.action === 'string' && /^[a-z][a-z0-9.:-]{0,199}$/u.test(entry.action)) && (entry.gap === undefined \|\| value.schemaVersion === 2 && Number.isInteger(entry.gap) && entry.gap >= 0 && entry.gap <= 2000) && ['active', 'candidate'].includes(entry.status) && Number.isInteger(entry.evidence) && entry.evidence >= 1 && entry.evidence <= 100 && Object.keys(entry).every(field => ['id', 'enabled', 'bookId', 'origin', 'kind', 'phrase', 'action', 'status', 'evidence', ...(value.schemaVersion === 2 ? ['gap'] : [])].includes(field)) | [cloud/data-worker/book-service.js:328](../cloud/data-worker/book-service.js#L328) |
| request.method === 'OPTIONS' | [cloud/data-worker/worker.js:17](../cloud/data-worker/worker.js#L17) |
| url.pathname === '/v1/health' | [cloud/data-worker/worker.js:20](../cloud/data-worker/worker.js#L20) |
| url.pathname === '/v2/maintenance' && request.method === 'POST' | [cloud/data-worker/worker.js:30](../cloud/data-worker/worker.js#L30) |
| url.pathname.startsWith('/v2/') \|\| url.pathname === '/v3/assistant-preferences' | [cloud/data-worker/worker.js:32](../cloud/data-worker/worker.js#L32) |
| url.pathname === '/v1/storage' && request.method === 'GET' | [cloud/data-worker/worker.js:34](../cloud/data-worker/worker.js#L34) |
| url.pathname === '/v1/projects' && request.method === 'GET' | [cloud/data-worker/worker.js:36](../cloud/data-worker/worker.js#L36) |
| url.pathname === '/v1/projects' && request.method === 'POST' | [cloud/data-worker/worker.js:38](../cloud/data-worker/worker.js#L38) |
| context?.waitUntil && response.ok && url.pathname !== '/v2/maintenance' | [cloud/data-worker/worker.js:43](../cloud/data-worker/worker.js#L43) |
| /^\/v1\/projects\/([a-zA-Z0-9:_-]{6,160})(?:\/(bootstrap\|changes\|lease\|chunks\|sync))?$/.exec(url.pathname) | [cloud/data-worker/worker.js:116](../cloud/data-worker/worker.js#L116) |
| !action && request.method === 'PATCH' | [cloud/data-worker/worker.js:123](../cloud/data-worker/worker.js#L123) |
| !action && request.method === 'DELETE' | [cloud/data-worker/worker.js:124](../cloud/data-worker/worker.js#L124) |
| action === 'bootstrap' && request.method === 'GET' | [cloud/data-worker/worker.js:125](../cloud/data-worker/worker.js#L125) |
| action === 'changes' && request.method === 'GET' | [cloud/data-worker/worker.js:126](../cloud/data-worker/worker.js#L126) |
| action === 'lease' && request.method === 'POST' | [cloud/data-worker/worker.js:129](../cloud/data-worker/worker.js#L129) |
| action === 'lease' && request.method === 'DELETE' | [cloud/data-worker/worker.js:130](../cloud/data-worker/worker.js#L130) |
| action === 'chunks' && request.method === 'POST' | [cloud/data-worker/worker.js:131](../cloud/data-worker/worker.js#L131) |
| action === 'sync' && request.method === 'POST' | [cloud/data-worker/worker.js:132](../cloud/data-worker/worker.js#L132) |
| !valid \|\| payload.iss !== 'echo8-control' \|\| payload.aud !== env.INSTALLATION_ID \|\| !Number.isFinite(payload.exp) \|\| payload.exp <= now \|\| !payload.sub \|\| !Array.isArray(payload.scope) \|\| !payload.scope.includes(request.method === 'GET' ? 'projects:read' : 'projects:write') | [cloud/data-worker/worker.js:539](../cloud/data-worker/worker.js#L539) |

## SQL 数据对象

包含控制服务与个人数据服务的表、索引及其字段、主键、唯一约束与外键声明；这是数据库结构目录，不将每个索引重复计算成一个用户功能。控制服务运行时也会建立相同基础表，并为旧安装表补 worker_version 列，见 [运行时建表与迁移](../src/server/cloud/control-store.ts)。

| 类型 | 名称 | 定义与约束 | 来源 |
| --- | --- | --- | --- |
| table | users | CREATE TABLE IF NOT EXISTS users ( id TEXT PRIMARY KEY, email TEXT, name TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL ); | [cloud/control/schema.sql:1](../cloud/control/schema.sql#L1) |
| table | oauth_grants | CREATE TABLE IF NOT EXISTS oauth_grants ( user_id TEXT PRIMARY KEY, token_encrypted TEXT NOT NULL, accounts_json TEXT NOT NULL, expires_at INTEGER, updated_at INTEGER NOT NULL, FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ); | [cloud/control/schema.sql:9](../cloud/control/schema.sql#L9) |
| table | installations | CREATE TABLE IF NOT EXISTS installations ( id TEXT PRIMARY KEY, user_id TEXT NOT NULL, account_id TEXT NOT NULL, account_name TEXT NOT NULL, worker_name TEXT NOT NULL, worker_url TEXT, d1_database_id TEXT, r2_bucket_name TEXT, worker_version INTEGER NOT NULL DEFAULT 1, signing_secret_encrypted TEXT NOT NULL, status TEXT NOT NULL, error TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, UNIQUE(user_id, account_id), FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE ); | [cloud/control/schema.sql:18](../cloud/control/schema.sql#L18) |
| index | installations_user | CREATE INDEX IF NOT EXISTS installations_user ON installations(user_id, updated_at DESC); | [cloud/control/schema.sql:37](../cloud/control/schema.sql#L37) |
| table | schema_migrations | CREATE TABLE IF NOT EXISTS schema_migrations ( version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL ); | [cloud/control/schema.sql:39](../cloud/control/schema.sql#L39) |
| table | projects | CREATE TABLE IF NOT EXISTS projects ( id TEXT PRIMARY KEY, name TEXT NOT NULL, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, head_revision INTEGER NOT NULL DEFAULT 0, checkpoint_revision INTEGER NOT NULL DEFAULT 0, checkpoint_key TEXT, deleted_at INTEGER ); | [cloud/data-worker/schema.sql:1](../cloud/data-worker/schema.sql#L1) |
| table | operations | CREATE TABLE IF NOT EXISTS operations ( project_id TEXT NOT NULL, revision INTEGER NOT NULL, commit_id TEXT NOT NULL, device_id TEXT NOT NULL, committed_at INTEGER NOT NULL, body_json TEXT NOT NULL, PRIMARY KEY (project_id, revision), UNIQUE (project_id, commit_id), FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:12](../cloud/data-worker/schema.sql#L12) |
| index | operations_project_revision | CREATE INDEX IF NOT EXISTS operations_project_revision ON operations(project_id, revision); | [cloud/data-worker/schema.sql:24](../cloud/data-worker/schema.sql#L24) |
| table | leases | CREATE TABLE IF NOT EXISTS leases ( project_id TEXT PRIMARY KEY, lease_id TEXT NOT NULL, device_id TEXT NOT NULL, expires_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:27](../cloud/data-worker/schema.sql#L27) |
| table | content_chunks | CREATE TABLE IF NOT EXISTS content_chunks ( project_id TEXT NOT NULL, chunk_id TEXT NOT NULL, body_json TEXT NOT NULL, size_bytes INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (project_id, chunk_id), FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:36](../cloud/data-worker/schema.sql#L36) |
| table | checkpoint_manifests | CREATE TABLE IF NOT EXISTS checkpoint_manifests ( project_id TEXT NOT NULL, revision INTEGER NOT NULL, part_count INTEGER NOT NULL, size_bytes INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (project_id, revision), FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:46](../cloud/data-worker/schema.sql#L46) |
| table | checkpoint_parts | CREATE TABLE IF NOT EXISTS checkpoint_parts ( project_id TEXT NOT NULL, revision INTEGER NOT NULL, part_index INTEGER NOT NULL, body_text TEXT NOT NULL, size_bytes INTEGER NOT NULL, PRIMARY KEY (project_id, revision, part_index), FOREIGN KEY (project_id, revision) REFERENCES checkpoint_manifests(project_id, revision) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:56](../cloud/data-worker/schema.sql#L56) |
| table | schema_migrations | CREATE TABLE IF NOT EXISTS schema_migrations ( version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL ); | [cloud/data-worker/schema.sql:67](../cloud/data-worker/schema.sql#L67) |
| table | book_blocks | CREATE TABLE IF NOT EXISTS book_blocks ( project_id TEXT NOT NULL, hash TEXT NOT NULL, encoding TEXT NOT NULL, body_text TEXT NOT NULL, raw_bytes INTEGER NOT NULL, size_bytes INTEGER NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (project_id, hash), FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:78](../cloud/data-worker/schema.sql#L78) |
| table | book_heads | CREATE TABLE IF NOT EXISTS book_heads ( project_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, root_hash TEXT NOT NULL, save_id TEXT NOT NULL, document_revision INTEGER NOT NULL, saved_at INTEGER NOT NULL, FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:89](../cloud/data-worker/schema.sql#L89) |
| table | book_refs | CREATE TABLE IF NOT EXISTS book_refs ( project_id TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (project_id, hash), FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:98](../cloud/data-worker/schema.sql#L98) |
| index | book_refs_hash | CREATE INDEX IF NOT EXISTS book_refs_hash ON book_refs(project_id, hash); | [cloud/data-worker/schema.sql:104](../cloud/data-worker/schema.sql#L104) |
| table | book_reads | CREATE TABLE IF NOT EXISTS book_reads ( project_id TEXT NOT NULL, reader_id TEXT NOT NULL, generation TEXT NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (project_id, reader_id), FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:105](../cloud/data-worker/schema.sql#L105) |
| table | book_read_refs | CREATE TABLE IF NOT EXISTS book_read_refs ( project_id TEXT NOT NULL, reader_id TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (project_id, reader_id, hash), FOREIGN KEY (project_id, reader_id) REFERENCES book_reads(project_id, reader_id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:113](../cloud/data-worker/schema.sql#L113) |
| index | book_read_refs_hash | CREATE INDEX IF NOT EXISTS book_read_refs_hash ON book_read_refs(project_id, hash); | [cloud/data-worker/schema.sql:120](../cloud/data-worker/schema.sql#L120) |
| table | book_uploads | CREATE TABLE IF NOT EXISTS book_uploads ( project_id TEXT NOT NULL, save_id TEXT NOT NULL, base_revision INTEGER NOT NULL, root_hash TEXT NOT NULL, device_id TEXT NOT NULL, lease_id TEXT NOT NULL, expires_at INTEGER NOT NULL, PRIMARY KEY (project_id, save_id), FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:121](../cloud/data-worker/schema.sql#L121) |
| table | book_upload_refs | CREATE TABLE IF NOT EXISTS book_upload_refs ( project_id TEXT NOT NULL, save_id TEXT NOT NULL, hash TEXT NOT NULL, action TEXT NOT NULL DEFAULT 'add', PRIMARY KEY (project_id, save_id, hash), FOREIGN KEY (project_id, save_id) REFERENCES book_uploads(project_id, save_id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:132](../cloud/data-worker/schema.sql#L132) |
| index | book_upload_refs_hash | CREATE INDEX IF NOT EXISTS book_upload_refs_hash ON book_upload_refs(project_id, hash); | [cloud/data-worker/schema.sql:140](../cloud/data-worker/schema.sql#L140) |
| table | book_maintenance | CREATE TABLE IF NOT EXISTS book_maintenance ( project_id TEXT PRIMARY KEY, checked_at INTEGER NOT NULL, removed_rows INTEGER NOT NULL DEFAULT 0, error TEXT, FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE ); | [cloud/data-worker/schema.sql:141](../cloud/data-worker/schema.sql#L141) |
| table | maintenance_lock | CREATE TABLE IF NOT EXISTS maintenance_lock ( id TEXT PRIMARY KEY, owner TEXT NOT NULL, expires_at INTEGER NOT NULL ); | [cloud/data-worker/schema.sql:148](../cloud/data-worker/schema.sql#L148) |
| table | maintenance_status | CREATE TABLE IF NOT EXISTS maintenance_status ( id TEXT PRIMARY KEY, last_run_at INTEGER NOT NULL, removed_rows INTEGER NOT NULL, error_count INTEGER NOT NULL ); | [cloud/data-worker/schema.sql:153](../cloud/data-worker/schema.sql#L153) |
| table | account_shortcuts | CREATE TABLE IF NOT EXISTS account_shortcuts ( user_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, body_json TEXT NOT NULL, updated_at INTEGER NOT NULL ); | [cloud/data-worker/schema.sql:159](../cloud/data-worker/schema.sql#L159) |
| table | account_preferences | CREATE TABLE IF NOT EXISTS account_preferences ( user_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, body_json TEXT NOT NULL, updated_at INTEGER NOT NULL ); | [cloud/data-worker/schema.sql:167](../cloud/data-worker/schema.sql#L167) |
| table | account_assistant_preferences | CREATE TABLE IF NOT EXISTS account_assistant_preferences ( user_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, body_json TEXT NOT NULL, updated_at INTEGER NOT NULL ); | [cloud/data-worker/schema.sql:175](../cloud/data-worker/schema.sql#L175) |

## 对象与协议字段

按源码文件列出协议接口和核心消息类型。完整定义、继承、可选字段及实现私有类型见 [深查 JSON](FEATURE-DEEP-2026-11-28.json) 的 types；这些原始字段不作为新增产品功能计数。

### src/protocols/ai-agent.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AIAgentMode | type | type AIAgentMode = typeof AI_AGENT_MODES[number]; | [src/protocols/ai-agent.ts:6](../src/protocols/ai-agent.ts#L6) |
| AIAgentOptions | interface | version: 1；mode: AIAgentMode；skillIds: string[] | [src/protocols/ai-agent.ts:7](../src/protocols/ai-agent.ts#L7) |
| AIAgentOptionsView | interface | assistantId: string；skills: AISkillDescriptor[]；name?: string；sessionId?: string；sessionRevision?: number；collaboration?: CollaborationState；section?: 'skills'\|'process'\|'memory' | [src/protocols/ai-agent.ts:8](../src/protocols/ai-agent.ts#L8) |
| AIToolsAccess | interface | version: 1；enabled: boolean；revision: number | [src/protocols/ai-agent.ts:9](../src/protocols/ai-agent.ts#L9) |
| AIAssistantTaskSettings | type | type AIAssistantTaskSettings = Omit<CollaborationCard,'id'\|'sessionId'\|'name'\|'x'\|'y'\|'agentOptions'\|'providerId'\|'memorySourceIds'\|'color'>; | [src/protocols/ai-agent.ts:10](../src/protocols/ai-agent.ts#L10) |
| AIAssistantSettingsUpdate | interface | version: 2；assistantId: string；name: string；mode: AIAgentMode；skillIds: string[]；expectedSessionRevision: number；expectedGraphRevision: number；concurrency: number；task?: AIAssistantTaskSettings；downstreamIds: string[] | [src/protocols/ai-agent.ts:11](../src/protocols/ai-agent.ts#L11) |
| AIAssistantCanvasObject | interface | id: string；kind: 'text'\|'text-box'\|'assistant'\|'group'；title: string | [src/protocols/ai-agent.ts:12](../src/protocols/ai-agent.ts#L12) |
| AIAssistantObjectPage | interface | objects: AIAssistantCanvasObject[]；selected: AIAssistantCanvasObject[]；total: number；nextOffset?: number | [src/protocols/ai-agent.ts:13](../src/protocols/ai-agent.ts#L13) |
| AIAssistantConnectionItem | interface | relation: 'flow'\|'insert' | [src/protocols/ai-agent.ts:14](../src/protocols/ai-agent.ts#L14) |
| AIAssistantConnectionPage | interface | items: AIAssistantConnectionItem[]；total: number | [src/protocols/ai-agent.ts:15](../src/protocols/ai-agent.ts#L15) |
| AIAssistantConnections | interface | version: 1；inputs: AIAssistantConnectionPage；outputs: AIAssistantConnectionPage；primaryTotal?: number；referenceTotal?: number；displayTotal?: number；downstreamTotal?: number；legacyMixedRouting?: boolean | [src/protocols/ai-agent.ts:16](../src/protocols/ai-agent.ts#L16) |
| ApplicationCommandMap | interface | 'ai.agent.toolsAccess.update@1': CommandContract<{sessionId:string;enabled:boolean;expectedRevision:number},AIToolsAccess>；'ai.agent.toolsAccess.ensureScope@1': CommandContract<undefined,string>；'ai.agent.toolsAccess.restore@1': CommandContract<{id:string}>；'ai.agent.toolsAccess.persist@1': CommandContract<undefined,{saved:boolean}>；'ai.assistant.rename@1': CommandContract<{assistantId:string;name:string}>；'ai.agent.options.open@1': CommandContract<{ assistantId: string; section?:'skills'\|'process'\|'memory' }>；'ai.agent.options.close@1': CommandContract；'ai.agent.options.update@1': CommandContract<AIAgentOptions & { assistantId: string }>；'ai.agent.options.update@2': CommandContract<AIAssistantSettingsUpdate>；'ai.agent.options.applyWorkspace@1': CommandContract<{assistantId:string;sessionId:string;expectedSessionRevision:number;mode:AIAgentMode;skillIds:string[]}> | [src/protocols/ai-agent.ts:23](../src/protocols/ai-agent.ts#L23) |
| ApplicationQueryMap | interface | 'ai.agent.toolsAccess@1': MessageContract<{sessionId:string},AIToolsAccess>；'ai.agent.options@1': MessageContract<undefined, AIAgentOptionsView \| undefined>；'ai.agent.objects@1': MessageContract<{query:string;offset?:number;ids:string[]},AIAssistantObjectPage>；'ai.agent.connections@1': MessageContract<{assistantId:string;inputOffset?:number;outputOffset?:number},AIAssistantConnections> | [src/protocols/ai-agent.ts:37](../src/protocols/ai-agent.ts#L37) |

### src/protocols/ai-collaboration-execution.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| CollaborationExecutionPolicy | interface | version: 1；maxRequests: number；maxTokens: number；maxRetries: number | [src/protocols/ai-collaboration-execution.ts:5](../src/protocols/ai-collaboration-execution.ts#L5) |
| CollaborationDefinition | interface | version: 1；policy: CollaborationExecutionPolicy；skills: Array<{id:string;revision:number}> | [src/protocols/ai-collaboration-execution.ts:8](../src/protocols/ai-collaboration-execution.ts#L8) |
| CollaborationLease | interface | version: 1；id: string；started: boolean；retries: number | [src/protocols/ai-collaboration-execution.ts:9](../src/protocols/ai-collaboration-execution.ts#L9) |
| CollaborationStale | interface | version: 1；reason: string；sourceIds: string[]；at: number | [src/protocols/ai-collaboration-execution.ts:10](../src/protocols/ai-collaboration-execution.ts#L10) |
| CollaborationDelivery | interface | version: 1；held?: boolean；attempt: string；chunks: string[][]；provider: string；model: string；quality?: CollaborationQualityReceipt；loopVerdict?: CollaborationLoopVerdict | [src/protocols/ai-collaboration-execution.ts:11](../src/protocols/ai-collaboration-execution.ts#L11) |
| CollaborationLedger | interface | version: 1；runId: string；policy: CollaborationExecutionPolicy；requests: number；usedTokens: number；reservedTokens: number；pending: string[]；traceCount: number；hold?: 'budget'\|'history'\|'recovery'\|'stale'；legacy?: boolean | [src/protocols/ai-collaboration-execution.ts:12](../src/protocols/ai-collaboration-execution.ts#L12) |
| CollaborationRequestReceipt | interface | version: 1；id: string；leaseId: string；purpose: string；reserved: number；status: 'reserved'\|'completed'\|'unknown'；tokens?: number；estimated?: boolean；provider?: string；model?: string；startedAt: number | [src/protocols/ai-collaboration-execution.ts:13](../src/protocols/ai-collaboration-execution.ts#L13) |
| CollaborationTraceEvent | interface | version: 1；sequence: number；at: number；kind: string；cardId?: string；attempt?: string；message?: string；requestId?: string；sourceIds?: string[] | [src/protocols/ai-collaboration-execution.ts:14](../src/protocols/ai-collaboration-execution.ts#L14) |
| CollaborationSourceReference | interface | id: string；title: string；revision: number；kind: 'text'\|'memory'；field: 'body'\|'title'；relation: 'flow'\|'insert'；start: 0；length: number | [src/protocols/ai-collaboration-execution.ts:15](../src/protocols/ai-collaboration-execution.ts#L15) |
| CollaborationTracePage | interface | version: 1；runId: string；ledger?: CollaborationLedger；events: CollaborationTraceEvent[]；nextCursor?: number；task?: {cardId:string;attempt:string;status:string;execution?:AIExecutionProgress;inputs:CollaborationSourceReference[];inputTotal:number;outputs:CollaborationSourceReference[];outputTotal:number;nextSourceOffset?:number;error?:string}；staleCount: number | [src/protocols/ai-collaboration-execution.ts:17](../src/protocols/ai-collaboration-execution.ts#L17) |
| CollaborationPolicyView | interface | version: 1；revision: number；policy: CollaborationExecutionPolicy；runId?: string；runState?: 'running'\|'completed'\|'cancelled'；paused?: boolean；ledger?: CollaborationLedger | [src/protocols/ai-collaboration-execution.ts:18](../src/protocols/ai-collaboration-execution.ts#L18) |
| CollaborationRequestAdmission | interface | leaseId: string；requestId: string；inputTokens: number；outputTokens: number；purpose: string | [src/protocols/ai-collaboration-execution.ts:19](../src/protocols/ai-collaboration-execution.ts#L19) |
| ApplicationCommandMap | interface | 'ai.collaboration.execution.init@1': CommandContract<{runId:string}>；'ai.collaboration.execution.begin@1': CommandContract<CollaborationTaskKey&{leaseId:string},{started:boolean;reason?:string}>；'ai.collaboration.request.admit@1': CommandContract<CollaborationRequestAdmission,{admitted:boolean;reason?:string}>；'ai.collaboration.request.settle@1': CommandContract<{runId:string;requestId:string;tokens?:number;estimated?:boolean;provider?:string;model?:string}>；'ai.collaboration.stage@1': CommandContract<CollaborationTaskKey&{leaseId:string;bodies:string[];provider:string;model:string;quality?:CollaborationQualityReceipt;loopVerdict?:CollaborationLoopVerdict}>；'ai.collaboration.observe@1': CommandContract<{runId:string}>；'ai.collaboration.policy@1': CommandContract<{version:1;expectedRevision:number;policy:CollaborationExecutionPolicy;runId?:string}>；'ai.collaboration.validate@1': CommandContract<{runId:string}>；'ai.collaboration.rerunAffected@1': CommandContract<{runId:string}>；'ai.collaboration.hold@1': CommandContract<{runId:string;epoch:number}> | [src/protocols/ai-collaboration-execution.ts:39](../src/protocols/ai-collaboration-execution.ts#L39) |
| ApplicationQueryMap | interface | 'ai.collaboration.policy@1': MessageContract<undefined,CollaborationPolicyView>；'ai.collaboration.trace@1': MessageContract<{runId?:string;cardId?:string;attempt?:string;cursor?:number;sourceOffset?:number},CollaborationTracePage\|undefined> | [src/protocols/ai-collaboration-execution.ts:51](../src/protocols/ai-collaboration-execution.ts#L51) |

### src/protocols/ai-collaboration-loop.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| CollaborationLoop | interface | version: 2；entryId: string；criteriaSource: 'skills'；maxRounds: number；roundSource?: {version:1;nodeId:string}；previousDefinition?: unknown | [src/protocols/ai-collaboration-loop.ts:5](../src/protocols/ai-collaboration-loop.ts#L5) |
| CollaborationLoopVerdict | interface | version: 1；passed: boolean；feedback: string | [src/protocols/ai-collaboration-loop.ts:6](../src/protocols/ai-collaboration-loop.ts#L6) |
| CollaborationLoopRound | interface | round: number；verdict: CollaborationLoopVerdict；attempts: Array<{cardId:string;attempt:string}> | [src/protocols/ai-collaboration-loop.ts:7](../src/protocols/ai-collaboration-loop.ts#L7) |
| CollaborationLoopCycle | interface | version: 1；ancestors: Array<{controllerId:string;round:number}>；round: number；status: 'passed'；history: CollaborationLoopRound[] | [src/protocols/ai-collaboration-loop.ts:8](../src/protocols/ai-collaboration-loop.ts#L8) |
| CollaborationLoopState | interface | version: 1\|2；round: number；status: 'active'\|'passed'\|'exhausted'\|'blocked'；history: CollaborationLoopRound[]；processedAttempt?: string；feedbackSource?: CollaborationSource；entryOutputs?: CollaborationSource[]；limitSource?: CollaborationSource；previousCycles?: CollaborationLoopCycle[] | [src/protocols/ai-collaboration-loop.ts:9](../src/protocols/ai-collaboration-loop.ts#L9) |
| CollaborationLoopGroup | interface | controllers: readonly CollaborationCard[]；members: ReadonlySet<string> | [src/protocols/ai-collaboration-loop.ts:35](../src/protocols/ai-collaboration-loop.ts#L35) |

### src/protocols/ai-collaboration.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| CollaborationCard | interface | id: string；sessionId: string；name: string；x: number；y: number；instruction: string；inputNodeIds: string[]；memorySourceIds: string[]；upstreamIds: string[]；outputTitles: string[]；autoPublish: boolean；agentOptions: AIAgentOptions；providerId?: string；color?: string；loopEnabled?: boolean；loop?: CollaborationLoop；objectBindings?: {version:1;inputGroupIds:string[];insertionGroupIds:string[];outputGroupId?:string}；outputNodeIds?: string[]；hiddenOutputNodeIds?: string[]；qualityGate?: CollaborationQualityGate；sequence?: { version: 1; inputs?: Array<{ upstreamId: string; outputIndexes: number[][] }> }；insertion?: { version: 1; nodeIds: string[]; upstreamIds: string[]; outputs: Array<{ upstreamId: string; indexes: number[] }> } | [src/protocols/ai-collaboration.ts:20](../src/protocols/ai-collaboration.ts#L20) |
| CollaborationQualityGate | interface | version: 1；criteria: string；maxRepairs: number；minimumHanCharacters?: number | [src/protocols/ai-collaboration.ts:39](../src/protocols/ai-collaboration.ts#L39) |
| CollaborationQualityFinding | interface | output: number；reason: string；sourceId?: string；sourceQuote?: string；draftQuote?: string；otherOutput?: number；otherQuote?: string | [src/protocols/ai-collaboration.ts:40](../src/protocols/ai-collaboration.ts#L40) |
| CollaborationQualityCheck | interface | version: 1；passed: boolean；round: number；findings: CollaborationQualityFinding[]；reviewer: 'model' \| 'length'；focus?: 'facts' \| 'requirements'；batches?: number | [src/protocols/ai-collaboration.ts:41](../src/protocols/ai-collaboration.ts#L41) |
| CollaborationQualityReceipt | interface | version: 1；passed: true；checks: CollaborationQualityCheck[] | [src/protocols/ai-collaboration.ts:42](../src/protocols/ai-collaboration.ts#L42) |
| CollaborationGraph | interface | version: 1；revision: number；concurrency: number；cards: CollaborationCard[] | [src/protocols/ai-collaboration.ts:43](../src/protocols/ai-collaboration.ts#L43) |
| CollaborationSource | interface | id: string；revision: number；title: string；length: number；kind: 'text' \| 'memory'；relation?: 'flow'\|'insert'；content?: {version:1;field:'title';nodeRevision:number} | [src/protocols/ai-collaboration.ts:44](../src/protocols/ai-collaboration.ts#L44) |
| CollaborationTaskStatus | type | type CollaborationTaskStatus = 'waiting' \| 'running' \| 'review' \| 'published' \| 'failed'; | [src/protocols/ai-collaboration.ts:45](../src/protocols/ai-collaboration.ts#L45) |
| CollaborationTask | interface | execution?: AIExecutionProgress；cardId: string；attempt: string；status: CollaborationTaskStatus；inputs: CollaborationSource[]；outputs: CollaborationSource[]；error?: string；provider?: string；model?: string；lease?: CollaborationLease；stale?: CollaborationStale；delivery?: CollaborationDelivery；destinations?: CollaborationSource[]；outputTargets?: {version:1;groupId:string;nodeIds:string[];titles:string[]}；groups?: Array<{id:string;revision:number;memberIds:string[]}>；quality?: CollaborationQualityReceipt；loopVerdict?: CollaborationLoopVerdict；retryContext?: { version: 1; reason: string }；sequence?: { version: 1; completed: CollaborationSequenceItem[] } | [src/protocols/ai-collaboration.ts:46](../src/protocols/ai-collaboration.ts#L46) |
| CollaborationSequenceItem | interface | index: number；attempt: string；inputs: CollaborationSource[]；outputs: CollaborationSource[]；quality?: CollaborationQualityReceipt | [src/protocols/ai-collaboration.ts:60](../src/protocols/ai-collaboration.ts#L60) |
| CollaborationRun | interface | version: 1；id: string；graph: CollaborationGraph；createdAt: number；state: 'running' \| 'completed' \| 'cancelled'；paused: boolean；definition?: CollaborationDefinition；tasks: Record<string, CollaborationTask>；loops?: Record<string,CollaborationLoopState> | [src/protocols/ai-collaboration.ts:63](../src/protocols/ai-collaboration.ts#L63) |
| CollaborationLinkLabels | interface | version: 1；revision: number；values: Record<string, string>；sizes?: Record<string, { width: number; height: number }> | [src/protocols/ai-collaboration.ts:70](../src/protocols/ai-collaboration.ts#L70) |
| CollaborationState | interface | graph: CollaborationGraph；run?: CollaborationRun；editingId?: string；error?: string；linkLabels?: CollaborationLinkLabels | [src/protocols/ai-collaboration.ts:71](../src/protocols/ai-collaboration.ts#L71) |
| CollaborationTaskKey | interface | runId: string；cardId: string；attempt: string | [src/protocols/ai-collaboration.ts:72](../src/protocols/ai-collaboration.ts#L72) |
| CollaborationInputsRequest | interface | nodes: Array<{ title: string; body: string }> | [src/protocols/ai-collaboration.ts:73](../src/protocols/ai-collaboration.ts#L73) |
| CollaborationReviseFailedRequest | interface | instruction: string | [src/protocols/ai-collaboration.ts:74](../src/protocols/ai-collaboration.ts#L74) |
| CollaborationRoleSync | interface | roles: Array<{sessionId:string;agentOptions:AIAgentOptions;providerId?:string;memorySourceIds:string[]}> | [src/protocols/ai-collaboration.ts:75](../src/protocols/ai-collaboration.ts#L75) |
| CollaborationPlan | interface | version: 1；expectedRevision: number；concurrency: number；tasks: Array<Omit<CollaborationCard, 'id' \| 'sessionId' \| 'x' \| 'y' \| 'upstreamIds'> & { ref: string; upstreamRefs: string[] }> | [src/protocols/ai-collaboration.ts:76](../src/protocols/ai-collaboration.ts#L76) |
| ApplicationCommandMap | interface | 'ai.collaboration.loop.advance@1': CommandContract<CollaborationTaskKey>；'ai.collaboration.openSettings@1': CommandContract<{cardId:string}>；'ai.collaboration.syncRoles@2': CommandContract<CollaborationRoleSync>；'ai.collaboration.add@1': CommandContract<{ assistantId: string }, string>；'ai.collaboration.edit@1': CommandContract<{ cardId: string }>；'ai.collaboration.close@1': CommandContract；'ai.collaboration.save@1': CommandContract<{ expectedRevision: number; card: CollaborationCard }>；'ai.collaboration.remove@1': CommandContract<{ cardId: string }>；'ai.collaboration.move@1': CommandContract<{ cardId: string; x: number; y: number }>；'ai.collaboration.connect@1': CommandContract<{ from: string; to: string; remove?: boolean }>；'ai.collaboration.concurrency@1': CommandContract<{ limit: number }>；'ai.collaboration.start@1': CommandContract<undefined, string>；'ai.collaboration.startFrom@1': CommandContract<{ cardId: string }, string>；'ai.collaboration.control@1': CommandContract<{ runId: string; action: 'pause' \| 'resume' \| 'cancel' }>；'ai.collaboration.publish@1': CommandContract<CollaborationTaskKey>；'ai.collaboration.retry@1': CommandContract<{ runId: string; cardId: string }>；'ai.collaboration.claim@1': CommandContract<{ runId: string; cardId: string }>；'ai.collaboration.finish@1': CommandContract<CollaborationTaskKey>；'ai.collaboration.deliver@1': CommandContract<CollaborationTaskKey>；'ai.collaboration.fail@1': CommandContract<CollaborationTaskKey>；'ai.collaboration.recover@1': CommandContract；'ai.collaboration.plan@1': CommandContract<CollaborationPlan, CollaborationGraph>；'ai.collaboration.inputs@1': CommandContract<CollaborationInputsRequest, { sources: CollaborationSource[] }>；'ai.collaboration.reviseFailed@1': CommandContract<CollaborationReviseFailedRequest>；'ai.collaboration.syncRoles@1': CommandContract；'ai.collaboration.applyRoles@1': CommandContract | [src/protocols/ai-collaboration.ts:158](../src/protocols/ai-collaboration.ts#L158) |
| ApplicationQueryMap | interface | 'ai.collaboration.state@1': MessageContract<undefined, CollaborationState> | [src/protocols/ai-collaboration.ts:188](../src/protocols/ai-collaboration.ts#L188) |

### src/protocols/ai-conversation.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AIConversationCheckpoint | interface | version: 1；sourceId: string；revision: number；through: number；summary: string；incomplete: boolean；createdAt: number | [src/protocols/ai-conversation.ts:4](../src/protocols/ai-conversation.ts#L4) |
| AIToolReceipt | interface | id: string；name: string；status: 'queried' \| 'pending' \| 'applied' \| 'failed' \| 'cancelled'；at: number；message: string；reviewId?: string | [src/protocols/ai-conversation.ts:14](../src/protocols/ai-conversation.ts#L14) |
| AIConversationTask | interface | goalAudit?: { version: 1; round: number; status: 'running' \| 'waiting-review' \| 'complete' \| 'unknown' }；agentCheckpoint?: AIConversationAgentCheckpoint；resumeOriginalPrompt?: string；agentOptions?: import('./ai-agent.ts').AIAgentOptions；version: 1；sessionId: string；id: string；prompt: string；operation: AIOperation；status: 'running' \| 'waiting-review' \| 'completed' \| 'interrupted' \| 'failed'；providerProfileId?: string；usageTaskId?: string；reviewId?: string；updatedAt: number；contextMode?: AIContextMode；memorySourceIds?: string[]；references?: AIInlineReference[]；selectionAtSend?: string[]；modelAssisted?: boolean；admissionId?: string | [src/protocols/ai-conversation.ts:24](../src/protocols/ai-conversation.ts#L24) |
| AIConversationAgentCheckpoint | interface | version: 1；runId: string；sequence: number；updatedAt: number；modelReportedPlan: Array<{ description: string; status: 'pending' \| 'in_progress' \| 'completed' }>；tools: Array<{ sequence: number; name: string; status: 'running' \| 'accepted' \| 'failed' \| 'cancelled' }>；skills: Array<{ id: string; provider: string; revision: number }>；sources: Array<{ sourceId: string; revision: number; start: number; length: number }>；contextCompactions: number | [src/protocols/ai-conversation.ts:50](../src/protocols/ai-conversation.ts#L50) |
| AIConversationState | interface | version: 1；transcriptRevision: number；checkpoint?: AIConversationCheckpoint；receipts: AIToolReceipt[]；task?: AIConversationTask | [src/protocols/ai-conversation.ts:62](../src/protocols/ai-conversation.ts#L62) |
| AIProviderContinuation | interface | version: 1；reasoningContent: string | [src/protocols/ai-conversation.ts:71](../src/protocols/ai-conversation.ts#L71) |
| AIConversationRequestWindow | interface | version: 1；sourceId: string；revision: number；start: number；text: string；firstMessage: number；messageCount: number；tokenBudget: number | [src/protocols/ai-conversation.ts:76](../src/protocols/ai-conversation.ts#L76) |
| ApplicationCommandMap | interface | 'ai.conversation.commit@1': CommandContract<{ id: string }, { committed: boolean }>；'ai.conversation.resume@1': CommandContract<{ sessionId: string }, { resumed: boolean }> | [src/protocols/ai-conversation.ts:88](../src/protocols/ai-conversation.ts#L88) |
| AIConversationReplay | type | type AIConversationReplay = AIChatMessage[]; | [src/protocols/ai-conversation.ts:94](../src/protocols/ai-conversation.ts#L94) |

### src/protocols/ai-execution.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AIExecutionKind | type | type AIExecutionKind = typeof AI_EXECUTION_KINDS[number]; | [src/protocols/ai-execution.ts:3](../src/protocols/ai-execution.ts#L3) |
| AIExecutionStep | interface | id: number；kind: AIExecutionKind；status: 'running' \| 'completed'；message?: string；resources?: string[] | [src/protocols/ai-execution.ts:4](../src/protocols/ai-execution.ts#L4) |
| AIExecutionProgress | interface | version: 1；sequence: number；steps: AIExecutionStep[] | [src/protocols/ai-execution.ts:5](../src/protocols/ai-execution.ts#L5) |
| AIExecutionView | interface | version: 1；sessionId: string；cardId?: string；runId?: string；attempt?: string；sequence: number；status: 'idle' \| 'waiting' \| 'running' \| 'pausing' \| 'paused' \| 'review' \| 'completed' \| 'cancelled' \| 'failed'；current: AIExecutionKind \| 'upstream' \| 'queue' \| 'task'；label: string；detail?: string；steps: AIExecutionStep[]；inputs: CollaborationSource[]；outputs: CollaborationSource[]；legacy?: boolean；totalSteps?: number；nextOffset?: number | [src/protocols/ai-execution.ts:6](../src/protocols/ai-execution.ts#L6) |
| AIExecutionStepRequest | interface | version: 1；leaseId: string；sequence: number；kind: AIExecutionKind；status: 'running' \| 'completed'；message?: string；resources?: string[] | [src/protocols/ai-execution.ts:12](../src/protocols/ai-execution.ts#L12) |
| ApplicationCommandMap | interface | 'ai.execution.open@1': CommandContract<{sessionId:string}>；'ai.collaboration.step@1': CommandContract<AIExecutionStepRequest> | [src/protocols/ai-execution.ts:13](../src/protocols/ai-execution.ts#L13) |
| ApplicationQueryMap | interface | 'ai.execution.state@1': MessageContract<{ sessionId: string; offset?: number }, AIExecutionView> | [src/protocols/ai-execution.ts:17](../src/protocols/ai-execution.ts#L17) |

### src/protocols/ai-request-inspection.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AIRequestIdentity | interface | sessionId: string；userTurn: number | [src/protocols/ai-request-inspection.ts:1](../src/protocols/ai-request-inspection.ts#L1) |
| AIRequestSnapshot | interface | id: string；timestamp: number；endpoint: string；method: string；headers: Record<string, string>；body?: string；bodyLength: number；omitted?: boolean | [src/protocols/ai-request-inspection.ts:2](../src/protocols/ai-request-inspection.ts#L2) |
| AIRequestInspectionState | interface | sessionId: string；turn: number；requests: AIRequestSnapshot[]；error?: string | [src/protocols/ai-request-inspection.ts:6](../src/protocols/ai-request-inspection.ts#L6) |
| ApplicationCommandMap | interface | 'ai.request.inspect@1': CommandContract<{ sessionId: string; turn: number }>；'ai.request.closeInspection@1': CommandContract | [src/protocols/ai-request-inspection.ts:9](../src/protocols/ai-request-inspection.ts#L9) |
| ApplicationCapabilityMap | interface | 'ai.provider.requestTrace@1': MessageContract<AIRequestIdentity, AIRequestSnapshot[]> | [src/protocols/ai-request-inspection.ts:15](../src/protocols/ai-request-inspection.ts#L15) |
| ApplicationQueryMap | interface | 'ai.request.inspection@1': MessageContract<undefined, AIRequestInspectionState \| undefined> | [src/protocols/ai-request-inspection.ts:18](../src/protocols/ai-request-inspection.ts#L18) |

### src/protocols/ai-skills.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AIAutomationCapability | type | type AIAutomationCapability = typeof AI_AUTOMATION_CAPABILITIES[number]; | [src/protocols/ai-skills.ts:3](../src/protocols/ai-skills.ts#L3) |
| AISkillAutomation | interface | version: 1\|2\|3；capabilities: AIAutomationCapability[] | [src/protocols/ai-skills.ts:4](../src/protocols/ai-skills.ts#L4) |
| AIRoleDefinition | interface | version: 1；purpose: string；method: string；inputs: string；outputs: string | [src/protocols/ai-skills.ts:5](../src/protocols/ai-skills.ts#L5) |
| AISkillDescriptor | interface | version: 1；id: string；provider: string；revision: number；name: string；description: string；packageVersion?: string；installed?: boolean；automation?: AISkillAutomation | [src/protocols/ai-skills.ts:6](../src/protocols/ai-skills.ts#L6) |
| AISkillImport | interface | version: 1；markdown: string；expectedRevision?: number | [src/protocols/ai-skills.ts:17](../src/protocols/ai-skills.ts#L17) |
| AISkillFile | interface | path: string；text: string；encoding?: 'base64' | [src/protocols/ai-skills.ts:18](../src/protocols/ai-skills.ts#L18) |
| AISkillImportV2 | interface | version: 2；markdown: string；files: AISkillFile[]；expectedRevision?: number | [src/protocols/ai-skills.ts:19](../src/protocols/ai-skills.ts#L19) |
| AISkillImportV3 | interface | version: 3；markdown: string；files: AISkillFile[]；expectedRevision?: number | [src/protocols/ai-skills.ts:20](../src/protocols/ai-skills.ts#L20) |
| AISkillResourceDescriptor | interface | path: string；length: number；encoding?: 'base64' | [src/protocols/ai-skills.ts:21](../src/protocols/ai-skills.ts#L21) |
| AISkillResourceReadRequest | interface | version: 1；id: string；expectedRevision: number；path: string；start?: number；length?: number | [src/protocols/ai-skills.ts:22](../src/protocols/ai-skills.ts#L22) |
| AISkillResourceReadContribution | interface | version: 1；handled: boolean；provider?: string；id?: string；revision?: number；path?: string；start?: number；totalCharacters?: number；text?: string | [src/protocols/ai-skills.ts:23](../src/protocols/ai-skills.ts#L23) |
| AISkillRemove | interface | version: 1；id: string；expectedRevision: number | [src/protocols/ai-skills.ts:26](../src/protocols/ai-skills.ts#L26) |
| AISkillUpdate | interface | version: 1；id: string；expectedRevision: number；name: string；description: string；instructions: string | [src/protocols/ai-skills.ts:27](../src/protocols/ai-skills.ts#L27) |
| AISkillCreateV2 | interface | version: 2；name: string；role: AIRoleDefinition；automation: AISkillAutomation | [src/protocols/ai-skills.ts:28](../src/protocols/ai-skills.ts#L28) |
| AISkillCreateV3 | interface | version: 3；name: string；description: string；instructions: string；automation: AISkillAutomation；copyFrom?: {id:string;expectedRevision:number} | [src/protocols/ai-skills.ts:29](../src/protocols/ai-skills.ts#L29) |
| AISkillExport | interface | filename: string；markdown: string；files: AISkillFile[] | [src/protocols/ai-skills.ts:30](../src/protocols/ai-skills.ts#L30) |
| AISkillSaveBundle | interface | version: 1；id?: string；expectedRevision?: number；markdown: string；files: AISkillFile[] | [src/protocols/ai-skills.ts:31](../src/protocols/ai-skills.ts#L31) |
| AISkillDraft | interface | id?: string；expectedRevision?: number；markdown: string；files: AISkillFile[] | [src/protocols/ai-skills.ts:32](../src/protocols/ai-skills.ts#L32) |
| AISkillUpdateV2 | interface | version: 2；id: string；expectedRevision: number；name: string；description: string；instructions: string；role?: AIRoleDefinition；automation: AISkillAutomation | [src/protocols/ai-skills.ts:33](../src/protocols/ai-skills.ts#L33) |
| ApplicationCommandMap | interface | 'ai.skills.saveBundle@1': CommandContract<AISkillSaveBundle, AISkillDescriptor>；'ai.skills.draft.save@1': CommandContract<{key:string;draft:AISkillDraft\|null}>；'ai.skills.persistPersonal@1': CommandContract<undefined,{saved:boolean}>；'ai.skills.restorePersonal@1': CommandContract<{id:string},{restored:boolean}>；'ai.skills.import@1': CommandContract<AISkillImport, AISkillDescriptor>；'ai.skills.import@2': CommandContract<AISkillImportV2, AISkillDescriptor>；'ai.skills.import@3': CommandContract<AISkillImportV3, AISkillDescriptor>；'ai.skills.remove@1': CommandContract<AISkillRemove>；'ai.skills.update@1': CommandContract<AISkillUpdate,AISkillDescriptor>；'ai.skills.create@2': CommandContract<AISkillCreateV2,AISkillDescriptor>；'ai.skills.update@2': CommandContract<AISkillUpdateV2,AISkillDescriptor>；'ai.skills.create@3': CommandContract<AISkillCreateV3,AISkillDescriptor>；'ai.skills.remove@2': CommandContract<AISkillRemove>；'ai.skills.restoreDefaults@1': CommandContract；'ai.skills.export@1': CommandContract<AISkillRemove,AISkillExport> | [src/protocols/ai-skills.ts:35](../src/protocols/ai-skills.ts#L35) |
| AISkillCatalogContribution | interface | version: 1；provider: string；skills: AISkillDescriptor[] | [src/protocols/ai-skills.ts:53](../src/protocols/ai-skills.ts#L53) |
| AISkillReadRequest | interface | version: 1；id: string；expectedRevision: number | [src/protocols/ai-skills.ts:54](../src/protocols/ai-skills.ts#L54) |
| AISkillReadContribution | interface | version: 1；handled: boolean；skill?: AISkillDescriptor；instructions?: string；resources?: AISkillResourceDescriptor[]；role?: AIRoleDefinition；metadata?: Record<string,string> | [src/protocols/ai-skills.ts:55](../src/protocols/ai-skills.ts#L55) |
| ApplicationQueryMap | interface | 'ai.skills.draft@1': MessageContract<{key:string},AISkillDraft\|undefined> | [src/protocols/ai-skills.ts:65](../src/protocols/ai-skills.ts#L65) |
| ApplicationCapabilityMap | interface | 'ai.skills.catalog@1': MessageContract<undefined, AISkillCatalogContribution>；'ai.skills.read@1': MessageContract<AISkillReadRequest, AISkillReadContribution>；'ai.skills.resourceRead@1': MessageContract<AISkillResourceReadRequest, AISkillResourceReadContribution>；'ai.skills.automation@1': MessageContract<{version:1;skillIds:string[]},{version:1\|2;capabilities:AIAutomationCapability[]}>；'ai.skills.automation@2': MessageContract<{version:2;skillIds:string[]},AISkillAutomation> | [src/protocols/ai-skills.ts:66](../src/protocols/ai-skills.ts#L66) |

### src/protocols/ai-text-book.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AITextBookManifestV1 | interface | type: 'manifest'；kind: typeof AI_TEXT_BOOK_KIND；formatVersion: typeof AI_TEXT_BOOK_VERSION；title?: string | [src/protocols/ai-text-book.ts:5](../src/protocols/ai-text-book.ts#L5) |
| AITextBookNodeV1 | interface | type: 'node'；id: string；category: string；name: string；text?: string；section?: string；presentation?: 'card' \| 'text-box'；color?: string；order?: number | [src/protocols/ai-text-book.ts:12](../src/protocols/ai-text-book.ts#L12) |
| AITextBookTextV1 | interface | type: 'text'；id: string；text: string | [src/protocols/ai-text-book.ts:25](../src/protocols/ai-text-book.ts#L25) |
| AITextBookLinkV1 | interface | type: 'link'；from: string；to: string；kind: 'sequence' \| 'insert'；label?: string | [src/protocols/ai-text-book.ts:31](../src/protocols/ai-text-book.ts#L31) |
| AITextBookEndV1 | interface | type: 'end' | [src/protocols/ai-text-book.ts:39](../src/protocols/ai-text-book.ts#L39) |

### src/protocols/ai-usage.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AIInputCategory | type | type AIInputCategory = 'baseRules' \| 'operationProtocol' \| 'history' \| 'references' \| 'objectDirectory' \| 'tools' \| 'userRequest' \| 'taskState'; | [src/protocols/ai-usage.ts:3](../src/protocols/ai-usage.ts#L3) |
| AIUsagePurpose | type | type AIUsagePurpose = 'answer' \| 'plan' \| 'tool-roundtrip' \| 'format-correction' \| 'continuation' \| 'memory-extraction' \| 'context-compaction' \| 'goal-verification' \| 'compatibility-retry' \| 'retry' \| 'repeat'; | [src/protocols/ai-usage.ts:4](../src/protocols/ai-usage.ts#L4) |
| AIUsageContext | interface | taskId: string；sessionId: string；purpose: AIUsagePurpose；outputKind?: 'answer' \| 'plan' \| 'memory'；inputBreakdown?: Partial<Record<AIInputCategory, number>> | [src/protocols/ai-usage.ts:6](../src/protocols/ai-usage.ts#L6) |
| AIUsageAttempt | interface | id: string；taskId: string；sessionId: string；purpose: AIUsagePurpose；outputKind: 'answer' \| 'plan' \| 'memory'；provider: string；model: string；startedAt: number；status: 'pending' \| 'complete' \| 'failed' \| 'cancelled'；usage?: AITokenUsage；inputEstimate: number；outputEstimate?: number；inputBreakdown: Partial<Record<AIInputCategory, number>> | [src/protocols/ai-usage.ts:13](../src/protocols/ai-usage.ts#L13) |
| AIUsageTotals | interface | calls: number；retries: number；actualInput: number；actualOutput: number；estimatedInput: number；estimatedOutput: number；unknownInput: number；unknownOutput: number；pending: number；reasoning: number；cachedInput: number；cacheMissInput: number；outputBreakdown: Partial<Record<'answer' \| 'plan' \| 'memory', { actual: number; estimated: number; unknown: number }>>；inputBreakdown: Partial<Record<AIInputCategory, number>> | [src/protocols/ai-usage.ts:28](../src/protocols/ai-usage.ts#L28) |
| AITaskUsageSnapshot | interface | taskId: string；totals: AIUsageTotals；attempts: AIUsageAttempt[]；omittedAttempts: number；availableTaskIds?: string[] | [src/protocols/ai-usage.ts:44](../src/protocols/ai-usage.ts#L44) |
| ApplicationCommandMap | interface | 'ai.task.new@1': CommandContract<{ sessionId: string }> | [src/protocols/ai-usage.ts:55](../src/protocols/ai-usage.ts#L55) |
| ApplicationCapabilityMap | interface | 'ai.provider.taskUsage@1': MessageContract<{ taskId: string }, AITaskUsageSnapshot> | [src/protocols/ai-usage.ts:60](../src/protocols/ai-usage.ts#L60) |
| ApplicationQueryMap | interface | 'ai.task.usage@1': MessageContract<{ sessionId: string; taskId?: string }, AITaskUsageSnapshot \| undefined> | [src/protocols/ai-usage.ts:63](../src/protocols/ai-usage.ts#L63) |

### src/protocols/ai.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AIOperation | type | type AIOperation = \| 'canvas-control' \| 'general' \| 'polish' \| 'expand' \| 'shorten' \| 'name' \| 'summarize' \| 'outline' \| 'detailed-outline' \| 'rewrite' \| 'translate' \| 'classify' \| 'extract' \| 'compare' \| 'verify' \| 'analyze' \| 'plan' \| 'decompose' \| 'evaluate' \| 'simulate' \| 'decide' \| 'brainstorm' \| 'script' \| 'copywriting'; | [src/protocols/ai.ts:3](../src/protocols/ai.ts#L3) |
| AIContextMode | type | type AIContextMode = 'automatic' \| 'explicit-only'; | [src/protocols/ai.ts:30](../src/protocols/ai.ts#L30) |
| AIContextIntent | type | type AIContextIntent = 'conversation' \| 'memory-recall' \| 'analysis'; | [src/protocols/ai.ts:31](../src/protocols/ai.ts#L31) |
| AIContextSource | interface | sourceId: string；provider: string；kind: string；title: string；revision: number；length: number；automaticRetrieval?: boolean | [src/protocols/ai.ts:33](../src/protocols/ai.ts#L33) |
| AIContextCatalogContribution | interface | provider: string；sources: AIContextSource[] | [src/protocols/ai.ts:44](../src/protocols/ai.ts#L44) |
| AIContextReadRequest | interface | sourceId: string；start: number；length: number | [src/protocols/ai.ts:49](../src/protocols/ai.ts#L49) |
| AIContextReadContribution | interface | handled: boolean；source?: AIContextSource；start?: number；text?: string | [src/protocols/ai.ts:55](../src/protocols/ai.ts#L55) |
| AIContextSearchRequest | interface | terms: string[]；maxResults: number；query?: string；expandedTerms?: string[]；sourceIds?: string[] | [src/protocols/ai.ts:62](../src/protocols/ai.ts#L62) |
| AIContextSearchHit | interface | source: AIContextSource；start: number；length: number；preview: string；score: number；matchedTerms?: string[]；retrievalMethod?: 'exact' \| 'bm25' \| 'semantic' \| 'hybrid' | [src/protocols/ai.ts:101](../src/protocols/ai.ts#L101) |
| AIContextSearchContribution | interface | provider: string；hits: AIContextSearchHit[]；scanned: number | [src/protocols/ai.ts:111](../src/protocols/ai.ts#L111) |
| AIPreparedSource | interface | sourceId: string；provider: string；kind: string；title: string；revision: number；start: number；length: number；text: string；estimatedTokens?: number；reason: 'explicit-reference' \| 'recent-conversation' \| 'conversation-memory' \| 'conversation-readback' \| 'keyword-match'；boundary?: \| 'conversation-turn' \| 'code-block' \| 'markdown-table' \| 'markdown-list' \| 'paragraph' \| 'sentence' \| 'range'；complete?: boolean；staleIndexRevision?: number | [src/protocols/ai.ts:117](../src/protocols/ai.ts#L117) |
| AIInlineReference | interface | token: string；sourceId: string | [src/protocols/ai.ts:141](../src/protocols/ai.ts#L141) |
| AIPreparedContext | interface | agentOptions?: import('./ai-agent.ts').AIAgentOptions；conversationReadback?: { version: 1; scannedCharacters: number; sourceLength: number; complete: boolean }；stableMemoryOrientation?: string；localMemoryDirective?: string；outputNodeTitle?: string；fullSummary?: { sources: AIContextSource[]; characters: number; chunkSize: number }；taskInstructions?: string[]；retrievalDetails?: import('./retrieval.ts').SemanticRetrievalResult；previousWritebackProposalId?: string；previousWritebackDraft?: string；writebackTarget?: { nodeId: string; expectedRevision: number; start: number; end: number; mode: 'append' \| 'replace' }；id: string；sessionId: string；assistantId?: string；prompt: string；operation: AIOperation；providerProfileId?: string；promptTemplateId?: string；webSearchEnabled?: boolean；selectedMemorySourceIds?: string[]；contextMode?: AIContextMode；contextIntent?: AIContextIntent；createdAt: number；expiresAt: number；totalCharacters: number；estimatedTokens: number；contextBudget?: { modelContextWindowTokens?: number; evidenceTokenLimit: number; evidenceCharacterLimit: number; }；sources: AIPreparedSource[]；memoryConflicts?: AIMemoryConflict[]；memoryIssues?: AIMemoryIssue[]；memoryRetrieval?: AIMemoryRetrievalReport；memoryTopicRecall?: { version: 1; topic: string; subject?: string; originals: number; originalsRead: number; relevantEntries: number; evidenceEntries: number; complete: boolean }；review?: { reason: 'unresolved-memory-conflict' \| 'memory-state-change' \| 'full-source-summary'; message: string; } | [src/protocols/ai.ts:146](../src/protocols/ai.ts#L146) |
| AIMemoryRetrievalReport | interface | mode: 'batched-index-coverage'；batchSize: number；batchesScanned: number；candidateLimit: number；candidatesMatched: number；usableCandidates: number；queryBranches: number；coveredBranches: number；evidenceMemories: number；deferredMemories: number；exhaustiveRequested: boolean；contextBudgetExhausted: boolean；evidenceCoveredBranches?: number；incompleteBlocksSkipped?: number；staleCandidates?: number；staleCandidatesRecovered?: number；relationshipSources?: number；relationshipEvidence?: number | [src/protocols/ai.ts:194](../src/protocols/ai.ts#L194) |
| AIChatToolCall | interface | id: string；name: string；arguments: string | [src/protocols/ai.ts:222](../src/protocols/ai.ts#L222) |
| AIToolDefinition | interface | type: 'function'；function: { name: string; description: string; parameters: Record<string, unknown>; } | [src/protocols/ai.ts:229](../src/protocols/ai.ts#L229) |
| AIChatMessage | interface | role: 'system' \| 'user' \| 'assistant' \| 'tool'；content: string；toolCallId?: string；toolCalls?: AIChatToolCall[]；providerContinuation?: import('./ai-conversation.ts').AIProviderContinuation | [src/protocols/ai.ts:238](../src/protocols/ai.ts#L238) |
| AIGenerateRequest | interface | transportPolicy?: {version:1;maxAttempts:1}；conversationWindow?: import('./ai-conversation.ts').AIConversationRequestWindow；canvasAgentTransport?: 'native' \| 'json'；agentToolTransport?: 'native' \| 'json'；usageContext?: import('./ai-usage.ts').AIUsageContext；responseSchema?: Record<string, unknown>；inspection?: import('./ai-request-inspection.ts').AIRequestIdentity；messages: AIChatMessage[]；temperature: number；maxOutputTokens: number；providerId?: string；webSearch?: boolean；tools?: AIToolDefinition[] | [src/protocols/ai.ts:249](../src/protocols/ai.ts#L249) |
| AIFinishReason | type | type AIFinishReason = 'stop' \| 'length' \| 'content-filter' \| 'tool-calls' \| 'other'; | [src/protocols/ai.ts:274](../src/protocols/ai.ts#L274) |
| AITokenUsage | interface | inputTokens?: number；outputTokens?: number；inputEstimated?: boolean；outputEstimated?: boolean；reasoningTokens?: number；cachedInputTokens?: number；cacheMissInputTokens?: number | [src/protocols/ai.ts:277](../src/protocols/ai.ts#L277) |
| AIGenerateResult | interface | providerContinuation?: import('./ai-conversation.ts').AIProviderContinuation；text: string；reasoning?: string；provider: string；model: string；usage?: AITokenUsage；finishReason?: AIFinishReason；toolCalls?: AIChatToolCall[]；memorySearchUsed?: boolean | [src/protocols/ai.ts:279](../src/protocols/ai.ts#L279) |
| AIGenerateStreamEvent | type | type AIGenerateStreamEvent = \| { type: 'delta'; delta: string; channel?: 'answer' \| 'reasoning' } \| { type: 'tool-call'; /** Provider stream index; one call can arrive over several chunks. */ index: number; id?: string; name?: string; argumentsDelta?: string; } \| { type: 'complete'; usage?: AITokenUsage; finishReason?: AIFinishReason; providerContinuation?: import('./ai-conversation.ts').AIProviderContinuation; }; | [src/protocols/ai.ts:295](../src/protocols/ai.ts#L295) |
| AIGenerateStream | interface | provider: string；model: string；events: AsyncIterable<AIGenerateStreamEvent> | [src/protocols/ai.ts:316](../src/protocols/ai.ts#L316) |
| AIGenerationDeltaSignal | interface | preparationId: string；sessionId: string；sequence: number；delta: string；channel?: 'answer' \| 'reasoning' | [src/protocols/ai.ts:322](../src/protocols/ai.ts#L322) |
| AIPromptTemplateRecord | interface | id: string；name: string；systemInstruction: string；userInstruction: string；createdAt: number；updatedAt: number | [src/protocols/ai.ts:330](../src/protocols/ai.ts#L330) |
| AIPromptTemplateCatalog | interface | activeTemplateId?: string；templates: AIPromptTemplateRecord[] | [src/protocols/ai.ts:339](../src/protocols/ai.ts#L339) |
| AIPromptPolicyRequest | interface | operation: AIOperation；prompt: string；sourceKinds: string[]；sourceCount: number；activeTemplateId?: string | [src/protocols/ai.ts:344](../src/protocols/ai.ts#L344) |
| AIPromptPolicyContribution | interface | provider: string；priority?: number；systemInstructions?: string[]；userInstructions?: string[]；temperature?: number；maxOutputTokens?: number | [src/protocols/ai.ts:352](../src/protocols/ai.ts#L352) |
| AIProviderInfo | interface | id: string；label: string；configured: boolean；endpoint?: string；model?: string；contextWindowTokens?: number；secretPersistence: 'session-only' \| 'personal-local' \| 'server' | [src/protocols/ai.ts:361](../src/protocols/ai.ts#L361) |
| AIProviderOption | interface | canvasToolCallingSupported?: boolean；structuredOutputSupported?: boolean；id: string；label: string；platform: string；model: string；contextWindowTokens?: number；configured: boolean；webSearchSupported?: boolean；webSearchLabel?: string；toolCallingSupported?: boolean | [src/protocols/ai.ts:371](../src/protocols/ai.ts#L371) |
| AIProviderCatalog | interface | activeId?: string；options: AIProviderOption[] | [src/protocols/ai.ts:386](../src/protocols/ai.ts#L386) |
| AIMemoryAnchor | interface | term: string；start: number；length: number | [src/protocols/ai.ts:391](../src/protocols/ai.ts#L391) |
| AIMemoryClaimKind | type | type AIMemoryClaimKind = 'confirm' \| 'modify' \| 'deprecate' \| 'branch'; | [src/protocols/ai.ts:397](../src/protocols/ai.ts#L397) |
| AIMemoryClaimStatus | type | type AIMemoryClaimStatus = 'current' \| 'candidate' \| 'deprecated' \| 'branch'; | [src/protocols/ai.ts:398](../src/protocols/ai.ts#L398) |
| AIMemoryClaimRecord | interface | id: string；kind: AIMemoryClaimKind；status: AIMemoryClaimStatus；subject: string；value?: string；previousValue?: string；scope?: string；start: number；length: number；authority: 'user-explicit'；sequence?: number | [src/protocols/ai.ts:400](../src/protocols/ai.ts#L400) |
| AIMemoryConflictEvidence | interface | claimId: string；sourceId: string；title: string；value: string；status: AIMemoryClaimStatus；start: number；length: number；createdAt: number；effectiveStatus?: 'current' \| 'superseded' \| 'deprecated' \| 'competing' | [src/protocols/ai.ts:415](../src/protocols/ai.ts#L415) |
| AIMemoryConflict | interface | key: string；subject: string；scope?: string；resolution: 'resolved-by-explicit-modification' \| 'unresolved'；currentValue?: string；evidence: AIMemoryConflictEvidence[] | [src/protocols/ai.ts:427](../src/protocols/ai.ts#L427) |
| AIMemoryIssue | interface | sourceId: string；title: string；reason: 'source-missing' \| 'source-revision-changed' \| 'index-node-missing' \| 'hub-node-missing'；recovery?: 'rebuild-pending' \| 'current-source-verified' | [src/protocols/ai.ts:436](../src/protocols/ai.ts#L436) |
| AIMemoryIndexRecord | interface | sessionId: string；sourceId: string；title: string；schemaVersion?: 2；indexerVersion?: 2；indexNodeId?: string；hubNodeId?: string；connectionIds?: string[]；enabled?: boolean；scope?: string；updatedAt?: number；localFileStem?: string；sourceRevision: number；sourceLength: number；summary: string；keywords: string[]；anchors: AIMemoryAnchor[]；claims?: AIMemoryClaimRecord[]；createdAt: number | [src/protocols/ai.ts:443](../src/protocols/ai.ts#L443) |
| AIMemoryCandidateRecord | interface | id: string；sessionId: string；sourceId: string；sourceRevision: number；sourceStart: number；sourceLength: number；sourceQuote: string；kind: AIMemoryClaimKind；subject: string；value?: string；previousValue?: string；scope?: string；confidence: number；status: 'pending' \| 'accepted' \| 'dismissed'；extractor: { provider: string; model: string }；createdAt: number；updatedAt: number；acceptedAt?: number | [src/protocols/ai.ts:472](../src/protocols/ai.ts#L472) |
| AIMemoryCandidateDraft | interface | kind: AIMemoryClaimKind；subject: string；value?: string；previousValue?: string；scope?: string；evidence: string；confidence?: number | [src/protocols/ai.ts:494](../src/protocols/ai.ts#L494) |
| AIMemoryCatalogStatus | type | type AIMemoryCatalogStatus = \| 'ready' \| 'paused' \| 'source-missing' \| 'source-revision-changed' \| 'index-node-missing' \| 'hub-node-missing'; | [src/protocols/ai.ts:504](../src/protocols/ai.ts#L504) |
| AIMemoryCatalogEntry | interface | memory: AIMemoryIndexRecord；status: AIMemoryCatalogStatus | [src/protocols/ai.ts:512](../src/protocols/ai.ts#L512) |
| AIMemoryCatalogSnapshot | interface | entries: AIMemoryCatalogEntry[]；conflicts: AIMemoryConflict[]；counts: { total: number; ready: number; paused: number; attention: number; } | [src/protocols/ai.ts:517](../src/protocols/ai.ts#L517) |
| AIMemoryIndexDraft | type | type AIMemoryIndexDraft = Omit<AIMemoryIndexRecord, 'sessionId' \| 'sourceId' \| 'title'>; | [src/protocols/ai.ts:528](../src/protocols/ai.ts#L528) |
| AISessionRecord | interface | continuity?: import('./ai-conversation.ts').AIConversationState；id: string；title: string；transcriptSourceId?: string；transcriptRevision?: number；transcriptLength?: number；transcriptEntries?: number；revision: number；turns: number；createdAt: number；updatedAt: number；savedAt?: number；savedTranscriptRevision?: number | [src/protocols/ai.ts:530](../src/protocols/ai.ts#L530) |
| AIProposalRecord | interface | outputNodeTitle?: string；taskInstructions?: string[]；id: string；sessionId: string；operation: AIOperation；text: string；provider: string；model: string；sourceRefs: Array<Pick<AIPreparedSource, 'sourceId' \| 'title' \| 'revision' \| 'start' \| 'length' \| 'reason'>>；status: 'pending' \| 'accepted' \| 'dismissed'；createdAt: number；suggestedTarget?: { range?: { start: number; end: number }; mode?: 'append' \| 'replace'; nodeId: string; title: string; expectedRevision: number; length: number; }；acceptedNodeId?: string；acceptedRevision?: number；acceptedTarget?: AIProposalTarget | [src/protocols/ai.ts:548](../src/protocols/ai.ts#L548) |
| AIProposalTarget | type | type AIProposalTarget = \| { mode: 'append'; nodeId: string; expectedRevision: number } \| { mode: 'replace'; nodeId: string; expectedRevision: number; start: number; end: number }; | [src/protocols/ai.ts:575](../src/protocols/ai.ts#L575) |
| AIContentPlan | interface | patches: PatchOperation[]；events?: EventDeclaration[] | [src/protocols/ai.ts:579](../src/protocols/ai.ts#L579) |
| AIStatusSignal | interface | state: 'idle' \| 'preparing' \| 'indexing' \| 'ready' \| 'generating' \| 'error' \| 'complete'；message: string；sessionId?: string；taskId?: string；preparationId?: string；proposalId?: string | [src/protocols/ai.ts:584](../src/protocols/ai.ts#L584) |

### src/protocols/annotations.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AnnotationTarget | type | type AnnotationTarget = \| { kind: 'text-node'; targetId: string } \| { kind: 'group'; targetId: string } \| { kind: 'text-range'; targetId: string; offset: number }; | [src/protocols/annotations.ts:3](../src/protocols/annotations.ts#L3) |
| AnnotationRecord | interface | id: string；target: AnnotationTarget；body: string；color?: string；revision: number；createdAt: number；updatedAt: number | [src/protocols/annotations.ts:8](../src/protocols/annotations.ts#L8) |
| AnnotationOpenState | interface | id: string；rect: { x: number; y: number; width: number; height: number }；surface?: 'floating' \| 'immersive' | [src/protocols/annotations.ts:19](../src/protocols/annotations.ts#L19) |
| AnnotationCreateRequest | interface | target: AnnotationTarget；body?: string；anchor?: { x: number; y: number } | [src/protocols/annotations.ts:26](../src/protocols/annotations.ts#L26) |
| AnnotationOpenRequest | interface | id: string；anchor?: { x: number; y: number } | [src/protocols/annotations.ts:32](../src/protocols/annotations.ts#L32) |
| AnnotationMarkerAnchorsPreview | interface | sourceId: string；anchors?: Array<{ id: string; rect: { x: number; y: number; width: number; height: number }; }>；clear?: boolean | [src/protocols/annotations.ts:38](../src/protocols/annotations.ts#L38) |
| AnnotationUpdateRequest | interface | id: string；body: string；expectedRevision: number | [src/protocols/annotations.ts:47](../src/protocols/annotations.ts#L47) |
| ApplicationCommandMap | interface | 'annotation.create': CommandContract<AnnotationCreateRequest, { id: string }>；'annotation.update': CommandContract<AnnotationUpdateRequest, { revision: number }> | [src/protocols/annotations.ts:54](../src/protocols/annotations.ts#L54) |
| ContentAnchorTransformRequest | interface | nodeId: string；start: number；deleteCount: number；insertLength: number | [src/protocols/annotations.ts:60](../src/protocols/annotations.ts#L60) |
| ContentAnchorTransformPlan | interface | patches: PatchOperation[]；events?: EventDeclaration[] | [src/protocols/annotations.ts:67](../src/protocols/annotations.ts#L67) |
| AnnotationClipboardItem | interface | relativeOffset: number；body: string | [src/protocols/annotations.ts:77](../src/protocols/annotations.ts#L77) |
| ContentAnnotationCloneRequest | interface | nodeId: string；insertionStart: number；insertionLength: number；items: AnnotationClipboardItem[] | [src/protocols/annotations.ts:83](../src/protocols/annotations.ts#L83) |
| ContentAnchorMoveRequest | interface | nodeId: string；start: number；end: number；target: number | [src/protocols/annotations.ts:90](../src/protocols/annotations.ts#L90) |

### src/protocols/appearance.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AppearanceKind | type | type AppearanceKind = \| 'canvas-background' \| 'connection-line' \| 'connection-junction' \| 'connection-label-background' \| 'connection-label-text' \| 'node-title' \| 'text-color' \| 'group-fill' \| 'assistant-fill' \| 'annotation-marker'; | [src/protocols/appearance.ts:4](../src/protocols/appearance.ts#L4) |
| AppearanceEntityRef | interface | id: string；revision: number；expectedColor: string | [src/protocols/appearance.ts:16](../src/protocols/appearance.ts#L16) |
| AppearanceReadRequest | interface | mode?: 'global' \| 'selection'；selectedIds: string[]；selectedItems?: SelectionItem[]；activeNodeId?: string；defaults?: Partial<Record<AppearanceKind, string>> | [src/protocols/appearance.ts:22](../src/protocols/appearance.ts#L22) |
| AppearanceTarget | interface | kind: AppearanceKind；label: string；scopeLabel: string；color: string；mixed: boolean；entities: AppearanceEntityRef[]；anchor?: PaletteAnchorRect | [src/protocols/appearance.ts:30](../src/protocols/appearance.ts#L30) |
| AppearanceReadContribution | interface | targets: AppearanceTarget[] | [src/protocols/appearance.ts:41](../src/protocols/appearance.ts#L41) |
| AppearanceUpdateRequest | interface | kind: AppearanceKind；color: string；entities: AppearanceEntityRef[] | [src/protocols/appearance.ts:45](../src/protocols/appearance.ts#L45) |
| AppearanceUpdatePlan | interface | patches: PatchOperation[]；events?: EventDeclaration[]；changed: number | [src/protocols/appearance.ts:51](../src/protocols/appearance.ts#L51) |
| AppearanceColorRecord | interface | color: string；count: number | [src/protocols/appearance.ts:69](../src/protocols/appearance.ts#L69) |
| AppearanceColorReadRequest | interface | defaults?: Partial<Record<AppearanceKind, string>> | [src/protocols/appearance.ts:74](../src/protocols/appearance.ts#L74) |
| AppearanceColorContribution | interface | colors: AppearanceColorRecord[] | [src/protocols/appearance.ts:78](../src/protocols/appearance.ts#L78) |
| AppearancePreviewTarget | interface | kind: AppearanceKind；entityIds: string[] | [src/protocols/appearance.ts:82](../src/protocols/appearance.ts#L82) |
| AppearancePreview | interface | kind?: AppearanceKind；color?: string；entityIds?: string[]；targets?: AppearancePreviewTarget[]；textRange?: { start: number; end: number; scope: 'selection' \| 'paragraph'; contentRevision: number; }；clear?: boolean | [src/protocols/appearance.ts:87](../src/protocols/appearance.ts#L87) |
| PalettePreferences | interface | themeId: 'light' \| 'dark'；editorBackground: string；editorChromeBackground: string；toolbarBackground: string；annotationColor: string；groupBackground: string | [src/protocols/appearance.ts:112](../src/protocols/appearance.ts#L112) |
| PalettePreferencesPatch | interface | themeId?: PalettePreferences['themeId']；editorBackground?: string；editorChromeBackground?: string；toolbarBackground?: string；annotationColor?: string；groupBackground?: string | [src/protocols/appearance.ts:123](../src/protocols/appearance.ts#L123) |
| PalettePresetId | type | type PalettePresetId = 'bright' \| 'dark' \| 'eye-care'; | [src/protocols/appearance.ts:132](../src/protocols/appearance.ts#L132) |
| ApplicationCommandMap | interface | 'palette.selectionColor.openFor@1': CommandContract<{ ids: string[] }, { opened: true }>；'palette.applyPresetColors@1': CommandContract<{ id: PalettePresetId }, PalettePreferences>；'palette.applyPreset@1': CommandContract<{ id: PalettePresetId }, PalettePreferences>；'palette.setPreferences': CommandContract<PalettePreferencesPatch, PalettePreferences>；'palette.resetAppearance': CommandContract<undefined, { changed: number }> | [src/protocols/appearance.ts:136](../src/protocols/appearance.ts#L136) |
| PalettePanelState | interface | open: boolean；preferences: PalettePreferences | [src/protocols/appearance.ts:145](../src/protocols/appearance.ts#L145) |
| PalettePreferencesPreview | interface | editorBackground?: string；editorChromeBackground?: string；toolbarBackground?: string；annotationColor?: string；groupBackground?: string；clear?: boolean | [src/protocols/appearance.ts:150](../src/protocols/appearance.ts#L150) |
| PaletteTitleColorRecord | type | type PaletteTitleColorRecord = AppearanceColorRecord; | [src/protocols/appearance.ts:160](../src/protocols/appearance.ts#L160) |
| PaletteAnchorRect | interface | x: number；y: number；width: number；height: number | [src/protocols/appearance.ts:162](../src/protocols/appearance.ts#L162) |
| ColorPickerOpenRequest | interface | sessionId: string；color: string；anchor: PaletteAnchorRect | [src/protocols/appearance.ts:170](../src/protocols/appearance.ts#L170) |
| ColorPickerCommitRequest | interface | sessionId: string；color: string | [src/protocols/appearance.ts:176](../src/protocols/appearance.ts#L176) |
| ColorPickerCloseRequest | interface | sessionId?: string；silent?: boolean | [src/protocols/appearance.ts:181](../src/protocols/appearance.ts#L181) |
| ColorPickerPreview | interface | sessionId: string；color: string | [src/protocols/appearance.ts:186](../src/protocols/appearance.ts#L186) |
| ColorPickerResult | interface | committed: boolean | [src/protocols/appearance.ts:191](../src/protocols/appearance.ts#L191) |
| ColorPickerState | interface | open: true；colors: PaletteTitleColorRecord[]；appearancePreview?: AppearancePreview | [src/protocols/appearance.ts:195](../src/protocols/appearance.ts#L195) |
| NodeTitleColorPickerOpenRequest | interface | targets: AppearanceEntityRef[]；anchor: PaletteAnchorRect | [src/protocols/appearance.ts:201](../src/protocols/appearance.ts#L201) |
| NodeTitleColorPickerState | interface | open: true；titleColors: PaletteTitleColorRecord[] | [src/protocols/appearance.ts:206](../src/protocols/appearance.ts#L206) |

### src/protocols/application-commands.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ValidatedCommand | type | type ValidatedCommand = CommandContract<unknown, unknown>; | [src/protocols/application-commands.ts:8](../src/protocols/application-commands.ts#L8) |
| ApplicationCommandMap | interface | 'pluginCenter.open': CommandContract<undefined>；'ai.assistant.activate': ValidatedCommand；'ai.assistant.attach': ValidatedCommand；'ai.assistant.continueMemory': ValidatedCommand；'ai.assistant.delete': ValidatedCommand；'ai.assistant.focus': ValidatedCommand；'ai.assistant.openNew': ValidatedCommand；'ai.assistant.openSession': ValidatedCommand；'ai.assistant.removeDeletedWindow': ValidatedCommand；'ai.assistant.setMemories': ValidatedCommand；'ai.assistant.setContextMode': ValidatedCommand；'ai.assistant.setPromptTemplate': ValidatedCommand；'ai.assistant.setProvider': ValidatedCommand；'ai.assistant.setWebSearch': ValidatedCommand；'ai.assistant.setAutoMemoryCandidates': ValidatedCommand；'ai.close': ValidatedCommand；'ai.closeAll': ValidatedCommand；'ai.context.discard': ValidatedCommand；'ai.context.prepare': ValidatedCommand；'ai.generation.cancel': ValidatedCommand；'ai.generation.start': ValidatedCommand；'ai.memory.candidates.extract': ValidatedCommand；'ai.memory.candidate.accept': ValidatedCommand；'ai.memory.candidate.dismiss': ValidatedCommand；'ai.memory.delete.cancel': ValidatedCommand；'ai.memory.delete.confirm': ValidatedCommand；'ai.memory.delete.request': ValidatedCommand；'ai.memory.importFiles': ValidatedCommand；'ai.memory.importFiles.commit': ValidatedCommand；'ai.memory.linkDirectory': ValidatedCommand；'ai.memory.rebuild.commit': ValidatedCommand；'ai.memory.rename': ValidatedCommand；'ai.memory.setEnabled': ValidatedCommand；'ai.open': ValidatedCommand；'ai.promptTemplate.export': ValidatedCommand；'ai.promptTemplate.remove': ValidatedCommand；'ai.promptTemplate.restorePersonal': ValidatedCommand；'ai.proposal.accept': ValidatedCommand；'ai.proposal.dismiss': ValidatedCommand；'ai.session.save': ValidatedCommand；'ai.setComposerHeight': ValidatedCommand；'ai.setPanelRect': ValidatedCommand；'ai.setView': ValidatedCommand；'aiProvider.clearSessionKey': ValidatedCommand；'aiProvider.personalBackup.bind': ValidatedCommand；'aiProvider.personalBackup.import': ValidatedCommand；'aiProvider.personalBackup.sync': ValidatedCommand；'aiProvider.profile.activate': ValidatedCommand；'aiProvider.profile.remove': ValidatedCommand；'aiProvider.restorePersonal': ValidatedCommand；'aiProvider.setSessionKey': ValidatedCommand；'annotation.close': ValidatedCommand；'annotation.createAtContext': ValidatedCommand；'annotation.delete': ValidatedCommand；'annotation.focus': ValidatedCommand；'annotation.open': ValidatedCommand；'annotation.setPanelRect': ValidatedCommand；'canvas.camera.commit': ValidatedCommand；'canvas.focusSelection': ValidatedCommand；'canvas.zoomIn': ValidatedCommand；'canvas.zoomOut': ValidatedCommand；'canvas.resetZoom': ValidatedCommand；'selection.all': ValidatedCommand；'canvas.tool.hand': ValidatedCommand；'canvas.tool.select': ValidatedCommand；'canvas.tool.set': ValidatedCommand；'clipboard.copy': ValidatedCommand；'clipboard.cut': ValidatedCommand；'clipboard.duplicateSelectionAt': ValidatedCommand；'clipboard.paste': ValidatedCommand；'commandPalette.close': ValidatedCommand；'commandPalette.open': ValidatedCommand；'content.materializeCopy': ValidatedCommand；'content.migrateStorage': ValidatedCommand；'diagnostics.close': ValidatedCommand；'editor.activate': ValidatedCommand；'editor.activateNext': ValidatedCommand；'editor.activatePrevious': ValidatedCommand；'editor.revealRange': ValidatedCommand；'editor.setPaneRatios': ValidatedCommand；'editor.cancelReplace': ValidatedCommand；'editor.close': ValidatedCommand；'editor.enterImmersive': ValidatedCommand；'editor.exitImmersive': ValidatedCommand；'editor.migrateMetrics': ValidatedCommand；'editor.recordActivity': ValidatedCommand；'editor.replacePane': ValidatedCommand；'editor.resetDocumentViews': ValidatedCommand；'editor.setDockWidth': ValidatedCommand；'editor.setPaneLayout': ValidatedCommand；'editor.setWindow': ValidatedCommand；'editor.toggleFormatBrush': ValidatedCommand；'file.cancelPendingOpen': ValidatedCommand；'file.closePanel': ValidatedCommand；'file.openPanel': ValidatedCommand；'file.commitImportedDocuments': ValidatedCommand；'file.createRecoveryPoint': ValidatedCommand；'file.exportText': ValidatedCommand；'file.exportWord': ValidatedCommand；'file.importDocuments': ValidatedCommand；'file.openProject': ValidatedCommand；'file.restoreRecovery': ValidatedCommand；'file.saveAndOpenPending': ValidatedCommand；'file.saveProject': ValidatedCommand；'group.membership.add': ValidatedCommand；'group.membership.close': ValidatedCommand；'group.membership.drop': ValidatedCommand；'group.membership.open': ValidatedCommand；'group.membership.remove': ValidatedCommand；'group.toggleSelection': ValidatedCommand；'group.create': ValidatedCommand；'group.ungroup': ValidatedCommand；'history.redo': ValidatedCommand；'history.undo': ValidatedCommand；'localSemanticProvider.index.rebuild': ValidatedCommand；'localSemanticProvider.setEnabled': ValidatedCommand；'node.create': ValidatedCommand；'node.moveMany': ValidatedCommand；'node.rename': ValidatedCommand；'node.resetSize': ValidatedCommand；'node.resize': ValidatedCommand；'node.seed': ValidatedCommand；'palette.applyAppearance': ValidatedCommand；'palette.open': ValidatedCommand；'palette.close': ValidatedCommand；'palette.colorPicker.close': ValidatedCommand；'palette.colorPicker.commit': ValidatedCommand；'palette.colorPicker.open': ValidatedCommand；'plugin.start': ValidatedCommand；'plugin.stop': ValidatedCommand；'pluginCenter.close': ValidatedCommand；'search.close': ValidatedCommand；'search.open': ValidatedCommand；'search.focus': ValidatedCommand；'search.next': ValidatedCommand；'search.previous': ValidatedCommand；'search.replaceTargets': ValidatedCommand；'search.run': ValidatedCommand；'search.setPanelRect': ValidatedCommand；'selection.box': ValidatedCommand；'selection.clear': ValidatedCommand；'selection.delete': ValidatedCommand；'selection.set': ValidatedCommand；'semanticProvider.clearSessionKey': ValidatedCommand；'semanticProvider.index.rebuild': ValidatedCommand；'semanticProvider.profile.activate': ValidatedCommand；'semanticProvider.profile.remove': ValidatedCommand；'semanticProvider.restorePersonal': ValidatedCommand；'semanticProvider.setSessionKey': ValidatedCommand；'shortcuts.clearOverride': ValidatedCommand；'shortcuts.close': ValidatedCommand；'shortcuts.open': ValidatedCommand；'shortcuts.resetAll': ValidatedCommand；'shortcuts.resetOverride': ValidatedCommand；'shortcuts.restorePreferences': ValidatedCommand；'shortcuts.setOverride': ValidatedCommand；'system.action.execute': ValidatedCommand；'system.document.replace': ValidatedCommand；'system.personalAssets.set': ValidatedCommand；'system.preferences.set': ValidatedCommand；'system.recovery.restore': ValidatedCommand；'textAssist.mergeDefaultRules': ValidatedCommand；'textAssist.openRules': ValidatedCommand；'textAssist.restoreSettings': ValidatedCommand；'textAssist.toggleCompletion': ValidatedCommand；'textAssist.toggleCorrection': ValidatedCommand | [src/protocols/application-commands.ts:11](../src/protocols/application-commands.ts#L11) |

### src/protocols/assets.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| TextAssetReadRequest | interface | path: string；maxBytes?: number | [src/protocols/assets.ts:1](../src/protocols/assets.ts#L1) |
| TextAssetReadResult | interface | path: string；text: string；bytes: number | [src/protocols/assets.ts:7](../src/protocols/assets.ts#L7) |

### src/protocols/assistant-preferences.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| AssistantPreferenceAction | type | type AssistantPreferenceAction = string; | [src/protocols/assistant-preferences.ts:4](../src/protocols/assistant-preferences.ts#L4) |
| AssistantInstruction | interface | id: string；action: string；label: string；category: string；example?: string；requirement: string；available: boolean；customizable: boolean；gap?: boolean；modelEligible?: boolean | [src/protocols/assistant-preferences.ts:5](../src/protocols/assistant-preferences.ts#L5) |
| PreferenceBase | interface | id: string；enabled: boolean；bookId?: string；origin?: 'manual' \| 'explicit' \| 'feedback' | [src/protocols/assistant-preferences.ts:9](../src/protocols/assistant-preferences.ts#L9) |
| AssistantPreferenceEntry | type | type AssistantPreferenceEntry = PreferenceBase & ( \| { kind: 'phrase'; phrase: string; action: AssistantPreferenceAction; gap?: number; status: 'active' \| 'candidate'; evidence: number } \| { kind: 'gap'; gap: number; layout?: 'horizontal' \| 'vertical' \| 'grid' } ); | [src/protocols/assistant-preferences.ts:10](../src/protocols/assistant-preferences.ts#L10) |
| AssistantPreferences | interface | schemaVersion: 1 \| 2；enabled: boolean；learning: boolean；entries: AssistantPreferenceEntry[] | [src/protocols/assistant-preferences.ts:14](../src/protocols/assistant-preferences.ts#L14) |
| AssistantPreferenceAccount | interface | userId: string；installationId?: string；bookId?: string；available: boolean；extended?: boolean | [src/protocols/assistant-preferences.ts:20](../src/protocols/assistant-preferences.ts#L20) |
| AssistantPreferenceSnapshot | interface | revision: number；preferences: AssistantPreferences | [src/protocols/assistant-preferences.ts:21](../src/protocols/assistant-preferences.ts#L21) |
| AssistantPreferenceState | interface | account?: AssistantPreferenceAccount；snapshot?: AssistantPreferenceSnapshot；busy: boolean；error?: string | [src/protocols/assistant-preferences.ts:22](../src/protocols/assistant-preferences.ts#L22) |
| ApplicationCapabilityMap | interface | 'account.assistantPreferences@1': MessageContract<{ account: AssistantPreferenceAccount; write?: { expectedRevision: number; preferences: AssistantPreferences }; }, AssistantPreferenceSnapshot>；'account.assistantPreferences@2': MessageContract<{ account: AssistantPreferenceAccount; write?: { expectedRevision: number; preferences: AssistantPreferences }; }, AssistantPreferenceSnapshot> | [src/protocols/assistant-preferences.ts:66](../src/protocols/assistant-preferences.ts#L66) |
| ApplicationQueryMap | interface | 'account.assistantPreferenceScope@1': MessageContract<undefined, AssistantPreferenceAccount \| undefined>；'ai.personal.state@1': MessageContract<undefined, AssistantPreferenceState>；'ai.instructions@1': MessageContract<undefined, { version: 1; instructions: AssistantInstruction[] }> | [src/protocols/assistant-preferences.ts:76](../src/protocols/assistant-preferences.ts#L76) |
| ApplicationCommandMap | interface | 'ai.personal.open@1': CommandContract；'ai.personal.close@1': CommandContract；'ai.personal.refresh@1': CommandContract；'ai.personal.update@1': CommandContract<{ account: AssistantPreferenceAccount; expectedRevision: number; preferences: AssistantPreferences }>；'ai.personal.export@1': CommandContract<{ ids?: string[] }, { text: string }> | [src/protocols/assistant-preferences.ts:83](../src/protocols/assistant-preferences.ts#L83) |

### src/protocols/book-library.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ApplicationCommandMap | interface | 'bookLibrary.show': CommandContract<undefined, { open: boolean }>；'bookLibrary.enterCanvas': CommandContract<undefined, { open: boolean }>；'bookLibrary.createLocal': CommandContract<undefined, { open: boolean }> | [src/protocols/book-library.ts:3](../src/protocols/book-library.ts#L3) |
| ApplicationQueryMap | interface | 'bookLibrary.state@1': MessageContract<undefined, { open: boolean }> | [src/protocols/book-library.ts:11](../src/protocols/book-library.ts#L11) |

### src/protocols/canvas-agent.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| CanvasAgentQuery | interface | mode: 'state' \| 'selection' \| 'recent' \| 'search' \| 'all' \| 'relations'；query?: string；ids?: string[]；cursor?: number | [src/protocols/canvas-agent.ts:3](../src/protocols/canvas-agent.ts#L3) |
| CanvasAgentNode | interface | id: string；title: string；revision: number；nodeRevision: number；length: number；x: number；y: number；width: number；height: number；color: string；presentation: 'card' \| 'text-box' | [src/protocols/canvas-agent.ts:9](../src/protocols/canvas-agent.ts#L9) |
| CanvasAgentQueryResult | interface | nodes: CanvasAgentNode[]；groups: Array<{ id: string; title: string; members: string[]; revision: number }>；connections: Array<{ id: string; from: string; to: string; line: 'solid' \| 'dashed'; label: string; revision: number }>；total: number；nextCursor?: number；selectedIds?: string[]；recentIds?: string[]；createdIds?: string[]；pendingTask?: { goal: string; question: string }；tasks?: CanvasControlTaskState；available: { nodes: boolean; groups: boolean; connections: boolean } | [src/protocols/canvas-agent.ts:22](../src/protocols/canvas-agent.ts#L22) |
| CanvasAgentReadResult | interface | id: string；revision: number；start: number；text: string；totalLength: number；nextStart?: number | [src/protocols/canvas-agent.ts:35](../src/protocols/canvas-agent.ts#L35) |
| CanvasAgentQueryResultV2 | interface | matches?: Array<{ id: string; revision: number; start: number; length: number }> | [src/protocols/canvas-agent.ts:44](../src/protocols/canvas-agent.ts#L44) |
| CanvasAgentSubmission | interface | plan: CanvasControlPlan；focusIds?: string[]；setting?: { kind: 'theme'; theme: 'light' \| 'dark' } \| { kind: 'background'; color: string }；clarification?: boolean | [src/protocols/canvas-agent.ts:47](../src/protocols/canvas-agent.ts#L47) |
| CanvasRelativePlacement | interface | nodeId: string；anchorId: string；side: 'above' \| 'below' \| 'left' \| 'right'；gap: number | [src/protocols/canvas-agent.ts:53](../src/protocols/canvas-agent.ts#L53) |
| CanvasAgentSubmissionV2 | interface | placements?: CanvasRelativePlacement[] | [src/protocols/canvas-agent.ts:59](../src/protocols/canvas-agent.ts#L59) |
| CanvasControlVerification | interface | status: 'verified' \| 'mismatch' \| 'unavailable'；checked: number；mismatches: Array<{ index: number; field: 'exists' \| 'metadata' \| 'body' \| 'members' \| 'endpoints' }> | [src/protocols/canvas-agent.ts:62](../src/protocols/canvas-agent.ts#L62) |
| CanvasGoalAudit | interface | version: 1；admission: CanvasControlAdmission；bodyTargets: Array<{ id: string; revision: number; length: number; ranges?: Array<{start:number;length:number}> }>；baseline?: Array<{id:string;title:string;revision:number;nodeRevision:number;x:number;y:number;length:number}>；previousBodies?: Array<CanvasAgentReadResult & {reviewId:string}> | [src/protocols/canvas-agent.ts:69](../src/protocols/canvas-agent.ts#L69) |
| ApplicationCapabilityMap | interface | 'canvasControl.goalAudit@1': MessageContract<{ sessionId: string } & ({ close: true } \| { close?: false; reviewId: string; preparationId: string }), CanvasGoalAudit \| undefined>；'canvasControl.agentQuery@1': MessageContract<CanvasControlAdmission & { query: CanvasAgentQuery }, CanvasAgentQueryResult>；'canvasControl.agentQuery@2': MessageContract<CanvasControlAdmission & { query: CanvasAgentQuery }, CanvasAgentQueryResultV2>；'canvasControl.agentRead@1': MessageContract<CanvasControlAdmission & { id: string; start?: number; length?: number }, CanvasAgentReadResult>；'canvasControl.agentRead@2': MessageContract<CanvasControlAdmission & { id: string; start?: number; length?: number; maxTotalCharacters: 16000 \| 32000 \| 64000 }, CanvasAgentReadResult>；'canvasControl.agentPlan@1': MessageContract<CanvasControlAdmission & CanvasAgentSubmission, { text: string }>；'canvasControl.agentPlan@2': MessageContract<CanvasControlAdmission & CanvasAgentSubmissionV2, { text: string }> | [src/protocols/canvas-agent.ts:80](../src/protocols/canvas-agent.ts#L80) |

### src/protocols/canvas-control.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ControlNodeFields | interface | edit?: { start: number; deleteCount: number; insert: string; expectedRevision: number }；title?: string；text?: string；append?: string；x?: number；y?: number；width?: number；height?: number；color?: string；presentation?: 'card' \| 'text-box' | [src/protocols/canvas-control.ts:6](../src/protocols/canvas-control.ts#L6) |
| ControlNodeAction | type | type ControlNodeAction = \| (ControlNodeFields & { type: 'create-node'; ref: string; title: string }) \| (ControlNodeFields & { type: 'update-node'; id: string }); | [src/protocols/canvas-control.ts:19](../src/protocols/canvas-control.ts#L19) |
| ControlGroupAction | type | type ControlGroupAction = \| { type: 'create-group'; ref: string; title: string; members: string[]; color?: string } \| { type: 'update-group'; id: string; title?: string; members?: string[]; color?: string }; | [src/protocols/canvas-control.ts:22](../src/protocols/canvas-control.ts#L22) |
| ControlConnectionAction | type | type ControlConnectionAction = \| { type: 'create-connection'; ref: string; from: string; to: string; line: 'solid' \| 'dashed'; label?: string; color?: string } \| { type: 'update-connection'; id: string; from?: string; to?: string; line?: 'solid' \| 'dashed'; label?: string; color?: string }; | [src/protocols/canvas-control.ts:25](../src/protocols/canvas-control.ts#L25) |
| CanvasControlAction | type | type CanvasControlAction = ControlNodeAction \| ControlGroupAction \| ControlConnectionAction \| { type: 'delete'; ids: string[] }; | [src/protocols/canvas-control.ts:28](../src/protocols/canvas-control.ts#L28) |
| CanvasControlPlan | interface | version: 1 \| 2 \| 3；actions: CanvasControlAction[]；answer?: string | [src/protocols/canvas-control.ts:29](../src/protocols/canvas-control.ts#L29) |
| CanvasControlAdmission | interface | preparationId: string；sessionId: string；prompt: string；sourceIds?: string[] | [src/protocols/canvas-control.ts:32](../src/protocols/canvas-control.ts#L32) |
| CanvasControlOffer | interface | text: string；complete: boolean | [src/protocols/canvas-control.ts:38](../src/protocols/canvas-control.ts#L38) |
| WorkspaceCanvasPreview | interface | plan: CanvasControlPlan；expectedRevision: number；sourceIds?: string[] | [src/protocols/canvas-control.ts:39](../src/protocols/canvas-control.ts#L39) |
| CanvasReviewReceipt | interface | status: CanvasControlTaskState['plans'][number]['status']；createdIds: string[]；created: Record<string, string>；verification?: import('./canvas-agent.ts').CanvasControlVerification；error?: string | [src/protocols/canvas-control.ts:46](../src/protocols/canvas-control.ts#L46) |
| CanvasControlNativeRequest | interface | selectedIds?: string[] | [src/protocols/canvas-control.ts:53](../src/protocols/canvas-control.ts#L53) |
| CanvasCompoundStep | type | type CanvasCompoundStep = { instruction: string } \| { target: string; replace: boolean }; | [src/protocols/canvas-control.ts:54](../src/protocols/canvas-control.ts#L54) |
| CanvasCompoundRequest | interface | steps: CanvasCompoundStep[]；selectedIds?: string[] | [src/protocols/canvas-control.ts:55](../src/protocols/canvas-control.ts#L55) |
| CanvasCompoundTarget | interface | title: string；sourceId?: string；sourceLength?: number；replace: boolean | [src/protocols/canvas-control.ts:56](../src/protocols/canvas-control.ts#L56) |
| CanvasCompoundPreparation | interface | targets?: CanvasCompoundTarget[]；clarification?: string | [src/protocols/canvas-control.ts:57](../src/protocols/canvas-control.ts#L57) |
| CanvasControlResume | interface | sourceIds: string[] | [src/protocols/canvas-control.ts:60](../src/protocols/canvas-control.ts#L60) |
| CanvasControlResult | interface | status: 'applied' \| 'failed' \| 'dismissed'；count: number；verification?: import('./canvas-agent.ts').CanvasControlVerification['status']；message?: string | [src/protocols/canvas-control.ts:61](../src/protocols/canvas-control.ts#L61) |
| CanvasControlPurpose | type | type CanvasControlPurpose = 'appearance' \| 'move' \| 'creation' \| 'structure' \| 'content' \| 'general'; | [src/protocols/canvas-control.ts:62](../src/protocols/canvas-control.ts#L62) |
| CanvasControlContextV2 | interface | instruction: string；objectDirectory: string；targetIds?: string[]；responseSchema?: Record<string, unknown> | [src/protocols/canvas-control.ts:63](../src/protocols/canvas-control.ts#L63) |
| CanvasControlTaskState | interface | version: 1；plans: Array<{ id: string; goal: string; status: 'pending' \| 'applied' \| 'undone' \| 'changed' \| 'failed' \| 'dismissed' \| 'expired'; verification?: import('./canvas-agent.ts').CanvasControlVerification; actions: unknown[]; actionCount: number; omittedActions: number; targets: Array<{ id: string; title: string; revision: number }>; error?: string }> | [src/protocols/canvas-control.ts:64](../src/protocols/canvas-control.ts#L64) |
| CanvasControlReceipt | interface | preparationId: string；status: CanvasControlTaskState['plans'][number]['status']；message: string；directPlanId?: string；repeatableCreation?: string | [src/protocols/canvas-control.ts:70](../src/protocols/canvas-control.ts#L70) |
| CanvasControlPatchPlan | interface | patches: PatchOperation[]；events?: EventDeclaration[]；created: Record<string, string>；nodes?: ContentSummary[] | [src/protocols/canvas-control.ts:77](../src/protocols/canvas-control.ts#L77) |
| CanvasOperationRequest | interface | owner: string；token: string | [src/protocols/canvas-control.ts:85](../src/protocols/canvas-control.ts#L85) |
| CanvasOperationPreparation | interface | plan: CanvasControlPlan；sourceIds: string[]；targets: import('./connections.ts').ConnectionTargetV2[]；label: string；history: boolean；initialLabelSizes?: Record<string,{width:number;height:number}>；connectionControls?: Record<string,import('./connections.ts').ConnectionLoopControl> | [src/protocols/canvas-control.ts:86](../src/protocols/canvas-control.ts#L86) |
| CanvasOperationReceipt | interface | created: Record<string,string>；nodes: ContentSummary[] | [src/protocols/canvas-control.ts:87](../src/protocols/canvas-control.ts#L87) |
| CanvasOperationParticipantRequest | type | type CanvasOperationParticipantRequest=CanvasOperationRequest&({phase:'prepare'}\|{phase:'commit';receipt:CanvasOperationReceipt}); | [src/protocols/canvas-control.ts:88](../src/protocols/canvas-control.ts#L88) |
| CanvasOperationParticipant | interface | handled: boolean；preparation?: CanvasOperationPreparation；patches?: PatchOperation[]；events?: EventDeclaration[] | [src/protocols/canvas-control.ts:89](../src/protocols/canvas-control.ts#L89) |
| CanvasControlNodeRequest | interface | actions: ControlNodeAction[]；expected: ContentSummary[] | [src/protocols/canvas-control.ts:90](../src/protocols/canvas-control.ts#L90) |
| CanvasControlNodePlan | interface | nodes: ContentSummary[] | [src/protocols/canvas-control.ts:94](../src/protocols/canvas-control.ts#L94) |
| CanvasControlGroupRequest | interface | actions: ControlGroupAction[]；expected: GroupRecord[]；nodes: ConnectionNodeGeometry[] | [src/protocols/canvas-control.ts:95](../src/protocols/canvas-control.ts#L95) |
| CanvasControlGroupPlan | interface | targets: ConnectionNodeGeometry[] | [src/protocols/canvas-control.ts:100](../src/protocols/canvas-control.ts#L100) |
| CanvasControlConnectionRequest | interface | actions: ControlConnectionAction[]；expected: ConnectionRecord[]；nodes: ConnectionNodeGeometry[]；initialLabelSizes?: Record<string,{width:number;height:number}>；connectionControls?: Record<string,import('./connections.ts').ConnectionLoopControl> | [src/protocols/canvas-control.ts:101](../src/protocols/canvas-control.ts#L101) |
| CanvasControlReview | interface | nativeLabel?: string；workspaceSteps?: string[]；verification?: import('./canvas-agent.ts').CanvasControlVerification；replacement?: { count: number; nodeCount: number; from: string; to: string; examples: string[] }；planVersion?: 1 \| 2 \| 3；id: string；sessionId: string；createdAt: number；status: 'pending' \| 'applied' \| 'dismissed'；actions: CanvasControlAction[]；affectedConnections?: string[]；titles: Record<string, string>；error?: string | [src/protocols/canvas-control.ts:109](../src/protocols/canvas-control.ts#L109) |
| CanvasControlState | interface | open: boolean；scope: 'selection' \| 'canvas'；execution: 'direct' \| 'review'；reviews: CanvasControlReview[]；navigation?: { heading: string; items: Array<{ id: string; label: string }>; choice?: boolean }；background?: { color: string; previous: string } | [src/protocols/canvas-control.ts:124](../src/protocols/canvas-control.ts#L124) |
| CanvasControlReviewV2 | interface | executionStatus: CanvasControlTaskState['plans'][number]['status'] \| 'applying' \| 'unavailable'；expiresAt: number；createdIds: string[]；before: Record<string, Omit<ControlNodeFields, 'edit' \| 'text' \| 'append'> & { textLength: number }> | [src/protocols/canvas-control.ts:134](../src/protocols/canvas-control.ts#L134) |
| CanvasControlStateV2 | interface | reviews: CanvasControlReviewV2[] | [src/protocols/canvas-control.ts:140](../src/protocols/canvas-control.ts#L140) |
| ApplicationCommandMap | interface | 'canvasControl.navigate@1': CommandContract<{ id: string }>；'canvasControl.background.apply@1': CommandContract；'canvasControl.background.dismiss@1': CommandContract；'canvasControl.open@1': CommandContract；'canvasControl.close@1': CommandContract；'canvasControl.scope@1': CommandContract<{ scope: 'selection' \| 'canvas' }>；'canvasControl.execution@1': CommandContract<{ execution: 'direct' \| 'review' }>；'canvasControl.offer@1': CommandContract<CanvasControlOffer, { message: string; directPlanId?: string }>；'canvasControl.offerWorkspace@1': CommandContract<CanvasControlAdmission & { plan: import('./workspace-actions.ts').WorkspacePlan; selectedIds: string[]; descriptions: string[] }, { message: string }>；'canvasControl.workspacePreview@1': CommandContract<WorkspaceCanvasPreview, { reviewId: string; message: string }>；'canvasControl.native@1': CommandContract<CanvasControlNativeRequest, { message: string }>；'canvasControl.execute@1': CommandContract<CanvasOperationRequest,CanvasOperationReceipt>；'canvasControl.generate@1': CommandContract<{ id: string }, { message: string }>；'canvasControl.apply@1': CommandContract<{ id: string }, { createdIds: string[] }>；'canvasControl.applyItems@1': CommandContract<{ id: string; items: number[] } \| { sessionId: string; items: number[] }, { createdIds: string[] }>；'canvasControl.applyItems@2': CommandContract<{ id: string; items: number[] } \| { sessionId: string; items: number[] }, { createdIds: string[] }>；'canvasControl.updateTitle@1': CommandContract<{ id: string; item: number; title: string }>；'canvasControl.resolveTitles@1': CommandContract<{ id: string }>；'canvasControl.commit@1': CommandContract<{ id: string; token: string }, { createdIds: string[]; created?: Record<string, string> }>；'canvasControl.dismiss@1': CommandContract<{ id: string }>；'canvasControl.revisePending@1': CommandContract<{ sessionId: string; change: 'cancel' \| 'keep-nodes' }, { message: string }> | [src/protocols/canvas-control.ts:142](../src/protocols/canvas-control.ts#L142) |
| ApplicationCapabilityMap | interface | 'canvasControl.prepareCompound@1': MessageContract<CanvasCompoundRequest, CanvasCompoundPreparation>；'canvasControl.operationParticipant@1': MessageContract<CanvasOperationParticipantRequest,CanvasOperationParticipant>；'canvasControl.completeCompound@1': MessageContract<CanvasControlAdmission & { texts: string[] }, { text: string }>；'canvasControl.bindContent@1': MessageContract<CanvasControlAdmission, { ids: string[]; needsChoice: boolean }>；'canvasControl.searchPlan@1': MessageContract<CanvasControlAdmission & { terms: string[]; ungrouped: boolean }, { text: string }>；'canvasControl.context@2': MessageContract<CanvasControlAdmission & { purpose?: CanvasControlPurpose }, CanvasControlContextV2>；'canvasControl.context@3': MessageContract<CanvasControlAdmission & { purpose?: CanvasControlPurpose }, CanvasControlContextV2>；'canvasControl.localPlan@1': MessageContract<CanvasControlAdmission, { handled: boolean; text?: string; unresolvedTarget?: boolean }>；'canvasControl.localCreationPlan@1': MessageContract<CanvasControlAdmission & { instructions: string[] }, { handled: boolean; text?: string; unresolvedTarget?: boolean }>；'canvasControl.localPlan@2': MessageContract<CanvasControlAdmission & { instructions: string[]; expectedSelectionCount?: number }, { handled: boolean; text?: string; unresolvedTarget?: boolean }>；'canvasControl.taskState@1': MessageContract<{ sessionId: string; targetIds?: string[] }, CanvasControlTaskState>；'canvasControl.receipt@1': MessageContract<{ sessionId: string; preparationId?: string; goal?: string }, CanvasControlReceipt \| undefined>；'canvasControl.context@1': MessageContract<CanvasControlAdmission, { instruction: string }>；'canvasControl.nodesPlan@1': MessageContract<CanvasControlNodeRequest, CanvasControlNodePlan>；'canvasControl.nodesPlan@2': MessageContract<CanvasControlNodeRequest, CanvasControlNodePlan>；'canvasControl.nodesPlan@4': MessageContract<CanvasControlNodeRequest, CanvasControlNodePlan>；'canvasControl.nodesPlan@3': MessageContract<CanvasControlNodeRequest, CanvasControlNodePlan>；'canvasControl.groupsPlan@1': MessageContract<CanvasControlGroupRequest, CanvasControlGroupPlan>；'canvasControl.groupsPlan@2': MessageContract<CanvasControlGroupRequest, CanvasControlGroupPlan>；'canvasControl.connectionsPlan@1': MessageContract<CanvasControlConnectionRequest, CanvasControlPatchPlan>；'canvasControl.connectionsPlan@2': MessageContract<CanvasControlConnectionRequest, CanvasControlPatchPlan> | [src/protocols/canvas-control.ts:167](../src/protocols/canvas-control.ts#L167) |
| ApplicationQueryMap | interface | 'canvasControl.state@2': MessageContract<undefined, CanvasControlStateV2>；'canvasControl.state@1': MessageContract<undefined, CanvasControlState>；'canvasControl.reviewReceipt@1': MessageContract<{ id: string }, CanvasReviewReceipt \| undefined> | [src/protocols/canvas-control.ts:190](../src/protocols/canvas-control.ts#L190) |

### src/protocols/canvas.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| CanvasOverviewRequest | interface | nodes: Array<WorldBounds & { id: string }> | [src/protocols/canvas.ts:8](../src/protocols/canvas.ts#L8) |
| CanvasOverviewEntity | interface | id: string；kind: 'group'；color?: string | [src/protocols/canvas.ts:9](../src/protocols/canvas.ts#L9) |
| ApplicationCapabilityMap | interface | 'canvas.overview@1': CapabilityContract<CanvasOverviewRequest, CanvasOverviewEntity[]> | [src/protocols/canvas.ts:11](../src/protocols/canvas.ts#L11) |
| CanvasFocusCommand | type | type CanvasFocusCommand = CommandContract<{ id: string }, boolean>; | [src/protocols/canvas.ts:15](../src/protocols/canvas.ts#L15) |
| ApplicationCommandMap | interface | 'canvas.focusEntity': CanvasFocusCommand；'canvas.viewport.set@1': CommandContract<SetCanvasViewport, CameraState> | [src/protocols/canvas.ts:18](../src/protocols/canvas.ts#L18) |
| CameraState | interface | x: number；y: number；zoom: number | [src/protocols/canvas.ts:24](../src/protocols/canvas.ts#L24) |
| SetCanvasViewport | interface | zoom?: number；entityId?: string；center?: { x: number; y: number }；pan?: { x: number; y: number } | [src/protocols/canvas.ts:30](../src/protocols/canvas.ts#L30) |
| CanvasViewportSize | interface | width: number；height: number；left?: number；top?: number | [src/protocols/canvas.ts:40](../src/protocols/canvas.ts#L40) |
| CanvasViewportCenter | interface | x: number；y: number | [src/protocols/canvas.ts:48](../src/protocols/canvas.ts#L48) |
| CanvasAppearanceSnapshot | interface | color: string；revision: number | [src/protocols/canvas.ts:54](../src/protocols/canvas.ts#L54) |
| CanvasPointerSnapshot | type | type CanvasPointerSnapshot = \| { point: { x: number; y: number } } \| { clear: true }; | [src/protocols/canvas.ts:60](../src/protocols/canvas.ts#L60) |
| CanvasEntityHoverPreview | interface | id?: string；clear?: boolean | [src/protocols/canvas.ts:65](../src/protocols/canvas.ts#L65) |
| CanvasContextRequest | interface | point: { x: number; y: number } | [src/protocols/canvas.ts:71](../src/protocols/canvas.ts#L71) |
| CanvasToolMode | type | type CanvasToolMode = 'select' \| 'hand'; | [src/protocols/canvas.ts:75](../src/protocols/canvas.ts#L75) |
| CanvasZoomRequest | interface | zoom: number；commit?: boolean | [src/protocols/canvas.ts:77](../src/protocols/canvas.ts#L77) |
| CanvasPanRequest | interface | point: { x: number; y: number }；commit?: boolean | [src/protocols/canvas.ts:83](../src/protocols/canvas.ts#L83) |
| CanvasWheelZoomRequest | interface | clientX: number；clientY: number；deltaY: number | [src/protocols/canvas.ts:89](../src/protocols/canvas.ts#L89) |
| DragPreview | interface | owner?: string；positions?: NodePosition[]；duplicateOrigins?: NodePosition[]；clear?: boolean | [src/protocols/canvas.ts:95](../src/protocols/canvas.ts#L95) |
| CanvasSnapGuide | interface | orientation: 'vertical' \| 'horizontal'；position: number；start: number；end: number；kind: 'edge' \| 'center' \| 'spacing' | [src/protocols/canvas.ts:104](../src/protocols/canvas.ts#L104) |
| CanvasSnapPreview | type | type CanvasSnapPreview = { guides: CanvasSnapGuide[] } \| { clear: true }; | [src/protocols/canvas.ts:112](../src/protocols/canvas.ts#L112) |
| LassoPreview | interface | x: number；y: number；width: number；height: number；mode: SelectionMode | [src/protocols/canvas.ts:114](../src/protocols/canvas.ts#L114) |
| LassoSignal | type | type LassoSignal = LassoPreview \| { clear: true }; | [src/protocols/canvas.ts:122](../src/protocols/canvas.ts#L122) |
| CanvasExternalLassoStartRequest | interface | pointerId: number；startClientX: number；startClientY: number；clientX: number；clientY: number；mode: SelectionMode | [src/protocols/canvas.ts:124](../src/protocols/canvas.ts#L124) |
| CanvasExternalLassoPointerRequest | interface | pointerId: number；clientX: number；clientY: number；cancel?: boolean | [src/protocols/canvas.ts:133](../src/protocols/canvas.ts#L133) |
| FocusRequest | interface | bounds: { x: number; y: number; width: number; height: number }；mode?: 'fit' \| 'center-if-overflow' | [src/protocols/canvas.ts:140](../src/protocols/canvas.ts#L140) |

### src/protocols/clipboard.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ClipboardFragment | interface | owner: string；version: 1；entityIds: string[]；payload: unknown | [src/protocols/clipboard.ts:3](../src/protocols/clipboard.ts#L3) |
| ClipboardBundle | interface | format: 'application/x-echo-8-canvas+json'；version: 1；copiedAt: number；sourceIds: string[]；fragments: ClipboardFragment[]；plainTextPreview: string | [src/protocols/clipboard.ts:10](../src/protocols/clipboard.ts#L10) |
| ClipboardInstantiateInput | interface | fragments: ClipboardFragment[]；idMap: Record<string, string>；offset: { x: number; y: number } | [src/protocols/clipboard.ts:19](../src/protocols/clipboard.ts#L19) |
| ClipboardInstantiatePlan | interface | patches: PatchOperation[]；events?: EventDeclaration[]；createdIds?: string[]；selectIds?: string[] | [src/protocols/clipboard.ts:25](../src/protocols/clipboard.ts#L25) |
| ClipboardCopySelectionRequest | interface | sourceIds: string[]；expectedKind?: 'text-node' \| 'group' \| 'connection' | [src/protocols/clipboard.ts:33](../src/protocols/clipboard.ts#L33) |
| ClipboardCapturedPasteRequest | interface | copiedAt: number；sourceIds: string[] | [src/protocols/clipboard.ts:38](../src/protocols/clipboard.ts#L38) |
| ClipboardSourceSnapshot | interface | copiedAt?: number；sourceIds: string[] | [src/protocols/clipboard.ts:43](../src/protocols/clipboard.ts#L43) |
| ClipboardDuplicateRequest | type | type ClipboardDuplicateRequest = ClipboardCopySelectionRequest & { includeInternalRelations?: true } & ( \| { offset: { x: number; y: number } } \| { direction: 'right' \| 'left' \| 'down' \| 'up'; gap?: number } ); | [src/protocols/clipboard.ts:48](../src/protocols/clipboard.ts#L48) |
| ClipboardDuplicateResult | interface | created: number；createdIds: string[]；entityIds: string[]；sourceIds: string[] | [src/protocols/clipboard.ts:53](../src/protocols/clipboard.ts#L53) |
| ApplicationCommandMap | interface | 'clipboard.copySelection@1': CommandContract<ClipboardCopySelectionRequest, { count: number }>；'clipboard.cutSelection@1': CommandContract<ClipboardCopySelectionRequest, { count: number }>；'clipboard.pasteCaptured@1': CommandContract<ClipboardCapturedPasteRequest, { created: number }>；'clipboard.duplicateCaptured@1': CommandContract<ClipboardDuplicateRequest, ClipboardDuplicateResult> | [src/protocols/clipboard.ts:98](../src/protocols/clipboard.ts#L98) |
| ApplicationCapabilityMap | interface | 'clipboard.sources@1': MessageContract<undefined, ClipboardSourceSnapshot> | [src/protocols/clipboard.ts:107](../src/protocols/clipboard.ts#L107) |

### src/protocols/cloud-sync.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ApplicationCommandMap | interface | 'cloudSync.prepareReconnect': CommandContract<undefined, { url: string }>；'cloudSync.syncShortcuts': CommandContract<undefined, { synced: boolean }>；'cloudSync.resolveShortcuts': CommandContract<{choice:'local'\|'account'}, {synced:boolean}>；'cloudSync.open': CommandContract<undefined, { open: boolean }>；'cloudSync.requestSaveAs@1': CommandContract<undefined, { open: boolean }>；'cloudSync.close': CommandContract<undefined, { open: boolean }>；'cloudSync.refresh': CommandContract<undefined, CloudSyncState>；'cloudSync.listProjects': CommandContract<undefined, CloudProjectSummary[]>；'cloudSync.install': CommandContract< { accountId: string }, { installation: CloudInstallationSummary } >；'cloudSync.upgrade': CommandContract< { installationId: string }, { installation: CloudInstallationSummary } >；'cloudSync.openProject': CommandContract< { projectId?: string; takeover?: boolean; discardLocal?: boolean } \| undefined, CloudSyncState >；'cloudSync.createProject': CommandContract<{ name: string }, CloudProjectSummary>；'cloudSync.renameProject': CommandContract< { projectId: string; name: string }, CloudProjectSummary >；'cloudSync.requestDeleteProject': CommandContract< { projectId: string }, { open: boolean } >；'cloudSync.cancelDeleteProject': CommandContract<undefined, { cancelled: boolean }>；'cloudSync.confirmDeleteProject': CommandContract< { projectId: string }, { deleted: boolean; detachedCurrent: boolean } >；'cloudSync.saveCurrentAsProject': CommandContract< { name?: string } \| undefined, CloudProjectSummary >；'cloudSync.disconnectProject': CommandContract<undefined, CloudSyncState>；'cloudSync.syncNow': CommandContract<undefined, CloudSyncState>；'cloudSync.takeover': CommandContract<undefined, CloudSyncState>；'cloudSync.acceptRemote': CommandContract<undefined, CloudSyncState>；'cloudSync.logout': CommandContract<undefined, { loggedOut: boolean }> | [src/protocols/cloud-sync.ts:8](../src/protocols/cloud-sync.ts#L8) |

### src/protocols/commands.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| CommandContract | interface | payload: TPayload；result: TResult | [src/protocols/commands.ts:2](../src/protocols/commands.ts#L2) |
| ApplicationCommandMap | interface |  | [src/protocols/commands.ts:12](../src/protocols/commands.ts#L12) |
| KnownCommandType | type | type KnownCommandType = Extract<keyof ApplicationCommandMap, string>; | [src/protocols/commands.ts:14](../src/protocols/commands.ts#L14) |
| CommandPayload | type | type CommandPayload<TType extends KnownCommandType> = ApplicationCommandMap[TType]['payload']; | [src/protocols/commands.ts:15](../src/protocols/commands.ts#L15) |
| CommandResult | type | type CommandResult<TType extends KnownCommandType> = ApplicationCommandMap[TType]['result']; | [src/protocols/commands.ts:16](../src/protocols/commands.ts#L16) |
| CommandArguments | type | type CommandArguments<TType extends KnownCommandType> = undefined extends CommandPayload<TType> ? [payload?: CommandPayload<TType>] : [payload: CommandPayload<TType>]; | [src/protocols/commands.ts:17](../src/protocols/commands.ts#L17) |
| CommandDispatcher | interface | undefined: Promise<CommandResult<TType>> | [src/protocols/commands.ts:21](../src/protocols/commands.ts#L21) |
| CommandDeferrer | interface | undefined: void | [src/protocols/commands.ts:28](../src/protocols/commands.ts#L28) |

### src/protocols/connection-control.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ConnectionLoopControl | interface | version: 1；kind: 'loop'；maxRounds: number；roundSource?: {version:1;nodeId:string}；route?: {version:1;bottomY:number;laneY?:never}\|{version:2;laneY:number;bottomY?:never} | [src/protocols/connection-control.ts:4](../src/protocols/connection-control.ts#L4) |

### src/protocols/connections.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ConnectionSide | type | type ConnectionSide = 'left' \| 'right' \| 'title'; | [src/protocols/connections.ts:15](../src/protocols/connections.ts#L15) |
| ConnectionEndpoint | interface | nodeId: string；side: ConnectionSide；kind?: 'junction' \| 'group' \| 'assistant' | [src/protocols/connections.ts:19](../src/protocols/connections.ts#L19) |
| ConnectionJunction | interface | id: string；x: number；y: number；revision: number；branchSide?: 'incoming' \| 'outgoing' | [src/protocols/connections.ts:26](../src/protocols/connections.ts#L26) |
| ConnectionGraphSnapshot | interface | version: 1；connections: ConnectionRecord[]；junctions: ConnectionJunction[] | [src/protocols/connections.ts:36](../src/protocols/connections.ts#L36) |
| ConnectionTargetAtRequest | interface | point: { x: number; y: number }；excludeId: string；radius: number | [src/protocols/connections.ts:43](../src/protocols/connections.ts#L43) |
| ConnectionTargetAtContract | type | type ConnectionTargetAtContract = CapabilityContract<ConnectionTargetAtRequest, ConnectionEndpoint \| undefined>; | [src/protocols/connections.ts:44](../src/protocols/connections.ts#L44) |
| ConnectionTargetsRequest | interface | nodes?: ConnectionNodeGeometry[]；excludedIds?: string[]；membership?: import('./groups.ts').GroupDropTargetRequest | [src/protocols/connections.ts:46](../src/protocols/connections.ts#L46) |
| ConnectionTarget | interface | kind: 'group' | [src/protocols/connections.ts:47](../src/protocols/connections.ts#L47) |
| ConnectionTargetV2 | interface | kind: 'group' \| 'assistant' | [src/protocols/connections.ts:49](../src/protocols/connections.ts#L49) |
| ConnectionDelegatePlan | type | type ConnectionDelegatePlan = import('./selection.ts').EntityDeletePlan & { handled: boolean; id?: string }; | [src/protocols/connections.ts:50](../src/protocols/connections.ts#L50) |
| ConnectionLabelDelegatePlan | type | type ConnectionLabelDelegatePlan = ConnectionDelegatePlan & { revision?: number }; | [src/protocols/connections.ts:51](../src/protocols/connections.ts#L51) |
| ConnectionProjection | interface | connections: ConnectionRecord[] | [src/protocols/connections.ts:53](../src/protocols/connections.ts#L53) |
| ConnectionResizeDelegatePlan | type | type ConnectionResizeDelegatePlan = ConnectionLabelDelegatePlan & { width?: number; height?: number }; | [src/protocols/connections.ts:54](../src/protocols/connections.ts#L54) |
| ConnectionPathRequest | interface | from: { x: number; y: number; side?: ConnectionSide }；to: { x: number; y: number; side?: ConnectionSide }；zoom: number | [src/protocols/connections.ts:55](../src/protocols/connections.ts#L55) |
| ConnectionPathSnapshot | interface | path: string；shaftPath: string；arrowPath: string；midpoint: { x: number; y: number }；bounds: { x: number; y: number; width: number; height: number }；regions: Array<{ x: number; y: number; width: number; height: number }> | [src/protocols/connections.ts:56](../src/protocols/connections.ts#L56) |
| ConnectionTargetsContract | type | type ConnectionTargetsContract = CapabilityContract<ConnectionTargetsRequest \| undefined, ConnectionTarget[]>; | [src/protocols/connections.ts:57](../src/protocols/connections.ts#L57) |
| ConnectionDetachContract | type | type ConnectionDetachContract = CapabilityContract<{ ids: string[] }, import('./selection.ts').EntityDeletePlan>; | [src/protocols/connections.ts:58](../src/protocols/connections.ts#L58) |
| ConnectionAddJunctionRequest | interface | x: number；y: number；connections: Array<{ id: string; revision: number }> | [src/protocols/connections.ts:60](../src/protocols/connections.ts#L60) |
| ConnectionAddJunctionBatchRequest | interface | junctions: ConnectionAddJunctionRequest[] | [src/protocols/connections.ts:66](../src/protocols/connections.ts#L66) |
| ConnectionAddJunctionEdgesRequest | interface | connections: ConnectionAddJunctionRequest['connections']；shared?: boolean | [src/protocols/connections.ts:70](../src/protocols/connections.ts#L70) |
| ConnectionMoveJunctionRequest | interface | id: string；x: number；y: number；expectedRevision: number | [src/protocols/connections.ts:76](../src/protocols/connections.ts#L76) |
| ConnectionJunctionPreview | type | type ConnectionJunctionPreview = { id: string; x: number; y: number } \| { positions: Array<{ id: string; x: number; y: number }> } \| { clear: true }; | [src/protocols/connections.ts:83](../src/protocols/connections.ts#L83) |
| ConnectionTitleOrigin | interface | side: 'left' \| 'right'；sourceIsLeft: boolean；sourceCenterX?: number；targetCenterX?: number | [src/protocols/connections.ts:85](../src/protocols/connections.ts#L85) |
| ConnectionRecord | interface | control?: ConnectionLoopControl；titleOrigin?: ConnectionTitleOrigin；id: string；from: ConnectionEndpoint；to: ConnectionEndpoint；label?: string；labelWidth: number；labelHeight: number；lineColor?: string；labelBackgroundColor?: string；labelTextColor?: string；junctionTrunk?: boolean；titleRoute?: boolean；revision: number；createdAt: number | [src/protocols/connections.ts:94](../src/protocols/connections.ts#L94) |
| ConnectionAppearanceSnapshot | interface | junctionColor?: string；junctionRevision?: number；color?: string；revision: number | [src/protocols/connections.ts:140](../src/protocols/connections.ts#L140) |
| ConnectionReconnectRequest | interface | id: string；from: ConnectionEndpoint；to: ConnectionEndpoint；expectedRevision: number；titleOrigin?: ConnectionTitleOrigin | [src/protocols/connections.ts:149](../src/protocols/connections.ts#L149) |
| ConnectionSetLabelRequest | interface | id: string；label: string；expectedRevision: number | [src/protocols/connections.ts:151](../src/protocols/connections.ts#L151) |
| ConnectionResizeLabelRequest | interface | id: string；width: number；height: number；expectedRevision: number | [src/protocols/connections.ts:157](../src/protocols/connections.ts#L157) |
| ApplicationCommandMap | interface | 'connection.setLoopBottom@1': CommandContract<{id:string;expectedRevision:number;bottomY:number},{revision:number}>；'connection.setLoopLane@2': CommandContract<{id:string;expectedRevision:number;laneY:number},{revision:number}>；'connection.properties.open@1': CommandContract<{id:string}>；'connection.properties.close@1': CommandContract；'connection.setControl@1': CommandContract<{id:string;expectedRevision:number;control:ConnectionLoopControl\|null},{revision:number}>；'connection.toolbarToggle@1': CommandContract<{ kind: 'body' \| 'title' \| 'junction' \| 'disconnect' }, { id?: string; ids?: string[]; removed?: number }>；'connection.addJunctionBatch@1': CommandContract<ConnectionAddJunctionBatchRequest, { ids: string[] }>；'connection.addJunctionForEdges@1': CommandContract<ConnectionAddJunctionEdgesRequest, { ids: string[] }>；'connection.reconnect': CommandContract<ConnectionReconnectRequest, { id?: string }>；'connection.moveJunctions': CommandContract<{ positions: ConnectionMoveJunctionRequest[] }, { moved: number }>；'connection.connectSelectedEndpoints': CommandContract<undefined, { id?: string }>；'connection.addJunction': CommandContract<ConnectionAddJunctionRequest, { id: string }>；'connection.addJunctionFromContext': CommandContract<CanvasContextRequest, { id?: string }>；'connection.addJunctionAtPointer': CommandContract<undefined, { id?: string }>；'connection.moveJunction': CommandContract<ConnectionMoveJunctionRequest, { revision: number }>；'connection.nudgeJunction': CommandContract<{ id: string; dx: number; dy: number }, { revision: number }>；'connection.removeSelectedJunctions': CommandContract<undefined, { removed: number }>；'connection.create': CommandContract<{ control?:ConnectionLoopControl; titleRoute?:boolean; titleOrigin?: ConnectionTitleOrigin; from: ConnectionEndpoint; to: ConnectionEndpoint; }, { id?: string }>；'connection.setLabel': CommandContract<ConnectionSetLabelRequest, { revision: number }>；'connection.resizeLabel': CommandContract<ConnectionResizeLabelRequest, { width: number; height: number; revision: number; }>；'connection.toggleSelected': CommandContract<undefined, { removed?: number; id?: string }>；'connection.toggleTitleSelected': CommandContract<undefined, { removed?: number; id?: string; converted?: boolean; }> | [src/protocols/connections.ts:165](../src/protocols/connections.ts#L165) |
| ApplicationQueryMap | interface | 'connection.properties@1': MessageContract<undefined,ConnectionRecord\|undefined> | [src/protocols/connections.ts:205](../src/protocols/connections.ts#L205) |
| ApplicationCapabilityMap | interface | 'connections.creationControl@1': MessageContract<{from:ConnectionEndpoint;to:ConnectionEndpoint},ConnectionLoopControl\|undefined>；'connections.graph@1': MessageContract<undefined, ConnectionGraphSnapshot>；'connections.displayGraph@1': MessageContract<undefined, ConnectionGraphSnapshot>；'connections.projection@1': MessageContract<undefined, ConnectionProjection>；'connections.resizeLabelPlan@1': CapabilityContract<ConnectionResizeLabelRequest, ConnectionResizeDelegatePlan>；'connections.targetAt@1': ConnectionTargetAtContract；'connections.targets@1': ConnectionTargetsContract；'connections.targets@2': CapabilityContract<ConnectionTargetsRequest \| undefined, ConnectionTargetV2[]>；'connections.delegatePlan@1': CapabilityContract<{ from: ConnectionEndpoint; to: ConnectionEndpoint }, ConnectionDelegatePlan>；'connections.labelPlan@1': CapabilityContract<ConnectionSetLabelRequest, ConnectionLabelDelegatePlan>；'connections.path@1': CapabilityContract<ConnectionPathRequest, ConnectionPathSnapshot>；'connections.detachPlan@1': ConnectionDetachContract | [src/protocols/connections.ts:208](../src/protocols/connections.ts#L208) |
| ConnectionDraft | interface | control?: ConnectionLoopControl；titleStartSide?: 'left' \| 'right'；titleOrigin?: ConnectionTitleOrigin；reconnectId?: string；reconnectRevision?: number；from?: ConnectionEndpoint；to?: ConnectionEndpoint；pointer?: { x: number; y: number }；titleRoute?: boolean | [src/protocols/connections.ts:249](../src/protocols/connections.ts#L249) |
| ConnectionNodeGeometry | interface | creationControl?: ConnectionLoopControl；id: string；x: number；y: number；width: number；height: number；kind?: ConnectionEndpoint['kind']；presentation?: 'card' \| 'text-box' | [src/protocols/connections.ts:263](../src/protocols/connections.ts#L263) |
| ConnectionCreatePlanRequest | interface | fromNodeId: string；toNodeId: string | [src/protocols/connections.ts:325](../src/protocols/connections.ts#L325) |
| ConnectionMutationPlan | interface | id: string；patches: PatchOperation[]；events?: EventDeclaration[] | [src/protocols/connections.ts:330](../src/protocols/connections.ts#L330) |
| ConnectionBindingChanges | interface | changes: Array<{before?:ConnectionRecord;after?:ConnectionRecord}> | [src/protocols/connections.ts:337](../src/protocols/connections.ts#L337) |
| ApplicationCapabilityMap | interface | 'connections.bindingChangesPlan@1': CapabilityContract<ConnectionBindingChanges,import('./selection.ts').EntityDeletePlan>；'connections.deletePlan@1': CapabilityContract<{connections:Array<{id:string;expectedRevision:number}>},import('./selection.ts').EntityDeletePlan> | [src/protocols/connections.ts:340](../src/protocols/connections.ts#L340) |
| ConnectionLogicalGraph | interface | version: 1；links: Array<{id:string;from:ConnectionEndpoint;to:ConnectionEndpoint;relation:'flow'\|'insert';segments:string[]}> | [src/protocols/connections.ts:460](../src/protocols/connections.ts#L460) |
| ApplicationCapabilityMap | interface | 'connections.logicalGraph@1': MessageContract<undefined,ConnectionLogicalGraph> | [src/protocols/connections.ts:461](../src/protocols/connections.ts#L461) |

### src/protocols/content.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ContentNodePresentation | type | type ContentNodePresentation = 'card' \| 'text-box'; | [src/protocols/content.ts:3](../src/protocols/content.ts#L3) |
| ContentNodeResizeLimits | interface | minWidth: number；maxWidth?: number；minHeight: number；maxHeight: number | [src/protocols/content.ts:5](../src/protocols/content.ts#L5) |
| ContentSummary | interface | id: string；title: string；preview: string；x: number；y: number；width: number；height: number；titleColor: string；textColor: string；presentation?: ContentNodePresentation；resizeLimits?: ContentNodeResizeLimits；revision: number；nodeRevision?: number；length: number | [src/protocols/content.ts:13](../src/protocols/content.ts#L13) |
| ContentPlacement | type | type ContentPlacement = 'canvas' \| 'system'; | [src/protocols/content.ts:33](../src/protocols/content.ts#L33) |
| ContentCatalogRequest | interface | sinceVersion?: number | [src/protocols/content.ts:35](../src/protocols/content.ts#L35) |
| ContentCatalogDelta | interface | version: number；reset: boolean；summaries: ContentSummary[]；removedIds: string[] | [src/protocols/content.ts:39](../src/protocols/content.ts#L39) |
| ContentCatalogInvalidation | interface | version: number；geometry?: boolean | [src/protocols/content.ts:46](../src/protocols/content.ts#L46) |
| ContentMetricsRequest | interface | nodeIds: string[] | [src/protocols/content.ts:51](../src/protocols/content.ts#L51) |
| ContentSummariesRequest | interface | nodeIds: string[] | [src/protocols/content.ts:55](../src/protocols/content.ts#L55) |
| ContentMetricsSnapshot | interface | nodeCount: number；utf16Units: number | [src/protocols/content.ts:59](../src/protocols/content.ts#L59) |
| ContentNodeMetrics | interface | nodeId: string；revision: number；utf16Units: number；graphemes: number；nonWhitespaceGraphemes: number | [src/protocols/content.ts:64](../src/protocols/content.ts#L64) |
| ContentMetricsSnapshotV2 | interface | graphemes: number；nonWhitespaceGraphemes: number；byNode: Record<string, ContentNodeMetrics> | [src/protocols/content.ts:73](../src/protocols/content.ts#L73) |
| ContentNodeMetricsV3 | interface | writingUnits: number | [src/protocols/content.ts:79](../src/protocols/content.ts#L79) |
| ContentMetricsSnapshotV3 | interface | writingUnits: number；byNode: Record<string, ContentNodeMetricsV3> | [src/protocols/content.ts:85](../src/protocols/content.ts#L85) |
| NodePosition | interface | id: string；x: number；y: number | [src/protocols/content.ts:90](../src/protocols/content.ts#L90) |
| ContentMovePlanRequest | interface | positions: NodePosition[] | [src/protocols/content.ts:96](../src/protocols/content.ts#L96) |
| ContentMovePlan | interface | positions: NodePosition[]；patches: PatchOperation[]；events?: EventDeclaration[] | [src/protocols/content.ts:100](../src/protocols/content.ts#L100) |
| ContentMoveAttachmentsRequest | interface | nodes: Array<Pick<ContentSummary, 'id' \| 'x' \| 'y' \| 'width' \| 'height' \| 'presentation'>> | [src/protocols/content.ts:107](../src/protocols/content.ts#L107) |
| ContentMoveAttachmentsPlan | interface | patches: PatchOperation[]；events?: EventDeclaration[] | [src/protocols/content.ts:110](../src/protocols/content.ts#L110) |
| ApplicationCapabilityMap | interface | 'content.moveAttachmentsPlan@1': import('./messages.ts').MessageContract<ContentMoveAttachmentsRequest, ContentMoveAttachmentsPlan> | [src/protocols/content.ts:112](../src/protocols/content.ts#L112) |
| ContentRenamePlanRequest | interface | nodeId: string；title: string；expectedNodeRevision?: number；reservedTitles?: string[] | [src/protocols/content.ts:117](../src/protocols/content.ts#L117) |
| ContentRenamePlan | interface | nodeId: string；nodeRevision: number；resolvedTitle: string；patches: PatchOperation[]；events?: EventDeclaration[] | [src/protocols/content.ts:125](../src/protocols/content.ts#L125) |
| ContentCreatePlanRequest | interface | title: string；body?: string；x?: number；y?: number；automaticContext?: boolean；placement?: ContentPlacement；reservedTitles?: string[] | [src/protocols/content.ts:133](../src/protocols/content.ts#L133) |
| ContentPlacementPlanRequest | interface | nodeId: string；placement: ContentPlacement | [src/protocols/content.ts:146](../src/protocols/content.ts#L146) |
| ContentClonePlanRequest | interface | sourceId: string；expectedRevision: number；title: string；x?: number；y?: number | [src/protocols/content.ts:151](../src/protocols/content.ts#L151) |
| ContentMaterializeCopyRequest | interface | sourceId: string；title?: string；x: number；y: number | [src/protocols/content.ts:160](../src/protocols/content.ts#L160) |
| ContentAppendPlanRequest | interface | nodeId: string；text: string；expectedRevision: number | [src/protocols/content.ts:167](../src/protocols/content.ts#L167) |
| ContentDeltaPlanRequest | interface | nodeId: string；start: number；deleteCount: number；insert: string；expectedRevision: number | [src/protocols/content.ts:173](../src/protocols/content.ts#L173) |
| ContentMutationPlan | interface | nodeId: string；revision: number；length: number；resolvedTitle?: string；geometry?: { x: number; y: number; width: number; height: number }；patches: PatchOperation[]；events?: EventDeclaration[] | [src/protocols/content.ts:181](../src/protocols/content.ts#L181) |
| ContentStorageInfoRequest | interface | nodeId: string | [src/protocols/content.ts:191](../src/protocols/content.ts#L191) |
| ContentStorageInfo | interface | nodeId: string；revision: number；length: number；storageVersion: 2；chunkSize: number；chunkCount: number；largestChunk: number | [src/protocols/content.ts:195](../src/protocols/content.ts#L195) |
| ContentReferenceDropZone | interface | owner: string；active: boolean；rect?: { x: number; y: number; width: number; height: number } | [src/protocols/content.ts:205](../src/protocols/content.ts#L205) |
| ContentReferenceDragPreview | interface | sourceId?: string；sourceIds?: string[]；targetOwner?: string；overTarget?: boolean；clear?: boolean | [src/protocols/content.ts:211](../src/protocols/content.ts#L211) |
| ContentReferenceDrop | interface | sourceId: string；sourceIds?: string[]；targetOwner: string | [src/protocols/content.ts:220](../src/protocols/content.ts#L220) |
| SetNodePresentationRequest | interface | id: string；presentation: ContentNodePresentation；expectedRevision?: number | [src/protocols/content.ts:227](../src/protocols/content.ts#L227) |
| SetNodePresentationResult | interface | presentation: ContentNodePresentation；width: number；height: number；revision: number | [src/protocols/content.ts:233](../src/protocols/content.ts#L233) |
| ToggleSelectedNodePresentationResult | interface | changed: number | [src/protocols/content.ts:240](../src/protocols/content.ts#L240) |
| ApplicationCommandMap | interface | 'node.presentation.set': CommandContract<SetNodePresentationRequest, SetNodePresentationResult>；'node.toggleSelectedPresentation': CommandContract<undefined, ToggleSelectedNodePresentationResult> | [src/protocols/content.ts:245](../src/protocols/content.ts#L245) |

### src/protocols/diagnostics.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| DiagnosticRecord | interface | id: number；timestamp: number；level: 'info' \| 'warn' \| 'error'；source: string；message: string；detail?: unknown | [src/protocols/diagnostics.ts:1](../src/protocols/diagnostics.ts#L1) |

### src/protocols/editor.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| EditorOpenMode | type | type EditorOpenMode = 'replace' \| 'add'; | [src/protocols/editor.ts:6](../src/protocols/editor.ts#L6) |
| EditorOpenRequest | interface | id: string；mode?: EditorOpenMode；reveal?: { start: number; end: number; revision?: number; } | [src/protocols/editor.ts:8](../src/protocols/editor.ts#L8) |
| EditorOpenResult | interface | status: 'opened' \| 'activated' \| 'replaced' \| 'limit'；openPanes: string[] | [src/protocols/editor.ts:20](../src/protocols/editor.ts#L20) |
| EditorOpenRequested | interface | id: string；reason?: string；mode?: EditorOpenMode | [src/protocols/editor.ts:25](../src/protocols/editor.ts#L25) |
| WritingActivityKind | type | type WritingActivityKind = 'insert' \| 'composition' \| 'delete' \| 'paste' \| 'replace' \| 'move'; | [src/protocols/editor.ts:31](../src/protocols/editor.ts#L31) |
| EditorRevealRequest | interface | id: string；start: number；end: number；revision?: number；requestId: string | [src/protocols/editor.ts:33](../src/protocols/editor.ts#L33) |
| EditorContextSnapshot | interface | openPanes: string[]；activePane?: string；immersivePane?: string | [src/protocols/editor.ts:41](../src/protocols/editor.ts#L41) |
| EditorSelectionSnapshot | interface | id: string；start: number；end: number；focused?: boolean；screenAnchor?: { x: number; y: number } | [src/protocols/editor.ts:47](../src/protocols/editor.ts#L47) |
| EditorDocumentInvalidation | interface | all?: boolean；content?: Array<{ id: string; revision?: number }>；formatting?: Array<{ id: string; revision?: number }>；metadataIds?: string[] | [src/protocols/editor.ts:56](../src/protocols/editor.ts#L56) |
| EditorPaneState | interface | openPanes: string[]；activePane?: string；pendingPane?: string；revealRequest?: EditorRevealRequest；dockWidth: number；immersivePane?: string；paneRecency: Record<string, number>；paneWindows: Record<string, number>；paneRatios: Record<string, number> | [src/protocols/editor.ts:63](../src/protocols/editor.ts#L63) |
| WritingActivityRequest | interface | nodeId: string；kind: WritingActivityKind；insertedText: string；deletedText: string | [src/protocols/editor.ts:75](../src/protocols/editor.ts#L75) |
| WritingMetricsSnapshot | interface | nodeId: string；startedAt: number；lastActivityAt: number；activeMs: number；typedGraphemes: number；deletedGraphemes: number；pastedUtf16Units: number；idleTimeoutMs: number | [src/protocols/editor.ts:82](../src/protocols/editor.ts#L82) |
| EditorMetricsSnapshot | interface | runtimeSessionId: string；byNode: Record<string, WritingMetricsSnapshot> | [src/protocols/editor.ts:93](../src/protocols/editor.ts#L93) |
| EditorMetricsRequest | interface | nodeIds: string[] | [src/protocols/editor.ts:98](../src/protocols/editor.ts#L98) |
| EditorSteppedFormatKey | type | type EditorSteppedFormatKey = \| 'fontSize' \| 'fontWeight' \| 'lineHeight' \| 'letterSpacing' \| 'firstLineIndent' \| 'paragraphSpacing'; | [src/protocols/editor.ts:102](../src/protocols/editor.ts#L102) |
| EditorFormatStepRequest | interface | id: string；property: EditorSteppedFormatKey；direction: -1 \| 1 | [src/protocols/editor.ts:110](../src/protocols/editor.ts#L110) |
| ApplyContentDeltaRequest | interface | nodeId: string；start: number；deleteCount: number；insert: string；expectedRevision?: number；typingSessionId?: string；inheritFormat?: TextDocumentFormat；annotationCopies?: AnnotationClipboardItem[] | [src/protocols/editor.ts:116](../src/protocols/editor.ts#L116) |
| ApplyContentDeltaResult | interface | revision: number；length: number；formatRevision?: number | [src/protocols/editor.ts:128](../src/protocols/editor.ts#L128) |
| MoveContentRangeRequest | interface | nodeId: string；start: number；end: number；target: number；expectedRevision?: number | [src/protocols/editor.ts:134](../src/protocols/editor.ts#L134) |
| ApplicationCommandMap | interface | 'editor.clearFormat': CommandContract<{ id?: string } \| undefined, boolean>；'editor.open': CommandContract<EditorOpenRequest, EditorOpenResult>；'editor.closeAll': CommandContract<undefined, boolean>；'editor.closeActive': CommandContract<undefined, boolean>；'editor.toggleImmersive': CommandContract<undefined, boolean>；'content.applyDelta': CommandContract<ApplyContentDeltaRequest, ApplyContentDeltaResult>；'content.moveRange': CommandContract<MoveContentRangeRequest, ApplyContentDeltaResult> | [src/protocols/editor.ts:144](../src/protocols/editor.ts#L144) |

### src/protocols/files.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ProjectPluginDescriptor | interface | id: string；version: string；dataVersion?: number；namespaces: string[]；available: boolean | [src/protocols/files.ts:28](../src/protocols/files.ts#L28) |
| ProjectHistoryEntry | interface | id: string；label: string；timestamp: number；forward: PatchOperation[]；inverse: PatchOperation[]；mergeKey?: string；mergeWindowMs?: number | [src/protocols/files.ts:37](../src/protocols/files.ts#L37) |
| ProjectHistorySnapshot | interface | undo: ProjectHistoryEntry[]；redo: ProjectHistoryEntry[] | [src/protocols/files.ts:47](../src/protocols/files.ts#L47) |
| ProjectSource | interface | document: DomainSnapshot；plugins: ProjectPluginDescriptor[]；history?: ProjectHistorySnapshot | [src/protocols/files.ts:52](../src/protocols/files.ts#L52) |
| DocumentRevisionSnapshot | interface | revision: number | [src/protocols/files.ts:62](../src/protocols/files.ts#L62) |
| FileRuntimeState | interface | open: boolean；savedDocumentRevision?: number；hasProjectDestination: boolean；cloudProjectActive: boolean；saveLocationRequired: boolean；pendingOpenName?: string；pendingOpen?: { kind: 'picker' \| 'file'; phase: 'needs-decision' \| 'ready-to-choose'; fileName?: string; } | [src/protocols/files.ts:66](../src/protocols/files.ts#L66) |
| ProjectOpenRequestResult | interface | openPicker: boolean | [src/protocols/files.ts:81](../src/protocols/files.ts#L81) |
| PendingProjectOpenProceedResult | interface | openPicker: boolean；authorizationId?: string；openedDroppedFile?: boolean | [src/protocols/files.ts:85](../src/protocols/files.ts#L85) |
| LibraryProjectOpenPayload | interface | file: Blob & { name?: string }；destination?: FileSaveTarget | [src/protocols/files.ts:92](../src/protocols/files.ts#L92) |
| ProjectManifestV1 | interface | type: 'manifest'；kind: typeof PROJECT_KIND；formatVersion: 1；coreVersion: '0.1.0'；savedAt: number；documentRevision: number；plugins: ProjectPluginDescriptor[] | [src/protocols/files.ts:97](../src/protocols/files.ts#L97) |
| ProjectManifestV2 | interface | type: 'manifest'；kind: typeof PROJECT_KIND；formatVersion: typeof PROJECT_FORMAT_VERSION；coreVersion: '0.1.0'；savedAt: number；documentRevision: number；historyMode: 'none'；plugins: ProjectPluginDescriptor[] | [src/protocols/files.ts:107](../src/protocols/files.ts#L107) |
| ProjectManifest | type | type ProjectManifest = ProjectManifestV1 \| ProjectManifestV2; | [src/protocols/files.ts:119](../src/protocols/files.ts#L119) |
| ProjectFooterV1 | interface | type: 'footer'；algorithm: 'crc32'；checksum: string；entryCount: number | [src/protocols/files.ts:121](../src/protocols/files.ts#L121) |
| ProjectOpenPayload | interface | manifest: ProjectManifest；document: DomainSnapshot；history: ProjectHistorySnapshot；origin?: 'file' \| 'cloud' \| 'new' \| 'recovery' \| 'external' | [src/protocols/files.ts:128](../src/protocols/files.ts#L128) |
| RecoveryPointSummary | interface | id: string；label: string；createdAt: number；documentRevision: number；recordCount: number | [src/protocols/files.ts:136](../src/protocols/files.ts#L136) |
| RecoveryPreview | interface | id: string；label: string；createdAt: number；currentDocumentRevision: number；targetDocumentRevision: number；currentRecordCount: number；targetRecordCount: number；currentNamespaceCount: number；targetNamespaceCount: number；targetUndoEntries: number；targetRedoEntries: number；targetPluginCount: number | [src/protocols/files.ts:144](../src/protocols/files.ts#L144) |
| PersistenceSnapshot | interface | state: 'idle' \| 'pending' \| 'saving' \| 'saved' \| 'error' \| 'memory-only'；lastSavedAt?: number；checkpointAt?: number；error?: string；journalEntries: number；recoveryPoints: number；autosaveIntervalMs: number；checkpointPerformance?: CheckpointPerformanceSnapshot | [src/protocols/files.ts:159](../src/protocols/files.ts#L159) |
| ApplicationCommandMap | interface | 'file.saveLocalCopy@1': CommandContract<undefined, { taskId: string }>；'file.cancelOperation@1': CommandContract<{ taskId: string }, { requested: boolean }>；'system.document.new': CommandContract<undefined, { id: string }>；'file.saveLocal@1': CommandContract<undefined, { taskId: string }>；'file.saveProjectAs': CommandContract<undefined, unknown>；'file.chooseOpenProject': CommandContract<undefined, ProjectOpenRequestResult>；'file.openProjectFromLibrary': CommandContract<LibraryProjectOpenPayload, { taskId: string }>；'file.requestOpenProject': CommandContract<undefined, ProjectOpenRequestResult>；'file.proceedPendingOpen': CommandContract< { authorizationId?: string } \| undefined, PendingProjectOpenProceedResult >；'system.persistence.checkpoint': CommandContract<{ label?: string } \| undefined, RecoveryPointSummary>；'system.persistence.setAutosaveInterval': CommandContract<{ intervalMs: number }, PersistenceSnapshot> | [src/protocols/files.ts:171](../src/protocols/files.ts#L171) |
| LocalFileTaskResult | interface | taskId: string；state: 'running' \| 'ready' \| 'error' \| 'cancelled'；message?: string | [src/protocols/files.ts:189](../src/protocols/files.ts#L189) |
| ApplicationCapabilityMap | interface | 'file.operationResult@1': MessageContract<{ taskId: string }, LocalFileTaskResult \| undefined> | [src/protocols/files.ts:196](../src/protocols/files.ts#L196) |
| CheckpointPerformanceSnapshot | interface | measuredAt: number；durationMs: number；prepareMs: number；longestMainThreadBlockMs: number；usedWorker: boolean | [src/protocols/files.ts:201](../src/protocols/files.ts#L201) |
| FileArtifact | interface | filename: string；mimeType: string；blob: Blob | [src/protocols/files.ts:224](../src/protocols/files.ts#L224) |
| FileWritableTarget | interface | write: Promise<void>；close: Promise<void>；abort?: Promise<void> | [src/protocols/files.ts:230](../src/protocols/files.ts#L230) |
| FileSaveTarget | interface | name: string；createWritable: Promise<FileWritableTarget>；getFile?: Promise<File>；move?: Promise<void>；queryPermission?: Promise<PermissionState> | [src/protocols/files.ts:236](../src/protocols/files.ts#L236) |
| FileReadWriteTarget | interface | getFile: Promise<File> | [src/protocols/files.ts:247](../src/protocols/files.ts#L247) |
| FileDirectoryTarget | interface | name: string；getFileHandle: Promise<FileSaveTarget>；getDirectoryHandle?: Promise<FileDirectoryTarget>；removeEntry?: Promise<void>；isSameEntry?: Promise<boolean>；queryPermission?: Promise<PermissionState> | [src/protocols/files.ts:251](../src/protocols/files.ts#L251) |
| FileOperationStatus | interface | operation: 'project-save' \| 'project-open' \| 'text-export' \| 'word-export' \| 'document-import' \| 'recovery'；state: 'running' \| 'ready' \| 'error'；message: string；progress?: number | [src/protocols/files.ts:267](../src/protocols/files.ts#L267) |
| TextExportScope | type | type TextExportScope = 'current' \| 'canvas'; | [src/protocols/files.ts:274](../src/protocols/files.ts#L274) |

### src/protocols/floating.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| FloatingPanelRect | interface | x: number；y: number；width: number；height: number | [src/protocols/floating.ts:1](../src/protocols/floating.ts#L1) |

### src/protocols/formatting.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| TextDocumentFormat | interface | fontSize: number；fontWeight: number；lineHeight: number；letterSpacing: number；color: string；firstLineIndent: number；paragraphSpacing: number | [src/protocols/formatting.ts:2](../src/protocols/formatting.ts#L2) |
| TextFormatSnapshot | interface | nodeId: string；revision: number；format: TextDocumentFormat | [src/protocols/formatting.ts:12](../src/protocols/formatting.ts#L12) |
| TextFormatScope | type | type TextFormatScope = 'selection' \| 'paragraph'; | [src/protocols/formatting.ts:18](../src/protocols/formatting.ts#L18) |
| TextAnchorBias | type | type TextAnchorBias = 'before' \| 'after'; | [src/protocols/formatting.ts:20](../src/protocols/formatting.ts#L20) |
| TextAnchor | interface | offset: number；bias: TextAnchorBias | [src/protocols/formatting.ts:26](../src/protocols/formatting.ts#L26) |
| TextFormatMark | interface | id: string；nodeId: string；scope: TextFormatScope；start: TextAnchor；end: TextAnchor；format: Partial<TextDocumentFormat>；revision: number | [src/protocols/formatting.ts:31](../src/protocols/formatting.ts#L31) |
| TextFormattingSnapshot | interface | contentRevision: number；rangeStart: number；rangeLength: number；marks: TextFormatMark[] | [src/protocols/formatting.ts:41](../src/protocols/formatting.ts#L41) |
| SetTextDocumentFormatRequest | interface | nodeId: string；expectedRevision: number；patch: Partial<TextDocumentFormat> | [src/protocols/formatting.ts:48](../src/protocols/formatting.ts#L48) |
| ResetTextFormatRequest | interface | nodeId: string；expectedRevision: number；expectedContentRevision: number | [src/protocols/formatting.ts:55](../src/protocols/formatting.ts#L55) |
| SetTextRangeFormatRequest | interface | nodeId: string；expectedRevision: number；expectedContentRevision: number；start: number；end: number；scope: TextFormatScope；patch: Partial<TextDocumentFormat> | [src/protocols/formatting.ts:61](../src/protocols/formatting.ts#L61) |
| ApplyTextFormattingRequest | type | type ApplyTextFormattingRequest = SetTextRangeFormatRequest; | [src/protocols/formatting.ts:72](../src/protocols/formatting.ts#L72) |
| TextFormattingRequest | interface | nodeId: string；start?: number；length?: number | [src/protocols/formatting.ts:74](../src/protocols/formatting.ts#L74) |
| ApplicationCommandMap | interface | 'content.setDocumentFormat': CommandContract<SetTextDocumentFormatRequest, TextFormatSnapshot>；'content.resetFormat': CommandContract<ResetTextFormatRequest, TextFormattingSnapshot>；'content.setRangeFormat': CommandContract<SetTextRangeFormatRequest, TextFormattingSnapshot>；'content.applyFormatting': CommandContract<ApplyTextFormattingRequest, TextFormattingSnapshot> | [src/protocols/formatting.ts:81](../src/protocols/formatting.ts#L81) |

### src/protocols/groups.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| GroupTitleStyle | interface | fontSize: number；fontWeight: number | [src/protocols/groups.ts:1](../src/protocols/groups.ts#L1) |
| GroupTitleMark | interface | start: number；end: number | [src/protocols/groups.ts:6](../src/protocols/groups.ts#L6) |
| GroupRecord | interface | id: string；title: string；memberIds: string[]；titleStyle: GroupTitleStyle；titleMarks?: GroupTitleMark[]；color?: string；revision: number；createdAt: number；updatedAt: number | [src/protocols/groups.ts:11](../src/protocols/groups.ts#L11) |
| GroupDropPointer | interface | x: number；y: number | [src/protocols/groups.ts:24](../src/protocols/groups.ts#L24) |
| GroupDropTargetRequest | interface | nodeId: string；nodeIds?: string[]；pointer: GroupDropPointer | [src/protocols/groups.ts:29](../src/protocols/groups.ts#L29) |
| GroupDropTarget | interface | action: 'add' \| 'remove'；groupId: string | [src/protocols/groups.ts:36](../src/protocols/groups.ts#L36) |
| GroupMembershipPreview | type | type GroupMembershipPreview = \| { nodeId: string; nodeIds?: string[]; pointer: GroupDropPointer; active: boolean; } \| { clear: true }; | [src/protocols/groups.ts:42](../src/protocols/groups.ts#L42) |
| GroupMembershipDropRequest | interface | positions: Array<{ id: string; x: number; y: number }>；target: GroupDropTarget | [src/protocols/groups.ts:51](../src/protocols/groups.ts#L51) |
| ApplicationCommandMap | interface | 'group.rename@1': CommandContract<{ id: string; title: string; expectedRevision: number }>；'group.membership.applySelected@1': CommandContract<{ action: 'add' \| 'remove' }, { changed: number }> | [src/protocols/groups.ts:57](../src/protocols/groups.ts#L57) |

### src/protocols/interactions.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| InteractionMode | type | type InteractionMode = \| 'idle' \| 'panning' \| 'selecting' \| 'dragging-node' \| 'resizing' \| 'connecting' \| 'editing-title' \| 'editing-body' \| 'resizing-dock' \| 'immersive'; | [src/protocols/interactions.ts:2](../src/protocols/interactions.ts#L2) |
| InteractionSnapshot | interface | mode: InteractionMode；owner?: string；sessionId?: string | [src/protocols/interactions.ts:14](../src/protocols/interactions.ts#L14) |
| InteractionBeginRequest | interface | mode: Exclude<InteractionMode, 'idle'>；sessionId?: string | [src/protocols/interactions.ts:20](../src/protocols/interactions.ts#L20) |
| InteractionEndRequest | interface | mode?: Exclude<InteractionMode, 'idle'>；sessionId?: string | [src/protocols/interactions.ts:26](../src/protocols/interactions.ts#L26) |
| ApplicationCommandMap | interface | 'interaction.begin': CommandContract<InteractionBeginRequest, InteractionSnapshot>；'interaction.end': CommandContract<InteractionEndRequest \| undefined, InteractionSnapshot & { ended: boolean }> | [src/protocols/interactions.ts:47](../src/protocols/interactions.ts#L47) |

### src/protocols/layout.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| SmartSnapRequest | interface | dragged: WorldBounds；movingIds: string[]；mode: 'nodes' \| 'group'；threshold: number | [src/protocols/layout.ts:5](../src/protocols/layout.ts#L5) |
| SmartSnapResult | interface | offsetX: number；offsetY: number；guides: CanvasSnapGuide[] | [src/protocols/layout.ts:12](../src/protocols/layout.ts#L12) |
| SmartLayoutSettings | interface | guides: boolean；snap: boolean | [src/protocols/layout.ts:18](../src/protocols/layout.ts#L18) |
| SmartResizeSnapRequest | interface | resized: WorldBounds；resizingId: string；threshold: number | [src/protocols/layout.ts:20](../src/protocols/layout.ts#L20) |
| SmartResizeSnapResult | interface | width: number；height: number；guides: CanvasSnapGuide[] | [src/protocols/layout.ts:26](../src/protocols/layout.ts#L26) |
| GridArrangePlanRequest | interface | nodeIds: string[]；mode?: ArrangeMode；direction?: 'horizontal' \| 'vertical' | [src/protocols/layout.ts:32](../src/protocols/layout.ts#L32) |
| ArrangeMode | type | type ArrangeMode = 'grid' \| 'horizontal' \| 'vertical'; | [src/protocols/layout.ts:39](../src/protocols/layout.ts#L39) |
| GridArrangePlan | interface | selected: number；changed: number；columns: number；patches: PatchOperation[]；events?: EventDeclaration[] | [src/protocols/layout.ts:41](../src/protocols/layout.ts#L41) |
| ArrangeCycleResult | interface | mode: ArrangeMode；nextMode: ArrangeMode；resetAfterMs: number | [src/protocols/layout.ts:49](../src/protocols/layout.ts#L49) |
| ApplicationCommandMap | interface | 'layout.toggleGuides@1': CommandContract<undefined, SmartLayoutSettings>；'layout.toggleSnap@1': CommandContract<undefined, SmartLayoutSettings>；'layout.arrangeNodes@1': CommandContract<{ nodeIds: string[]; mode: ArrangeMode }, { selected: number; changed: number; columns: number }>；'node.arrangeSelectedCycle': CommandContract<undefined, ArrangeCycleResult>；'node.arrangeSelectedGrid': CommandContract<undefined, { selected: number; changed: number; columns: number }>；'node.arrangeSelectedGrid.horizontal': CommandContract<undefined, { selected: number; changed: number; columns: number }>；'node.arrangeSelectedGrid.vertical': CommandContract<undefined, { selected: number; changed: number; columns: number }> | [src/protocols/layout.ts:56](../src/protocols/layout.ts#L56) |

### src/protocols/local-language.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| LocalLanguageRequest | interface | texts: string[] | [src/protocols/local-language.ts:3](../src/protocols/local-language.ts#L3) |
| LocalLanguageResult | type | type LocalLanguageResult = { ready: true; modelId: LocalSemanticModelId; vectors: Float32Array[] } \| { ready: false; reason: 'disabled' \| 'unavailable' }; | [src/protocols/local-language.ts:4](../src/protocols/local-language.ts#L4) |
| ApplicationCapabilityMap | interface | 'language.embed@1': MessageContract<LocalLanguageRequest, LocalLanguageResult> | [src/protocols/local-language.ts:8](../src/protocols/local-language.ts#L8) |

### src/protocols/local-semantic.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| LocalSemanticIndexStatus | type | type LocalSemanticIndexStatus = 'disabled' \| 'idle' \| 'dirty' \| 'downloading' \| 'indexing' \| 'ready' \| 'error'; | [src/protocols/local-semantic.ts:1](../src/protocols/local-semantic.ts#L1) |
| LocalSemanticModelId | type | type LocalSemanticModelId = 'small' \| 'base' \| 'large' \| 'small-en'; | [src/protocols/local-semantic.ts:2](../src/protocols/local-semantic.ts#L2) |
| LocalSemanticProviderConfiguration | interface | enabled: boolean；modelId?: LocalSemanticModelId | [src/protocols/local-semantic.ts:12](../src/protocols/local-semantic.ts#L12) |
| LocalSemanticProviderPanelState | interface | enabled: boolean；modelLoaded: boolean；modelId?: LocalSemanticModelId；cache: { status: LocalSemanticIndexStatus; indexedSources: number; indexedChunks: number; totalSources: number; partialSources: number; lastBuiltAt?: number; error?: string; download?: { current: number; total: number; label: string; }; } | [src/protocols/local-semantic.ts:18](../src/protocols/local-semantic.ts#L18) |
| ApplicationCommandMap | interface | 'localSemanticProvider.index.cancel': CommandContract<undefined, unknown>；'localSemanticProvider.model.set@1': CommandContract<{ modelId: LocalSemanticModelId }, { modelId: LocalSemanticModelId }> | [src/protocols/local-semantic.ts:50](../src/protocols/local-semantic.ts#L50) |

### src/protocols/local-storage.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| LocalStorageUsage | interface | measuredAt: number；originUsedBytes?: number；originQuotaBytes?: number；categories: Array<{ id: string; label: string; bytes: number; records: number }>；lastCleanupAt?: number | [src/protocols/local-storage.ts:1](../src/protocols/local-storage.ts#L1) |
| LocalCleanupResult | interface | removedRecords: number；usage: LocalStorageUsage | [src/protocols/local-storage.ts:8](../src/protocols/local-storage.ts#L8) |
| ApplicationCommandMap | interface | 'system.storage.cleanup': CommandContract<{ includeBackedUpRecovery?: boolean } \| undefined, LocalCleanupResult>；'system.persistence.confirmBackup': CommandContract<{ documentRevision: number }, { confirmed: boolean }> | [src/protocols/local-storage.ts:11](../src/protocols/local-storage.ts#L11) |

### src/protocols/messages.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| MessageContract | interface | input: TInput；result: TResult | [src/protocols/messages.ts:1](../src/protocols/messages.ts#L1) |
| ValidatedMessage | type | type ValidatedMessage = MessageContract<unknown, unknown>; | [src/protocols/messages.ts:6](../src/protocols/messages.ts#L6) |
| ApplicationQueryMap | interface | 'ai.catalog': ValidatedMessage；'ai.memory.deleteConfirmation': ValidatedMessage；'ai.memoryCatalog': ValidatedMessage；'ai.pendingPreparation': ValidatedMessage；'ai.promptTemplates': ValidatedMessage；'ai.state': ValidatedMessage；'ai.transcript': ValidatedMessage；'aiProvider.state': ValidatedMessage；'cloudSync.deleteConfirmation': ValidatedMessage；'cloudSync.projects': ValidatedMessage；'cloudSync.state': ValidatedMessage；'commandPalette.state': ValidatedMessage；'diagnostics.state': ValidatedMessage；'editor.openPanes': ValidatedMessage；'editor.state': ValidatedMessage；'history.state': MessageContract<undefined, { undoCount: number; redoCount: number; nextUndo?: string; nextRedo?: string }>；'localSemanticProvider.state': ValidatedMessage；'palette.colorPicker.state': ValidatedMessage；'pluginCenter.state': ValidatedMessage；'shortcuts.state': ValidatedMessage；'semanticProvider.personalConnections': ValidatedMessage；'semanticProvider.state': ValidatedMessage；'system.actions': ValidatedMessage；'system.diagnostics': ValidatedMessage；'system.document.revision': ValidatedMessage；'system.persistence': ValidatedMessage；'system.storage.usage': ValidatedMessage；'system.personalAssets.get': ValidatedMessage；'system.plugins': ValidatedMessage；'system.preferences.get': ValidatedMessage；'system.project.source': ValidatedMessage；'system.project.catalog': ValidatedMessage；'system.recovery.list': ValidatedMessage；'system.recovery.preview': ValidatedMessage；'system.runtime': ValidatedMessage；'system.shortcuts': ValidatedMessage | [src/protocols/messages.ts:9](../src/protocols/messages.ts#L9) |
| ApplicationCapabilityMap | interface | 'layout.settings@1': MessageContract<undefined, import('./layout.ts').SmartLayoutSettings>；'ai.generate.stream@1': ValidatedMessage；'ai.generate@1': ValidatedMessage；'ai.promptPolicy@1': ValidatedMessage；'ai.provider.catalog@1': ValidatedMessage；'annotations.forTarget@1': ValidatedMessage；'annotations.list@1': ValidatedMessage；'annotations.state@1': ValidatedMessage；'appearance.colors@1': ValidatedMessage；'appearance.read@1': ValidatedMessage；'appearance.resetPlan@1': ValidatedMessage；'appearance.updatePlan@1': ValidatedMessage；'assets.readText@1': ValidatedMessage；'canvas.appearance@1': ValidatedMessage；'canvas.camera@1': ValidatedMessage；'canvas.pointer@1': ValidatedMessage；'canvas.tool@1': ValidatedMessage；'canvas.viewport@1': ValidatedMessage；'canvas.viewportCenter@1': ValidatedMessage；'clipboard.instantiate@1': ValidatedMessage；'clipboard.serialize@1': ValidatedMessage；'clipboard.state@1': ValidatedMessage；'connections.appearance@1': ValidatedMessage；'connections.list@1': ValidatedMessage；'content.anchorMovePlan@1': ValidatedMessage；'content.anchorTransformPlan@1': ValidatedMessage；'content.annotationClonePlan@1': ValidatedMessage；'content.appendPlan@1': ValidatedMessage；'content.catalog@2': ValidatedMessage；'content.clonePlan@1': ValidatedMessage；'content.createPlan@1': ValidatedMessage；'content.deltaPlan@1': ValidatedMessage；'content.formatting@2': ValidatedMessage；'content.metrics@2': ValidatedMessage；'content.metrics@3': ValidatedMessage；'content.movePlan@1': ValidatedMessage；'content.placementPlan@1': ValidatedMessage；'content.read@1': ValidatedMessage；'content.renamePlan@1': ValidatedMessage；'content.replacePlan@2': ValidatedMessage；'content.search@2': ValidatedMessage；'content.statistics@1': ValidatedMessage；'content.summaries@1': ValidatedMessage；'content.summariesById@1': ValidatedMessage；'content.canvasSummariesById@1': ValidatedMessage；'context.catalog@1': ValidatedMessage；'context.read@1': ValidatedMessage；'context.search@1': ValidatedMessage；'context.search@2': ValidatedMessage；'context.search@3': ValidatedMessage；'context.semanticSearch@1': ValidatedMessage；'editor.activeNode@1': ValidatedMessage；'editor.context@1': ValidatedMessage；'editor.metrics@1': ValidatedMessage；'editor.selection@1': ValidatedMessage；'entity.deletePlan@1': ValidatedMessage；'file.state@1': ValidatedMessage；'file.textExportState@1': ValidatedMessage；'file.chooseDirectoryNearProject@1': ValidatedMessage；'group.dropTarget@1': ValidatedMessage；'group.membership.state@1': ValidatedMessage；'groups.list@1': ValidatedMessage；'layout.gridPlan@1': ValidatedMessage；'layout.resizeSnap@1': ValidatedMessage；'layout.snap@1': ValidatedMessage；'palette.state@1': ValidatedMessage；'palette.targets@1': ValidatedMessage；'search.index.status@1': ValidatedMessage；'search.state@1': ValidatedMessage；'selection.entities@1': ValidatedMessage；'selection.read@1': ValidatedMessage；'selection.resolve@1': ValidatedMessage；'selection.scopeAt@1': ValidatedMessage；'statistics.contribute@1': ValidatedMessage；'statistics.selected@1': ValidatedMessage；'text.assist.analyze@2': ValidatedMessage；'text.assist.resources@3': ValidatedMessage；'text.assist.settings@1': ValidatedMessage | [src/protocols/messages.ts:49](../src/protocols/messages.ts#L49) |
| KnownQueryType | type | type KnownQueryType = Extract<keyof ApplicationQueryMap, string>; | [src/protocols/messages.ts:130](../src/protocols/messages.ts#L130) |
| KnownCapabilityType | type | type KnownCapabilityType = Extract<keyof ApplicationCapabilityMap, string>; | [src/protocols/messages.ts:131](../src/protocols/messages.ts#L131) |

### src/protocols/minimap.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| MinimapState | interface | open: boolean | [src/protocols/minimap.ts:5](../src/protocols/minimap.ts#L5) |
| MinimapCommand | type | type MinimapCommand = CommandContract; | [src/protocols/minimap.ts:6](../src/protocols/minimap.ts#L6) |
| MinimapStateCapability | type | type MinimapStateCapability = MessageContract<undefined, MinimapState>; | [src/protocols/minimap.ts:7](../src/protocols/minimap.ts#L7) |
| ApplicationCommandMap | interface | 'minimap.toggle': MinimapCommand；'minimap.open': MinimapCommand；'minimap.close': MinimapCommand | [src/protocols/minimap.ts:10](../src/protocols/minimap.ts#L10) |
| ApplicationCapabilityMap | interface | 'minimap.state@1': MinimapStateCapability | [src/protocols/minimap.ts:17](../src/protocols/minimap.ts#L17) |

### src/protocols/network.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| LocalModelAsset | type | type LocalModelAsset = \| 'bge-small-zh-v1.5.model' \| 'bge-small-zh-v1.5.tokenizer' \| 'bge-small-zh-v1.5.tokenizer-config' \| 'bge-base-zh-v1.5.model' \| 'bge-base-zh-v1.5.tokenizer' \| 'bge-base-zh-v1.5.tokenizer-config' \| 'bge-large-zh-v1.5.model' \| 'bge-large-zh-v1.5.tokenizer' \| 'bge-large-zh-v1.5.tokenizer-config' \| 'bge-small-en-v1.5.model' \| 'bge-small-en-v1.5.tokenizer' \| 'bge-small-en-v1.5.tokenizer-config' \| 'onnxruntime-web.wasm-runtime' \| 'onnxruntime-web.wasm-backend' \| 'onnxruntime-web.wasm-binary'; | [src/protocols/network.ts:2](../src/protocols/network.ts#L2) |
| LocalModelAssetData | interface | asset: LocalModelAsset；data: ArrayBuffer | [src/protocols/network.ts:19](../src/protocols/network.ts#L19) |

### src/protocols/operation-log.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| OperationStatus | type | type OperationStatus = 'queued' \| 'running' \| 'paused' \| 'retrying' \| 'waiting' \| 'completed' \| 'pending' \| 'applied' \| 'failed' \| 'timed-out' \| 'cancelled' \| 'dismissed' \| 'expired'; | [src/protocols/operation-log.ts:7](../src/protocols/operation-log.ts#L7) |
| OperationPhase | type | type OperationPhase = typeof OPERATION_PHASES[number]; | [src/protocols/operation-log.ts:11](../src/protocols/operation-log.ts#L11) |
| CommandOperationLogV1 | interface | version: 1；running?: boolean；completed?: boolean | [src/protocols/operation-log.ts:14](../src/protocols/operation-log.ts#L14) |
| OperationStagePolicyV1 | interface | version: 1；phases: OperationPhase[] | [src/protocols/operation-log.ts:21](../src/protocols/operation-log.ts#L21) |
| OperationStageUpdate | interface | id: string；phase: OperationPhase；state: OperationStatus；relatedId?: string；elapsedMs?: number；expiresAt?: number；count?: number | [src/protocols/operation-log.ts:26](../src/protocols/operation-log.ts#L26) |
| OperationLogEntry | interface | id: string；kind: 'task' \| 'command' \| 'transaction' \| 'stage'；owner: string；code: string；status: OperationStatus；createdAt: number；updatedAt: number；startedAt?: number；nextRunAt?: number；finishedAt?: number；timeoutMs?: number；progress?: number；attempts?: number；queueMs?: number；elapsedMs?: number；expiresAt?: number；count?: number；relatedId?: string | [src/protocols/operation-log.ts:36](../src/protocols/operation-log.ts#L36) |
| OperationLogSnapshot | interface | generatedAt: number；entries: OperationLogEntry[] | [src/protocols/operation-log.ts:57](../src/protocols/operation-log.ts#L57) |
| OperationStep | type | type OperationStep = 'route' \| 'targets' \| 'read' \| 'model' \| 'validate' \| 'review' \| 'commit' \| 'verify' \| 'done'; | [src/protocols/operation-log.ts:62](../src/protocols/operation-log.ts#L62) |
| OperationReason | type | type OperationReason = 'local-rule' \| 'model-plan' \| 'needs-target' \| 'ambiguous-target' \| 'empty-targets' \| 'review-existing' \| 'review-preference' \| 'ready-direct' \| 'invalid-plan' \| 'stale-target' \| 'plugin-unavailable' \| 'scope-limit' \| 'commit-failed' \| 'model-http-error' \| 'model-timeout' \| 'verified' \| 'verification-mismatch' \| 'verification-unavailable' \| 'no-change' \| 'cancelled' \| 'expired' \| 'applied'; | [src/protocols/operation-log.ts:63](../src/protocols/operation-log.ts#L63) |
| OperationDetail | interface | task?: 'conversation' \| 'body-generation' \| 'semantic-plan' \| 'query'；outputCharacters?: number；sourceCount?: number；actionIds?: string[]；step?: OperationStep；route?: 'local' \| 'model' \| 'conversation'；intent?: 'create' \| 'content' \| 'connect' \| 'arrange' \| 'move' \| 'color' \| 'presentation' \| 'group' \| 'find' \| 'other'；scope?: 'canvas' \| 'selection' \| 'named' \| 'conversation'；reason?: OperationReason；matched?: number；candidates?: number；httpStatus?: number；checked?: number；mismatchCount?: number；readCharacters?: number；queryMode?: 'state' \| 'selection' \| 'recent' \| 'search' \| 'all' \| 'relations'；actions?: Array<{ type: 'create-node' \| 'update-node' \| 'create-group' \| 'update-group' \| 'create-connection' \| 'update-connection' \| 'delete'; count: number }> | [src/protocols/operation-log.ts:66](../src/protocols/operation-log.ts#L66) |
| OperationStageUpdateV2 | interface | detail?: OperationDetail | [src/protocols/operation-log.ts:85](../src/protocols/operation-log.ts#L85) |
| OperationLogEntryV2 | interface | detail?: OperationDetail；steps?: Array<{ at: number; status: OperationStatus; detail?: OperationDetail }> | [src/protocols/operation-log.ts:86](../src/protocols/operation-log.ts#L86) |
| OperationLogSnapshotV2 | interface | generatedAt: number；entries: OperationLogEntryV2[] | [src/protocols/operation-log.ts:90](../src/protocols/operation-log.ts#L90) |
| ApplicationQueryMap | interface | 'system.operationLog@1': MessageContract<undefined, OperationLogSnapshot>；'system.operationLog@2': MessageContract<undefined, OperationLogSnapshotV2> | [src/protocols/operation-log.ts:93](../src/protocols/operation-log.ts#L93) |
| ApplicationCommandMap | interface | 'diagnostics.open': CommandContract<undefined, unknown>；'diagnostics.operationLog.open@1': CommandContract<undefined, unknown> | [src/protocols/operation-log.ts:100](../src/protocols/operation-log.ts#L100) |

### src/protocols/persistence-preferences.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| PersistencePreferences | interface | schemaVersion: 1；autosaveIntervalMs: number；recoveryRetentionLimit: number \| null | [src/protocols/persistence-preferences.ts:5](../src/protocols/persistence-preferences.ts#L5) |
| ApplicationCommandMap | interface | 'system.persistence.applyPreferences@1': CommandContract<PersistencePreferences, PersistencePreferences>；'cloudSync.syncPersistencePreferences': CommandContract<undefined, { synced: boolean }>；'cloudSync.resolvePersistencePreferences': CommandContract<{ choice: 'local' \| 'account' }, { synced: boolean }> | [src/protocols/persistence-preferences.ts:20](../src/protocols/persistence-preferences.ts#L20) |
| ApplicationQueryMap | interface | 'system.persistence.preferences@1': MessageContract<undefined, PersistencePreferences> | [src/protocols/persistence-preferences.ts:28](../src/protocols/persistence-preferences.ts#L28) |

### src/protocols/personal-assets.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| PersonalTextAssetReadRequest | interface | key: string | [src/protocols/personal-assets.ts:1](../src/protocols/personal-assets.ts#L1) |
| PersonalTextAssetRecord | interface | schemaVersion: 1；text: string；fileName?: string；updatedAt: number | [src/protocols/personal-assets.ts:5](../src/protocols/personal-assets.ts#L5) |
| PersonalTextAssetWriteRequest | interface | asset: PersonalTextAssetRecord | [src/protocols/personal-assets.ts:12](../src/protocols/personal-assets.ts#L12) |

### src/protocols/preferences.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| PersonalPreferenceReadRequest | interface | key: string | [src/protocols/preferences.ts:1](../src/protocols/preferences.ts#L1) |
| PersonalPreferenceWriteRequest | interface | value: unknown | [src/protocols/preferences.ts:5](../src/protocols/preferences.ts#L5) |

### src/protocols/recovery-management.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| RecoveryCatalogRequest | interface | before?: string | [src/protocols/recovery-management.ts:5](../src/protocols/recovery-management.ts#L5) |
| RecoveryCatalog | interface | points: Array<RecoveryPointSummary & { storedBytes: number }>；nextCursor?: string；totalCount: number；listedAt: number；retentionLimit: number \| null | [src/protocols/recovery-management.ts:6](../src/protocols/recovery-management.ts#L6) |
| RecoveryDeleteRequest | type | type RecoveryDeleteRequest = { ids: string[]; through?: never } \| { through: number; ids?: never }; | [src/protocols/recovery-management.ts:13](../src/protocols/recovery-management.ts#L13) |
| RecoveryMaintenanceResult | interface | removedPoints: number；remainingPoints: number；usage: LocalStorageUsage | [src/protocols/recovery-management.ts:14](../src/protocols/recovery-management.ts#L14) |
| ApplicationCommandMap | interface | 'system.recovery.delete@1': CommandContract<RecoveryDeleteRequest, RecoveryMaintenanceResult>；'system.recovery.setRetention@1': CommandContract<{ limit: number \| null }, RecoveryMaintenanceResult> | [src/protocols/recovery-management.ts:34](../src/protocols/recovery-management.ts#L34) |
| ApplicationQueryMap | interface | 'system.recovery.catalog@1': MessageContract<RecoveryCatalogRequest \| undefined, RecoveryCatalog> | [src/protocols/recovery-management.ts:41](../src/protocols/recovery-management.ts#L41) |

### src/protocols/retrieval.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| RetrievalMode | type | type RetrievalMode = 'keyword' \| 'local' \| 'cloud-fallback'; | [src/protocols/retrieval.ts:3](../src/protocols/retrieval.ts#L3) |
| SemanticRetrievalRequest | interface | lexicalHits?: number | [src/protocols/retrieval.ts:4](../src/protocols/retrieval.ts#L4) |
| SemanticRetrievalResult | interface | contributions: AIContextSearchContribution[]；mode: RetrievalMode；attempted: Array<'local' \| 'cloud'>；matched: Array<'local' \| 'cloud'>；warnings: string[] | [src/protocols/retrieval.ts:8](../src/protocols/retrieval.ts#L8) |
| ReadySemanticContribution | interface | ready: boolean | [src/protocols/retrieval.ts:15](../src/protocols/retrieval.ts#L15) |
| RetrievalSettingsState | interface | open: boolean；mode: RetrievalMode | [src/protocols/retrieval.ts:16](../src/protocols/retrieval.ts#L16) |
| ApplicationCommandMap | interface | 'retrieval.open@1': CommandContract<undefined, unknown>；'retrieval.close@1': CommandContract<undefined, unknown>；'retrieval.configure@1': CommandContract<{ mode: RetrievalMode }, unknown> | [src/protocols/retrieval.ts:22](../src/protocols/retrieval.ts#L22) |
| ApplicationQueryMap | interface | 'retrieval.state@1': MessageContract<undefined, RetrievalSettingsState> | [src/protocols/retrieval.ts:29](../src/protocols/retrieval.ts#L29) |
| ApplicationCapabilityMap | interface | 'context.localSemanticSearch@1': MessageContract<AIContextSearchRequest, AIContextSearchContribution>；'context.remoteSemanticSearch@1': MessageContract<AIContextSearchRequest, AIContextSearchContribution>；'context.localSemanticSearch@2': MessageContract<AIContextSearchRequest, ReadySemanticContribution>；'context.remoteSemanticSearch@2': MessageContract<AIContextSearchRequest, ReadySemanticContribution>；'context.semanticSearch@2': MessageContract<SemanticRetrievalRequest, SemanticRetrievalResult>；'context.semanticSearch@3': MessageContract<SemanticRetrievalRequest, SemanticRetrievalResult> | [src/protocols/retrieval.ts:32](../src/protocols/retrieval.ts#L32) |

### src/protocols/runtime.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| RuntimeStoreSummary | interface | domain: StoreDomain；revision: number；namespaceCount: number；recordCount: number；namespaces: Array<{ id: string; records: number }> | [src/protocols/runtime.ts:6](../src/protocols/runtime.ts#L6) |
| RuntimeSnapshot | interface | generatedAt: number；plugins: PluginSnapshot[]；store: RuntimeStoreSummary[]；history: { undoCount: number; redoCount: number; nextUndo?: string; nextRedo?: string }；persistence: PersistenceSnapshot；tasks: { active: number; activeCost: number; costBudget: number; queued: number; paused: number; tasks: Array<{ id: string; owner: string; category: string; label: string; priority: number; state: 'queued' \| 'running' \| 'paused' \| 'retrying'; progress: number; attempts: number; estimatedCost?: number; timeoutMs?: number; aborted: boolean; noticeVisible: boolean; }>; }；resources: Array<{ owner: string; total: number; kinds: Record<string, number> }>；interaction: string；capabilities: Array<{ key: string; providers: string[] }>；actions: RegisteredAction[]；shortcuts: RegisteredShortcut[]；surfaces: Array<{ slot: string; active?: string; stack: string[] }>；diagnostics: { records: DiagnosticRecord[]; plugins: Record<string, { status: string; error?: string }>; counters: Record<string, number>; }；memory?: { used: number; total: number; limit: number } | [src/protocols/runtime.ts:14](../src/protocols/runtime.ts#L14) |

### src/protocols/search.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| SearchScope | type | type SearchScope = 'current' \| 'canvas'; | [src/protocols/search.ts:3](../src/protocols/search.ts#L3) |
| SearchField | type | type SearchField = 'title' \| 'body'; | [src/protocols/search.ts:4](../src/protocols/search.ts#L4) |
| ContentSearchRequest | interface | query: string；nodeIds?: string[]；matchCase: boolean；wholeWord: boolean；maxResults: number | [src/protocols/search.ts:6](../src/protocols/search.ts#L6) |
| SearchHit | interface | nodeId: string；title: string；field?: SearchField；start: number；length: number；matchedText: string；preview: string；revision: number | [src/protocols/search.ts:14](../src/protocols/search.ts#L14) |
| SearchHitV2 | interface | field: SearchField | [src/protocols/search.ts:26](../src/protocols/search.ts#L26) |
| ContentSearchResult | interface | hits: SearchHit[]；scannedNodes: number；truncated: boolean | [src/protocols/search.ts:30](../src/protocols/search.ts#L30) |
| ContentSearchResultV2 | interface | hits: SearchHitV2[] | [src/protocols/search.ts:41](../src/protocols/search.ts#L41) |
| SearchRequest | interface | query: string；scope: SearchScope；matchCase: boolean；wholeWord: boolean | [src/protocols/search.ts:45](../src/protocols/search.ts#L45) |
| SearchQueryPreview | interface | composing: boolean | [src/protocols/search.ts:52](../src/protocols/search.ts#L52) |
| SearchResult | interface | requestId: string；query: string；scope: SearchScope | [src/protocols/search.ts:56](../src/protocols/search.ts#L56) |
| SearchStatus | interface | requestId?: string；state: 'idle' \| 'running' \| 'ready' \| 'error' \| 'replaced'；message?: string | [src/protocols/search.ts:62](../src/protocols/search.ts#L62) |
| SearchNavigationSignal | interface | nodeId: string；index: number；total: number；scope: 'selection' \| 'canvas'；scopeNodeCount: number | [src/protocols/search.ts:68](../src/protocols/search.ts#L68) |
| SearchMatchPreview | interface | nodeId?: string；field?: SearchField；start?: number；length?: number；clear?: boolean | [src/protocols/search.ts:77](../src/protocols/search.ts#L77) |
| ContentReplaceRequest | interface | hits: SearchHit[]；replacement: string | [src/protocols/search.ts:85](../src/protocols/search.ts#L85) |
| SearchReplaceTargetsRequest | interface | requestId: string；replacement: string；currentHit?: SearchHit | [src/protocols/search.ts:90](../src/protocols/search.ts#L90) |
| ContentReplacePlan | interface | patches: PatchOperation[]；events?: EventDeclaration[]；replaced: number；affectedNodes: number | [src/protocols/search.ts:98](../src/protocols/search.ts#L98) |

### src/protocols/selection.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| SelectionMode | type | type SelectionMode = 'replace' \| 'add' \| 'remove' \| 'toggle'; | [src/protocols/selection.ts:3](../src/protocols/selection.ts#L3) |
| SelectionItem | interface | id: string；kind: string；part?: string | [src/protocols/selection.ts:5](../src/protocols/selection.ts#L5) |
| SelectionSnapshot | interface | ids: string[]；items: SelectionItem[] | [src/protocols/selection.ts:12](../src/protocols/selection.ts#L12) |
| SelectionResolution | interface | expandedIds: string[] | [src/protocols/selection.ts:18](../src/protocols/selection.ts#L18) |
| SelectionResolutionRequest | interface | preserveIfSelected?: boolean；moveContainedItemsDirectly?: boolean | [src/protocols/selection.ts:23](../src/protocols/selection.ts#L23) |
| SelectionSetPayload | interface | ids?: string[]；items?: SelectionItem[]；mode?: SelectionMode | [src/protocols/selection.ts:30](../src/protocols/selection.ts#L30) |
| SelectableEntity | interface | geometryRevision?: string \| number；bounds?: { x: number; y: number; width: number; height: number }；contains?: string[]；boxRegions?: Array<{ x: number; y: number; width: number; height: number }>；boxMatch?: 'intersect' \| 'contain'；includeInSelectAll?: boolean；parts?: string[] | [src/protocols/selection.ts:36](../src/protocols/selection.ts#L36) |
| SelectionCatalogContribution | interface | owner: string；entities: SelectableEntity[] | [src/protocols/selection.ts:56](../src/protocols/selection.ts#L56) |
| SelectionBoxPayload | interface | x: number；y: number；width: number；height: number；mode?: SelectionMode | [src/protocols/selection.ts:61](../src/protocols/selection.ts#L61) |
| SelectionAllPayload | interface | point?: { x: number; y: number } | [src/protocols/selection.ts:69](../src/protocols/selection.ts#L69) |
| SelectionScopeAtRequest | interface | point: { x: number; y: number } | [src/protocols/selection.ts:74](../src/protocols/selection.ts#L74) |
| SelectionScopeContribution | interface | owner: string；priority?: number；items: SelectionItem[] | [src/protocols/selection.ts:78](../src/protocols/selection.ts#L78) |
| EntityDeletePlan | interface | patches: PatchOperation[]；events?: EventDeclaration[] | [src/protocols/selection.ts:84](../src/protocols/selection.ts#L84) |
| EntityMovePosition | interface | id: string；x: number；y: number；expectedRevision?: number | [src/protocols/selection.ts:89](../src/protocols/selection.ts#L89) |
| EntityMoveRequest | interface | positions: EntityMovePosition[] | [src/protocols/selection.ts:90](../src/protocols/selection.ts#L90) |
| EntityMovePlan | interface | ids: string[] | [src/protocols/selection.ts:92](../src/protocols/selection.ts#L92) |
| ApplicationCapabilityMap | interface | 'entity.movePlan@1': MessageContract<EntityMoveRequest, EntityMovePlan> | [src/protocols/selection.ts:94](../src/protocols/selection.ts#L94) |
| ApplicationCommandMap | interface | 'selection.reconcile@1': CommandContract<{ expectedRevision: number }>；'selection.moveEntities': CommandContract<EntityMoveRequest, { moved: number }> | [src/protocols/selection.ts:99](../src/protocols/selection.ts#L99) |

### src/protocols/semantic.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| SemanticAPIStyle | type | type SemanticAPIStyle = 'openai-compatible' \| 'voyage' \| 'gemini'; | [src/protocols/semantic.ts:2](../src/protocols/semantic.ts#L2) |
| SemanticAuthentication | type | type SemanticAuthentication = 'bearer' \| 'api-key' \| 'none'; | [src/protocols/semantic.ts:3](../src/protocols/semantic.ts#L3) |
| SemanticProviderPreferences | interface | endpoint: string；model: string；apiStyle: SemanticAPIStyle；authentication: SemanticAuthentication；allowRemoteContent: boolean；maxBatchSize: number | [src/protocols/semantic.ts:5](../src/protocols/semantic.ts#L5) |
| SemanticProviderProfile | interface | id: string；label: string；platform: string | [src/protocols/semantic.ts:15](../src/protocols/semantic.ts#L15) |
| SemanticProviderProfileDraft | interface | id?: string；label: string；platform: string | [src/protocols/semantic.ts:21](../src/protocols/semantic.ts#L21) |
| SemanticProviderProfileState | interface | hasSessionKey: boolean；configured: boolean | [src/protocols/semantic.ts:27](../src/protocols/semantic.ts#L27) |
| SemanticProviderConfiguration | interface | profiles: SemanticProviderProfile[]；activeProfileId?: string | [src/protocols/semantic.ts:32](../src/protocols/semantic.ts#L32) |
| SemanticProviderPersonalConnections | interface | configuration: SemanticProviderConfiguration；apiKeys: Record<string, string> | [src/protocols/semantic.ts:38](../src/protocols/semantic.ts#L38) |
| SemanticIndexStatus | type | type SemanticIndexStatus = 'idle' \| 'dirty' \| 'indexing' \| 'ready' \| 'error'; | [src/protocols/semantic.ts:43](../src/protocols/semantic.ts#L43) |
| SemanticProviderPanelState | interface | activeProfileId?: string；profiles: SemanticProviderProfileState[]；cache: { status: SemanticIndexStatus; indexedSources: number; indexedChunks: number; totalSources: number; /** Sources too large for complete remote embedding coverage and indexed through bounded stratified blocks. */ partialSources: number; lastBuiltAt?: number; error?: string; } | [src/protocols/semantic.ts:45](../src/protocols/semantic.ts#L45) |
| ApplicationCommandMap | interface | 'semanticProvider.profile.save': CommandContract<SemanticProviderProfileDraft, { id: string }> | [src/protocols/semantic.ts:76](../src/protocols/semantic.ts#L76) |

### src/protocols/settings.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| SettingsPageContributionV1 | interface | version: 1；label: string；icon: string；order: number；openCommand: string | [src/protocols/settings.ts:2](../src/protocols/settings.ts#L2) |
| ApplicationCommandMap | interface | 'system.ui.openSettings@1': CommandContract<undefined, { opened: boolean }>；'system.ui.closeSettings@1': CommandContract<undefined, { closed: boolean }> | [src/protocols/settings.ts:12](../src/protocols/settings.ts#L12) |

### src/protocols/shortcut-sync.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| PersonalShortcutsSnapshot | interface | overrides: ShortcutOverride[] | [src/protocols/shortcut-sync.ts:4](../src/protocols/shortcut-sync.ts#L4) |
| ApplicationCommandMap | interface | 'shortcuts.applyAccountSettings': CommandContract<PersonalShortcutsSnapshot, { count: number }> | [src/protocols/shortcut-sync.ts:6](../src/protocols/shortcut-sync.ts#L6) |

### src/protocols/state.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| StoreDomain | type | type StoreDomain = 'document' \| 'workspace' \| 'ephemeral' \| 'derived'; | [src/protocols/state.ts:2](../src/protocols/state.ts#L2) |
| WritableStoreDomain | type | type WritableStoreDomain = Extract<StoreDomain, 'document' \| 'workspace'>; | [src/protocols/state.ts:3](../src/protocols/state.ts#L3) |
| DomainSnapshot | interface | revision: number；namespaces: Record<string, Record<string, unknown>> | [src/protocols/state.ts:5](../src/protocols/state.ts#L5) |
| StoreSnapshot | interface | formatVersion: 1；document: DomainSnapshot；workspace: DomainSnapshot | [src/protocols/state.ts:10](../src/protocols/state.ts#L10) |
| PatchOperation | interface | op: 'set' \| 'delete'；domain: WritableStoreDomain；namespace: string；key: string；value?: unknown；schemaOwner?: string | [src/protocols/state.ts:16](../src/protocols/state.ts#L16) |
| EventDeclaration | interface | type: string；payload: unknown | [src/protocols/state.ts:25](../src/protocols/state.ts#L25) |
| TransactionCommitRecord | interface | id: string；label: string；timestamp: number；forward: PatchOperation[]；inverse: PatchOperation[]；sourceMessageId: string；historyAction: 'record' \| 'undo' \| 'redo' \| 'none'；mergeKey?: string；mergeWindowMs?: number | [src/protocols/state.ts:30](../src/protocols/state.ts#L30) |

### src/protocols/statistics.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ContentStatistics | interface | nodeCount: number；utf16Units: number；graphemes: number；nonWhitespaceGraphemes: number；words: number；lines: number；revisions: Record<string, number> | [src/protocols/statistics.ts:1](../src/protocols/statistics.ts#L1) |
| StatisticsContribution | interface | kind: string；label: string；count: number | [src/protocols/statistics.ts:11](../src/protocols/statistics.ts#L11) |
| SelectedTextStatistics | interface | nodeCount: number；utf16Units: number；graphemes: number；nonWhitespaceGraphemes: number | [src/protocols/statistics.ts:17](../src/protocols/statistics.ts#L17) |
| StatisticsSnapshot | interface | modules: StatisticsContribution[]；computedAt: number；status: 'idle' \| 'running' \| 'ready' \| 'error'；error?: string | [src/protocols/statistics.ts:24](../src/protocols/statistics.ts#L24) |
| ApplicationCapabilityMap | interface | 'statistics.current@1': MessageContract<undefined, StatisticsSnapshot>；'content.statistics@2': MessageContract<{ nodeIds: string[] }, ContentStatistics> | [src/protocols/statistics.ts:32](../src/protocols/statistics.ts#L32) |

### src/protocols/text-assist.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| TextAssistDecoration | type | type TextAssistDecoration = TextCorrectionDecoration \| TextNodeReferenceDecoration; | [src/protocols/text-assist.ts:2](../src/protocols/text-assist.ts#L2) |
| TextCorrectionDecoration | interface | id: string；kind: 'correction'；start: number；end: number；original: string；suggestions: string[]；message: string | [src/protocols/text-assist.ts:4](../src/protocols/text-assist.ts#L4) |
| TextNodeReferenceTarget | interface | id: string；title: string；preview: string | [src/protocols/text-assist.ts:14](../src/protocols/text-assist.ts#L14) |
| TextNodeReferenceDecoration | interface | id: string；kind: 'node-reference'；start: number；end: number；title: string；targets: TextNodeReferenceTarget[] | [src/protocols/text-assist.ts:20](../src/protocols/text-assist.ts#L20) |
| TextCompletionCandidate | interface | id: string；kind: 'correction' \| 'node-title'；label: string；detail: string；insertText: string；replaceStart: number；replaceEnd: number；targetId?: string | [src/protocols/text-assist.ts:29](../src/protocols/text-assist.ts#L29) |
| TextAssistSettings | interface | correctionEnabled: boolean；completionEnabled: boolean | [src/protocols/text-assist.ts:40](../src/protocols/text-assist.ts#L40) |
| TextAssistAnalyzeRequest | interface | nodeId: string；revision: number；text: string；windowStart: number；cursor: number；maxDecorations?: number；maxCompletions?: number | [src/protocols/text-assist.ts:50](../src/protocols/text-assist.ts#L50) |
| TextAssistAnalysis | interface | nodeId: string；revision: number；windowStart: number；windowLength: number；decorations: TextAssistDecoration[]；completions: TextCompletionCandidate[] | [src/protocols/text-assist.ts:60](../src/protocols/text-assist.ts#L60) |
| TextAssistResourceRole | type | type TextAssistResourceRole = 'rules'; | [src/protocols/text-assist.ts:69](../src/protocols/text-assist.ts#L69) |
| TextAssistEnsureResourcesRequest | interface | automatic?: boolean | [src/protocols/text-assist.ts:71](../src/protocols/text-assist.ts#L71) |
| TextAssistEnsureResourcesResult | interface | created: Array<{ role: TextAssistResourceRole; nodeId: string }>；missing: TextAssistResourceRole[] | [src/protocols/text-assist.ts:75](../src/protocols/text-assist.ts#L75) |
| TextAssistImportRulesFileRequest | interface | name: string；text: string | [src/protocols/text-assist.ts:83](../src/protocols/text-assist.ts#L83) |
| TextAssistImportRulesFileResult | interface | loaded: true；name: string；ensured: TextAssistEnsureResourcesResult | [src/protocols/text-assist.ts:88](../src/protocols/text-assist.ts#L88) |
| TextAssistResourceBinding | interface | schemaVersion: 4；role: TextAssistResourceRole；nodeId: string；createdAt: number；updatedAt: number；defaultRuleVersion: number；ruleStorage: 'builtin-overlay' \| 'embedded' | [src/protocols/text-assist.ts:94](../src/protocols/text-assist.ts#L94) |
| TextAssistCorrectionRule | interface | original: string；replacement: string；confidence: number；message: string | [src/protocols/text-assist.ts:105](../src/protocols/text-assist.ts#L105) |
| TextAssistPinyinConfusionEntry | interface | character: string；sameTone: string；differentTone: string | [src/protocols/text-assist.ts:112](../src/protocols/text-assist.ts#L112) |
| TextAssistShapeConfusionEntry | interface | character: string；candidates: string | [src/protocols/text-assist.ts:118](../src/protocols/text-assist.ts#L118) |
| TextAssistLanguageModel | interface | schemaVersion: 3；corrections: TextAssistCorrectionRule[]；ignoredTerms: string[]；allowedRepeats: string[]；repeatedTerms: string[]；punctuationMappings: Array<{ original: string; replacement: string }>；checks: { repeatedPunctuation: boolean; spaceBeforeChinesePunctuation: boolean; repeatedText: boolean; repeatedTerms: boolean; consecutiveSpaces: boolean; mixedChinesePunctuation: boolean; conflictingPunctuation: boolean; }；completion: { minimumPrefix: number; useContains: boolean; useFuzzy: boolean; minimumFuzzyPrefix: number; }；scoring: { nodeTitle: number; prefix: number; contains: number; fuzzy: number; }；confusion: { pinyin: TextAssistPinyinConfusionEntry[]; shape: TextAssistShapeConfusionEntry[]; useSameTone: boolean; useDifferentTone: boolean; useShape: boolean; minimumTermLength: number; maximumTermLength: number; } | [src/protocols/text-assist.ts:123](../src/protocols/text-assist.ts#L123) |
| TextAssistResourceIssue | interface | role: TextAssistResourceRole；line: number；message: string | [src/protocols/text-assist.ts:162](../src/protocols/text-assist.ts#L162) |
| TextAssistResourceStatus | interface | ready: boolean；dirty: boolean；usingLastValid: boolean；association: { state: 'unassociated' \| 'same-origin' \| 'stored'; fileName?: string; }；bindings: Partial<Record<TextAssistResourceRole, TextAssistResourceBinding>>；revisions: Partial<Record<TextAssistResourceRole, number>>；ignoredTermCount: number；correctionCount: number；issues: TextAssistResourceIssue[] | [src/protocols/text-assist.ts:168](../src/protocols/text-assist.ts#L168) |
| ApplicationCommandMap | interface | 'textAssist.loadRulesFile': CommandContract<undefined, { requested: true }>；'textAssist.cancelRulesFileSelection@1': CommandContract<undefined, { cancelled: true }>；'textAssist.importRulesFile': CommandContract< TextAssistImportRulesFileRequest, TextAssistImportRulesFileResult >；'textAssist.ensureResources': CommandContract< TextAssistEnsureResourcesRequest \| undefined, TextAssistEnsureResourcesResult > | [src/protocols/text-assist.ts:184](../src/protocols/text-assist.ts#L184) |

### src/protocols/theme.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| ThemeTokens | interface | surface: string；panel: string；panelSoft: string；ink: string；muted: string；faint: string；border: string；borderStrong: string；accent: string；accentSoft: string；success: string；danger: string；toolbar: string；rail: string；status: string；canvas: string；canvasGrid: string；nodeSurface: string；editor: string；editorPaper: string；editorChrome: string；annotation: string；groupBackground: string；control: string；selection: string | [src/protocols/theme.ts:1](../src/protocols/theme.ts#L1) |
| ThemeDefinition | interface | id: string；label: string；mode: 'light' \| 'dark'；tokens: ThemeTokens | [src/protocols/theme.ts:29](../src/protocols/theme.ts#L29) |
| ActiveTheme | interface | owner: string | [src/protocols/theme.ts:36](../src/protocols/theme.ts#L36) |
| ThemeTokenOverrides | type | type ThemeTokenOverrides = Partial<ThemeTokens>; | [src/protocols/theme.ts:40](../src/protocols/theme.ts#L40) |

### src/protocols/ui.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| UISurfaceRevealedEvent | interface | slot: UISlot；owner: string；contributionId: string | [src/protocols/ui.ts:5](../src/protocols/ui.ts#L5) |

### src/protocols/viewport.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| WorldBounds | interface | x: number；y: number；width: number；height: number | [src/protocols/viewport.ts:3](../src/protocols/viewport.ts#L3) |
| ViewportSize | interface | width: number；height: number | [src/protocols/viewport.ts:10](../src/protocols/viewport.ts#L10) |

### src/protocols/workspace-actions.ts

| 名称 | 类型 | 字段及可选标记 | 来源 |
| --- | --- | --- | --- |
| WorkspaceActionDescriptor | interface | id: string；owner: string；label: string；category: string；effect: 'query' \| 'workspace' \| 'document' \| 'file'；parameters: Readonly<Record<string, string>>；inputSchema?: Record<string, unknown>；resultMode?: 'returned' \| 'readback' \| 'confirmation'；sourceKeys?: string[]；status: 'available' \| 'inactive' \| 'manual' | [src/protocols/workspace-actions.ts:1](../src/protocols/workspace-actions.ts#L1) |
| WorkspaceActionIndex | interface | version: 1；actions: WorkspaceActionDescriptor[]；registry: WorkspaceRuntimeCatalog | [src/protocols/workspace-actions.ts:15](../src/protocols/workspace-actions.ts#L15) |
| WorkspaceRuntimeCatalog | interface | version: 1；commands: Array<{ type: string; owner: string; available: boolean }>；queries: Array<{ type: string; owner: string; available: boolean }>；capabilities: Array<{ key: string; providers: string[] }> | [src/protocols/workspace-actions.ts:21](../src/protocols/workspace-actions.ts#L21) |
| WorkspaceCoverageReport | interface | version: 1；categories: Array<{ id: string; name: string; scope: string; sourceKeys: string[]; acceptance: { input: string; expected: string }; actions: Array<Pick<WorkspaceActionDescriptor, 'id' \| 'status'>>; registered: string[]; missing: string[]; acceptanceStatus: 'not-run'; limits: string[] }>；crossCategory: Array<{ id: string; name: string; scope: string; acceptance: { input: string; expected: string }; acceptanceStatus: 'not-run'; actions?: Array<Pick<WorkspaceActionDescriptor, 'id' \| 'status'>> }>；scenarios: Array<{ id: string; coverageIds: string[]; scenario: string; expected: string; acceptanceStatus: 'not-run' }>；note: string | [src/protocols/workspace-actions.ts:28](../src/protocols/workspace-actions.ts#L28) |
| WorkspaceTarget | type | type WorkspaceTarget = \| { id: string } \| { title: string } \| { from: string }; | [src/protocols/workspace-actions.ts:39](../src/protocols/workspace-actions.ts#L39) |
| WorkspacePlanStep | interface | id: string；action: string；arguments?: Record<string, unknown>；dependsOn?: string[]；when?: { step: string; exists: boolean } | [src/protocols/workspace-actions.ts:44](../src/protocols/workspace-actions.ts#L44) |
| WorkspacePlan | interface | version: 1；id: string；steps: WorkspacePlanStep[]；constraints?: { effectScope?: 'read-only' \| 'workspace'; documentRevision?: number }；verify?: Array<{ action: string; arguments?: Record<string, unknown>; field: string[]; equals: unknown }> | [src/protocols/workspace-actions.ts:53](../src/protocols/workspace-actions.ts#L53) |
| WorkspaceStepReceipt | interface | id: string；action: string；status: 'completed' \| 'waiting' \| 'failed' \| 'skipped'；result?: unknown；message?: string | [src/protocols/workspace-actions.ts:62](../src/protocols/workspace-actions.ts#L62) |
| WorkspacePlanReceipt | interface | id: string；status: 'completed' \| 'waiting' \| 'partial' \| 'failed' \| 'cancelled' \| 'expired'；steps: WorkspaceStepReceipt[] | [src/protocols/workspace-actions.ts:70](../src/protocols/workspace-actions.ts#L70) |
| WorkspacePlanValidation | interface | steps: Array<{ label: string; effect: WorkspaceActionDescriptor['effect'] }> | [src/protocols/workspace-actions.ts:75](../src/protocols/workspace-actions.ts#L75) |
| WorkspacePlanResume | interface | id: string；choices?: Record<string, { argument: string; index?: number; id: string }>；apply?: string[]；retryFailed?: boolean | [src/protocols/workspace-actions.ts:77](../src/protocols/workspace-actions.ts#L77) |
| WorkspaceQueryTaskReceipt | interface | id: string；state: 'running' \| 'completed' \| 'failed' \| 'cancelled'；result?: unknown；message?: string | [src/protocols/workspace-actions.ts:86](../src/protocols/workspace-actions.ts#L86) |
| ApplicationQueryMap | interface | 'system.actionCatalog@1': MessageContract<undefined, WorkspaceRuntimeCatalog>；'system.action.validate@1': MessageContract<{ owner: string; id: string; arguments?: unknown }, { valid: boolean }>；'workspace.actions@1': MessageContract<undefined, WorkspaceActionIndex>；'workspace.plan.validate@1': MessageContract<WorkspacePlan, WorkspacePlanValidation>；'workspace.coverage@1': MessageContract<undefined, WorkspaceCoverageReport>；'workspace.plan.receipt@1': MessageContract<{ id: string }, WorkspacePlanReceipt \| undefined>；'workspace.plan.latest@1': MessageContract<undefined, { plan: WorkspacePlan; receipt: WorkspacePlanReceipt } \| undefined>；'workspace.queryTask@1': MessageContract<{ id: string }, WorkspaceQueryTaskReceipt \| undefined>；'workspace.actions.state@1': MessageContract<undefined, { open: boolean }> | [src/protocols/workspace-actions.ts:94](../src/protocols/workspace-actions.ts#L94) |
| ApplicationCommandMap | interface | 'workspace.plan.run@1': CommandContract<WorkspacePlan, WorkspacePlanReceipt>；'workspace.plan.resume@1': CommandContract<WorkspacePlanResume, WorkspacePlanReceipt>；'workspace.plan.cancel@1': CommandContract<{ id: string }, WorkspacePlanReceipt>；'workspace.actions.open@1': CommandContract<undefined, unknown>；'workspace.actions.close@1': CommandContract<undefined, unknown>；'system.action.invoke@1': CommandContract<{ owner: string; id: string; arguments?: unknown }, unknown> | [src/protocols/workspace-actions.ts:108](../src/protocols/workspace-actions.ts#L108) |

## 测试场景逐项索引

这是可追溯的场景目录，是否本轮执行及结果以独立运行日志为准。动态模板保留表达式，不把未展开参数当作已运行。

### tests/ai-assistant-workspace.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| assistant workspace restores valid windows only and keeps per-session choices isolated | 否 | [tests/ai-assistant-workspace.test.ts:24](../tests/ai-assistant-workspace.test.ts#L24) |
| assistant workspace converts the legacy single-window state without creating document data | 否 | [tests/ai-assistant-workspace.test.ts:75](../tests/ai-assistant-workspace.test.ts#L75) |
| assistant workspace patches stay personal, select the active window and prune deleted session settings | 否 | [tests/ai-assistant-workspace.test.ts:103](../tests/ai-assistant-workspace.test.ts#L103) |
| assistant session and window factories are deterministic when identity and time are supplied | 否 | [tests/ai-assistant-workspace.test.ts:150](../tests/ai-assistant-workspace.test.ts#L150) |

### tests/ai-autonomous-planning.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| a current canvas append retains the prior assistant value instead of substituting a number from the target body | 否 | [tests/ai-autonomous-planning.test.ts:49](../tests/ai-autonomous-planning.test.ts#L49) |
| an uncompiled creation uses one main Agent decision and the owner commits one undoable creation | 否 | [tests/ai-autonomous-planning.test.ts:66](../tests/ai-autonomous-planning.test.ts#L66) |
| a creation with absolute geometry recovers distinct schema and JSON errors without losing node and source edge | 否 | [tests/ai-autonomous-planning.test.ts:86](../tests/ai-autonomous-planning.test.ts#L86) |
| the extra unexecuted-argument correction is bounded and cannot loop distinct invalid plans into a write | 否 | [tests/ai-autonomous-planning.test.ts:108](../tests/ai-autonomous-planning.test.ts#L108) |
| a real tool validation failure returns to the same Agent and fresh lookup corrects it before any write | 否 | [tests/ai-autonomous-planning.test.ts:116](../tests/ai-autonomous-planning.test.ts#L116) |
| quoted append instructions never become body text and a line append preserves the exact original | 否 | [tests/ai-autonomous-planning.test.ts:135](../tests/ai-autonomous-planning.test.ts#L135) |
| versioned search locators reach a distant body range without exporting the whole body or changing v1 | 否 | [tests/ai-autonomous-planning.test.ts:144](../tests/ai-autonomous-planning.test.ts#L144) |
| live grader parses assistant messages separately from the random facts in the user question | 否 | [tests/ai-autonomous-planning.test.ts:162](../tests/ai-autonomous-planning.test.ts#L162) |
| a mixed submission is rejected as one batch and anchored replacement corrects a character change without guessed offsets | 否 | [tests/ai-autonomous-planning.test.ts:167](../tests/ai-autonomous-planning.test.ts#L167) |
| imported skill versions are metadata-first, revision-pinned, workspace-only and removable without touching memory or canvas history | 否 | [tests/ai-autonomous-planning.test.ts:186](../tests/ai-autonomous-planning.test.ts#L186) |
| a malformed JSON tool envelope is corrected in the same task without executing the malformed input | 否 | [tests/ai-autonomous-planning.test.ts:211](../tests/ai-autonomous-planning.test.ts#L211) |
| redundant permission questions return as actionable feedback while the original owner review remains required | 否 | [tests/ai-autonomous-planning.test.ts:223](../tests/ai-autonomous-planning.test.ts#L223) |
| an unsupported placement of a new ref explains how to repair while preserving the requested connection | 否 | [tests/ai-autonomous-planning.test.ts:239](../tests/ai-autonomous-planning.test.ts#L239) |

### tests/ai-chat-scroll.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI chat scrollbar maps the visible conversation window onto a bounded thumb | 否 | [tests/ai-chat-scroll.test.ts:8](../tests/ai-chat-scroll.test.ts#L8) |
| AI chat scrollbar stays hidden when the transcript fits and clamps thumb drags | 否 | [tests/ai-chat-scroll.test.ts:22](../tests/ai-chat-scroll.test.ts#L22) |

### tests/ai-collaboration-execution.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| a run request cap blocks downstream before HTTP, retains spend and can be explicitly raised | 否 | [tests/ai-collaboration-execution.test.ts:34](../tests/ai-collaboration-execution.test.ts#L34) |
| parallel calls reserve a shared token budget atomically before either response | 否 | [tests/ai-collaboration-execution.test.ts:46](../tests/ai-collaboration-execution.test.ts#L46) |
| unknown transport usage stays charged, late settlement replaces it exactly once | 否 | [tests/ai-collaboration-execution.test.ts:55](../tests/ai-collaboration-execution.test.ts#L55) |
| review and format corrections pass through the same run admission gate | 否 | [tests/ai-collaboration-execution.test.ts:65](../tests/ai-collaboration-execution.test.ts#L65) |
| selected skill revisions invalidate their role and downstream while unselected skills do not | 否 | [tests/ai-collaboration-execution.test.ts:74](../tests/ai-collaboration-execution.test.ts#L74) |
| group membership changes invalidate consumers and downstream without affecting other completed work | 否 | [tests/ai-collaboration-execution.test.ts:82](../tests/ai-collaboration-execution.test.ts#L82) |
| legacy completed v6 runs migrate without model replay and disclose pre-ledger usage as unknown | 否 | [tests/ai-collaboration-execution.test.ts:91](../tests/ai-collaboration-execution.test.ts#L91) |
| an imported staged reference cannot read or delete other orchestration data | 否 | [tests/ai-collaboration-execution.test.ts:98](../tests/ai-collaboration-execution.test.ts#L98) |
| edits invalidate descendants; rerun preserves independent work and old artifacts with exact new source revisions | 否 | [tests/ai-collaboration-execution.test.ts:105](../tests/ai-collaboration-execution.test.ts#L105) |
| a staged candidate survives unavailable canvas operations and reload; retry publishes with zero extra model calls | 否 | [tests/ai-collaboration-execution.test.ts:122](../tests/ai-collaboration-execution.test.ts#L122) |
| undo holds staged publication and never refunds or replays model usage | 否 | [tests/ai-collaboration-execution.test.ts:134](../tests/ai-collaboration-execution.test.ts#L134) |
| incomplete saved candidate fails explicitly after resume instead of hanging or regenerating | 否 | [tests/ai-collaboration-execution.test.ts:141](../tests/ai-collaboration-execution.test.ts#L141) |
| malformed native topology and future budget protocols stop before any model request without dropping data | 否 | [tests/ai-collaboration-execution.test.ts:148](../tests/ai-collaboration-execution.test.ts#L148) |

### tests/ai-collaboration-loop-contract.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| new versions retain old opaque data and reject inconsistent joint verdicts or future lane layouts | 否 | [tests/ai-collaboration-loop-contract.test.ts:9](../tests/ai-collaboration-loop-contract.test.ts#L9) |
| nested rules migrate without changing old runs and reject unversioned or forged ancestor histories | 否 | [tests/ai-collaboration-loop-contract.test.ts:20](../tests/ai-collaboration-loop-contract.test.ts#L20) |
| manual-loop migration retains targets and history while separating the permission switch | 否 | [tests/ai-collaboration-loop-contract.test.ts:31](../tests/ai-collaboration-loop-contract.test.ts#L31) |
| line properties use lossless version gates and reject future numeric bindings | 否 | [tests/ai-collaboration-loop-contract.test.ts:41](../tests/ai-collaboration-loop-contract.test.ts#L41) |
| AI data 11 preserves legacy runs, candidates, unknown fields and future loop rules without replay | 否 | [tests/ai-collaboration-loop-contract.test.ts:51](../tests/ai-collaboration-loop-contract.test.ts#L51) |
| a forged loop state cannot claim acceptance without a matching bounded verdict history | 否 | [tests/ai-collaboration-loop-contract.test.ts:58](../tests/ai-collaboration-loop-contract.test.ts#L58) |
| AI data 12 archives manual criteria, pauses only affected old loops and preserves future definitions | 否 | [tests/ai-collaboration-loop-contract.test.ts:65](../tests/ai-collaboration-loop-contract.test.ts#L65) |

### tests/ai-collaboration-scheduling.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| partial scopes close every ancestor loop without pulling in unrelated consumers | 否 | [tests/ai-collaboration-scheduling.test.ts:12](../tests/ai-collaboration-scheduling.test.ts#L12) |
| stall diagnosis leaves manual publication, failures, paused work, in-flight work and queued verdicts alone | 否 | [tests/ai-collaboration-scheduling.test.ts:17](../tests/ai-collaboration-scheduling.test.ts#L17) |
| exhaustive four-task configurations agree with production scheduling and all accepted partial scopes retain gates | 否 | [tests/ai-collaboration-scheduling.test.ts:26](../tests/ai-collaboration-scheduling.test.ts#L26) |
| AI data 16 migration preserves old unsafe graphs and opaque history for readable repair | 否 | [tests/ai-collaboration-scheduling.test.ts:51](../tests/ai-collaboration-scheduling.test.ts#L51) |

### tests/ai-collaboration.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| all loop junction creation entries reject atomically while normal lines and legacy point removal remain available | 否 | [tests/ai-collaboration.test.ts:49](../tests/ai-collaboration.test.ts#L49) |
| multiple return lines into one entry jointly wait, combine feedback and rerun the shared draft | 否 | [tests/ai-collaboration.test.ts:64](../tests/ai-collaboration.test.ts#L64) |
| crossing loops with different entries cooperate inside an outer loop and retain correct ancestor histories | 否 | [tests/ai-collaboration.test.ts:77](../tests/ai-collaboration.test.ts#L77) |
| cooperative checks stop at a passing reviewers bound when its peer still rejects | 否 | [tests/ai-collaboration.test.ts:88](../tests/ai-collaboration.test.ts#L88) |
| signed loop layout commits once, keeps execution identity, undoes and survives save and reload | 否 | [tests/ai-collaboration.test.ts:97](../tests/ai-collaboration.test.ts#L97) |
| starting an external consumer retains the upstream loop reviewer and withholds unaccepted results | 否 | [tests/ai-collaboration.test.ts:106](../tests/ai-collaboration.test.ts#L106) |
| an external consumer never starts when the included reviewer exhausts or awaits manual publication | 否 | [tests/ai-collaboration.test.ts:112](../tests/ai-collaboration.test.ts#L112) |
| mutually gated loops are rejected before committing a manager plan or native cross-dependency | 否 | [tests/ai-collaboration.test.ts:121](../tests/ai-collaboration.test.ts#L121) |
| legacy incomplete execution scopes stay readable and cannot resume or retry past the missing reviewer | 否 | [tests/ai-collaboration.test.ts:129](../tests/ai-collaboration.test.ts#L129) |
| legacy mutually waiting loops pause visibly on reload and cannot be resumed into a silent deadlock | 否 | [tests/ai-collaboration.test.ts:139](../tests/ai-collaboration.test.ts#L139) |
| runtime fallback pauses a non-progressing restored verdict instead of staying silently running | 否 | [tests/ai-collaboration.test.ts:152](../tests/ai-collaboration.test.ts#L152) |
| a native local back edge becomes a loop without an enabled end-card switch and reruns only its own scope | 否 | [tests/ai-collaboration.test.ts:159](../tests/ai-collaboration.test.ts#L159) |
| three nested native loops restart descendants, retain ancestor-scoped history and resume a saved pending verdict exactly once | 否 | [tests/ai-collaboration.test.ts:169](../tests/ai-collaboration.test.ts#L169) |
| inner exhaustion pauses the entire nested workflow before any outer reviewer or outside consumer runs | 否 | [tests/ai-collaboration.test.ts:192](../tests/ai-collaboration.test.ts#L192) |
| a completed multi-round loop can reconnect to a different local entry and start with fresh artifact bindings | 否 | [tests/ai-collaboration.test.ts:198](../tests/ai-collaboration.test.ts#L198) |
| nested branch joins wait for both current-round results and an independent outer branch runs once per outer round | 否 | [tests/ai-collaboration.test.ts:210](../tests/ai-collaboration.test.ts#L210) |
| loop permission does not choose a target, survives line deletion, and manual heights follow only endpoint widths | 否 | [tests/ai-collaboration.test.ts:224](../tests/ai-collaboration.test.ts#L224) |
| a completed loop can be deleted, manually reconnected and executed again without obsolete artifact links | 否 | [tests/ai-collaboration.test.ts:257](../tests/ai-collaboration.test.ts#L257) |
| deleting either segment of a legacy routed loop clears its binding and retains the loop switch | 否 | [tests/ai-collaboration.test.ts:267](../tests/ai-collaboration.test.ts#L267) |
| legacy routed loop lines retain one relationship through control edits, reconnection, labels, history and reload | 否 | [tests/ai-collaboration.test.ts:281](../tests/ai-collaboration.test.ts#L281) |
| a numeric loop source freezes the real limit and invalid text cannot start any model request | 否 | [tests/ai-collaboration.test.ts:316](../tests/ai-collaboration.test.ts#L316) |
| editing the numeric limit pauses the entire loop and an explicit rerun freezes its new value | 否 | [tests/ai-collaboration.test.ts:329](../tests/ai-collaboration.test.ts#L329) |
| a real text result is atomically registered, automatically inherited and never located by title | 否 | [tests/ai-collaboration.test.ts:362](../tests/ai-collaboration.test.ts#L362) |
| four reusable roles produce multiple volumes, chapters and prose with exact per-item source bindings | 否 | [tests/ai-collaboration.test.ts:386](../tests/ai-collaboration.test.ts#L386) |
| a failed sequence resumes its unfinished item without regenerating published text or releasing downstream | 否 | [tests/ai-collaboration.test.ts:416](../tests/ai-collaboration.test.ts#L416) |
| manual publication advances one sequence item; edited previous input blocks the next generation | 否 | [tests/ai-collaboration.test.ts:434](../tests/ai-collaboration.test.ts#L434) |
| collaboration edges use standard overview policy and label commands, including resize and persistence | 否 | [tests/ai-collaboration.test.ts:449](../tests/ai-collaboration.test.ts#L449) |
| assistant geometry participates in smart guides and mixed movement commits one undo transaction | 否 | [tests/ai-collaboration.test.ts:471](../tests/ai-collaboration.test.ts#L471) |
| review output reservation can shrink without truncating sources or the candidate | 否 | [tests/ai-collaboration.test.ts:484](../tests/ai-collaboration.test.ts#L484) |
| long reviews partition complete sources while retaining the full candidate in every request | 否 | [tests/ai-collaboration.test.ts:499](../tests/ai-collaboration.test.ts#L499) |
| outline, volume, chapter and prose inherit actual text IDs, revisions and visible input links | 否 | [tests/ai-collaboration.test.ts:515](../tests/ai-collaboration.test.ts#L515) |
| fan-out honors concurrency, fan-in waits for all parents, and list outputs bind by real ID | 否 | [tests/ai-collaboration.test.ts:567](../tests/ai-collaboration.test.ts#L567) |
| manager plans both branches into task 4 and waits for task 6 to finish and publish before reading both results | 否 | [tests/ai-collaboration.test.ts:583](../tests/ai-collaboration.test.ts#L583) |
| native fan-in persists both parents, rejects cycles atomically and retries only the failed parent before one join | 否 | [tests/ai-collaboration.test.ts:615](../tests/ai-collaboration.test.ts#L615) |
| a bounded loop feeds revision comments and the prior draft back, then hands the final draft to external downstream once | 否 | [tests/ai-collaboration.test.ts:639](../tests/ai-collaboration.test.ts#L639) |
| loop exhaustion pauses at the bound, preserves all rounds and refuses resume or retry beyond the cap | 否 | [tests/ai-collaboration.test.ts:659](../tests/ai-collaboration.test.ts#L659) |
| a paused loop reloads a published verdict and resumes the next round without replaying the reviewer request | 否 | [tests/ai-collaboration.test.ts:668](../tests/ai-collaboration.test.ts#L668) |
| loop membership includes both branches and holds consumers of any member until the merged reviewer passes | 否 | [tests/ai-collaboration.test.ts:676](../tests/ai-collaboration.test.ts#L676) |
| loop configs reject ordinary cycles, detached entries and malformed verdicts without releasing consumers | 否 | [tests/ai-collaboration.test.ts:682](../tests/ai-collaboration.test.ts#L682) |
| a manually published loop verdict and the persistent request budget both gate further rounds | 否 | [tests/ai-collaboration.test.ts:690](../tests/ai-collaboration.test.ts#L690) |
| manager loop plans translate the entry ref and execute through the same guarded task owner | 否 | [tests/ai-collaboration.test.ts:699](../tests/ai-collaboration.test.ts#L699) |
| a sequential loop reuses only the matching prior item while preserving the current previous-item handoff | 否 | [tests/ai-collaboration.test.ts:714](../tests/ai-collaboration.test.ts#L714) |
| loop decisions use the selected skill workflow, output and gotchas, and skill revisions invalidate the entire loop | 否 | [tests/ai-collaboration.test.ts:724](../tests/ai-collaboration.test.ts#L724) |
| a skill-driven loop cannot start without a selected available skill or silently accept a manual condition | 否 | [tests/ai-collaboration.test.ts:747](../tests/ai-collaboration.test.ts#L747) |
| quality-gated drafts cannot reach downstream until an anchored review passes after bounded repair | 否 | [tests/ai-collaboration.test.ts:755](../tests/ai-collaboration.test.ts#L755) |
| persistent review failure stops all descendants at the repair cap without creating rejected nodes | 否 | [tests/ai-collaboration.test.ts:775](../tests/ai-collaboration.test.ts#L775) |
| Han minimum is counted locally and fabricated review evidence never authorizes publication | 否 | [tests/ai-collaboration.test.ts:784](../tests/ai-collaboration.test.ts#L784) |
| source edits and cancellation during review prevent late checked candidates from being committed | 否 | [tests/ai-collaboration.test.ts:794](../tests/ai-collaboration.test.ts#L794) |
| checked outputs edited after generation require rechecking, while legacy manual publication remains compatible | 否 | [tests/ai-collaboration.test.ts:808](../tests/ai-collaboration.test.ts#L808) |
| quality contracts migrate old books intact and cannot be silently ignored by an older assistant build | 否 | [tests/ai-collaboration.test.ts:817](../tests/ai-collaboration.test.ts#L817) |
| facts passing does not bypass failed task coverage, and review context never silently drops a long candidate | 否 | [tests/ai-collaboration.test.ts:829](../tests/ai-collaboration.test.ts#L829) |
| an explicit retry retains the previous rejection as diagnostics without replacing current source facts | 否 | [tests/ai-collaboration.test.ts:842](../tests/ai-collaboration.test.ts#L842) |
| card-run follows descendants and required parents, excluding unrelated incomplete cards | 否 | [tests/ai-collaboration.test.ts:854](../tests/ai-collaboration.test.ts#L854) |
| assistant labels are ordinary connection records and editing them never changes execution bindings | 否 | [tests/ai-collaboration.test.ts:865](../tests/ai-collaboration.test.ts#L865) |
| unknown label schema is preserved and rejects mutation instead of resetting saved text | 否 | [tests/ai-collaboration.test.ts:877](../tests/ai-collaboration.test.ts#L877) |
| an authentication failure cannot publish text or expose the provider key hint | 否 | [tests/ai-collaboration.test.ts:886](../tests/ai-collaboration.test.ts#L886) |
| manual checkpoint withholds downstream until the edited ordinary text node is explicitly published | 否 | [tests/ai-collaboration.test.ts:894](../tests/ai-collaboration.test.ts#L894) |
| a changed source rejects late generation and a retry gets a new attempt and current revision | 否 | [tests/ai-collaboration.test.ts:905](../tests/ai-collaboration.test.ts#L905) |
| cancel aborts admission and ignores a provider result even if the provider ignores cancellation | 否 | [tests/ai-collaboration.test.ts:917](../tests/ai-collaboration.test.ts#L917) |
| pause lets current output commit but stops downstream; resume admits it exactly once | 否 | [tests/ai-collaboration.test.ts:926](../tests/ai-collaboration.test.ts#L926) |
| cycles, missing inputs and oversized input cannot dispatch generation | 否 | [tests/ai-collaboration.test.ts:935](../tests/ai-collaboration.test.ts#L935) |
| truncated results never publish to a downstream task | 否 | [tests/ai-collaboration.test.ts:944](../tests/ai-collaboration.test.ts#L944) |
| reported input tokens permit one larger output retry for the exact unchanged request | 否 | [tests/ai-collaboration.test.ts:951](../tests/ai-collaboration.test.ts#L951) |
| an overlong incomplete candidate is rewritten completely and still must pass all source checks | 否 | [tests/ai-collaboration.test.ts:963](../tests/ai-collaboration.test.ts#L963) |
| a large candidate can repair a cited source without losing full-source publication checks | 否 | [tests/ai-collaboration.test.ts:979](../tests/ai-collaboration.test.ts#L979) |
| age arithmetic uses literal quoted numbers even when a model returns corrected numeric fields | 否 | [tests/ai-collaboration.test.ts:1002](../tests/ai-collaboration.test.ts#L1002) |
| age format correction retains the rejected reply and fixes the actual output and interval provenance | 否 | [tests/ai-collaboration.test.ts:1015](../tests/ai-collaboration.test.ts#L1015) |
| multi-output numeric checks isolate candidates and restore the original finding index | 否 | [tests/ai-collaboration.test.ts:1029](../tests/ai-collaboration.test.ts#L1029) |
| a new side-character age error is repaired before the result can reach a downstream role | 否 | [tests/ai-collaboration.test.ts:1038](../tests/ai-collaboration.test.ts#L1038) |
| fenced multi-output and review JSON still use owner validation and publish plain text only | 否 | [tests/ai-collaboration.test.ts:1050](../tests/ai-collaboration.test.ts#L1050) |
| malformed multi-output replies fail without creating nodes, and a new scheme starts without the previous completed badge | 否 | [tests/ai-collaboration.test.ts:1058](../tests/ai-collaboration.test.ts#L1058) |
| plugin hot disable cancels work; re-enable recovers paused and never silently sends another model call | 否 | [tests/ai-collaboration.test.ts:1070](../tests/ai-collaboration.test.ts#L1070) |
| a persistence admission failure rolls back every output and records failure without repeating generation | 否 | [tests/ai-collaboration.test.ts:1079](../tests/ai-collaboration.test.ts#L1079) |
| card and floating assistant share session skills, and a collaboration task excludes simultaneous chat | 否 | [tests/ai-collaboration.test.ts:1089](../tests/ai-collaboration.test.ts#L1089) |
| an explicitly selected existing memory card is read by range; unrelated memory stays outside the task | 否 | [tests/ai-collaboration.test.ts:1104](../tests/ai-collaboration.test.ts#L1104) |
| manager tools require the selected manager skill, honor discussion scope and commit an executable scheme | 否 | [tests/ai-collaboration.test.ts:1118](../tests/ai-collaboration.test.ts#L1118) |
| manager creates ordinary input text, configures reusable roles and edits one role without replacing sessions | 否 | [tests/ai-collaboration.test.ts:1135](../tests/ai-collaboration.test.ts#L1135) |
| manager receives actionable per-item mapping errors and can correct arguments without creating partial roles | 否 | [tests/ai-collaboration.test.ts:1157](../tests/ai-collaboration.test.ts#L1157) |
| manager pages execution receipts with their roles while retaining a complete status summary | 否 | [tests/ai-collaboration.test.ts:1167](../tests/ai-collaboration.test.ts#L1167) |
| manager can diagnose and revise a failed item, retaining finished sequence results and bounded retries | 否 | [tests/ai-collaboration.test.ts:1179](../tests/ai-collaboration.test.ts#L1179) |
| manager returns the actual background submission receipt without polling or another model call | 否 | [tests/ai-collaboration.test.ts:1199](../tests/ai-collaboration.test.ts#L1199) |
| ordinary connection gestures bind text inputs and existing output nodes; stale destinations never overwrite edits | 否 | [tests/ai-collaboration.test.ts:1211](../tests/ai-collaboration.test.ts#L1211) |
| selection delete removes an assistant and its binding in one undo, keeping its session and text nodes | 否 | [tests/ai-collaboration.test.ts:1224](../tests/ai-collaboration.test.ts#L1224) |
| explicit output binding writes into the same text node, publishes it and undoes as one result | 否 | [tests/ai-collaboration.test.ts:1236](../tests/ai-collaboration.test.ts#L1236) |
| old role templates appear in the single skills library and migrated and custom skills survive personal serialization | 否 | [tests/ai-collaboration.test.ts:1247](../tests/ai-collaboration.test.ts#L1247) |
| generated results enter the canvas command and produce normal editable junction-bearing connections | 否 | [tests/ai-collaboration.test.ts:1260](../tests/ai-collaboration.test.ts#L1260) |
| solid assistant tasks carry upstream results while their visible text source links are dashed | 否 | [tests/ai-collaboration.test.ts:1279](../tests/ai-collaboration.test.ts#L1279) |
| ordinary dashed connection creation and style edits update the assistant binding in the same undoable action | 否 | [tests/ai-collaboration.test.ts:1290](../tests/ai-collaboration.test.ts#L1290) |
| old projected links migrate through canvas commands without regenerating source text | 否 | [tests/ai-collaboration.test.ts:1302](../tests/ai-collaboration.test.ts#L1302) |
| assistant header and body gestures both use ordinary flow endpoints | 否 | [tests/ai-collaboration.test.ts:1311](../tests/ai-collaboration.test.ts#L1311) |

### tests/ai-command-payloads.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI preparation payloads enforce bounded prompts, memories and references | 否 | [tests/ai-command-payloads.test.ts:24](../tests/ai-command-payloads.test.ts#L24) |
| memory index drafts accept valid explicit claims and reject unsafe offsets | 否 | [tests/ai-command-payloads.test.ts:43](../tests/ai-command-payloads.test.ts#L43) |
| candidate memory commits require bounded, evidence-backed model output | 否 | [tests/ai-command-payloads.test.ts:72](../tests/ai-command-payloads.test.ts#L72) |
| assistant workspace state and composer height validators preserve UI bounds | 否 | [tests/ai-command-payloads.test.ts:90](../tests/ai-command-payloads.test.ts#L90) |
| file payload validators require real handle capabilities, not lookalike labels | 否 | [tests/ai-command-payloads.test.ts:115](../tests/ai-command-payloads.test.ts#L115) |
| generation and proposal payloads reject empty output and invalid replacement ranges | 否 | [tests/ai-command-payloads.test.ts:128](../tests/ai-command-payloads.test.ts#L128) |

### tests/ai-context-preparation.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| a nearby follow-up range-reads the middle of a single long turn while preserving the original and explicit scope | 否 | [tests/ai-context-preparation.test.ts:93](../tests/ai-context-preparation.test.ts#L93) |
| the local turn classification distinguishes advice, action, mixed work, and manual routing | 否 | [tests/ai-context-preparation.test.ts:106](../tests/ai-context-preparation.test.ts#L106) |
| a stalled local classifier reports its own deadline before cloud generation | 否 | [tests/ai-context-preparation.test.ts:126](../tests/ai-context-preparation.test.ts#L126) |
| canvas failure follow-ups resume only the nearest user action from the current transcript | 否 | [tests/ai-context-preparation.test.ts:147](../tests/ai-context-preparation.test.ts#L147) |
| local counted creation keeps both operands and never interprets a quoted command as an extra action | 否 | [tests/ai-context-preparation.test.ts:175](../tests/ai-context-preparation.test.ts#L175) |
| reported counted creation resolves the original blank-card label and noun group instruction without a classifier | 否 | [tests/ai-context-preparation.test.ts:193](../tests/ai-context-preparation.test.ts#L193) |
| original decisions and suggestions remain distinguishable after 1, 15, 100 and 300 turns | 否 | [tests/ai-context-preparation.test.ts:222](../tests/ai-context-preparation.test.ts#L222) |
| mixed summary binds selected sources separately from the uniquely named destination | 否 | [tests/ai-context-preparation.test.ts:246](../tests/ai-context-preparation.test.ts#L246) |
| bound generation requires complete requested evidence at the verified revisions | 否 | [tests/ai-context-preparation.test.ts:263](../tests/ai-context-preparation.test.ts#L263) |
| field work supplies only incomplete cards, restores an exact historical field, and reports age evidence | 否 | [tests/ai-context-preparation.test.ts:291](../tests/ai-context-preparation.test.ts#L291) |
| a geometry-only request skips both the selected memory and unrelated conversation history | 否 | [tests/ai-context-preparation.test.ts:320](../tests/ai-context-preparation.test.ts#L320) |
| focused card writing keeps the live draft and skips an extra archive from the same chat | 否 | [tests/ai-context-preparation.test.ts:332](../tests/ai-context-preparation.test.ts#L332) |
| a fill request keeps a long last draft intact, and reports a draft that does not fit | 否 | [tests/ai-context-preparation.test.ts:351](../tests/ai-context-preparation.test.ts#L351) |
| an explicit historical callback reads verified matching memory without opening unrelated sources | 否 | [tests/ai-context-preparation.test.ts:372](../tests/ai-context-preparation.test.ts#L372) |
| appearance commands omit body reads while creative palette requests retain explicitly referenced theme evidence | 否 | [tests/ai-context-preparation.test.ts:390](../tests/ai-context-preparation.test.ts#L390) |
| explicit/recent overlapping originals merge only verified same-revision text and continuation reads the necessary tail | 否 | [tests/ai-context-preparation.test.ts:400](../tests/ai-context-preparation.test.ts#L400) |
| explicit AI references parse linked IDs, bracketed titles and direct IDs once | 否 | [tests/ai-context-preparation.test.ts:410](../tests/ai-context-preparation.test.ts#L410) |
| natural comparison binds named sources and separates the proposed output node | 否 | [tests/ai-context-preparation.test.ts:417](../tests/ai-context-preparation.test.ts#L417) |
| full group summary requires review, reads the tail and never sends an unrelated node | 否 | [tests/ai-context-preparation.test.ts:437](../tests/ai-context-preparation.test.ts#L437) |
| AI context budgets scale conservatively from a provider-declared model window | 否 | [tests/ai-context-preparation.test.ts:462](../tests/ai-context-preparation.test.ts#L462) |
| intent routing keeps ordinary chat fast while preserving explicit and recall requests | 否 | [tests/ai-context-preparation.test.ts:478](../tests/ai-context-preparation.test.ts#L478) |
| a short revision of a regular answer keeps recent context without requiring a canvas draft | 否 | [tests/ai-context-preparation.test.ts:493](../tests/ai-context-preparation.test.ts#L493) |
| AI context preparation reads explicit references first and reports bounded progress | 否 | [tests/ai-context-preparation.test.ts:505](../tests/ai-context-preparation.test.ts#L505) |
| selected-memory scope excludes otherwise matching memories and still reads a no-overlap follow-up | 否 | [tests/ai-context-preparation.test.ts:533](../tests/ai-context-preparation.test.ts#L533) |
| explicit-only context keeps recent conversation but skips automatic memory and search retrieval | 否 | [tests/ai-context-preparation.test.ts:567](../tests/ai-context-preparation.test.ts#L567) |
| ordinary conversation skips automatic memory and search retrieval by intent | 否 | [tests/ai-context-preparation.test.ts:596](../tests/ai-context-preparation.test.ts#L596) |
| standalone definitions do not start the local classifier or read the document catalog | 否 | [tests/ai-context-preparation.test.ts:618](../tests/ai-context-preparation.test.ts#L618) |
| standalone greetings, identity and unrelated definitions open no local source with selected memories | 否 | [tests/ai-context-preparation.test.ts:629](../tests/ai-context-preparation.test.ts#L629) |
| a definition containing canvas terminology and a one-turn history veto never read selected memories | 否 | [tests/ai-context-preparation.test.ts:648](../tests/ai-context-preparation.test.ts#L648) |
| a confirmed second draft remains verbatim and scoped after 100 unrelated exchanges | 否 | [tests/ai-context-preparation.test.ts:658](../tests/ai-context-preparation.test.ts#L658) |
| a nearby follow-up preserves continuous exchanges within budget and canvas status uses its local receipt | 否 | [tests/ai-context-preparation.test.ts:670](../tests/ai-context-preparation.test.ts#L670) |
| an internal transcript extension scans the appended range and reads the exact old draft | 否 | [tests/ai-context-preparation.test.ts:707](../tests/ai-context-preparation.test.ts#L707) |
| AI context preparation marks explicit memory-state changes for review without writing data | 否 | [tests/ai-context-preparation.test.ts:742](../tests/ai-context-preparation.test.ts#L742) |

### tests/ai-context-source-reader.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI context catalog deduplicates source identities in provider order | 否 | [tests/ai-context-source-reader.test.ts:53](../tests/ai-context-source-reader.test.ts#L53) |
| complete AI source reads stay range-bounded and verify the final revision | 否 | [tests/ai-context-source-reader.test.ts:68](../tests/ai-context-source-reader.test.ts#L68) |
| AI source reads reject missing providers and revision changes before stale evidence is used | 否 | [tests/ai-context-source-reader.test.ts:86](../tests/ai-context-source-reader.test.ts#L86) |
| AI retry can advance an autosaved conversation-memory revision only when its prepared range is unchanged | 否 | [tests/ai-context-source-reader.test.ts:115](../tests/ai-context-source-reader.test.ts#L115) |
| natural evidence reading returns a complete Markdown table instead of a broken slice | 否 | [tests/ai-context-source-reader.test.ts:142](../tests/ai-context-source-reader.test.ts#L142) |
| natural evidence reading keeps a matched conversation question and answer together | 否 | [tests/ai-context-source-reader.test.ts:168](../tests/ai-context-source-reader.test.ts#L168) |

### tests/ai-conversation-continuity.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| token-budgeted history keeps a long draft middle and more than six short turns | 否 | [tests/ai-conversation-continuity.test.ts:44](../tests/ai-conversation-continuity.test.ts#L44) |
| interrupted Agent progress survives reopening without persisting tool bodies, and resume reobserves instead of replaying | 否 | [tests/ai-conversation-continuity.test.ts:56](../tests/ai-conversation-continuity.test.ts#L56) |
| checkpoint commits preserve originals and replay after reopening; source edits invalidate it | 否 | [tests/ai-conversation-continuity.test.ts:93](../tests/ai-conversation-continuity.test.ts#L93) |
| pending review remains pending and safe resume reconciles instead of replaying a write | 否 | [tests/ai-conversation-continuity.test.ts:117](../tests/ai-conversation-continuity.test.ts#L117) |
| resuming a captured selection rejects changed targets before preparing any operation | 否 | [tests/ai-conversation-continuity.test.ts:133](../tests/ai-conversation-continuity.test.ts#L133) |
| local apply and dismissal record real owner receipts without scheduling model verification | 否 | [tests/ai-conversation-continuity.test.ts:144](../tests/ai-conversation-continuity.test.ts#L144) |
| model verification appends one transcript entry and only marks the task complete when the evidence supports it | 否 | [tests/ai-conversation-continuity.test.ts:162](../tests/ai-conversation-continuity.test.ts#L162) |
| a canvas change during model verification discards the stale completion note | 否 | [tests/ai-conversation-continuity.test.ts:188](../tests/ai-conversation-continuity.test.ts#L188) |
| a failed model verification preserves the applied result and leaves a resumable interrupted task | 否 | [tests/ai-conversation-continuity.test.ts:217](../tests/ai-conversation-continuity.test.ts#L217) |
| a failed summary request keeps the bounded original request and creates no checkpoint | 否 | [tests/ai-conversation-continuity.test.ts:240](../tests/ai-conversation-continuity.test.ts#L240) |
| legacy and unknown state survive append migration without replacing original data | 否 | [tests/ai-conversation-continuity.test.ts:249](../tests/ai-conversation-continuity.test.ts#L249) |

### tests/ai-conversation-readback.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| 64 short messages keep every original body and role under the provider message limit | 否 | [tests/ai-conversation-readback.test.ts:10](../tests/ai-conversation-readback.test.ts#L10) |
| long-message excerpts retain arbitrary query-relevant middle evidence and disclose gaps | 否 | [tests/ai-conversation-readback.test.ts:22](../tests/ai-conversation-readback.test.ts#L22) |
| range readback recovers the omitted middle of the admitted current transcript only | 否 | [tests/ai-conversation-readback.test.ts:44](../tests/ai-conversation-readback.test.ts#L44) |
| very large original sampling is bounded and reports incomplete coverage | 否 | [tests/ai-conversation-readback.test.ts:60](../tests/ai-conversation-readback.test.ts#L60) |
| range readback rejects stale revisions and cancellation before another read | 否 | [tests/ai-conversation-readback.test.ts:67](../tests/ai-conversation-readback.test.ts#L67) |

### tests/ai-custom-roles.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| a natural-language custom role plans and runs via actual owner tools without the built-in manager identity | 否 | [tests/ai-custom-roles.test.ts:34](../tests/ai-custom-roles.test.ts#L34) |
| the local switch admits the same native and JSON tools for any skill and revocation is immediate | 否 | [tests/ai-custom-roles.test.ts:56](../tests/ai-custom-roles.test.ts#L56) |
| role forms, explicit grants and old personal formats round-trip without importing authority from skill prose | 否 | [tests/ai-custom-roles.test.ts:72](../tests/ai-custom-roles.test.ts#L72) |

### tests/ai-efficiency.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| task totals preserve paid usage, estimated supplements and unknown failed attempts independently across evictions | 否 | [tests/ai-efficiency.test.ts:19](../tests/ai-efficiency.test.ts#L19) |
| HTTP retries are distinct attempts and a missing-usage failure never becomes a zero bill | 否 | [tests/ai-efficiency.test.ts:35](../tests/ai-efficiency.test.ts#L35) |
| stream cumulative usage snapshots count once and interrupted streams preserve known usage with unknown missing directions | 否 | [tests/ai-efficiency.test.ts:47](../tests/ai-efficiency.test.ts#L47) |
| failed HTTP response usage can replace unknown counters without duplicating requests or blocking the transport | 否 | [tests/ai-efficiency.test.ts:66](../tests/ai-efficiency.test.ts#L66) |
| provider reasoning/cache counts are subsets and schemas/accounting stay correctly separated on the wire | 否 | [tests/ai-efficiency.test.ts:77](../tests/ai-efficiency.test.ts#L77) |
| fixed inputs improve without deleting evidence or adding classifier calls; numbers remain local estimates | 否 | [tests/ai-efficiency.test.ts:88](../tests/ai-efficiency.test.ts#L88) |
| native role history retains explicit constraints and evidence dedup preserves source identity and revisions | 否 | [tests/ai-efficiency.test.ts:109](../tests/ai-efficiency.test.ts#L109) |
| local routes only accept explicit deterministic commands and leave creative/ambiguous language to the model | 否 | [tests/ai-efficiency.test.ts:121](../tests/ai-efficiency.test.ts#L121) |
| paragraph targeting reads bounded original chunks with revision checks and exact UTF-16 offsets | 否 | [tests/ai-efficiency.test.ts:130](../tests/ai-efficiency.test.ts#L130) |

### tests/ai-generation-request.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| short transcript messages are sent once across native history, saved originals and recovery state | 否 | [tests/ai-generation-request.test.ts:78](../tests/ai-generation-request.test.ts#L78) |
| long conversations preserve the latest text and exact earlier user constraints within a local budget | 否 | [tests/ai-generation-request.test.ts:131](../tests/ai-generation-request.test.ts#L131) |
| mechanical canvas prompts advertise a smaller tool set but descriptive body matches can read text | 否 | [tests/ai-generation-request.test.ts:146](../tests/ai-generation-request.test.ts#L146) |
| JSON-only canvas connections receive actual scoped tool schemas instead of guessing argument names | 否 | [tests/ai-generation-request.test.ts:161](../tests/ai-generation-request.test.ts#L161) |
| fresh canvas requests use selection without past plans, while a follow-up sends only concise current status | 否 | [tests/ai-generation-request.test.ts:174](../tests/ai-generation-request.test.ts#L174) |
| filling a named card sends one card and the previous draft, with the normal canvas tools | 否 | [tests/ai-generation-request.test.ts:197](../tests/ai-generation-request.test.ts#L197) |
| model projection merges fields for a batch and selects only the necessary canvas tool parameters | 否 | [tests/ai-generation-request.test.ts:225](../tests/ai-generation-request.test.ts#L225) |
| AI prompt variables and policy validation stay bounded | 否 | [tests/ai-generation-request.test.ts:244](../tests/ai-generation-request.test.ts#L244) |
| generation request exposes only the bounded local memory tool to compatible providers | 否 | [tests/ai-generation-request.test.ts:264](../tests/ai-generation-request.test.ts#L264) |
| generation request applies the selected template and governed policy without trusting canvas text | 否 | [tests/ai-generation-request.test.ts:277](../tests/ai-generation-request.test.ts#L277) |
| generation request degrades to the active template when optional prompt policy is unavailable | 否 | [tests/ai-generation-request.test.ts:304](../tests/ai-generation-request.test.ts#L304) |

### tests/ai-generation-runtime.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI generation runtime keeps reasoning separate and preserves ordered delta metadata | 否 | [tests/ai-generation-runtime.test.ts:28](../tests/ai-generation-runtime.test.ts#L28) |
| AI generation runtime preserves the provider finish reason for completeness control | 否 | [tests/ai-generation-runtime.test.ts:56](../tests/ai-generation-runtime.test.ts#L56) |
| AI generation runtime assembles a streamed local-tool request without publishing it as an answer | 否 | [tests/ai-generation-runtime.test.ts:68](../tests/ai-generation-runtime.test.ts#L68) |
| AI continuation requests resume a truncated answer and merge without repeated overlap | 否 | [tests/ai-generation-runtime.test.ts:87](../tests/ai-generation-runtime.test.ts#L87) |
| AI generation runtime refuses to publish reasoning-only output as the answer | 否 | [tests/ai-generation-runtime.test.ts:126](../tests/ai-generation-runtime.test.ts#L126) |
| embedded streamed think tags are separated even when a tag crosses chunks | 否 | [tests/ai-generation-runtime.test.ts:140](../tests/ai-generation-runtime.test.ts#L140) |
| default AI output budgets keep simple answers short and preserve explicit long-form work | 否 | [tests/ai-generation-runtime.test.ts:152](../tests/ai-generation-runtime.test.ts#L152) |
| AI generation runtime infers length truncation for compatible providers that omit finish_reason | 否 | [tests/ai-generation-runtime.test.ts:162](../tests/ai-generation-runtime.test.ts#L162) |
| AI generation runtime rejects empty and cancelled streams without manufacturing content | 否 | [tests/ai-generation-runtime.test.ts:179](../tests/ai-generation-runtime.test.ts#L179) |
| only direct editing operations enter the revision-checked write-back proposal path | 否 | [tests/ai-generation-runtime.test.ts:201](../tests/ai-generation-runtime.test.ts#L201) |

### tests/ai-group-outputs.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| the pictured six-task graph writes group members 3 and 6 and independent 2 without changing membership or dependencies | 否 | [tests/ai-group-outputs.test.ts:40](../tests/ai-group-outputs.test.ts#L40) |
| overlapping group and direct targets are deduplicated by ID, textbox writes stay visible, and save/undo/redo retain the original group | 否 | [tests/ai-group-outputs.test.ts:56](../tests/ai-group-outputs.test.ts#L56) |
| `a ${change} change during group generation blocks every stale output` | 是 | [tests/ai-group-outputs.test.ts:68](../tests/ai-group-outputs.test.ts#L68) |
| sequential group outputs keep their slots through manual publication and never release downstream early | 否 | [tests/ai-group-outputs.test.ts:82](../tests/ai-group-outputs.test.ts#L82) |
| v9 migration retains completed results and opaque data but holds old group candidates and descendants | 否 | [tests/ai-group-outputs.test.ts:89](../tests/ai-group-outputs.test.ts#L89) |
| staged group outputs survive reload and retry publishes every original target without another request | 否 | [tests/ai-group-outputs.test.ts:96](../tests/ai-group-outputs.test.ts#L96) |
| oversized group outputs stop before a model call without dropping members | 否 | [tests/ai-group-outputs.test.ts:109](../tests/ai-group-outputs.test.ts#L109) |
| opening a v9 unfinished group run requires an explicit affected-task rerun under the new rules | 否 | [tests/ai-group-outputs.test.ts:115](../tests/ai-group-outputs.test.ts#L115) |
| retry cannot bypass a group output count mismatch in explicit sequential input mappings | 否 | [tests/ai-group-outputs.test.ts:125](../tests/ai-group-outputs.test.ts#L125) |

### tests/ai-history-chain.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| opening questions locate the original first exchange across live and saved originals without lexical anchors or model calls | 否 | [tests/ai-history-chain.test.ts:43](../tests/ai-history-chain.test.ts#L43) |
| current age recall reads the original confirmation and the later natural correction after 300 unrelated turns | 否 | [tests/ai-history-chain.test.ts:57](../tests/ai-history-chain.test.ts#L57) |
| generic weapon history reads every confirmed transition and keeps suggestions distinguishable | 否 | [tests/ai-history-chain.test.ts:70](../tests/ai-history-chain.test.ts#L70) |
| all four directives and arbitrary natural correction share the existing original indexer | 否 | [tests/ai-history-chain.test.ts:84](../tests/ai-history-chain.test.ts#L84) |
| ambiguous, hypothetical and quoted corrections never become effective modifications | 否 | [tests/ai-history-chain.test.ts:96](../tests/ai-history-chain.test.ts#L96) |
| paragraph revision questions include the full stored draft versions rather than the latest answer only | 否 | [tests/ai-history-chain.test.ts:104](../tests/ai-history-chain.test.ts#L104) |
| partial coverage is carried into the generation request and cannot be presented as a complete count | 否 | [tests/ai-history-chain.test.ts:114](../tests/ai-history-chain.test.ts#L114) |
| model memory lookup accepts any subject/topic and returns all changes through the same reader | 否 | [tests/ai-history-chain.test.ts:126](../tests/ai-history-chain.test.ts#L126) |
| selected-memory scope and explicit no-history stay authoritative | 否 | [tests/ai-history-chain.test.ts:137](../tests/ai-history-chain.test.ts#L137) |
| a soft historical question retains the read-only recall tool even when lexical branches appeared covered | 否 | [tests/ai-history-chain.test.ts:150](../tests/ai-history-chain.test.ts#L150) |
| the four explicit memory commands prepare local reviewed records without requiring a model | 否 | [tests/ai-history-chain.test.ts:166](../tests/ai-history-chain.test.ts#L166) |
| missing originals, unstructured imports and cancellation cannot report complete historical coverage | 否 | [tests/ai-history-chain.test.ts:176](../tests/ai-history-chain.test.ts#L176) |
| matching archives beyond the candidate cap remain visible as omitted originals | 否 | [tests/ai-history-chain.test.ts:187](../tests/ai-history-chain.test.ts#L187) |
| reported focus mention question reads old canvas-operation originals beyond the recent window and never requests a model | 否 | [tests/ai-history-chain.test.ts:195](../tests/ai-history-chain.test.ts#L195) |
| literal counting supports arbitrary command phrases without executing them | 否 | [tests/ai-history-chain.test.ts:214](../tests/ai-history-chain.test.ts#L214) |
| snapshot de-duplication preserves repeated identical messages within a second and independent conversations | 否 | [tests/ai-history-chain.test.ts:227](../tests/ai-history-chain.test.ts#L227) |
| message counts and literal occurrences are distinct and long messages are counted across range boundaries | 否 | [tests/ai-history-chain.test.ts:238](../tests/ai-history-chain.test.ts#L238) |
| a count with missing or oversized originals cannot claim zero or absence, and every source revision remains guarded | 否 | [tests/ai-history-chain.test.ts:251](../tests/ai-history-chain.test.ts#L251) |
| literal counts do not depend on token boundaries or interrogative wording | 否 | [tests/ai-history-chain.test.ts:262](../tests/ai-history-chain.test.ts#L262) |

### tests/ai-long-task-skills.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| current follow-up requirements retain action tools, contextual operands and explicit read-only constraints | 否 | [tests/ai-long-task-skills.test.ts:32](../tests/ai-long-task-skills.test.ts#L32) |
| Agent output reservation adapts to remaining context and tiny tool exchanges compact before the provider message limit | 否 | [tests/ai-long-task-skills.test.ts:40](../tests/ai-long-task-skills.test.ts#L40) |
| `long ${native?'native':'JSON'} exchanges compact complete pairs and recover exact original receipts` | 是 | [tests/ai-long-task-skills.test.ts:59](../tests/ai-long-task-skills.test.ts#L59) |
| a long canvas Agent reads more than 32000 characters, recalls an old receipt, then submits one reversible owner plan | 否 | [tests/ai-long-task-skills.test.ts:82](../tests/ai-long-task-skills.test.ts#L82) |
| standard Skill YAML supports optional version, folded descriptions and bounded metadata | 否 | [tests/ai-long-task-skills.test.ts:111](../tests/ai-long-task-skills.test.ts#L111) |
| compacted historical evidence cannot bypass a current canvas revision or survive a changed user task | 否 | [tests/ai-long-task-skills.test.ts:120](../tests/ai-long-task-skills.test.ts#L120) |
| standard packages disclose metadata, instructions and revision-bound resources separately through owner capabilities | 否 | [tests/ai-long-task-skills.test.ts:137](../tests/ai-long-task-skills.test.ts#L137) |
| a skill changed during the same task can be explicitly reloaded without expanding the admitted directory | 否 | [tests/ai-long-task-skills.test.ts:159](../tests/ai-long-task-skills.test.ts#L159) |
| personal skill assets restore into a fresh workspace and survive formal hot restart, including removal revisions | 否 | [tests/ai-long-task-skills.test.ts:172](../tests/ai-long-task-skills.test.ts#L172) |
| editing imported skill rules preserves bundled files and metadata through personal persistence | 否 | [tests/ai-long-task-skills.test.ts:194](../tests/ai-long-task-skills.test.ts#L194) |
| a rejected group submission gets concrete field feedback and the corrected plan creates one reversible group | 否 | [tests/ai-long-task-skills.test.ts:203](../tests/ai-long-task-skills.test.ts#L203) |
| relevant skill metadata survives a tight catalog budget and active instructions survive repeated tool compaction | 否 | [tests/ai-long-task-skills.test.ts:223](../tests/ai-long-task-skills.test.ts#L223) |

### tests/ai-main-agent.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| a real skill is discovered as metadata, loaded only when chosen and fed into the next native or JSON model context | 否 | [tests/ai-main-agent.test.ts:53](../tests/ai-main-agent.test.ts#L53) |
| production request assembly includes skill metadata while keeping the original user request last | 否 | [tests/ai-main-agent.test.ts:75](../tests/ai-main-agent.test.ts#L75) |
| loaded skill, real canvas lookup and range read share one loop and the proposed edit stays one undoable owner transaction | 否 | [tests/ai-main-agent.test.ts:84](../tests/ai-main-agent.test.ts#L84) |
| skills remain bounded by source revision, cancellation and the current tool allow-list | 否 | [tests/ai-main-agent.test.ts:113](../tests/ai-main-agent.test.ts#L113) |
| native rejection switches a general skill turn to JSON once and preserves actual results in subsequent rounds | 否 | [tests/ai-main-agent.test.ts:130](../tests/ai-main-agent.test.ts#L130) |
| a context builder rejects orphaned tool results and preserves complete provider continuation for valid pairs | 否 | [tests/ai-main-agent.test.ts:155](../tests/ai-main-agent.test.ts#L155) |
| plain-answer correction after a native tool preserves exact provider continuation in the next wire request | 否 | [tests/ai-main-agent.test.ts:168](../tests/ai-main-agent.test.ts#L168) |
| agent options are per-assistant workspace settings and explicit skills preload without changing document history | 否 | [tests/ai-main-agent.test.ts:189](../tests/ai-main-agent.test.ts#L189) |
| manager and writing roles use one catalog and preload only the selected per-assistant skill | 否 | [tests/ai-main-agent.test.ts:206](../tests/ai-main-agent.test.ts#L206) |
| manager business rules come only from the editable skill in native and JSON requests | 否 | [tests/ai-main-agent.test.ts:233](../tests/ai-main-agent.test.ts#L233) |
| edited built-in rules keep their identity, reject stale saves and restore from personal assets | 否 | [tests/ai-main-agent.test.ts:261](../tests/ai-main-agent.test.ts#L261) |
| task-specific captured options survive a later assistant setting change while new sends use current settings | 否 | [tests/ai-main-agent.test.ts:284](../tests/ai-main-agent.test.ts#L284) |
| manager chat prepares orchestration tools without routing novel requests into direct canvas prose | 否 | [tests/ai-main-agent.test.ts:307](../tests/ai-main-agent.test.ts#L307) |
| one budget carries across stages and managed generation is charged only once | 否 | [tests/ai-main-agent.test.ts:322](../tests/ai-main-agent.test.ts#L322) |
| public skill providers coexist at different revisions, reject ambiguous identities and disappear on owner shutdown | 否 | [tests/ai-main-agent.test.ts:339](../tests/ai-main-agent.test.ts#L339) |
| bounded full-source preparation reserves its planned batches once while old agent options stay compatible | 否 | [tests/ai-main-agent.test.ts:359](../tests/ai-main-agent.test.ts#L359) |
| content tools accept native prose only, construct owner-bound edits and reject model-selected destinations or stale sources | 否 | [tests/ai-main-agent.test.ts:380](../tests/ai-main-agent.test.ts#L380) |
| scoped workflow native rejection uses the same JSON tool executor and local tools make zero model calls | 否 | [tests/ai-main-agent.test.ts:399](../tests/ai-main-agent.test.ts#L399) |
| a malformed legacy reply can be corrected with a native tool call without reusing the old parsing error | 否 | [tests/ai-main-agent.test.ts:425](../tests/ai-main-agent.test.ts#L425) |
| a truncated answer continuation preserves returned text while summaries and structured tool calls still require completion | 否 | [tests/ai-main-agent.test.ts:439](../tests/ai-main-agent.test.ts#L439) |

### tests/ai-memory-artifacts.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI memory files pair only matching original and index stems | 否 | [tests/ai-memory-artifacts.test.ts:28](../tests/ai-memory-artifacts.test.ts#L28) |
| AI memory index TXT round-trip keeps a readable title, keywords, summary and anchors | 否 | [tests/ai-memory-artifacts.test.ts:42](../tests/ai-memory-artifacts.test.ts#L42) |
| AI memory artifact names remain bounded and filesystem-safe | 否 | [tests/ai-memory-artifacts.test.ts:82](../tests/ai-memory-artifacts.test.ts#L82) |
| AI transcript turn counting ignores system and body lines | 否 | [tests/ai-memory-artifacts.test.ts:90](../tests/ai-memory-artifacts.test.ts#L90) |

### tests/ai-memory-candidate-runtime.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| candidate extraction keeps only model JSON backed by an exact user quote | 否 | [tests/ai-memory-candidate-runtime.test.ts:26](../tests/ai-memory-candidate-runtime.test.ts#L26) |
| candidate extraction discards assistant-only, unquoted and structurally incomplete facts | 否 | [tests/ai-memory-candidate-runtime.test.ts:46](../tests/ai-memory-candidate-runtime.test.ts#L46) |
| candidate extraction also accepts a JSON array response from compatible providers | 否 | [tests/ai-memory-candidate-runtime.test.ts:58](../tests/ai-memory-candidate-runtime.test.ts#L58) |
| candidate extraction suppresses only an equivalent user-confirmed indexed claim | 否 | [tests/ai-memory-candidate-runtime.test.ts:70](../tests/ai-memory-candidate-runtime.test.ts#L70) |
| accepting a candidate appends an explicit user directive after re-reading its quoted evidence | 否 | [tests/ai-memory-candidate-runtime.test.ts:86](../tests/ai-memory-candidate-runtime.test.ts#L86) |

### tests/ai-memory-evaluation.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI memory retrieval evaluation set meets exact recall and leakage gates | 否 | [tests/ai-memory-evaluation.test.ts:14](../tests/ai-memory-evaluation.test.ts#L14) |
| AI memory version and scope evaluation set resolves every declared case | 否 | [tests/ai-memory-evaluation.test.ts:45](../tests/ai-memory-evaluation.test.ts#L45) |

### tests/ai-memory-file-io.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI memory TXT export streams bounded source ranges and closes one writable | 否 | [tests/ai-memory-file-io.test.ts:59](../tests/ai-memory-file-io.test.ts#L59) |
| AI memory TXT export aborts the writable when the source revision changes | 否 | [tests/ai-memory-file-io.test.ts:93](../tests/ai-memory-file-io.test.ts#L93) |
| AI memory TXT import prepares standard patches without mutating the store | 否 | [tests/ai-memory-file-io.test.ts:133](../tests/ai-memory-file-io.test.ts#L133) |
| AI memory TXT import rejects already-linked file stems | 否 | [tests/ai-memory-file-io.test.ts:191](../tests/ai-memory-file-io.test.ts#L191) |

### tests/ai-memory-indexing.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| memory indexing reads bounded ranges and records explicit user facts only | 否 | [tests/ai-memory-indexing.test.ts:26](../tests/ai-memory-indexing.test.ts#L26) |
| memory indexing preserves a directive split across its range boundary | 否 | [tests/ai-memory-indexing.test.ts:60](../tests/ai-memory-indexing.test.ts#L60) |
| memory indexing rejects a revision change during range scanning | 否 | [tests/ai-memory-indexing.test.ts:85](../tests/ai-memory-indexing.test.ts#L85) |

### tests/ai-memory-search-tool.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| memory search tool accepts only its small query schema | 否 | [tests/ai-memory-search-tool.test.ts:37](../tests/ai-memory-search-tool.test.ts#L37) |
| memory search tool returns only revision-matched, untrusted bounded evidence | 否 | [tests/ai-memory-search-tool.test.ts:45](../tests/ai-memory-search-tool.test.ts#L45) |
| memory search tool respects an explicit-only conversation boundary | 否 | [tests/ai-memory-search-tool.test.ts:61](../tests/ai-memory-search-tool.test.ts#L61) |

### tests/ai-prompt-template-files.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| Prompt template TXT codec preserves user-facing content without internal metadata | 否 | [tests/ai-prompt-template-files.test.ts:25](../tests/ai-prompt-template-files.test.ts#L25) |
| Prompt template TXT parser rejects an unrelated or incomplete text file | 否 | [tests/ai-prompt-template-files.test.ts:39](../tests/ai-prompt-template-files.test.ts#L39) |
| Prompt template catalog normalization keeps valid records and a valid active selection only | 否 | [tests/ai-prompt-template-files.test.ts:47](../tests/ai-prompt-template-files.test.ts#L47) |
| Prompt template names receive deterministic suffixes without changing the original records | 否 | [tests/ai-prompt-template-files.test.ts:63](../tests/ai-prompt-template-files.test.ts#L63) |
| Prompt template changes remain personal workspace patches outside document history | 否 | [tests/ai-prompt-template-files.test.ts:73](../tests/ai-prompt-template-files.test.ts#L73) |

### tests/ai-proposal-runtime.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI proposal target retains the original revision even if content changed while generating | 否 | [tests/ai-proposal-runtime.test.ts:48](../tests/ai-proposal-runtime.test.ts#L48) |
| ordinary answers and ambiguous multi-node edits do not manufacture a write-back proposal | 否 | [tests/ai-proposal-runtime.test.ts:66](../tests/ai-proposal-runtime.test.ts#L66) |
| AI transcript entries preserve role, operation label and verbatim text | 否 | [tests/ai-proposal-runtime.test.ts:72](../tests/ai-proposal-runtime.test.ts#L72) |

### tests/ai-proposal-writeback.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI writeback retains the original revision so newer edits cannot be silently overwritten | 否 | [tests/ai-proposal-writeback.test.ts:24](../tests/ai-proposal-writeback.test.ts#L24) |
| AI writeback falls back to the prepared target and rejects a missing target | 否 | [tests/ai-proposal-writeback.test.ts:48](../tests/ai-proposal-writeback.test.ts#L48) |

### tests/ai-provider-cancellation.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `${capability} workflow transport never retries an uncertain ${failure} request` | 是 | [tests/ai-provider-cancellation.test.ts:21](../tests/ai-provider-cancellation.test.ts#L21) |
| `${capability} aborts the actual fetch while awaiting model headers without retrying` | 是 | [tests/ai-provider-cancellation.test.ts:28](../tests/ai-provider-cancellation.test.ts#L28) |
| stopping after a streamed token aborts the provider connection and releases its reader | 否 | [tests/ai-provider-cancellation.test.ts:58](../tests/ai-provider-cancellation.test.ts#L58) |
| an already cancelled retry never sends a new model request | 否 | [tests/ai-provider-cancellation.test.ts:86](../tests/ai-provider-cancellation.test.ts#L86) |
| a clean EOF without a terminal marker cannot submit even syntactically complete streamed tool arguments | 否 | [tests/ai-provider-cancellation.test.ts:95](../tests/ai-provider-cancellation.test.ts#L95) |

### tests/ai-request-inspection.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| actual request snapshots keep exact JSON while hiding URL, header and configured credentials | 否 | [tests/ai-request-inspection.test.ts:7](../tests/ai-request-inspection.test.ts#L7) |
| request snapshots are bounded and never pretend an omitted large request is a complete body | 否 | [tests/ai-request-inspection.test.ts:24](../tests/ai-request-inspection.test.ts#L24) |
| local inspection identity is never part of the model API body | 否 | [tests/ai-request-inspection.test.ts:34](../tests/ai-request-inspection.test.ts#L34) |

### tests/ai-request-runtime.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI request preparation lookup rejects missing and expired work before generation starts | 否 | [tests/ai-request-runtime.test.ts:27](../tests/ai-request-runtime.test.ts#L27) |
| AI request preparation lookup returns the same live revision-tagged object | 否 | [tests/ai-request-runtime.test.ts:37](../tests/ai-request-runtime.test.ts#L37) |
| AI request preparation pruning removes expired work and bounds retained previews deterministically | 否 | [tests/ai-request-runtime.test.ts:44](../tests/ai-request-runtime.test.ts#L44) |
| a cancelled old preparation cannot replace the new turn or report a late error | 否 | [tests/ai-request-runtime.test.ts:58](../tests/ai-request-runtime.test.ts#L58) |
| `stopping preparation prevents a late ${outcome} from starting a model or changing another session` | 是 | [tests/ai-request-runtime.test.ts:93](../tests/ai-request-runtime.test.ts#L93) |

### tests/ai-skill-v2.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| one bundle revision saves all five files atomically and rejects stale, missing and broken local references | 否 | [tests/ai-skill-v2.test.ts:33](../tests/ai-skill-v2.test.ts#L33) |
| legacy prose is retained verbatim as mandatory text and unknown personal formats remain untouched | 否 | [tests/ai-skill-v2.test.ts:52](../tests/ai-skill-v2.test.ts#L52) |
| canvas permission is local, per assistant and independent from the skill and exported document | 否 | [tests/ai-skill-v2.test.ts:65](../tests/ai-skill-v2.test.ts#L65) |
| real step receipts and native saved outputs distinguish review from completed with tools disabled | 否 | [tests/ai-skill-v2.test.ts:77](../tests/ai-skill-v2.test.ts#L77) |
| a retry retains old attempt steps and rejects late receipts from that attempt | 否 | [tests/ai-skill-v2.test.ts:96](../tests/ai-skill-v2.test.ts#L96) |
| assistant link rules auto-select solid task edges and dashed material/display edges without changing ordinary lines | 否 | [tests/ai-skill-v2.test.ts:111](../tests/ai-skill-v2.test.ts#L111) |

### tests/ai-streaming-delta-batch.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| streaming AI deltas are coalesced once per visual frame without losing channel order | 否 | [tests/ai-streaming-delta-batch.test.ts:6](../tests/ai-streaming-delta-batch.test.ts#L6) |
| streaming AI delta batching ignores stale sequences and other sessions | 否 | [tests/ai-streaming-delta-batch.test.ts:22](../tests/ai-streaming-delta-batch.test.ts#L22) |

### tests/ai-text-book.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI-authored text renamed to echo8 opens without scripts, checksums or generated native metadata | 否 | [tests/ai-text-book.test.ts:24](../tests/ai-text-book.test.ts#L24) |
| AI text migrates on normal save to native CRC32 v2 and preserves all staged document data | 否 | [tests/ai-text-book.test.ts:50](../tests/ai-text-book.test.ts#L50) |
| AI source tolerates UTF8 BOM and CRLF without making native CRC validation optional | 否 | [tests/ai-text-book.test.ts:64](../tests/ai-text-book.test.ts#L64) |
| streamed text parts keep Unicode and chunk lengths intact without whole-body joining | 否 | [tests/ai-text-book.test.ts:70](../tests/ai-text-book.test.ts#L70) |
| natural chapter order, explicit order and tall notes leave all groups and nodes separate | 否 | [tests/ai-text-book.test.ts:77](../tests/ai-text-book.test.ts#L77) |
| unknown versions, truncation, invalid declarations, references and trailing records fail atomically | 否 | [tests/ai-text-book.test.ts:91](../tests/ai-text-book.test.ts#L91) |
| 2000 source cards use bounded chunks, one homogeneous group and cancellable staging | 否 | [tests/ai-text-book.test.ts:109](../tests/ai-text-book.test.ts#L109) |
| cancelling the last materialization yield cannot return a replacement document | 否 | [tests/ai-text-book.test.ts:117](../tests/ai-text-book.test.ts#L117) |

### tests/ai-token-usage.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| Gemini correction rounds preserve the assistant and system rules but never end with a model prefill | 否 | [tests/ai-token-usage.test.ts:6](../tests/ai-token-usage.test.ts#L6) |
| five native calls survive JSON and SSE transport intact so an oversized batch can receive five matched rejections | 否 | [tests/ai-token-usage.test.ts:25](../tests/ai-token-usage.test.ts#L25) |
| OpenAI-compatible wire turns serialize parallel tool calls and match their results by provider field names | 否 | [tests/ai-token-usage.test.ts:39](../tests/ai-token-usage.test.ts#L39) |
| every provider gets both counts, preserves actual zero and labels only missing counts as estimates | 否 | [tests/ai-token-usage.test.ts:65](../tests/ai-token-usage.test.ts#L65) |
| round totals add requests exactly once and preserve mixed actual and estimated provenance | 否 | [tests/ai-token-usage.test.ts:73](../tests/ai-token-usage.test.ts#L73) |
| provider parsing accepts compatible usage aliases and counts Gemini thinking and tool input separately once | 否 | [tests/ai-token-usage.test.ts:82](../tests/ai-token-usage.test.ts#L82) |
| OpenAI-style streams request final usage and retain the usage-only terminal chunk | 否 | [tests/ai-token-usage.test.ts:89](../tests/ai-token-usage.test.ts#L89) |
| a provider rejecting only stream usage options gets one compatible retry without mutating the original request | 否 | [tests/ai-token-usage.test.ts:97](../tests/ai-token-usage.test.ts#L97) |
| usage belongs to its assistant turn while old replies receive visibly estimated fallback counts | 否 | [tests/ai-token-usage.test.ts:109](../tests/ai-token-usage.test.ts#L109) |

### tests/ai-transcript-presentation.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| history coverage remains visible after reload while malformed legacy metadata is ignored | 否 | [tests/ai-transcript-presentation.test.ts:11](../tests/ai-transcript-presentation.test.ts#L11) |
| AI transcript presentation preserves roles, metadata, and assistant reasoning | 否 | [tests/ai-transcript-presentation.test.ts:20](../tests/ai-transcript-presentation.test.ts#L20) |
| AI transcript presentation maps a partial read window back to absolute turn details | 否 | [tests/ai-transcript-presentation.test.ts:48](../tests/ai-transcript-presentation.test.ts#L48) |
| AI response citations keep stable node IDs while presenting current node titles | 否 | [tests/ai-transcript-presentation.test.ts:57](../tests/ai-transcript-presentation.test.ts#L57) |
| AI context labels stay readable and hide internal enum names | 否 | [tests/ai-transcript-presentation.test.ts:112](../tests/ai-transcript-presentation.test.ts#L112) |

### tests/ai-transcript-storage.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| internal transcript source IDs round-trip and saved transcript nodes take precedence | 否 | [tests/ai-transcript-storage.test.ts:63](../tests/ai-transcript-storage.test.ts#L63) |
| imported transcripts split into ordered bounded chunks | 否 | [tests/ai-transcript-storage.test.ts:73](../tests/ai-transcript-storage.test.ts#L73) |
| a long generated transcript append stays chunked and reads exactly across new chunk boundaries | 否 | [tests/ai-transcript-storage.test.ts:86](../tests/ai-transcript-storage.test.ts#L86) |
| internal transcript range reads retain the preceding intersecting chunk | 否 | [tests/ai-transcript-storage.test.ts:96](../tests/ai-transcript-storage.test.ts#L96) |
| internal transcript appends return one standard patch and reject stale revisions | 否 | [tests/ai-transcript-storage.test.ts:115](../tests/ai-transcript-storage.test.ts#L115) |

### tests/ai-unified-settings.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| unified settings atomically bind real canvas objects, synchronize names and reject stale or cyclic saves | 否 | [tests/ai-unified-settings.test.ts:55](../tests/ai-unified-settings.test.ts#L55) |
| group inputs use current member text and output groups write existing nodes before downstream reads them | 否 | [tests/ai-unified-settings.test.ts:70](../tests/ai-unified-settings.test.ts#L70) |
| palette plans color assistant cards, preserve saved color and undo, with shared inverse ink | 否 | [tests/ai-unified-settings.test.ts:84](../tests/ai-unified-settings.test.ts#L84) |
| foreign SKILL frontmatter, Markdown, scripts and binary attachments export and restore without granting tools | 否 | [tests/ai-unified-settings.test.ts:91](../tests/ai-unified-settings.test.ts#L91) |
| expanded canvas role tools enforce action capabilities, read-only requests and immediate revocation | 否 | [tests/ai-unified-settings.test.ts:105](../tests/ai-unified-settings.test.ts#L105) |
| chat assigns the canvas task and generated titles and actual result nodes reach the next assistant | 否 | [tests/ai-unified-settings.test.ts:116](../tests/ai-unified-settings.test.ts#L116) |
| legacy granular profiles cannot authorize canvas actions without the local switch | 否 | [tests/ai-unified-settings.test.ts:137](../tests/ai-unified-settings.test.ts#L137) |
| granular profiles round-trip in version-five personal assets and older schemas keep exactly their original grants | 否 | [tests/ai-unified-settings.test.ts:147](../tests/ai-unified-settings.test.ts#L147) |
| workflow roles expose selected writing but reject appearance and history from legacy checkpoints | 否 | [tests/ai-unified-settings.test.ts:161](../tests/ai-unified-settings.test.ts#L161) |
| connected inputs and outputs read real routed edges, distinguish inserted material and paginate without bodies | 否 | [tests/ai-unified-settings.test.ts:171](../tests/ai-unified-settings.test.ts#L171) |
| memory-card rename owns assistant titles and skill changes preserve names and restore the general role | 否 | [tests/ai-unified-settings.test.ts:186](../tests/ai-unified-settings.test.ts#L186) |
| visible textbox text is read, written through canvas title commands and inherited after a version-five book migration | 否 | [tests/ai-unified-settings.test.ts:202](../tests/ai-unified-settings.test.ts#L202) |
| long textbox results use the native visible text field and retain undo without an AI-only title cap | 否 | [tests/ai-unified-settings.test.ts:218](../tests/ai-unified-settings.test.ts#L218) |
| native group edges bind settings and explicit task links wait for all existing group outputs | 否 | [tests/ai-unified-settings.test.ts:232](../tests/ai-unified-settings.test.ts#L232) |
| concurrent producers write separate output groups and the consumer waits for all published contributions | 否 | [tests/ai-unified-settings.test.ts:255](../tests/ai-unified-settings.test.ts#L255) |
| large input groups retain batched complete reads and preserve all existing members | 否 | [tests/ai-unified-settings.test.ts:262](../tests/ai-unified-settings.test.ts#L262) |
| workflow role group creation and membership edits use native canvas plans and remain undoable | 否 | [tests/ai-unified-settings.test.ts:266](../tests/ai-unified-settings.test.ts#L266) |
| assistant output and input classification follows fixed ports rather than which object starts the drag | 否 | [tests/ai-unified-settings.test.ts:275](../tests/ai-unified-settings.test.ts#L275) |

### tests/ai-workflow-continuation.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| automatic continuation rejects destructive actions and relative toggles even if a model asks to retry | 否 | [tests/ai-workflow-continuation.test.ts:17](../tests/ai-workflow-continuation.test.ts#L17) |
| the same request-replay corpus improves retained original evidence without a model call | 否 | [tests/ai-workflow-continuation.test.ts:25](../tests/ai-workflow-continuation.test.ts#L25) |
| DeepSeek thinking keeps complete request-local continuation while display remains bounded | 否 | [tests/ai-workflow-continuation.test.ts:32](../tests/ai-workflow-continuation.test.ts#L32) |
| goal verification has no tools or write authority and excludes source bodies and secrets | 否 | [tests/ai-workflow-continuation.test.ts:64](../tests/ai-workflow-continuation.test.ts#L64) |
| stable memory orientation requires current in-scope original and never promotes candidates | 否 | [tests/ai-workflow-continuation.test.ts:80](../tests/ai-workflow-continuation.test.ts#L80) |

### tests/architecture-boundary.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| source imports stay together at the file boundary | 否 | [tests/architecture-boundary.test.ts:12](../tests/architecture-boundary.test.ts#L12) |
| source modules declare each static dependency once | 否 | [tests/architecture-boundary.test.ts:41](../tests/architecture-boundary.test.ts#L41) |
| dependency inspection covers re-exports, dynamic imports and inline type imports | 否 | [tests/architecture-boundary.test.ts:56](../tests/architecture-boundary.test.ts#L56) |
| feature plugins do not import another feature implementation | 否 | [tests/architecture-boundary.test.ts:76](../tests/architecture-boundary.test.ts#L76) |
| feature implementations depend on the public plugin SDK, protocols, UI, and services only | 否 | [tests/architecture-boundary.test.ts:99](../tests/architecture-boundary.test.ts#L99) |
| cloud wire contracts do not depend on kernel implementations | 否 | [tests/architecture-boundary.test.ts:116](../tests/architecture-boundary.test.ts#L116) |
| public protocols and shared services stay independent of feature implementations | 否 | [tests/architecture-boundary.test.ts:121](../tests/architecture-boundary.test.ts#L121) |
| built-in message names use closed protocol registries and an explicit dynamic command boundary | 否 | [tests/architecture-boundary.test.ts:140](../tests/architecture-boundary.test.ts#L140) |
| retired plugin data stays plugin-owned and core cleanup stays schema-neutral | 否 | [tests/architecture-boundary.test.ts:153](../tests/architecture-boundary.test.ts#L153) |
| plugin category is declared rather than inferred from identifiers | 否 | [tests/architecture-boundary.test.ts:167](../tests/architecture-boundary.test.ts#L167) |
| feature code does not construct raw browser file-picker DOM | 否 | [tests/architecture-boundary.test.ts:175](../tests/architecture-boundary.test.ts#L175) |
| annotation autosave has one tracked debounce and no detached retry timer | 否 | [tests/architecture-boundary.test.ts:186](../tests/architecture-boundary.test.ts#L186) |
| headless core has no dependency on shell or feature plugins | 否 | [tests/architecture-boundary.test.ts:197](../tests/architecture-boundary.test.ts#L197) |
| headless plugin models do not load React views | 否 | [tests/architecture-boundary.test.ts:210](../tests/architecture-boundary.test.ts#L210) |
| source avoids unmanaged persistence and executable content escape hatches | 否 | [tests/architecture-boundary.test.ts:221](../tests/architecture-boundary.test.ts#L221) |
| feature plugins use governed network and worker services | 否 | [tests/architecture-boundary.test.ts:238](../tests/architecture-boundary.test.ts#L238) |
| every registered public action has at least one centrally managed shortcut | 否 | [tests/architecture-boundary.test.ts:252](../tests/architecture-boundary.test.ts#L252) |
| shipped application starts from a fresh persistence session | 否 | [tests/architecture-boundary.test.ts:268](../tests/architecture-boundary.test.ts#L268) |
| portable composition keeps the library and cloud UI without file-origin network access | 否 | [tests/architecture-boundary.test.ts:280](../tests/architecture-boundary.test.ts#L280) |
| hosted server rendering never constructs the browser kernel | 否 | [tests/architecture-boundary.test.ts:297](../tests/architecture-boundary.test.ts#L297) |
| application chrome does not ship unreadably small fixed pixel text | 否 | [tests/architecture-boundary.test.ts:313](../tests/architecture-boundary.test.ts#L313) |

### tests/assistant-group-controls.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| reported focus-center phrases dispatch the actual canvas center without changing selection or requesting a model | 否 | [tests/assistant-group-controls.test.ts:47](../tests/assistant-group-controls.test.ts#L47) |
| reported selected/all grouping phrases bind the correct scope locally and create one undoable group | 否 | [tests/assistant-group-controls.test.ts:65](../tests/assistant-group-controls.test.ts#L65) |
| reported ungroup phrases resolve actual numbered or sole groups and preserve every node | 否 | [tests/assistant-group-controls.test.ts:83](../tests/assistant-group-controls.test.ts#L83) |
| reported kick-out phrases change only real membership, undo once and dissolve a two-member group without deleting nodes | 否 | [tests/assistant-group-controls.test.ts:102](../tests/assistant-group-controls.test.ts#L102) |
| local membership review preserves concurrent body edits while rejecting changed object metadata | 否 | [tests/assistant-group-controls.test.ts:122](../tests/assistant-group-controls.test.ts#L122) |
| add-to variants resolve the real numbered group with a local undoable plan | 否 | [tests/assistant-group-controls.test.ts:138](../tests/assistant-group-controls.test.ts#L138) |

### tests/assistant-instruction-experience.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| the reported 60-card request creates exactly 67 nodes, a 60-member group and the directed edge in one undo | 否 | [tests/assistant-instruction-experience.test.ts:30](../tests/assistant-instruction-experience.test.ts#L30) |
| independent creation resumes after cancellation without duplicates and undoes by batch | 否 | [tests/assistant-instruction-experience.test.ts:54](../tests/assistant-instruction-experience.test.ts#L54) |
| catalog aliases use local routes, preserve old preferences and respect availability and explicit parameters | 否 | [tests/assistant-instruction-experience.test.ts:92](../tests/assistant-instruction-experience.test.ts#L92) |

### tests/assistant-link-rules.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| link-rule migration preserves ordinary connections and all assistant labels, colours and identities | 否 | [tests/assistant-link-rules.test.ts:8](../tests/assistant-link-rules.test.ts#L8) |
| AI binding migration keeps old payloads and pauses active work without inventing group task dependencies | 否 | [tests/assistant-link-rules.test.ts:22](../tests/assistant-link-rules.test.ts#L22) |
| legacy routed material links migrate together while mixed ordinary networks remain intact | 否 | [tests/assistant-link-rules.test.ts:34](../tests/assistant-link-rules.test.ts#L34) |

### tests/assistant-personal-preferences.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| v2 preferences migrate old settings and prevent legacy clients from deleting extended entries | 否 | [tests/assistant-personal-preferences.test.ts:9](../tests/assistant-personal-preferences.test.ts#L9) |
| personal account settings survive reload, reject stale re-insertion, and stay under the signed identity | 否 | [tests/assistant-personal-preferences.test.ts:33](../tests/assistant-personal-preferences.test.ts#L33) |
| accepted account phrases apply only in their scope, and an explicit gap overrides a preference | 否 | [tests/assistant-personal-preferences.test.ts:63](../tests/assistant-personal-preferences.test.ts#L63) |

### tests/assistant-reported-controls.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| reported phrases distinguish connections, zoom, settings, ambiguous insertion and destructive scope | 否 | [tests/assistant-reported-controls.test.ts:43](../tests/assistant-reported-controls.test.ts#L43) |
| repeating the real 69-action creation skips existing names while groups and directed edges refer only to new nodes | 否 | [tests/assistant-reported-controls.test.ts:55](../tests/assistant-reported-controls.test.ts#L55) |
| selected line color and endpoint reading use the connection owner and one undo restores the color | 否 | [tests/assistant-reported-controls.test.ts:85](../tests/assistant-reported-controls.test.ts#L85) |
| version 3 creates a 400-member group atomically while older plan limits and dependency checks remain intact | 否 | [tests/assistant-reported-controls.test.ts:102](../tests/assistant-reported-controls.test.ts#L102) |
| model fallback uses current provider metadata and registered actions, requires preview, opens immersive editor and rejects invented actions | 否 | [tests/assistant-reported-controls.test.ts:129](../tests/assistant-reported-controls.test.ts#L129) |
| a model plan stays pending until the document owner preview is actually applied, then resumes without replay | 否 | [tests/assistant-reported-controls.test.ts:173](../tests/assistant-reported-controls.test.ts#L173) |
| `reviewed model membership removal validates ${change} updates and retains one undo` | 是 | [tests/assistant-reported-controls.test.ts:201](../tests/assistant-reported-controls.test.ts#L201) |
| settings navigation, immersive writing and delete-all phrases route locally with explicit targets | 否 | [tests/assistant-reported-controls.test.ts:240](../tests/assistant-reported-controls.test.ts#L240) |
| named text annotations bind a unique body offset and reject stale or repeated text | 否 | [tests/assistant-reported-controls.test.ts:265](../tests/assistant-reported-controls.test.ts#L265) |
| interface model fallback sends only interface actions without canvas directory or selection | 否 | [tests/assistant-reported-controls.test.ts:291](../tests/assistant-reported-controls.test.ts#L291) |
| rewrite creation binds creation, title and source fields in every complete order | 否 | [tests/assistant-reported-controls.test.ts:314](../tests/assistant-reported-controls.test.ts#L314) |

### tests/assistant-theme-presets.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| the real preset names and conversational variants agree across native and workspace routing | 否 | [tests/assistant-theme-presets.test.ts:25](../tests/assistant-theme-presets.test.ts#L25) |
| assistant preset execution applies the complete palette and keeps personal colors outside document undo | 否 | [tests/assistant-theme-presets.test.ts:40](../tests/assistant-theme-presets.test.ts#L40) |
| the theme chooser offers all three real presets and applies the chosen full palette | 否 | [tests/assistant-theme-presets.test.ts:71](../tests/assistant-theme-presets.test.ts#L71) |

### tests/audit-boundaries.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| project imports preserve special keys and never modify object prototypes | 否 | [tests/audit-boundaries.test.ts:21](../tests/audit-boundaries.test.ts#L21) |
| observer failures do not split state, history, persistence or other notifications | 否 | [tests/audit-boundaries.test.ts:41](../tests/audit-boundaries.test.ts#L41) |
| failed persistence admission restores record, revisions and merged undo/redo history | 否 | [tests/audit-boundaries.test.ts:59](../tests/audit-boundaries.test.ts#L59) |
| only unchanged owner-produced capability plans authorize cross-plugin writes, once | 否 | [tests/audit-boundaries.test.ts:84](../tests/audit-boundaries.test.ts#L84) |
| ordinary plugins cannot claim a reserved kernel identity | 否 | [tests/audit-boundaries.test.ts:128](../tests/audit-boundaries.test.ts#L128) |
| stopping an index cancels owned work before waiting for an in-flight search | 否 | [tests/audit-boundaries.test.ts:133](../tests/audit-boundaries.test.ts#L133) |

### tests/background-provider-recovery.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| owned timers queue non-awaited work both while idle and during an asynchronous formal command | 否 | [tests/background-provider-recovery.test.ts:15](../tests/background-provider-recovery.test.ts#L15) |
| Gemini requests follow the selected model for base, model and method URLs in both transport modes | 否 | [tests/background-provider-recovery.test.ts:51](../tests/background-provider-recovery.test.ts#L51) |
| a Gemini model 404 is actionable and never automatically retried as a transient network error | 否 | [tests/background-provider-recovery.test.ts:69](../tests/background-provider-recovery.test.ts#L69) |

### tests/canvas-agent.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| a node-only search is partial and relations discovers its incoming labelled edge with real identity | 否 | [tests/canvas-agent.test.ts:26](../tests/canvas-agent.test.ts#L26) |
| nine useful tool rounds can reach a real plan while unchanged evidence stops an idle loop | 否 | [tests/canvas-agent.test.ts:60](../tests/canvas-agent.test.ts#L60) |
| discussion denies unsolicited write tool calls in native and JSON modes | 否 | [tests/canvas-agent.test.ts:79](../tests/canvas-agent.test.ts#L79) |
| apply selected preview items checks their own revisions and undoes the batch as one change | 否 | [tests/canvas-agent.test.ts:97](../tests/canvas-agent.test.ts#L97) |
| mixed summary cannot write into a read-only source and can append to the designated destination on correction | 否 | [tests/canvas-agent.test.ts:120](../tests/canvas-agent.test.ts#L120) |
| cross-card exact synchronization stages a checked replacement and skips private sources | 否 | [tests/canvas-agent.test.ts:147](../tests/canvas-agent.test.ts#L147) |
| path tracing uses true edges through routing points, honors direction and excludes private intermediates | 否 | [tests/canvas-agent.test.ts:168](../tests/canvas-agent.test.ts#L168) |
| split scope preserves the original card and only rewires its side of the approved connections | 否 | [tests/canvas-agent.test.ts:181](../tests/canvas-agent.test.ts#L181) |
| a model can delegate exact relative geometry and stale anchors reject the whole plan | 否 | [tests/canvas-agent.test.ts:197](../tests/canvas-agent.test.ts#L197) |
| identical tool results cite their existing call without replaying data or breaking the tool-message sequence | 否 | [tests/canvas-agent.test.ts:228](../tests/canvas-agent.test.ts#L228) |
| tool evidence sends only new rows and non-overlapping text after a validated lookup | 否 | [tests/canvas-agent.test.ts:247](../tests/canvas-agent.test.ts#L247) |
| semantic canvas tools discover, range-read and submit a general-chat task through one verified atomic transaction | 否 | [tests/canvas-agent.test.ts:274](../tests/canvas-agent.test.ts#L274) |
| canvas discovery paginates metadata, protects automatic exclusions, and rejects guessed and stale object identities | 否 | [tests/canvas-agent.test.ts:313](../tests/canvas-agent.test.ts#L313) |
| range reads enforce per-call and session budgets, and clarification retains the discovered task targets | 否 | [tests/canvas-agent.test.ts:336](../tests/canvas-agent.test.ts#L336) |
| discovery resolves group endpoints and rejects a connection revision changed after discovery | 否 | [tests/canvas-agent.test.ts:352](../tests/canvas-agent.test.ts#L352) |
| JSON-only tool transport keeps querying after recoverable errors without requiring an @ command | 否 | [tests/canvas-agent.test.ts:376](../tests/canvas-agent.test.ts#L376) |
| false capability denials get one factual correction; ordinary discussion remains a normal answer | 否 | [tests/canvas-agent.test.ts:390](../tests/canvas-agent.test.ts#L390) |
| verification reports an actual mismatch or unavailable read without claiming a durable rollback | 否 | [tests/canvas-agent.test.ts:407](../tests/canvas-agent.test.ts#L407) |

### tests/canvas-assistant-refinements.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| compound splitting shares quoted names and coordinate pairs, including conjunctions before location clauses | 否 | [tests/canvas-assistant-refinements.test.ts:37](../tests/canvas-assistant-refinements.test.ts#L37) |
| pair references survive real-title revalidation and execute the original owner without a model | 否 | [tests/canvas-assistant-refinements.test.ts:53](../tests/canvas-assistant-refinements.test.ts#L53) |
| semantic correction preserves explicit operands, numerical values and repeated action multiplicity | 否 | [tests/canvas-assistant-refinements.test.ts:73](../tests/canvas-assistant-refinements.test.ts#L73) |
| automatic diagram layout follows edges, honors unequal sizes and avoids existing geometry deterministically | 否 | [tests/canvas-assistant-refinements.test.ts:91](../tests/canvas-assistant-refinements.test.ts#L91) |
| 400 automatic creations avoid 2000 existing nodes with bounded geometry work | 否 | [tests/canvas-assistant-refinements.test.ts:118](../tests/canvas-assistant-refinements.test.ts#L118) |
| review v2 freezes geometry, shows before metadata and tracks commit undo redo without changing v1 or book data | 否 | [tests/canvas-assistant-refinements.test.ts:130](../tests/canvas-assistant-refinements.test.ts#L130) |

### tests/canvas-contrast.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| canvas strokes remain visible across light, dark, saturated and middle-tone backgrounds | 否 | [tests/canvas-contrast.test.ts:12](../tests/canvas-contrast.test.ts#L12) |
| light canvas presets use the shared medium-gray selection color | 否 | [tests/canvas-contrast.test.ts:30](../tests/canvas-contrast.test.ts#L30) |
| custom connection colors retain their hue when visible and gain contrast when necessary | 否 | [tests/canvas-contrast.test.ts:36](../tests/canvas-contrast.test.ts#L36) |
| text-box display colors reach text contrast without mutating the preferred source color | 否 | [tests/canvas-contrast.test.ts:46](../tests/canvas-contrast.test.ts#L46) |
| global color presets expose distinct bright, dark and eye-care combinations | 否 | [tests/canvas-contrast.test.ts:56](../tests/canvas-contrast.test.ts#L56) |

### tests/canvas-control.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| compound prose, rename, edge and deletion are one reviewed transaction and one undo | 否 | [tests/canvas-control.test.ts:38](../tests/canvas-control.test.ts#L38) |
| reported creation creates exactly six cards, groups the four blanks and connects role to person in one undo | 否 | [tests/canvas-control.test.ts:79](../tests/canvas-control.test.ts#L79) |
| numbered incoming dashed links and a shared junction are local and reject stale references atomically | 否 | [tests/canvas-control.test.ts:120](../tests/canvas-control.test.ts#L120) |
| counted grouping in a generated batch binds only its new blank cards and preserves a directed link | 否 | [tests/canvas-control.test.ts:171](../tests/canvas-control.test.ts#L171) |
| preview, group retargeting and repeated offers use the same checked canvas task | 否 | [tests/canvas-control.test.ts:206](../tests/canvas-control.test.ts#L206) |
| layout corrections keep exact targets and spacing and update the pending review | 否 | [tests/canvas-control.test.ts:260](../tests/canvas-control.test.ts#L260) |
| literal node text remains local and review protects an existing body | 否 | [tests/canvas-control.test.ts:289](../tests/canvas-control.test.ts#L289) |
| relative placement uses named nodes and exact geometry despite a different current selection | 否 | [tests/canvas-control.test.ts:306](../tests/canvas-control.test.ts#L306) |
| a plural relative move keeps the two cards together, leaves the anchor still and can adjust the gap | 否 | [tests/canvas-control.test.ts:336](../tests/canvas-control.test.ts#L336) |
| ordinary abbreviated canvas requests resolve numbered cards, title links and unnamed groups without a model | 否 | [tests/canvas-control.test.ts:367](../tests/canvas-control.test.ts#L367) |
| local canvas routing distinguishes relationship questions, literal titles, and directed operations | 否 | [tests/canvas-control.test.ts:404](../tests/canvas-control.test.ts#L404) |
| natural commands locate two distant nodes among 2000 and preserve connection identity through follow-ups and disambiguation | 否 | [tests/canvas-control.test.ts:421](../tests/canvas-control.test.ts#L421) |
| late line follow-ups cannot change a different review and explicit line references retain their targets | 否 | [tests/canvas-control.test.ts:476](../tests/canvas-control.test.ts#L476) |
| a relationship follow-up resolves the actual neighboring node and only changes the line after review | 否 | [tests/canvas-control.test.ts:522](../tests/canvas-control.test.ts#L522) |
| local recolor/move plans use the reviewed transaction path and task state follows apply undo redo and discard | 否 | [tests/canvas-control.test.ts:566](../tests/canvas-control.test.ts#L566) |
| context v2 sends only operation-specific fields while v1 remains available and bounded | 否 | [tests/canvas-control.test.ts:591](../tests/canvas-control.test.ts#L591) |
| v2 local edits change only the stated range, round-trip and undo; v1 refuses the new field and stale revisions fail atomically | 否 | [tests/canvas-control.test.ts:612](../tests/canvas-control.test.ts#L612) |
| direct generation defaults on, commits new objects once and never directly edits existing content | 否 | [tests/canvas-control.test.ts:641](../tests/canvas-control.test.ts#L641) |
| switching to preview revokes pending direct generation and invalid creations remain atomic and reviewable | 否 | [tests/canvas-control.test.ts:661](../tests/canvas-control.test.ts#L661) |
| offline opaque origins can configure and request an absolute AI endpoint | 否 | [tests/canvas-control.test.ts:677](../tests/canvas-control.test.ts#L677) |
| control does not prevent optional owners from stopping and can still create text objects | 否 | [tests/canvas-control.test.ts:715](../tests/canvas-control.test.ts#L715) |
| control directory stays scoped, accepts explicit references and supports read-only replies | 否 | [tests/canvas-control.test.ts:730](../tests/canvas-control.test.ts#L730) |
| expired control plans cannot create objects | 否 | [tests/canvas-control.test.ts:746](../tests/canvas-control.test.ts#L746) |
| failed persistence admission keeps a proposal retryable and concurrent accepts cannot duplicate it | 否 | [tests/canvas-control.test.ts:759](../tests/canvas-control.test.ts#L759) |
| control schema rejects executable commands, extra fields, invalid refs and incomplete data | 否 | [tests/canvas-control.test.ts:776](../tests/canvas-control.test.ts#L776) |
| a mixed plan stays inert until accepted and commits as one undoable native book change | 否 | [tests/canvas-control.test.ts:786](../tests/canvas-control.test.ts#L786) |
| node metadata and body edits compose with group and connection updates without dropping content | 否 | [tests/canvas-control.test.ts:818](../tests/canvas-control.test.ts#L818) |
| out-of-scope and stale plans fail before changing any object | 否 | [tests/canvas-control.test.ts:850](../tests/canvas-control.test.ts#L850) |
| owner planning failure rolls back the whole batch and deletes clean references with undo | 否 | [tests/canvas-control.test.ts:865](../tests/canvas-control.test.ts#L865) |

### tests/canvas-focus-all.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| whole-canvas focus fits compact contents and centres an oversized canvas without changing its zoom | 否 | [tests/canvas-focus-all.test.ts:5](../tests/canvas-focus-all.test.ts#L5) |

### tests/canvas-goal-verification.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| owner-bound audit permits missing relationship repair without duplicating creation; undo remains atomic | 否 | [tests/canvas-goal-verification.test.ts:42](../tests/canvas-goal-verification.test.ts#L42) |
| manual edits and cancellation invalidate pending repair instead of overwriting current objects | 否 | [tests/canvas-goal-verification.test.ts:57](../tests/canvas-goal-verification.test.ts#L57) |
| goal acceptance splits an oversized read batch, range-reads actual bodies and rejects unsupported evidence | 否 | [tests/canvas-goal-verification.test.ts:71](../tests/canvas-goal-verification.test.ts#L71) |
| long-document append audits the changed tail range without exporting the whole original body | 否 | [tests/canvas-goal-verification.test.ts:93](../tests/canvas-goal-verification.test.ts#L93) |
| a partial new long body cannot be declared fully accepted from its first excerpt | 否 | [tests/canvas-goal-verification.test.ts:109](../tests/canvas-goal-verification.test.ts#L109) |
| a wrong but owner-verified edit can be repaired from bounded pre-write evidence without inventing lost punctuation | 否 | [tests/canvas-goal-verification.test.ts:122](../tests/canvas-goal-verification.test.ts#L122) |
| one user goal triggers direct-result audit, missing-edge repair and reacceptance with no second user prompt | 否 | [tests/canvas-goal-verification.test.ts:145](../tests/canvas-goal-verification.test.ts#L145) |

### tests/canvas-pan-session.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| canvas pan sessions keep a stable identity from begin through release | 否 | [tests/canvas-pan-session.test.ts:5](../tests/canvas-pan-session.test.ts#L5) |
| a stale pan begin failure cannot clear a newer session | 否 | [tests/canvas-pan-session.test.ts:22](../tests/canvas-pan-session.test.ts#L22) |
| a pan session ignores pointer events from non-owners | 否 | [tests/canvas-pan-session.test.ts:33](../tests/canvas-pan-session.test.ts#L33) |

### tests/canvas-pixel-alignment.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| canvas render rectangles align every edge to physical pixels without mutating geometry | 否 | [tests/canvas-pixel-alignment.test.ts:5](../tests/canvas-pixel-alignment.test.ts#L5) |
| canvas pixel alignment falls back safely for invalid scale inputs | 否 | [tests/canvas-pixel-alignment.test.ts:25](../tests/canvas-pixel-alignment.test.ts#L25) |

### tests/canvas-screen-scale.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| canvas detail compensation stays legible without dominating a zoomed-out overview | 否 | [tests/canvas-screen-scale.test.ts:9](../tests/canvas-screen-scale.test.ts#L9) |
| screen-space overlays follow world anchors without inheriting canvas scale | 否 | [tests/canvas-screen-scale.test.ts:18](../tests/canvas-screen-scale.test.ts#L18) |

### tests/checkpoint-preparation.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| checkpoint worker preparation externalizes active and historical chunks without changing recovery | 否 | [tests/checkpoint-preparation.test.ts:61](../tests/checkpoint-preparation.test.ts#L61) |
| checkpoint validation rejects an injected partial worker result before it can replace the good snapshot | 否 | [tests/checkpoint-preparation.test.ts:73](../tests/checkpoint-preparation.test.ts#L73) |
| checkpoint performance monitor reports injected long tasks and worker use | 否 | [tests/checkpoint-preparation.test.ts:83](../tests/checkpoint-preparation.test.ts#L83) |
| checkpoint scrubbing reuses an isolated snapshot without cloning unchanged large records again | 否 | [tests/checkpoint-preparation.test.ts:110](../tests/checkpoint-preparation.test.ts#L110) |
| persistence snapshots preserve only explicitly declared immutable chunk values | 否 | [tests/checkpoint-preparation.test.ts:139](../tests/checkpoint-preparation.test.ts#L139) |

### tests/cloud-book-packing.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| cloud byte streams read existing gzip blocks and remain readable by an independent gzip decoder | 否 | [tests/cloud-book-packing.test.ts:10](../tests/cloud-book-packing.test.ts#L10) |
| packed cloud books reduce block and SQLite overhead while restoring old and new formats exactly | 否 | [tests/cloud-book-packing.test.ts:42](../tests/cloud-book-packing.test.ts#L42) |
| a one-record edit loads only its old small group, reuses large text, and matches a fresh full encoding | 否 | [tests/cloud-book-packing.test.ts:57](../tests/cloud-book-packing.test.ts#L57) |
| format-2 compaction reads only eligible small records and preserves large content hashes | 否 | [tests/cloud-book-packing.test.ts:79](../tests/cloud-book-packing.test.ts#L79) |
| packed byte ranges reject out-of-bounds, oversized, wrong-version and broken UTF-8 record slices | 否 | [tests/cloud-book-packing.test.ts:90](../tests/cloud-book-packing.test.ts#L90) |
| a collision-heavy bucket has a bounded packing budget and deterministic overflow records | 否 | [tests/cloud-book-packing.test.ts:105](../tests/cloud-book-packing.test.ts#L105) |

### tests/cloud-book.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| cloud book round trips Unicode, unknown records and appearance; incremental save only encodes changed values | 否 | [tests/cloud-book.test.ts:45](../tests/cloud-book.test.ts#L45) |
| bad hashes, incomplete uploads, stale revisions and taken-over leases cannot replace the current book | 否 | [tests/cloud-book.test.ts:69](../tests/cloud-book.test.ts#L69) |
| maintenance protects active readers and uploads, removes old generations, and fully purges deleted books | 否 | [tests/cloud-book.test.ts:84](../tests/cloud-book.test.ts#L84) |
| legacy migration verifies a restorable new book before collecting old snapshots and journal rows | 否 | [tests/cloud-book.test.ts:103](../tests/cloud-book.test.ts#L103) |
| shortcut account storage accepts only shortcut fields and uses revision preconditions | 否 | [tests/cloud-book.test.ts:118](../tests/cloud-book.test.ts#L118) |
| browser transport bootstraps a real book and incrementally saves after releasing its reader | 否 | [tests/cloud-book.test.ts:130](../tests/cloud-book.test.ts#L130) |
| a lost cloud acknowledgement is recovered without losing edits made during the retry | 否 | [tests/cloud-book.test.ts:145](../tests/cloud-book.test.ts#L145) |
| atomic head commit rolls back all reference changes if the final project update fails | 否 | [tests/cloud-book.test.ts:164](../tests/cloud-book.test.ts#L164) |
| an interrupted first upload expires and is reclaimed even before a book has a committed head | 否 | [tests/cloud-book.test.ts:177](../tests/cloud-book.test.ts#L177) |
| idle format-2 books compact atomically, protect readers, stay within the free request budget and reject downgrade | 否 | [tests/cloud-book.test.ts:187](../tests/cloud-book.test.ts#L187) |
| a failed automatic compaction retains the old head, references and contents, then retries safely | 否 | [tests/cloud-book.test.ts:229](../tests/cloud-book.test.ts#L229) |
| packed transport reads one affected group without a full source snapshot or per-edit reader references | 否 | [tests/cloud-book.test.ts:242](../tests/cloud-book.test.ts#L242) |

### tests/cloud-personal-settings.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| account shortcuts restore on a new device and never overwrite concurrent edits or another account | 否 | [tests/cloud-personal-settings.test.ts:7](../tests/cloud-personal-settings.test.ts#L7) |
| pending book queue collapses repeated edits to latest values while kernel history stays independent | 否 | [tests/cloud-personal-settings.test.ts:18](../tests/cloud-personal-settings.test.ts#L18) |

### tests/cloud-project-name.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| cloud Save As keeps existing names and chooses the first free numbered name within the length limit | 否 | [tests/cloud-project-name.test.ts:5](../tests/cloud-project-name.test.ts#L5) |

### tests/cloud-save-as-request.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| versioned cloud Save As request opens the owned form without saving, keeps legacy sync and cleans up on stop | 否 | [tests/cloud-save-as-request.test.ts:7](../tests/cloud-save-as-request.test.ts#L7) |

### tests/cloud-sync.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| cloud control cryptography signs sessions, encrypts grants and issues installation-scoped tokens | 否 | [tests/cloud-sync.test.ts:15](../tests/cloud-sync.test.ts#L15) |
| cloud data Worker release detection upgrades older installs without downgrading newer ones | 否 | [tests/cloud-sync.test.ts:37](../tests/cloud-sync.test.ts#L37) |
| control schema adds a version column to legacy installation tables | 否 | [tests/cloud-sync.test.ts:46](../tests/cloud-sync.test.ts#L46) |
| cloud commit externalization keeps large text chunks out of D1 operations and hydrates them on bootstrap | 否 | [tests/cloud-sync.test.ts:53](../tests/cloud-sync.test.ts#L53) |
| user data Worker exposes only health without a token and enforces the configured browser origin | 否 | [tests/cloud-sync.test.ts:86](../tests/cloud-sync.test.ts#L86) |
| user data Worker stores chunks and multipart checkpoints in D1 without an R2 binding | 否 | [tests/cloud-sync.test.ts:122](../tests/cloud-sync.test.ts#L122) |

### tests/connection-junctions.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| junction insertion rejects unrelated directions and keeps labelled branches on the non-shared side | 否 | [tests/connection-junctions.test.ts:46](../tests/connection-junctions.test.ts#L46) |
| a shared junction moves once, participates in snapping and deletes through one undoable bypass | 否 | [tests/connection-junctions.test.ts:63](../tests/connection-junctions.test.ts#L63) |
| deleting one routed segment preserves its junction and every other branch | 否 | [tests/connection-junctions.test.ts:105](../tests/connection-junctions.test.ts#L105) |
| junction graphs survive clipboard remapping, file reload and plugin hot-stop history | 否 | [tests/connection-junctions.test.ts:128](../tests/connection-junctions.test.ts#L128) |
| legacy data version six gains an empty junction namespace without changing existing connections | 否 | [tests/connection-junctions.test.ts:156](../tests/connection-junctions.test.ts#L156) |
| subdividing an outgoing branch keeps its text adjacent to its real node | 否 | [tests/connection-junctions.test.ts:163](../tests/connection-junctions.test.ts#L163) |
| legacy logical endpoints remain compatible and existing link commands operate on routed branches | 否 | [tests/connection-junctions.test.ts:175](../tests/connection-junctions.test.ts#L175) |
| title styling survives subdivision of junction-to-junction trunks | 否 | [tests/connection-junctions.test.ts:198](../tests/connection-junctions.test.ts#L198) |
| context gestures remain distinct queued transactions and stale multi-line requests change nothing | 否 | [tests/connection-junctions.test.ts:209](../tests/connection-junctions.test.ts#L209) |
| contradictory junction roles keep node-facing ports and collinear handles without routing backwards | 否 | [tests/connection-junctions.test.ts:230](../tests/connection-junctions.test.ts#L230) |
| junctions accept incoming, outgoing and point-to-point edges, with undo and cycle validation | 否 | [tests/connection-junctions.test.ts:257](../tests/connection-junctions.test.ts#L257) |

### tests/connection-loop-route.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| loop captions share the horizontal lane center across unequal heights, reversed lanes and moving endpoints | 否 | [tests/connection-loop-route.test.ts:8](../tests/connection-loop-route.test.ts#L8) |
| signed lane heights preserve upper placement and automatic outer routes do not follow an upper inner lane | 否 | [tests/connection-loop-route.test.ts:20](../tests/connection-loop-route.test.ts#L20) |
| nested automatic routes use separate bottom lanes and an outer lane follows an inner manual height | 否 | [tests/connection-loop-route.test.ts:30](../tests/connection-loop-route.test.ts#L30) |
| loop returns have a flat base, straight sides and smooth local corners across layouts | 否 | [tests/connection-loop-route.test.ts:38](../tests/connection-loop-route.test.ts#L38) |

### tests/connection-overlap-overview.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| overview follows related junction networks but stops at unrelated ordinary endpoints | 否 | [tests/connection-overlap-overview.test.ts:8](../tests/connection-overlap-overview.test.ts#L8) |
| overlap clicks cycle stable IDs, ignore paint order and reset when position or geometry changes | 否 | [tests/connection-overlap-overview.test.ts:22](../tests/connection-overlap-overview.test.ts#L22) |
| move and connect hit circles have a real screen-space gap at every supported zoom | 否 | [tests/connection-overlap-overview.test.ts:31](../tests/connection-overlap-overview.test.ts#L31) |

### tests/connection-port-semantics.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| group source and target hit rectangles have the same screen size at 40%, normal and enlarged zoom | 否 | [tests/connection-port-semantics.test.ts:11](../tests/connection-port-semantics.test.ts#L11) |
| title alignment band retains the original operation side across tiny centre reversals for cards and boxes | 否 | [tests/connection-port-semantics.test.ts:22](../tests/connection-port-semantics.test.ts#L22) |
| `${title ? 'title' : 'body'} shared ${commonTo ? 'input' : 'output'} junction segments face their own counterpart; input arrows follow physical ports` | 是 | [tests/connection-port-semantics.test.ts:40](../tests/connection-port-semantics.test.ts#L40) |
| a direct solid edge switches its arrow to the actual input when stored endpoints reverse horizontally | 否 | [tests/connection-port-semantics.test.ts:75](../tests/connection-port-semantics.test.ts#L75) |
| a horizontally overlapping junction faces the actual input/output anchor rather than an object centre | 否 | [tests/connection-port-semantics.test.ts:86](../tests/connection-port-semantics.test.ts#L86) |
| assistant flow keeps its ports and arrow direction across crossed layouts and routed junctions | 否 | [tests/connection-port-semantics.test.ts:100](../tests/connection-port-semantics.test.ts#L100) |
| assistant routing policy follows directed paths and leaves unrelated junction branches on native rules | 否 | [tests/connection-port-semantics.test.ts:114](../tests/connection-port-semantics.test.ts#L114) |

### tests/connection-presentation.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| junction branches meet left and right ports with a horizontal shaft and arrow at every zoom | 否 | [tests/connection-presentation.test.ts:19](../tests/connection-presentation.test.ts#L19) |
| arrow dimensions depend only on camera zoom, never on the length of a planned terminal lead | 否 | [tests/connection-presentation.test.ts:34](../tests/connection-presentation.test.ts#L34) |
| a text box recognizes either title port and leaving the port restores the original solid gesture | 否 | [tests/connection-presentation.test.ts:46](../tests/connection-presentation.test.ts#L46) |
| title-to-title content endpoints use same sides across presentations and switch when their order reverses | 否 | [tests/connection-presentation.test.ts:60](../tests/connection-presentation.test.ts#L60) |
| semantic title pairs keep both anchors on the same side for every card/box presentation and vertical ordering | 否 | [tests/connection-presentation.test.ts:70](../tests/connection-presentation.test.ts#L70) |
| same-size presentation conversions preserve line attributes, project the correct anchors and survive undo and file reload | 否 | [tests/connection-presentation.test.ts:88](../tests/connection-presentation.test.ts#L88) |

### tests/connection-reconnect.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| reconnecting an arrow retains identity and label, validates revisions and undoes after hot-stop | 否 | [tests/connection-reconnect.test.ts:23](../tests/connection-reconnect.test.ts#L23) |
| reconnecting a title edge to body ports removes its title departure preference atomically | 否 | [tests/connection-reconnect.test.ts:38](../tests/connection-reconnect.test.ts#L38) |
| reconnect rejects duplicates and invalid endpoint types without changing the graph | 否 | [tests/connection-reconnect.test.ts:57](../tests/connection-reconnect.test.ts#L57) |
| used colors exclude theme settings and legacy label backgrounds; background selection edits the line | 否 | [tests/connection-reconnect.test.ts:67](../tests/connection-reconnect.test.ts#L67) |

### tests/connection-title-endpoints.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| title connections retain their semantic endpoints and project onto either title edge | 否 | [tests/connection-title-endpoints.test.ts:40](../tests/connection-title-endpoints.test.ts#L40) |
| dragging from a title port keeps title routing while targeting another node | 否 | [tests/connection-title-endpoints.test.ts:65](../tests/connection-title-endpoints.test.ts#L65) |
| title connection curves extend from facing sides using the same smooth handles as node links | 否 | [tests/connection-title-endpoints.test.ts:79](../tests/connection-title-endpoints.test.ts#L79) |
| ordinary connection curves use enlarged horizontal handles at both endpoints | 否 | [tests/connection-title-endpoints.test.ts:99](../tests/connection-title-endpoints.test.ts#L99) |
| connection lasso regions follow the curve instead of filling its empty bounding box | 否 | [tests/connection-title-endpoints.test.ts:110](../tests/connection-title-endpoints.test.ts#L110) |
| ordinary connection handles follow endpoint sides even when endpoint x positions overlap | 否 | [tests/connection-title-endpoints.test.ts:128](../tests/connection-title-endpoints.test.ts#L128) |
| a dashed shaft is a single open stroke and its solid arrow is separate and zoom compensated | 否 | [tests/connection-title-endpoints.test.ts:146](../tests/connection-title-endpoints.test.ts#L146) |
| selected connections paint after ordinary connections without changing either stable order | 否 | [tests/connection-title-endpoints.test.ts:165](../tests/connection-title-endpoints.test.ts#L165) |
| connection data migration adds a revision without dropping legacy fields | 否 | [tests/connection-title-endpoints.test.ts:174](../tests/connection-title-endpoints.test.ts#L174) |

### tests/connection-title-origin.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| title reference validation accepts old origins and requires a finite coordinate pair for new ones | 否 | [tests/connection-title-origin.test.ts:13](../tests/connection-title-origin.test.ts#L13) |
| chosen title side persists on creation, then uses current relative position beyond the alignment band | 否 | [tests/connection-title-origin.test.ts:22](../tests/connection-title-origin.test.ts#L22) |
| title origin survives create, reconnect undo, file migration and clipboard copy | 否 | [tests/connection-title-origin.test.ts:44](../tests/connection-title-origin.test.ts#L44) |
| a text-box title connection stores its operation side in the existing origin field | 否 | [tests/connection-title-origin.test.ts:73](../tests/connection-title-origin.test.ts#L73) |
| reconnecting at unchanged coordinates refreshes title curve hit geometry when its origin reference changes | 否 | [tests/connection-title-origin.test.ts:86](../tests/connection-title-origin.test.ts#L86) |

### tests/css-architecture.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| global styles keep an explicit cascade order | 否 | [tests/css-architecture.test.ts:39](../tests/css-architecture.test.ts#L39) |
| each stylesheet owner has no duplicate selector blocks | 否 | [tests/css-architecture.test.ts:44](../tests/css-architecture.test.ts#L44) |
| shell, editor, feature and AI toolbar selectors stay with their owning stylesheets | 否 | [tests/css-architecture.test.ts:58](../tests/css-architecture.test.ts#L58) |

### tests/editor-formatting.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| paragraph targeting handles blank lines, trailing blank paragraphs and exact newline boundaries | 否 | [tests/editor-formatting.test.ts:15](../tests/editor-formatting.test.ts#L15) |
| caret reports current paragraph and inline styles without leaking from the preceding paragraph | 否 | [tests/editor-formatting.test.ts:24](../tests/editor-formatting.test.ts#L24) |
| mixed format detection resolves overlapping marks in durable order and ignores overridden values | 否 | [tests/editor-formatting.test.ts:32](../tests/editor-formatting.test.ts#L32) |
| a styled terminal blank paragraph accepts input and keeps its independent style | 否 | [tests/editor-formatting.test.ts:41](../tests/editor-formatting.test.ts#L41) |
| mixed formatting remains bounded with ten thousand marks in one long paragraph | 否 | [tests/editor-formatting.test.ts:51](../tests/editor-formatting.test.ts#L51) |

### tests/editor-text-edit.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| editor default writing ink follows the paper contrast token without overriding chosen colors | 否 | [tests/editor-text-edit.test.ts:23](../tests/editor-text-edit.test.ts#L23) |
| editor text delta keeps the unchanged prefix and suffix outside one replacement | 否 | [tests/editor-text-edit.test.ts:29](../tests/editor-text-edit.test.ts#L29) |
| editor writing classification distinguishes typing, replacement, deletion, paste, and drop | 否 | [tests/editor-text-edit.test.ts:46](../tests/editor-text-edit.test.ts#L46) |
| editor character counting treats emoji sequences as user-visible graphemes | 否 | [tests/editor-text-edit.test.ts:54](../tests/editor-text-edit.test.ts#L54) |
| same-editor text drag moves the selected range before or after its source | 否 | [tests/editor-text-edit.test.ts:62](../tests/editor-text-edit.test.ts#L62) |
| same-editor text drag is a no-op when dropped inside its original selection | 否 | [tests/editor-text-edit.test.ts:77](../tests/editor-text-edit.test.ts#L77) |
| editor input rebases onto authoritative undo and redo text | 否 | [tests/editor-text-edit.test.ts:82](../tests/editor-text-edit.test.ts#L82) |
| editor annotation clipboard owns the right boundary of copied characters | 否 | [tests/editor-text-edit.test.ts:97](../tests/editor-text-edit.test.ts#L97) |

### tests/evidence-boundaries.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI evidence boundaries preserve complete Markdown and conversation structures | 否 | [tests/evidence-boundaries.test.ts:14](../tests/evidence-boundaries.test.ts#L14) |
| AI token fitting is conservative for Chinese and never splits a surrogate pair | 否 | [tests/evidence-boundaries.test.ts:41](../tests/evidence-boundaries.test.ts#L41) |
| AI evidence ranges trim surrounding whitespace but preserve absolute offsets | 否 | [tests/evidence-boundaries.test.ts:50](../tests/evidence-boundaries.test.ts#L50) |

### tests/file-write-coordinator.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| same native file target has one strict write lane while different targets stay independent | 否 | [tests/file-write-coordinator.test.ts:7](../tests/file-write-coordinator.test.ts#L7) |
| an aborted waiter releases its slot without overtaking the active write | 否 | [tests/file-write-coordinator.test.ts:42](../tests/file-write-coordinator.test.ts#L42) |

### tests/group-batch-drop.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| batch Ctrl-drop adds every dragged node and text box in one transaction and retains legacy single requests | 否 | [tests/group-batch-drop.test.ts:28](../tests/group-batch-drop.test.ts#L28) |
| batch removal spans source groups and atomically restores dissolved groups, connections and positions on undo | 否 | [tests/group-batch-drop.test.ts:50](../tests/group-batch-drop.test.ts#L50) |
| invalid batches and stale targets cannot partly move nodes or change membership | 否 | [tests/group-batch-drop.test.ts:69](../tests/group-batch-drop.test.ts#L69) |

### tests/group-connections.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| group endpoints stay at the derived side midpoint, preserve line kinds and follow resize and preview geometry | 否 | [tests/group-connections.test.ts:30](../tests/group-connections.test.ts#L30) |
| routed group links survive file reload and version-seven compatibility but stay out of group clipboard copies | 否 | [tests/group-connections.test.ts:56](../tests/group-connections.test.ts#L56) |
| ungrouping, member dissolution and deletion remove attached group links atomically with undo | 否 | [tests/group-connections.test.ts:89](../tests/group-connections.test.ts#L89) |
| membership previews project remaining group bounds without writing or following the expelled node | 否 | [tests/group-connections.test.ts:107](../tests/group-connections.test.ts#L107) |
| group selections use ordinary and title shortcuts in order, with stale endpoint rejection | 否 | [tests/group-connections.test.ts:121](../tests/group-connections.test.ts#L121) |
| `group ${duplicate ? 'Alt duplication' : 'copy/paste'} excludes routed edges and points while copying ordinary internal edges` | 是 | [tests/group-connections.test.ts:137](../tests/group-connections.test.ts#L137) |

### tests/junction-appearance.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| global junction color has independent revision checks, undo, file round-trip and reset | 否 | [tests/junction-appearance.test.ts:16](../tests/junction-appearance.test.ts#L16) |
| each matching preset updates line and junction appearance in one document transaction with readable colors | 否 | [tests/junction-appearance.test.ts:35](../tests/junction-appearance.test.ts#L35) |

### tests/junction-fixed-behavior.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `one ${box ? 'box' : 'card'} pair keeps title and body edges independently, including toggle commands` | 是 | [tests/junction-fixed-behavior.test.ts:22](../tests/junction-fixed-behavior.test.ts#L22) |
| `${kind} requests automatically inherit ${title ? 'dashed' : 'solid'} junction style in both directions and reconnection` | 是 | [tests/junction-fixed-behavior.test.ts:35](../tests/junction-fixed-behavior.test.ts#L35) |
| `content ${duplicate ? 'duplication' : 'copy/paste'} never pulls its routed vertices or segments into the copy` | 是 | [tests/junction-fixed-behavior.test.ts:48](../tests/junction-fixed-behavior.test.ts#L48) |
| moving group members and a box never moves attached routing vertices or revisions | 否 | [tests/junction-fixed-behavior.test.ts:58](../tests/junction-fixed-behavior.test.ts#L58) |
| reconnecting the last group edge on a junction retains its existing dashed component style | 否 | [tests/junction-fixed-behavior.test.ts:67](../tests/junction-fixed-behavior.test.ts#L67) |

### tests/junction-horizontal-routing.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| single junction branches follow actual anchors while arriving horizontally at every height, distance and zoom | 否 | [tests/junction-horizontal-routing.test.ts:16](../tests/junction-horizontal-routing.test.ts#L16) |
| incoming and point-to-point links face their counterpart after reversing their layout | 否 | [tests/junction-horizontal-routing.test.ts:31](../tests/junction-horizontal-routing.test.ts#L31) |
| legacy junction side fields and labels round-trip unchanged while using the new projection | 否 | [tests/junction-horizontal-routing.test.ts:54](../tests/junction-horizontal-routing.test.ts#L54) |

### tests/junction-line-types.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| mixed styles cannot be merged or connected through a chain of junctions | 否 | [tests/junction-line-types.test.ts:12](../tests/junction-line-types.test.ts#L12) |
| creating and reconnecting mismatched branches fail atomically, while matching branches still work | 否 | [tests/junction-line-types.test.ts:33](../tests/junction-line-types.test.ts#L33) |
| a new title route coexists with a solid routed component and differently styled components cannot be joined | 否 | [tests/junction-line-types.test.ts:47](../tests/junction-line-types.test.ts#L47) |

### tests/junction-movement.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| junction batches validate every revision before one atomic move, and arrow keys move the selected batch | 否 | [tests/junction-movement.test.ts:20](../tests/junction-movement.test.ts#L20) |
| junction components stay fixed while one or all endpoints move and undo after the owner stops | 否 | [tests/junction-movement.test.ts:30](../tests/junction-movement.test.ts#L30) |

### tests/junction-network-routing.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| a many-to-many junction network keeps continuous tangent/curvature on every planned path | 否 | [tests/junction-network-routing.test.ts:19](../tests/junction-network-routing.test.ts#L19) |
| reversing historical graph roles cannot change physical routes or the shared transition | 否 | [tests/junction-network-routing.test.ts:28](../tests/junction-network-routing.test.ts#L28) |
| wide, narrow, same-side and overlapping layouts never introduce a cusp | 否 | [tests/junction-network-routing.test.ts:40](../tests/junction-network-routing.test.ts#L40) |
| free, hovered, duplicate and reconnect previews all use owner-planned routes | 否 | [tests/junction-network-routing.test.ts:47](../tests/junction-network-routing.test.ts#L47) |
| pointer-only updates reuse the document plan and unchanged target projection; geometry changes invalidate both | 否 | [tests/junction-network-routing.test.ts:60](../tests/junction-network-routing.test.ts#L60) |
| coincident horizontal spans, almost touching ports and mirrored detours remain smooth without self-intersection | 否 | [tests/junction-network-routing.test.ts:70](../tests/junction-network-routing.test.ts#L70) |

### tests/junction-smooth-fanout.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| same-side fans share a physical transition without forcing a path through the junction | 否 | [tests/junction-smooth-fanout.test.ts:28](../tests/junction-smooth-fanout.test.ts#L28) |
| coincident routing endpoints have no loop, spurious arrow or non-finite hit bounds | 否 | [tests/junction-smooth-fanout.test.ts:53](../tests/junction-smooth-fanout.test.ts#L53) |
| the low junction layout does not add a downward lobe to an upward outgoing branch | 否 | [tests/junction-smooth-fanout.test.ts:60](../tests/junction-smooth-fanout.test.ts#L60) |
| gentle changes begin across the first quarter of the span instead of after a long straight lead | 否 | [tests/junction-smooth-fanout.test.ts:72](../tests/junction-smooth-fanout.test.ts#L72) |
| left/right point drags form incoming/outgoing requests for cards, boxes, groups and points while preserving style | 否 | [tests/junction-smooth-fanout.test.ts:81](../tests/junction-smooth-fanout.test.ts#L81) |
| the pointer half overrides target anchor and centre ordering without changing ordinary endpoint gestures | 否 | [tests/junction-smooth-fanout.test.ts:96](../tests/junction-smooth-fanout.test.ts#L96) |

### tests/junction-workflow-routing.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| split, delete a trunk or branch and reconnect have no stale direction through undo, movement and save/reopen | 否 | [tests/junction-workflow-routing.test.ts:36](../tests/junction-workflow-routing.test.ts#L36) |

### tests/kernel-contract.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| durable commands pass through one transaction and global history | 否 | [tests/kernel-contract.test.ts:246](../tests/kernel-contract.test.ts#L246) |
| workspace UI state is not accepted into document history | 否 | [tests/kernel-contract.test.ts:272](../tests/kernel-contract.test.ts#L272) |
| ephemeral signals are coalesced and never enter history | 否 | [tests/kernel-contract.test.ts:292](../tests/kernel-contract.test.ts#L292) |
| nested queued commands fail fast while explicit compound commands preserve lineage | 否 | [tests/kernel-contract.test.ts:307](../tests/kernel-contract.test.ts#L307) |
| async handlers retain causality after await and deferred commands run after the active turn | 否 | [tests/kernel-contract.test.ts:355](../tests/kernel-contract.test.ts#L355) |
| slow event listeners are isolated by plugin and never hold the formal command queue | 否 | [tests/kernel-contract.test.ts:400](../tests/kernel-contract.test.ts#L400) |
| event delivery remains ordered inside each plugin after isolation | 否 | [tests/kernel-contract.test.ts:438](../tests/kernel-contract.test.ts#L438) |
| broadcast lineage preserves correlation and terminates recursive plugin loops | 否 | [tests/kernel-contract.test.ts:465](../tests/kernel-contract.test.ts#L465) |
| text plugin hot-stop releases commands, UI and capabilities but preserves data | 否 | [tests/kernel-contract.test.ts:515](../tests/kernel-contract.test.ts#L515) |
| plugin hot-stop closes capability admission and drains in-flight provider calls before teardown | 否 | [tests/kernel-contract.test.ts:541](../tests/kernel-contract.test.ts#L541) |
| a fresh empty canvas starts with two ordinary editable onboarding nodes and no undo noise | 否 | [tests/kernel-contract.test.ts:581](../tests/kernel-contract.test.ts#L581) |
| text assistance bootstraps one correction-rule resource and preserves it across hot-stop | 否 | [tests/kernel-contract.test.ts:644](../tests/kernel-contract.test.ts#L644) |
| rule selection cancels through its owned surface without changing rules or history and cleans up on stop | 否 | [tests/kernel-contract.test.ts:733](../tests/kernel-contract.test.ts#L733) |
| six nodes and connections serialize without embedding the bundled correction dictionary | 否 | [tests/kernel-contract.test.ts:759](../tests/kernel-contract.test.ts#L759) |
| an existing bundled correction dictionary is compacted to a versioned overlay | 否 | [tests/kernel-contract.test.ts:793](../tests/kernel-contract.test.ts#L793) |
| text assistance upgrades an existing rule node without copying bundled rules into the book | 否 | [tests/kernel-contract.test.ts:840](../tests/kernel-contract.test.ts#L840) |
| text assistance permanently deletes retired lexicon nodes through entity deletion plans | 否 | [tests/kernel-contract.test.ts:904](../tests/kernel-contract.test.ts#L904) |
| text node titles are auto-numbered on creation and duplicate manual renames are rejected | 否 | [tests/kernel-contract.test.ts:939](../tests/kernel-contract.test.ts#L939) |
| renaming a text node updates its exact linked title references in the same undoable transaction | 否 | [tests/kernel-contract.test.ts:974](../tests/kernel-contract.test.ts#L974) |
| batch content creation reuses one derived title index instead of rescanning every node | 否 | [tests/kernel-contract.test.ts:1016](../tests/kernel-contract.test.ts#L1016) |
| command availability broadcasts every plugin registration and hot-stop transition | 否 | [tests/kernel-contract.test.ts:1038](../tests/kernel-contract.test.ts#L1038) |
| content catalog merges coalesced node changes without a full reset | 否 | [tests/kernel-contract.test.ts:1055](../tests/kernel-contract.test.ts#L1055) |
| content catalog composes every active provider instead of selecting the first one | 否 | [tests/kernel-contract.test.ts:1091](../tests/kernel-contract.test.ts#L1091) |
| new text nodes without explicit coordinates are centred in the current canvas viewport | 否 | [tests/kernel-contract.test.ts:1113](../tests/kernel-contract.test.ts#L1113) |
| spatial index returns the same exact viewport set as a linear bounds scan | 否 | [tests/kernel-contract.test.ts:1148](../tests/kernel-contract.test.ts#L1148) |
| UI runtime rejects shortcut collisions before activation can become ambiguous | 否 | [tests/kernel-contract.test.ts:1174](../tests/kernel-contract.test.ts#L1174) |
| hold shortcuts expose central key state, follow overrides, and never become press commands | 否 | [tests/kernel-contract.test.ts:1194](../tests/kernel-contract.test.ts#L1194) |
| exclusive UI surfaces use a deterministic stack and release claims on hot-stop | 否 | [tests/kernel-contract.test.ts:1262](../tests/kernel-contract.test.ts#L1262) |
| nonexclusive floating surfaces remain visible while tracking one most-recent close target | 否 | [tests/kernel-contract.test.ts:1311](../tests/kernel-contract.test.ts#L1311) |
| command palette groups public actions by function with deterministic separators and ordering | 否 | [tests/kernel-contract.test.ts:1327](../tests/kernel-contract.test.ts#L1327) |
| shortcut overrides support explicit unbound state, reject conflicts and restore defaults | 否 | [tests/kernel-contract.test.ts:1362](../tests/kernel-contract.test.ts#L1362) |
| toolbar shortcut presentation follows effective overrides and explicit clearing | 否 | [tests/kernel-contract.test.ts:1414](../tests/kernel-contract.test.ts#L1414) |
| overflow wheel scrolling is bounded, horizontal and leaves zoom gestures alone | 否 | [tests/kernel-contract.test.ts:1442](../tests/kernel-contract.test.ts#L1442) |
| shortcut center persists personal choices outside history and hot-stop releases overrides | 否 | [tests/kernel-contract.test.ts:1457](../tests/kernel-contract.test.ts#L1457) |
| shortcut overrides survive a fresh workspace through the personal preference broadcast | 否 | [tests/kernel-contract.test.ts:1512](../tests/kernel-contract.test.ts#L1512) |
| registered actions execute through the system broadcast and diagnostics do not expose content | 否 | [tests/kernel-contract.test.ts:1576](../tests/kernel-contract.test.ts#L1576) |
| view command failures broadcast one safe user-visible action notice | 否 | [tests/kernel-contract.test.ts:1618](../tests/kernel-contract.test.ts#L1618) |
| portable file URL text assets require explicit association without attempting fetch | 否 | [tests/kernel-contract.test.ts:1649](../tests/kernel-contract.test.ts#L1649) |
| text-assist imports a bounded TXT through its typed command after UI selection | 否 | [tests/kernel-contract.test.ts:1680](../tests/kernel-contract.test.ts#L1680) |
| automatic-save cadence is a validated personal setting outside document history | 否 | [tests/kernel-contract.test.ts:1708](../tests/kernel-contract.test.ts#L1708) |
| real-time target saving is debounced and off keeps later document commits local | 否 | [tests/kernel-contract.test.ts:1739](../tests/kernel-contract.test.ts#L1739) |
| large personal text assets bypass preference limits without entering the canvas document | 否 | [tests/kernel-contract.test.ts:1772](../tests/kernel-contract.test.ts#L1772) |
| automatic full checkpoints are due only when the configured time interval elapses | 否 | [tests/kernel-contract.test.ts:1798](../tests/kernel-contract.test.ts#L1798) |
| palette theme activation is workspace-only and hot-stop restores the core theme | 否 | [tests/kernel-contract.test.ts:1806](../tests/kernel-contract.test.ts#L1806) |
| navigation ink is derived from the configured toolbar background | 否 | [tests/kernel-contract.test.ts:1858](../tests/kernel-contract.test.ts#L1858) |
| opening a text editor makes every governed right panel yield through core UI arbitration | 否 | [tests/kernel-contract.test.ts:1864](../tests/kernel-contract.test.ts#L1864) |
| palette composes owner appearance plans into one undoable document transaction | 否 | [tests/kernel-contract.test.ts:1964](../tests/kernel-contract.test.ts#L1964) |
| selection palette changes only the selected object and keeps the change undoable | 否 | [tests/kernel-contract.test.ts:2027](../tests/kernel-contract.test.ts#L2027) |
| selection palette recolors mixed module kinds in one undoable transaction and records every used color | 否 | [tests/kernel-contract.test.ts:2087](../tests/kernel-contract.test.ts#L2087) |
| selection palette changes line and label text while label backgrounds stay fixed | 否 | [tests/kernel-contract.test.ts:2186](../tests/kernel-contract.test.ts#L2186) |
| selection palette stores group and annotation overrides without changing global defaults | 否 | [tests/kernel-contract.test.ts:2265](../tests/kernel-contract.test.ts#L2265) |
| global color reset restores document and personal defaults while keeping the document reset undoable | 否 | [tests/kernel-contract.test.ts:2351](../tests/kernel-contract.test.ts#L2351) |
| object-level appearance migrations keep legacy records inheriting global colors | 否 | [tests/kernel-contract.test.ts:2521](../tests/kernel-contract.test.ts#L2521) |
| global palette persists one contrast-safe connection curve color through the connection owner | 否 | [tests/kernel-contract.test.ts:2573](../tests/kernel-contract.test.ts#L2573) |
| global color picker is an ephemeral governed modal and lists canvas colors | 否 | [tests/kernel-contract.test.ts:2636](../tests/kernel-contract.test.ts#L2636) |
| project container round-trips fragmented records and rejects checksum corruption | 否 | [tests/kernel-contract.test.ts:2721](../tests/kernel-contract.test.ts#L2721) |
| project parser rejects decompression expansion and oversized logical fragments before allocation grows | 否 | [tests/kernel-contract.test.ts:2777](../tests/kernel-contract.test.ts#L2777) |
| project file detection requires the e8 extension regardless of MIME | 否 | [tests/kernel-contract.test.ts:2818](../tests/kernel-contract.test.ts#L2818) |
| native filename suggestions share one cross-platform safety policy | 否 | [tests/kernel-contract.test.ts:2827](../tests/kernel-contract.test.ts#L2827) |
| opening another project arbitrates picker and dropped-file intents before replacing unsaved work | 否 | [tests/kernel-contract.test.ts:2835](../tests/kernel-contract.test.ts#L2835) |
| book-library file switching skips the canvas prompt and keeps a recovery point | 否 | [tests/kernel-contract.test.ts:2932](../tests/kernel-contract.test.ts#L2932) |
| opening a native book binds it as the automatic-save destination immediately | 否 | [tests/kernel-contract.test.ts:2965](../tests/kernel-contract.test.ts#L2965) |
| cloud books use cloud save by default, suppress local-location prompts, and keep Save As as a local copy | 否 | [tests/kernel-contract.test.ts:3025](../tests/kernel-contract.test.ts#L3025) |
| a read-only cloud save opens cloud sync before reporting the takeover requirement | 否 | [tests/kernel-contract.test.ts:3127](../tests/kernel-contract.test.ts#L3127) |
| a new book gets a cloud target on the unified autosave request while a local book keeps local-save rules | 否 | [tests/kernel-contract.test.ts:3179](../tests/kernel-contract.test.ts#L3179) |
| project-related directory picker starts from the bound native book without exposing its handle | 否 | [tests/kernel-contract.test.ts:3330](../tests/kernel-contract.test.ts#L3330) |
| opening a project uses the core replacement boundary and preserves opaque namespaces | 否 | [tests/kernel-contract.test.ts:3377](../tests/kernel-contract.test.ts#L3377) |
| new book replacement clears document content and history behind a recovery point | 否 | [tests/kernel-contract.test.ts:3413](../tests/kernel-contract.test.ts#L3413) |
| project opening applies ordered plugin data migrations on a staged copy and retires legacy history | 否 | [tests/kernel-contract.test.ts:3433](../tests/kernel-contract.test.ts#L3433) |
| failed plugin data migration preserves both the open document and the source payload | 否 | [tests/kernel-contract.test.ts:3507](../tests/kernel-contract.test.ts#L3507) |
| recovery journal replay restores state and linear history actions after a checkpoint | 否 | [tests/kernel-contract.test.ts:3561](../tests/kernel-contract.test.ts#L3561) |
| local checkpoints externalize immutable text chunks and hydrate without changing application state | 否 | [tests/kernel-contract.test.ts:3608](../tests/kernel-contract.test.ts#L3608) |
| TXT and DOCX export read content through ranges and file plugin hot-stop releases its task surface | 否 | [tests/kernel-contract.test.ts:3654](../tests/kernel-contract.test.ts#L3654) |
| renaming an exported node updates its document heading and native filename when the browser supports move | 否 | [tests/kernel-contract.test.ts:3742](../tests/kernel-contract.test.ts#L3742) |
| whole-canvas TXT bindings overwrite prior files and retire the old filename after a title change | 否 | [tests/kernel-contract.test.ts:3788](../tests/kernel-contract.test.ts#L3788) |
| automatic canvas save and text export coalesce without overlapping one native destination | 否 | [tests/kernel-contract.test.ts:3866](../tests/kernel-contract.test.ts#L3866) |
| history retains at least one thousand meaningful entries and truncates cold excess | 否 | [tests/kernel-contract.test.ts:3941](../tests/kernel-contract.test.ts#L3941) |
| deterministic randomized transaction replay returns to the exact initial and final states | 否 | [tests/kernel-contract.test.ts:3956](../tests/kernel-contract.test.ts#L3956) |
| plugins cannot dispatch commands they did not declare as consumed | 否 | [tests/kernel-contract.test.ts:4006](../tests/kernel-contract.test.ts#L4006) |
| plugin permissions are validated and enforced at runtime write boundaries | 否 | [tests/kernel-contract.test.ts:4024](../tests/kernel-contract.test.ts#L4024) |
| payload-free plugin messages reject undeclared input by default | 否 | [tests/kernel-contract.test.ts:4083](../tests/kernel-contract.test.ts#L4083) |
| interaction sessions cannot be ended by another owner or a stale gesture | 否 | [tests/kernel-contract.test.ts:4109](../tests/kernel-contract.test.ts#L4109) |
| kernel-owned resource leases dispose timers and files exactly once on hot-stop | 否 | [tests/kernel-contract.test.ts:4121](../tests/kernel-contract.test.ts#L4121) |
| plugin pause and uninstall release resources while preserving owned data for reinstall | 否 | [tests/kernel-contract.test.ts:4147](../tests/kernel-contract.test.ts#L4147) |
| plugin auto-start resolves explicit and capability dependencies without registration-order coupling | 否 | [tests/kernel-contract.test.ts:4207](../tests/kernel-contract.test.ts#L4207) |
| plugin dependency analysis rejects explicit cycles and explains missing capability providers | 否 | [tests/kernel-contract.test.ts:4233](../tests/kernel-contract.test.ts#L4233) |
| task scheduler supports queued pause, bounded retry and timeout | 否 | [tests/kernel-contract.test.ts:4262](../tests/kernel-contract.test.ts#L4262) |
| task scheduler delays long-operation notices and clears them when work settles | 否 | [tests/kernel-contract.test.ts:4318](../tests/kernel-contract.test.ts#L4318) |
| task scheduler keeps two remote generations and one checkpoint active together | 否 | [tests/kernel-contract.test.ts:4352](../tests/kernel-contract.test.ts#L4352) |
| task scheduler owns delayed admission and cancellation for debounced plugin work | 否 | [tests/kernel-contract.test.ts:4377](../tests/kernel-contract.test.ts#L4377) |
| hot-stop refuses to remove the last provider of an active required capability | 否 | [tests/kernel-contract.test.ts:4408](../tests/kernel-contract.test.ts#L4408) |
| a plugin transaction cannot write another plugin namespace without an owned patch plan | 否 | [tests/kernel-contract.test.ts:4440](../tests/kernel-contract.test.ts#L4440) |
| selection deletes nodes and attached connections in one undoable transaction | 否 | [tests/kernel-contract.test.ts:4477](../tests/kernel-contract.test.ts#L4477) |
| title and body shortcuts create and disconnect independent selected-node routes | 否 | [tests/kernel-contract.test.ts:4523](../tests/kernel-contract.test.ts#L4523) |
| annotations follow text edits and target deletion in the same global transactions | 否 | [tests/kernel-contract.test.ts:4588](../tests/kernel-contract.test.ts#L4588) |
| annotation creation opens its editor at the captured caret position | 否 | [tests/kernel-contract.test.ts:4676](../tests/kernel-contract.test.ts#L4676) |
| immersive annotations use a nested governed surface without evicting the editor | 否 | [tests/kernel-contract.test.ts:4710](../tests/kernel-contract.test.ts#L4710) |
| connections derive their sides from current node centres and reject reverse duplicates | 否 | [tests/kernel-contract.test.ts:4747](../tests/kernel-contract.test.ts#L4747) |
| title-bar connections stay pinned to title endpoints through movement and history | 否 | [tests/kernel-contract.test.ts:4793](../tests/kernel-contract.test.ts#L4793) |
| connection rendering batches large visible sets while preserving pointer hit geometry | 否 | [tests/kernel-contract.test.ts:4906](../tests/kernel-contract.test.ts#L4906) |
| connection overview mounts only edges related to selected, hovered or editing entities | 否 | [tests/kernel-contract.test.ts:4914](../tests/kernel-contract.test.ts#L4914) |
| selection catalog updates only geometry revisions and queries spatial candidates | 否 | [tests/kernel-contract.test.ts:4928](../tests/kernel-contract.test.ts#L4928) |
| box selection is workspace state and supports add and remove modes | 否 | [tests/kernel-contract.test.ts:4952](../tests/kernel-contract.test.ts#L4952) |
| setting an identical selection is a no-op and does not invalidate dependants | 否 | [tests/kernel-contract.test.ts:4985](../tests/kernel-contract.test.ts#L4985) |
| box selection does not select a curved connection through empty bounds space | 否 | [tests/kernel-contract.test.ts:5009](../tests/kernel-contract.test.ts#L5009) |
| selection catalogs keep connections directly selectable but exclude them from select all | 否 | [tests/kernel-contract.test.ts:5058](../tests/kernel-contract.test.ts#L5058) |
| group title controls are removed while legacy title data remains readable and member deletion stays direct | 否 | [tests/kernel-contract.test.ts:5169](../tests/kernel-contract.test.ts#L5169) |
| group membership commands add and remove nodes as one undoable group-owned transaction | 否 | [tests/kernel-contract.test.ts:5225](../tests/kernel-contract.test.ts#L5225) |
| Ctrl-modified node drops move and change group membership in one undoable transaction | 否 | [tests/kernel-contract.test.ts:5267](../tests/kernel-contract.test.ts#L5267) |
| group containers and their member nodes resolve as independent direct selections | 否 | [tests/kernel-contract.test.ts:5340](../tests/kernel-contract.test.ts#L5340) |
| copying one selected group member pastes only that node and preserves the original group | 否 | [tests/kernel-contract.test.ts:5430](../tests/kernel-contract.test.ts#L5430) |
| group layout uses one uniform member-only frame | 否 | [tests/kernel-contract.test.ts:5472](../tests/kernel-contract.test.ts#L5472) |
| clipboard paste remaps node, connection and group identities in one history entry | 否 | [tests/kernel-contract.test.ts:5491](../tests/kernel-contract.test.ts#L5491) |
| cut stores clipboard data first and then deletes through the normal selection transaction | 否 | [tests/kernel-contract.test.ts:5599](../tests/kernel-contract.test.ts#L5599) |
| literal search finds a case-insensitive match split across content chunks | 否 | [tests/kernel-contract.test.ts:5638](../tests/kernel-contract.test.ts#L5638) |
| title-and-body search reports title offsets without treating them as replaceable body ranges | 否 | [tests/kernel-contract.test.ts:5666](../tests/kernel-contract.test.ts#L5666) |
| search refreshes after content edits and title hits survive unrelated body revisions | 否 | [tests/kernel-contract.test.ts:5705](../tests/kernel-contract.test.ts#L5705) |
| title-and-body replace changes every matched field and linked title reference in one undoable transaction | 否 | [tests/kernel-contract.test.ts:5753](../tests/kernel-contract.test.ts#L5753) |
| legacy inline text chunks migrate through a broadcast command without entering document history | 否 | [tests/kernel-contract.test.ts:5838](../tests/kernel-contract.test.ts#L5838) |
| twenty-million-character text stays independently chunked, locally undoable and file-roundtrippable | 否 | [tests/kernel-contract.test.ts:5881](../tests/kernel-contract.test.ts#L5881) |
| canvas-wide search scans two thousand ordinary nodes without materializing a combined corpus | 否 | [tests/kernel-contract.test.ts:5973](../tests/kernel-contract.test.ts#L5973) |
| viewport culling keeps two thousand canvas entities out of the DOM-sized working set | 否 | [tests/kernel-contract.test.ts:6007](../tests/kernel-contract.test.ts#L6007) |
| canvas node detail drops body previews below the distant zoom threshold | 否 | [tests/kernel-contract.test.ts:6031](../tests/kernel-contract.test.ts#L6031) |
| canvas zoom clamps every entry path to the 40–240 percent range | 否 | [tests/kernel-contract.test.ts:6037](../tests/kernel-contract.test.ts#L6037) |
| long titles keep only their beginning and mark omitted trailing characters | 否 | [tests/kernel-contract.test.ts:6045](../tests/kernel-contract.test.ts#L6045) |
| interaction-frame capabilities stay synchronous and reject async providers | 否 | [tests/kernel-contract.test.ts:6053](../tests/kernel-contract.test.ts#L6053) |
| smart guides strongly snap node edges, centres and repeated spacing in world coordinates | 否 | [tests/kernel-contract.test.ts:6064](../tests/kernel-contract.test.ts#L6064) |
| resize smart guides snap only the moving frame edges and return edge guides | 否 | [tests/kernel-contract.test.ts:6086](../tests/kernel-contract.test.ts#L6086) |
| smart-layout hot toggle snaps against a whole group frame and releases its operations | 否 | [tests/kernel-contract.test.ts:6100](../tests/kernel-contract.test.ts#L6100) |
| search result rows are unique and put active and open editor nodes first | 否 | [tests/kernel-contract.test.ts:6147](../tests/kernel-contract.test.ts#L6147) |
| search navigation follows the selected text-node scope and otherwise wraps across the canvas | 否 | [tests/kernel-contract.test.ts:6171](../tests/kernel-contract.test.ts#L6171) |
| search query previews debounce through the task scheduler and only run the latest query | 否 | [tests/kernel-contract.test.ts:6198](../tests/kernel-contract.test.ts#L6198) |
| search previous and next retain a multi-node selection scope while selecting each canvas result | 否 | [tests/kernel-contract.test.ts:6238](../tests/kernel-contract.test.ts#L6238) |
| replace prioritizes the highlighted hit, then selected nodes, then the full canvas | 否 | [tests/kernel-contract.test.ts:6356](../tests/kernel-contract.test.ts#L6356) |
| global replace validates revisions and commits all matched nodes as one history entry | 否 | [tests/kernel-contract.test.ts:6523](../tests/kernel-contract.test.ts#L6523) |
| replace rejects stale search hits without partially changing any node | 否 | [tests/kernel-contract.test.ts:6586](../tests/kernel-contract.test.ts#L6586) |
| statistics distinguish graphemes, non-whitespace characters and words | 否 | [tests/kernel-contract.test.ts:6633](../tests/kernel-contract.test.ts#L6633) |
| statistics plugin recomputes module counts through cancellable background tasks | 否 | [tests/kernel-contract.test.ts:6682](../tests/kernel-contract.test.ts#L6682) |
| document formatting is text-owned, revision checked, undoable and copied with the node | 否 | [tests/kernel-contract.test.ts:6744](../tests/kernel-contract.test.ts#L6744) |
| range formatting uses stable biased anchors, follows edits, survives copy and shares global undo | 否 | [tests/kernel-contract.test.ts:6816](../tests/kernel-contract.test.ts#L6816) |
| dropped text inherits the cursor format in the same content transaction | 否 | [tests/kernel-contract.test.ts:6886](../tests/kernel-contract.test.ts#L6886) |
| moving an editor text range is one undoable content transaction that carries formatting and anchors | 否 | [tests/kernel-contract.test.ts:6950](../tests/kernel-contract.test.ts#L6950) |
| editor format scope uses current paragraph at the caret and resolves its active character style | 否 | [tests/kernel-contract.test.ts:7016](../tests/kernel-contract.test.ts#L7016) |
| text color preview targets the exact selection and never mutates the document default | 否 | [tests/kernel-contract.test.ts:7057](../tests/kernel-contract.test.ts#L7057) |
| ordinary editor opens replace the dock while explicit additive opens preserve existing panes | 否 | [tests/kernel-contract.test.ts:7090](../tests/kernel-contract.test.ts#L7090) |
| editor workspace requires an explicit fourth-pane replacement and stays outside document history | 否 | [tests/kernel-contract.test.ts:7124](../tests/kernel-contract.test.ts#L7124) |
| search navigation stays inside the active open editor and never opens another pane | 否 | [tests/kernel-contract.test.ts:7194](../tests/kernel-contract.test.ts#L7194) |
| editor pane dividers cascade across neighbouring panes and keep a 360px minimum when space permits | 否 | [tests/kernel-contract.test.ts:7276](../tests/kernel-contract.test.ts#L7276) |
| closing panes preserves the rendered widths of the panes that remain open | 否 | [tests/kernel-contract.test.ts:7293](../tests/kernel-contract.test.ts#L7293) |
| text-node resize commits once, exposes dynamic bounds and is globally undoable | 否 | [tests/kernel-contract.test.ts:7317](../tests/kernel-contract.test.ts#L7317) |
| text nodes and text boxes convert without losing body or either remembered size | 否 | [tests/kernel-contract.test.ts:7353](../tests/kernel-contract.test.ts#L7353) |
| text-box presentation is registered as a customizable shortcut and toggles selected nodes | 否 | [tests/kernel-contract.test.ts:7432](../tests/kernel-contract.test.ts#L7432) |
| text-node data migration initializes legacy cards and their remembered size | 否 | [tests/kernel-contract.test.ts:7486](../tests/kernel-contract.test.ts#L7486) |
| selected text nodes reset size and arrange into one undoable square grid transaction | 否 | [tests/kernel-contract.test.ts:7523](../tests/kernel-contract.test.ts#L7523) |
| writing metrics count graphemes, exclude paste from speed and remain outside undo history | 否 | [tests/kernel-contract.test.ts:7601](../tests/kernel-contract.test.ts#L7601) |
| editor hot-stop releases runtime surfaces and restores personal layout on restart | 否 | [tests/kernel-contract.test.ts:7646](../tests/kernel-contract.test.ts#L7646) |
| content deltas reject a stale editor revision before changing text | 否 | [tests/kernel-contract.test.ts:7674](../tests/kernel-contract.test.ts#L7674) |
| legacy privacy metadata is scrubbed and all text sources remain readable and searchable | 否 | [tests/kernel-contract.test.ts:7707](../tests/kernel-contract.test.ts#L7707) |
| plugin-owned retirement rules clean snapshots, history and clipboard fragments | 否 | [tests/kernel-contract.test.ts:7754](../tests/kernel-contract.test.ts#L7754) |
| search index is rebuildable, covers all sources and invalidates by content revision | 否 | [tests/kernel-contract.test.ts:7798](../tests/kernel-contract.test.ts#L7798) |
| AI provider parses OpenAI-compatible SSE without waiting for one JSON response | 否 | [tests/kernel-contract.test.ts:7868](../tests/kernel-contract.test.ts#L7868) |
| AI provider preserves bounded provider errors from HTTP and SSE responses | 否 | [tests/kernel-contract.test.ts:7921](../tests/kernel-contract.test.ts#L7921) |
| AI provider forwards bounded local tool definitions and normalizes streamed tool calls | 否 | [tests/kernel-contract.test.ts:7968](../tests/kernel-contract.test.ts#L7968) |
| AI provider refuses to turn reasoning-only content into a user-visible answer | 否 | [tests/kernel-contract.test.ts:8021](../tests/kernel-contract.test.ts#L8021) |
| AI provider presets fill current official-compatible connection shapes without storing keys | 否 | [tests/kernel-contract.test.ts:8048](../tests/kernel-contract.test.ts#L8048) |
| session-only AI provider keys are excluded from personal backup | 否 | [tests/kernel-contract.test.ts:8071](../tests/kernel-contract.test.ts#L8071) |
| AI provider accepts an arbitrary model id and adds verified native web-search parameters | 否 | [tests/kernel-contract.test.ts:8120](../tests/kernel-contract.test.ts#L8120) |
| semantic provider presets expose only real embedding endpoints and mark chat-only platforms unavailable | 否 | [tests/kernel-contract.test.ts:8173](../tests/kernel-contract.test.ts#L8173) |
| AI provider rejects oversized declared bodies and unbounded streaming lines | 否 | [tests/kernel-contract.test.ts:8185](../tests/kernel-contract.test.ts#L8185) |
| AI chat and semantic connections round-trip without leaking Prompt templates into the personal TXT | 否 | [tests/kernel-contract.test.ts:8227](../tests/kernel-contract.test.ts#L8227) |
| AI provider startup checks a persisted backup handle without reading or prompting for the file | 否 | [tests/kernel-contract.test.ts:8366](../tests/kernel-contract.test.ts#L8366) |
| AI assistant streams ordinary answers without creating a write-back proposal | 否 | [tests/kernel-contract.test.ts:8400](../tests/kernel-contract.test.ts#L8400) |
| AI assistant retries a failed send and repeats a successful answer without duplicating the original question | 否 | [tests/kernel-contract.test.ts:8516](../tests/kernel-contract.test.ts#L8516) |
| AI assistant retry survives an unchanged current-conversation memory range advancing during save | 否 | [tests/kernel-contract.test.ts:8622](../tests/kernel-contract.test.ts#L8622) |
| cancelling streamed AI output discards the incomplete assistant turn | 否 | [tests/kernel-contract.test.ts:8741](../tests/kernel-contract.test.ts#L8741) |
| AI evidence keeps complete Markdown tables and lists and estimates Chinese token pressure | 否 | [tests/kernel-contract.test.ts:8821](../tests/kernel-contract.test.ts#L8821) |
| AI keeps exact transcript, creates reviewable proposals and accepts output as one undoable transaction | 否 | [tests/kernel-contract.test.ts:8868](../tests/kernel-contract.test.ts#L8868) |
| AI assistant opens independent windows without mixing workspace state | 否 | [tests/kernel-contract.test.ts:9366](../tests/kernel-contract.test.ts#L9366) |
| a deleted assistant can be restored from its memory card with exact prior transcript evidence | 否 | [tests/kernel-contract.test.ts:9455](../tests/kernel-contract.test.ts#L9455) |
| AI Prompt templates round-trip through a readable local TXT file without carrying internal metadata | 否 | [tests/kernel-contract.test.ts:9551](../tests/kernel-contract.test.ts#L9551) |
| AI memories relink from paired TXT files and overwrite the same local original and index files | 否 | [tests/kernel-contract.test.ts:9597](../tests/kernel-contract.test.ts#L9597) |
| AI assistant keeps concurrent generation tasks and stream signals scoped to each session | 否 | [tests/kernel-contract.test.ts:9729](../tests/kernel-contract.test.ts#L9729) |
| AI model settings own a settings-center page and legacy aliases preserve assistant state | 否 | [tests/kernel-contract.test.ts:9874](../tests/kernel-contract.test.ts#L9874) |
| AI inline @ commands and references resolve without UI dropdown state | 否 | [tests/kernel-contract.test.ts:9915](../tests/kernel-contract.test.ts#L9915) |
| AI provider supports multiple platforms while keeping every API key outside persisted namespaces | 否 | [tests/kernel-contract.test.ts:9973](../tests/kernel-contract.test.ts#L9973) |
| remote semantic provider retrieves related wording, keeps secrets transient, and degrades when consent is absent | 否 | [tests/kernel-contract.test.ts:10034](../tests/kernel-contract.test.ts#L10034) |
| local semantic provider keeps canvas text on-device, indexes through the managed worker and releases its runtime | 否 | [tests/kernel-contract.test.ts:10160](../tests/kernel-contract.test.ts#L10160) |
| local semantic model download exposes its current asset and can be cancelled without retaining a partial index | 否 | [tests/kernel-contract.test.ts:10270](../tests/kernel-contract.test.ts#L10270) |
| local semantic model download retains its asynchronous failure reason for the settings panel | 否 | [tests/kernel-contract.test.ts:10325](../tests/kernel-contract.test.ts#L10325) |
| clearing all body formatting is revision checked, atomic, replayable and undoable after editor stop | 否 | [tests/kernel-contract.test.ts:10406](../tests/kernel-contract.test.ts#L10406) |
| paragraph formatting expands bounded ranges, preserves independent styles and survives replay and undo | 否 | [tests/kernel-contract.test.ts:10455](../tests/kernel-contract.test.ts#L10455) |
| paragraph formatting finds real boundaries beyond a mounted editor window using chunk reads | 否 | [tests/kernel-contract.test.ts:10505](../tests/kernel-contract.test.ts#L10505) |

### tests/lazy-plugin.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| lazy plugin does not load implementation until explicit start and reuses it | 否 | [tests/lazy-plugin.test.ts:37](../tests/lazy-plugin.test.ts#L37) |
| lazy plugin rejects implementation manifest drift before starting | 否 | [tests/lazy-plugin.test.ts:66](../tests/lazy-plugin.test.ts#L66) |
| lazy implementations cannot change the declared operation stage ownership | 否 | [tests/lazy-plugin.test.ts:82](../tests/lazy-plugin.test.ts#L82) |

### tests/local-canvas-execution.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| unresolved controls with no configured model ask for configuration without a paid request; missing literal targets stay local | 否 | [tests/local-canvas-execution.test.ts:71](../tests/local-canvas-execution.test.ts#L71) |
| explicit creation sends only a prose response contract and constructs actions locally | 否 | [tests/local-canvas-execution.test.ts:88](../tests/local-canvas-execution.test.ts#L88) |
| themes, backgrounds, annotations and view controls have local grammars without cloud intent classification | 否 | [tests/local-canvas-execution.test.ts:99](../tests/local-canvas-execution.test.ts#L99) |
| counted group creation asks for members before any mixed creation is admitted | 否 | [tests/local-canvas-execution.test.ts:116](../tests/local-canvas-execution.test.ts#L116) |
| an explicit equal partition creates real groups and excludes the separately requested textbox | 否 | [tests/local-canvas-execution.test.ts:126](../tests/local-canvas-execution.test.ts#L126) |
| generated prose cannot change locally bound creation titles or inject canvas actions | 否 | [tests/local-canvas-execution.test.ts:138](../tests/local-canvas-execution.test.ts#L138) |

### tests/local-semantic-cache.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| local semantic cache round-trips vectors without storing source text | 否 | [tests/local-semantic-cache.test.ts:10](../tests/local-semantic-cache.test.ts#L10) |
| local semantic cache rejects incompatible or non-finite vectors | 否 | [tests/local-semantic-cache.test.ts:38](../tests/local-semantic-cache.test.ts#L38) |
| Base and legacy Small use independent cache identities | 否 | [tests/local-semantic-cache.test.ts:74](../tests/local-semantic-cache.test.ts#L74) |
| every supported model keeps its own vector space and rejects another model cache | 否 | [tests/local-semantic-cache.test.ts:84](../tests/local-semantic-cache.test.ts#L84) |

### tests/local-semantic-worker-jobs.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| links only the pinned ORT runtime backend filename | 否 | [tests/local-semantic-worker-jobs.test.ts:5](../tests/local-semantic-worker-jobs.test.ts#L5) |
| rejects an ORT entry without the pinned runtime backend filename | 否 | [tests/local-semantic-worker-jobs.test.ts:13](../tests/local-semantic-worker-jobs.test.ts#L13) |

### tests/memory-retrieval.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| memory retrieval batches candidates and can force a selected memory without lexical overlap | 否 | [tests/memory-retrieval.test.ts:50](../tests/memory-retrieval.test.ts#L50) |
| memory retrieval anchors to an explicit formal claim when summaries omit its terms | 否 | [tests/memory-retrieval.test.ts:71](../tests/memory-retrieval.test.ts#L71) |
| memory retrieval follows bounded, user-confirmed claim relations to original evidence | 否 | [tests/memory-retrieval.test.ts:91](../tests/memory-retrieval.test.ts#L91) |
| memory claim relation expansion is capped before it can flood retrieval | 否 | [tests/memory-retrieval.test.ts:132](../tests/memory-retrieval.test.ts#L132) |
| memory claim relations never cross two different explicit scopes | 否 | [tests/memory-retrieval.test.ts:156](../tests/memory-retrieval.test.ts#L156) |
| memory conflict detection separates applicability scopes | 否 | [tests/memory-retrieval.test.ts:172](../tests/memory-retrieval.test.ts#L172) |
| memory conflict detection resolves an explicit modification but keeps true conflicts visible | 否 | [tests/memory-retrieval.test.ts:180](../tests/memory-retrieval.test.ts#L180) |

### tests/minimap.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| minimap visibility is workspace-only, retained on restart and removes all owned contributions on stop | 否 | [tests/minimap.test.ts:17](../tests/minimap.test.ts#L17) |
| map projection contains distant, negative and large node collections and inverts navigation positions | 否 | [tests/minimap.test.ts:50](../tests/minimap.test.ts#L50) |
| visual catalog invalidation ignores text-only edits but includes recoloring, resize, conversion and deletion | 否 | [tests/minimap.test.ts:67](../tests/minimap.test.ts#L67) |
| group overview geometry is owner-projected, color-preserving and removable with its provider | 否 | [tests/minimap.test.ts:83](../tests/minimap.test.ts#L83) |

### tests/mixed-canvas-move.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| mixed content and junction moves commit and undo atomically, including owner hot stop | 否 | [tests/mixed-canvas-move.test.ts:22](../tests/mixed-canvas-move.test.ts#L22) |
| stale or unavailable junction plans reject before any content is moved | 否 | [tests/mixed-canvas-move.test.ts:34](../tests/mixed-canvas-move.test.ts#L34) |
| junction arrow keys expand selected groups once, moving explicit nodes and boxes with the same delta | 否 | [tests/mixed-canvas-move.test.ts:42](../tests/mixed-canvas-move.test.ts#L42) |

### tests/natural-canvas-rules.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| named incoming labels and new title connections preserve existing body lines and undo independently | 否 | [tests/natural-canvas-rules.test.ts:19](../tests/natural-canvas-rules.test.ts#L19) |
| natural operation catalog covers every content task without treating quoted actions as instructions | 否 | [tests/natural-canvas-rules.test.ts:56](../tests/natural-canvas-rules.test.ts#L56) |
| locative destinations preserve quoted names and distinguish generation from draft transfer | 否 | [tests/natural-canvas-rules.test.ts:113](../tests/natural-canvas-rules.test.ts#L113) |
| target filters combine group, conjunction, presentation and exclusions | 否 | [tests/natural-canvas-rules.test.ts:141](../tests/natural-canvas-rules.test.ts#L141) |
| verbatim writing constraints survive twelve follow-ups without duplicating them or summarizing originals | 否 | [tests/natural-canvas-rules.test.ts:154](../tests/natural-canvas-rules.test.ts#L154) |
| expanded local operations use owner plans, preserve links and reject stale batches | 否 | [tests/natural-canvas-rules.test.ts:165](../tests/natural-canvas-rules.test.ts#L165) |

### tests/network-access.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI network egress only reaches origins loaded from the owner connection profile | 否 | [tests/network-access.test.ts:12](../tests/network-access.test.ts#L12) |
| AI network egress rejects insecure remote addresses, URL secrets and unreviewed request shapes | 否 | [tests/network-access.test.ts:41](../tests/network-access.test.ts#L41) |
| AI network egress enforces central timeout, rate and lifecycle cancellation | 否 | [tests/network-access.test.ts:74](../tests/network-access.test.ts#L74) |
| cloud sync egress permits authenticated PATCH metadata updates | 否 | [tests/network-access.test.ts:109](../tests/network-access.test.ts#L109) |
| local model downloads use only fixed public assets and enforce redirected-origin and size limits | 否 | [tests/network-access.test.ts:132](../tests/network-access.test.ts#L132) |
| expanded local models download only their pinned public ONNX and tokenizer assets | 否 | [tests/network-access.test.ts:198](../tests/network-access.test.ts#L198) |
| cloud sync egress permits authenticated PUT verified book blocks and shortcut settings | 否 | [tests/network-access.test.ts:213](../tests/network-access.test.ts#L213) |

### tests/node-unbounded-width.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `${presentation} widths exceed the old maximum and survive undo, presentation switches and file reload` | 是 | [tests/node-unbounded-width.test.ts:9](../tests/node-unbounded-width.test.ts#L9) |

### tests/operation-log.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| operation log retains actual scheduler progress, delay, retry, timeout, and cancellation | 否 | [tests/operation-log.test.ts:11](../tests/operation-log.test.ts#L11) |
| the operation query distinguishes committed changes, failures, and undo without leaking node data | 否 | [tests/operation-log.test.ts:52](../tests/operation-log.test.ts#L52) |
| owner stages reject forged messages, expire without mutation, and retain a bounded completion history | 否 | [tests/operation-log.test.ts:65](../tests/operation-log.test.ts#L65) |
| detailed logs retain verified steps and action counts while v1 and raw user data stay excluded | 否 | [tests/operation-log.test.ts:75](../tests/operation-log.test.ts#L75) |
| semantic and conversation logs retain bounded actual metadata including 400 creations without raw content | 否 | [tests/operation-log.test.ts:93](../tests/operation-log.test.ts#L93) |
| command owners opt into observations without command-name inference | 否 | [tests/operation-log.test.ts:117](../tests/operation-log.test.ts#L117) |
| stage ownership registration is atomic, snapshotted and released only once | 否 | [tests/operation-log.test.ts:148](../tests/operation-log.test.ts#L148) |
| plugin stage declarations follow pause, restart and failed-start cleanup | 否 | [tests/operation-log.test.ts:169](../tests/operation-log.test.ts#L169) |
| invalid observation versions and undeclared stage signals reject registration | 否 | [tests/operation-log.test.ts:207](../tests/operation-log.test.ts#L207) |

### tests/patch-composition.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| composing adjacent edits retains only the initial undo and final redo state | 否 | [tests/patch-composition.test.ts:18](../tests/patch-composition.test.ts#L18) |
| continuous history replaces intermediate chunk versions instead of retaining them | 否 | [tests/patch-composition.test.ts:38](../tests/patch-composition.test.ts#L38) |
| pending recovery journal compacts only adjacent records from the same typing session | 否 | [tests/patch-composition.test.ts:65](../tests/patch-composition.test.ts#L65) |
| a long typing session keeps one bounded chunk generation in serialized history | 否 | [tests/patch-composition.test.ts:109](../tests/patch-composition.test.ts#L109) |
| composed patch pairs replay the same randomized final and initial states | 否 | [tests/patch-composition.test.ts:144](../tests/patch-composition.test.ts#L144) |

### tests/persistence-preferences.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| saving preferences restore on a fresh device, preserve resets, and protect other accounts and concurrent changes | 否 | [tests/persistence-preferences.test.ts:15](../tests/persistence-preferences.test.ts#L15) |
| account API accepts every supported cadence and retention option, enforces CAS and isolates identities | 否 | [tests/persistence-preferences.test.ts:27](../tests/persistence-preferences.test.ts#L27) |
| D1 preference migration is additive and idempotent over existing books and account shortcuts | 否 | [tests/persistence-preferences.test.ts:61](../tests/persistence-preferences.test.ts#L61) |
| core preference messages validate before changing personal state and leave document history untouched | 否 | [tests/persistence-preferences.test.ts:73](../tests/persistence-preferences.test.ts#L73) |

### tests/plugin-registration-atomicity.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `a ${domain} namespace collision leaves no partial ownership claims` | 是 | [tests/plugin-registration-atomicity.test.ts:8](../tests/plugin-registration-atomicity.test.ts#L8) |

### tests/recovery-management.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| recovery management v1 rejects ambiguous or unbounded destructive requests | 否 | [tests/recovery-management.test.ts:6](../tests/recovery-management.test.ts#L6) |
| legacy recovery query and new versioned catalog coexist without persistent storage | 否 | [tests/recovery-management.test.ts:19](../tests/recovery-management.test.ts#L19) |

### tests/removed-curve-steering.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| version twelve curve preferences reopen losslessly but no longer affect automatic routes or expose steering commands | 否 | [tests/removed-curve-steering.test.ts:12](../tests/removed-curve-steering.test.ts#L12) |

### tests/retrieval-policy.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| interactive semantic retrieval never waits for model download or a full index and retains lexical fallback | 否 | [tests/retrieval-policy.test.ts:12](../tests/retrieval-policy.test.ts#L12) |
| retrieval policy defaults local, gates cloud fallback, forwards scopes and survives provider failure | 否 | [tests/retrieval-policy.test.ts:29](../tests/retrieval-policy.test.ts#L29) |
| remote embedding builds only the requested source scope and requires its independent consent | 否 | [tests/retrieval-policy.test.ts:67](../tests/retrieval-policy.test.ts#L67) |

### tests/search-empty-selection.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| a nonmatching selection clears and falls back to canvas navigation without narrowing the next step | 否 | [tests/search-empty-selection.test.ts:36](../tests/search-empty-selection.test.ts#L36) |
| previous also falls back, while a selected node containing matches keeps its intentional scope | 否 | [tests/search-empty-selection.test.ts:48](../tests/search-empty-selection.test.ts#L48) |
| replacement with a nonmatching selection navigates first and never replaces the whole canvas implicitly | 否 | [tests/search-empty-selection.test.ts:59](../tests/search-empty-selection.test.ts#L59) |

### tests/semantic-blocks.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| semantic text blocks prefer complete paragraph boundaries and retain absolute offsets | 否 | [tests/semantic-blocks.test.ts:12](../tests/semantic-blocks.test.ts#L12) |
| semantic blocks bound long paragraphs without splitting a surrogate pair | 否 | [tests/semantic-blocks.test.ts:26](../tests/semantic-blocks.test.ts#L26) |
| very large semantic sources use deterministic stratified anchors and paragraph-local probes | 否 | [tests/semantic-blocks.test.ts:34](../tests/semantic-blocks.test.ts#L34) |

### tests/semantic-intents.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| local source, transformation and result slots survive independent verbs, destination forms and field orders | 否 | [tests/semantic-intents.test.ts:20](../tests/semantic-intents.test.ts#L20) |
| semantic graph rejects missing inputs, foreign result references and lost action mapping | 否 | [tests/semantic-intents.test.ts:42](../tests/semantic-intents.test.ts#L42) |
| parallel objects, panels and unpunctuated sequences compile locally without swallowing later verbs into titles | 否 | [tests/semantic-intents.test.ts:53](../tests/semantic-intents.test.ts#L53) |
| text result references are mandatory and placeholder bodies never become create actions | 否 | [tests/semantic-intents.test.ts:69](../tests/semantic-intents.test.ts#L69) |
| one natural clause becomes two independent editor operations, with mapping repaired before any execution | 否 | [tests/semantic-intents.test.ts:81](../tests/semantic-intents.test.ts#L81) |

### tests/semantic-vector-search.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| semantic vector search keeps one best block per source with deterministic filtering and ranking | 否 | [tests/semantic-vector-search.test.ts:34](../tests/semantic-vector-search.test.ts#L34) |

### tests/settings-navigation.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| settings entry opens the first available owner page after navigation and owner removal | 否 | [tests/settings-navigation.test.ts:17](../tests/settings-navigation.test.ts#L17) |
| settings contributions cannot claim another owners command | 否 | [tests/settings-navigation.test.ts:39](../tests/settings-navigation.test.ts#L39) |
| cloud settings yields the previous page and Escape does not uncover a stale settings page | 否 | [tests/settings-navigation.test.ts:51](../tests/settings-navigation.test.ts#L51) |
| settings navigation retains inactive pages without rendering them and releases stopped owners | 否 | [tests/settings-navigation.test.ts:71](../tests/settings-navigation.test.ts#L71) |
| settings metadata is immutable and rejects unsupported versions and non-page slots | 否 | [tests/settings-navigation.test.ts:85](../tests/settings-navigation.test.ts#L85) |

### tests/simple-workspace-controls.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| surface operations and common verb orders are completely routed without model planning | 否 | [tests/simple-workspace-controls.test.ts:33](../tests/simple-workspace-controls.test.ts#L33) |
| every currently registered payload-free open/close/switch adapter has a local route | 否 | [tests/simple-workspace-controls.test.ts:57](../tests/simple-workspace-controls.test.ts#L57) |
| switches preserve explicit on/off/toggle, tool choice and the sending assistant binding | 否 | [tests/simple-workspace-controls.test.ts:68](../tests/simple-workspace-controls.test.ts#L68) |
| named editors stay literal and incomplete or non-executing requests cannot become partial controls | 否 | [tests/simple-workspace-controls.test.ts:95](../tests/simple-workspace-controls.test.ts#L95) |
| closing settings invokes only the active settings owner and preserves unrelated surfaces and history | 否 | [tests/simple-workspace-controls.test.ts:111](../tests/simple-workspace-controls.test.ts#L111) |
| current-editor controls run through actual owners and return the real immersive state | 否 | [tests/simple-workspace-controls.test.ts:125](../tests/simple-workspace-controls.test.ts#L125) |
| model selection binds only an exact configured unique option to the sending assistant | 否 | [tests/simple-workspace-controls.test.ts:144](../tests/simple-workspace-controls.test.ts#L144) |

### tests/smart-layout-settings.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| guides and snapping are independent personal switches registered with the keyboard centre and released on hot stop | 否 | [tests/smart-layout-settings.test.ts:9](../tests/smart-layout-settings.test.ts#L9) |

### tests/spatial-index-wide-bounds.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| very long routed edges and distant vertices remain queryable without enumerating huge cell grids | 否 | [tests/spatial-index-wide-bounds.test.ts:5](../tests/spatial-index-wide-bounds.test.ts#L5) |

### tests/startup-recovery.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| safe startup is an explicit launch input | 否 | [tests/startup-recovery.test.ts:6](../tests/startup-recovery.test.ts#L6) |

### tests/task-command-ingress.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| owned task commands queue behind an unrelated active command, retain lineage and cannot exceed permissions | 否 | [tests/task-command-ingress.test.ts:18](../tests/task-command-ingress.test.ts#L18) |
| versioned task work units preserve correlation and permissions without accumulating recursive command depth | 否 | [tests/task-command-ingress.test.ts:39](../tests/task-command-ingress.test.ts#L39) |
| legacy task ingress retains the recursive depth guard | 否 | [tests/task-command-ingress.test.ts:53](../tests/task-command-ingress.test.ts#L53) |
| cancelled task ingress rejects late writes | 否 | [tests/task-command-ingress.test.ts:63](../tests/task-command-ingress.test.ts#L63) |

### tests/task-guard-cleanup.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| settled task attempts release their cancellation listeners, including retry attempts | 否 | [tests/task-guard-cleanup.test.ts:7](../tests/task-guard-cleanup.test.ts#L7) |
| already-cancelled waits observe rejected work and preserve the caller reason | 否 | [tests/task-guard-cleanup.test.ts:25](../tests/task-guard-cleanup.test.ts#L25) |
| cancelling one wait leaves shared work available to another consumer | 否 | [tests/task-guard-cleanup.test.ts:34](../tests/task-guard-cleanup.test.ts#L34) |

### tests/text-anchor-movement.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| text anchors retain character ownership while a range moves in either direction | 否 | [tests/text-anchor-movement.test.ts:6](../tests/text-anchor-movement.test.ts#L6) |

### tests/text-assist.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| completion keyboard selection wraps predictably through all visible candidates | 否 | [tests/text-assist.test.ts:31](../tests/text-assist.test.ts#L31) |
| text assistance returns corrections, clickable title references and title completions | 否 | [tests/text-assist.test.ts:38](../tests/text-assist.test.ts#L38) |
| text assistance excludes one-character titles and links to the longest matching title | 否 | [tests/text-assist.test.ts:65](../tests/text-assist.test.ts#L65) |
| typing keeps unaffected title links stable while the next analysis is pending | 否 | [tests/text-assist.test.ts:82](../tests/text-assist.test.ts#L82) |
| typing inside a title link removes only that stale decoration | 否 | [tests/text-assist.test.ts:107](../tests/text-assist.test.ts#L107) |
| typing exactly after a completed title keeps the new text outside its link range | 否 | [tests/text-assist.test.ts:130](../tests/text-assist.test.ts#L130) |
| text assistance does not compete with the input method for ordinary vocabulary | 否 | [tests/text-assist.test.ts:156](../tests/text-assist.test.ts#L156) |
| text assistance puts a correction into the shared candidate list before normal completion | 否 | [tests/text-assist.test.ts:168](../tests/text-assist.test.ts#L168) |
| correction candidates remain available immediately after nearby punctuation | 否 | [tests/text-assist.test.ts:182](../tests/text-assist.test.ts#L182) |
| node title completion supports bounded contains and one-edit matching without noisy one-character contains | 否 | [tests/text-assist.test.ts:196](../tests/text-assist.test.ts#L196) |
| node title completion uses the typed suffix when the caret is between existing text | 否 | [tests/text-assist.test.ts:219](../tests/text-assist.test.ts#L219) |
| node title completion does not duplicate a complete title before a middle caret | 否 | [tests/text-assist.test.ts:238](../tests/text-assist.test.ts#L238) |
| correction decoration budget keeps the error nearest the cursor | 否 | [tests/text-assist.test.ts:251](../tests/text-assist.test.ts#L251) |
| text assistance switches correction and completion independently without removing title links | 否 | [tests/text-assist.test.ts:267](../tests/text-assist.test.ts#L267) |
| rule resources compile ignored terms, repeated terms and punctuation mappings without a dictionary | 否 | [tests/text-assist.test.ts:298](../tests/text-assist.test.ts#L298) |
| resource rules support phrase corrections, repeated terms, punctuation and allowed repetitions | 否 | [tests/text-assist.test.ts:318](../tests/text-assist.test.ts#L318) |
| title completion stays ahead of literal rule text without executing rule text | 否 | [tests/text-assist.test.ts:350](../tests/text-assist.test.ts#L350) |
| the correction rule resource is excluded from title links and self-analysis | 否 | [tests/text-assist.test.ts:372](../tests/text-assist.test.ts#L372) |
| default rules cover common writing, idiom and technical mistakes without flagging allowed repetition | 否 | [tests/text-assist.test.ts:389](../tests/text-assist.test.ts#L389) |
| pycorrector confusion data is embedded in the rule node and compiled with safe defaults | 否 | [tests/text-assist.test.ts:409](../tests/text-assist.test.ts#L409) |
| same-tone confusion proposes a bounded correction without enabling different-tone guesses | 否 | [tests/text-assist.test.ts:421](../tests/text-assist.test.ts#L421) |
| shape confusion can infer one-character mistakes from a trusted canonical rule | 否 | [tests/text-assist.test.ts:435](../tests/text-assist.test.ts#L435) |
| node titles and ignored terms suppress corrections inside protected names | 否 | [tests/text-assist.test.ts:455](../tests/text-assist.test.ts#L455) |
| default rule upgrade appends only missing data and preserves customized corrections | 否 | [tests/text-assist.test.ts:473](../tests/text-assist.test.ts#L473) |

### tests/text-box-connection-regions.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| only the target text-box half chooses line type, while every anchor stays centred | 否 | [tests/text-box-connection-regions.test.ts:12](../tests/text-box-connection-regions.test.ts#L12) |
| text-box pair creation and reconnection canonicalize from the target, keep one undo and preserve identity | 否 | [tests/text-box-connection-regions.test.ts:28](../tests/text-box-connection-regions.test.ts#L28) |

### tests/text-counting.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| one Unicode character definition is shared by whole text and chunked text | 否 | [tests/text-counting.test.ts:11](../tests/text-counting.test.ts#L11) |
| writing count follows a stable Chinese writing-software style rule | 否 | [tests/text-counting.test.ts:24](../tests/text-counting.test.ts#L24) |
| incremental writing count rescans the changed lexical run | 否 | [tests/text-counting.test.ts:31](../tests/text-counting.test.ts#L31) |

### tests/text-format-anchors.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| format ranges follow rapid preceding edits, exclude boundary insertions and retain interior typing | 否 | [tests/text-format-anchors.test.ts:12](../tests/text-format-anchors.test.ts#L12) |
| deleting all formatted characters removes the mark instead of styling adjacent text | 否 | [tests/text-format-anchors.test.ts:36](../tests/text-format-anchors.test.ts#L36) |

### tests/title-junction-shortcut.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| title toggle connects either selection order to a dashed junction, keeps solid links and supports undo | 否 | [tests/title-junction-shortcut.test.ts:9](../tests/title-junction-shortcut.test.ts#L9) |

### tests/title-policy.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| node title policy appends the first free sequence without creating nested suffixes | 否 | [tests/title-policy.test.ts:9](../tests/title-policy.test.ts#L9) |
| node title policy compares Unicode compatibility forms and can exclude the edited node | 否 | [tests/title-policy.test.ts:20](../tests/title-policy.test.ts#L20) |

### tests/toolbar-context-actions.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| toolbar body/title operations toggle only their own type and selected edges disconnect without deleting endpoints | 否 | [tests/toolbar-context-actions.test.ts:29](../tests/toolbar-context-actions.test.ts#L29) |
| toolbar junction splits selected edges, selects the point for repeat removal and survives file roundtrip and hot stop undo | 否 | [tests/toolbar-context-actions.test.ts:50](../tests/toolbar-context-actions.test.ts#L50) |
| junction action rejects nodes and invalid payloads but splits same-endpoint mixed line types separately | 否 | [tests/toolbar-context-actions.test.ts:75](../tests/toolbar-context-actions.test.ts#L75) |
| unrelated selected lines get separate points atomically while selected nodes and unselected lines are untouched | 否 | [tests/toolbar-context-actions.test.ts:98](../tests/toolbar-context-actions.test.ts#L98) |
| junction batch validates all revisions and duplicate references before a single commit | 否 | [tests/toolbar-context-actions.test.ts:128](../tests/toolbar-context-actions.test.ts#L128) |
| new junction can be selected before frame-coalesced catalog invalidation is delivered | 否 | [tests/toolbar-context-actions.test.ts:145](../tests/toolbar-context-actions.test.ts#L145) |
| ordered membership adds a batch without moving it, then selected members leave directly with single-step undo | 否 | [tests/toolbar-context-actions.test.ts:163](../tests/toolbar-context-actions.test.ts#L163) |
| batch kick spans groups and atomically restores dissolved group connections on undo | 否 | [tests/toolbar-context-actions.test.ts:184](../tests/toolbar-context-actions.test.ts#L184) |
| toolbar projections show only contextual actions and keep title/body and ordered group targets distinct | 否 | [tests/toolbar-context-actions.test.ts:203](../tests/toolbar-context-actions.test.ts#L203) |

### tests/worker-service.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| managed worker service enforces ownership and cancels plugin jobs | 否 | [tests/worker-service.test.ts:66](../tests/worker-service.test.ts#L66) |
| search worker jobs preserve Bloom filtering, phrase analysis and BM25 ordering | 否 | [tests/worker-service.test.ts:86](../tests/worker-service.test.ts#L86) |
| search postings use delta-varint lists without changing exact candidate recall | 否 | [tests/worker-service.test.ts:117](../tests/worker-service.test.ts#L117) |

### tests/workspace-actions.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| [A58 X08 X27] the runtime index distinguishes executable, inactive, and manual entries | 否 | [tests/workspace-actions.test.ts:49](../tests/workspace-actions.test.ts#L49) |
| [A10 A14 A29 A45 X09 X11 X17 X24] a fixed plan can find, branch, create, read, open, select and copy through feature owners | 否 | [tests/workspace-actions.test.ts:62](../tests/workspace-actions.test.ts#L62) |
| [X01 X13 X18 X22] preflight rejects wrong scope, dangling references, invalid params and unsupported atomic batches before any changes | 否 | [tests/workspace-actions.test.ts:93](../tests/workspace-actions.test.ts#L93) |
| [A58 X08 X17] a discovered owner action uses the real validator before any plan side effects and disappears on unplug | 否 | [tests/workspace-actions.test.ts:106](../tests/workspace-actions.test.ts#L106) |
| [A14 A21 A23 A31 A35 A65 X02 X09 X19 X22 X24 E02] separate document steps compile to one preview, pass new IDs onward, and undo atomically | 否 | [tests/workspace-actions.test.ts:139](../tests/workspace-actions.test.ts#L139) |
| [A16 X21] a copied excerpt preview becomes stale if its read source changes before apply | 否 | [tests/workspace-actions.test.ts:167](../tests/workspace-actions.test.ts#L167) |
| [X04 X05] a same-title choice resumes only the returned candidate and does not replay completed independent steps | 否 | [tests/workspace-actions.test.ts:181](../tests/workspace-actions.test.ts#L181) |
| [A08 A19 A20 A27 A43 X07 X10 E03] filtering, counting, coloring and layout share frozen IDs across selection changes | 否 | [tests/workspace-actions.test.ts:201](../tests/workspace-actions.test.ts#L201) |
| [A34 X18 X26] bounded original-text diff and failed readback checks do not modify the document | 否 | [tests/workspace-actions.test.ts:237](../tests/workspace-actions.test.ts#L237) |
| [X08 X27] the complete coverage directory separates source registration, executable adapters and untested acceptance | 否 | [tests/workspace-actions.test.ts:255](../tests/workspace-actions.test.ts#L255) |
| [A50 A51 X24 X25 X26] local copy uses a fresh destination and file receipts distinguish completion, cancellation and failure | 否 | [tests/workspace-actions.test.ts:268](../tests/workspace-actions.test.ts#L268) |
| [A50 X26] exporting a specified node produces the actual text artifact before the task is acknowledged | 否 | [tests/workspace-actions.test.ts:321](../tests/workspace-actions.test.ts#L321) |
| [A43 X21 X23 X25] large statistics leave the command queue available and cancel through the owned task | 否 | [tests/workspace-actions.test.ts:340](../tests/workspace-actions.test.ts#L340) |
| [A23 A24 X19 X22 X26] a single relation preview preserves direction and applies the requested line and label once | 否 | [tests/workspace-actions.test.ts:369](../tests/workspace-actions.test.ts#L369) |
| [X02 X04 X05 X09] two ambiguous roles are clarified independently and the first binding survives the second choice | 否 | [tests/workspace-actions.test.ts:391](../tests/workspace-actions.test.ts#L391) |
| [A50 X23 X25] cancelling a plan forwards cancellation to its running file owner without closing the partial write | 否 | [tests/workspace-actions.test.ts:418](../tests/workspace-actions.test.ts#L418) |
| [X21 X24 X25] cancellation and document replacement never replay a pending or completed plan | 否 | [tests/workspace-actions.test.ts:448](../tests/workspace-actions.test.ts#L448) |
| [X05 X11] duplicate titles leave only dependent steps waiting while unrelated queries can finish | 否 | [tests/workspace-actions.test.ts:465](../tests/workspace-actions.test.ts#L465) |
| [A65 X19 X22] a workspace document batch waits, applies atomically, and undoes with one history entry | 否 | [tests/workspace-actions.test.ts:484](../tests/workspace-actions.test.ts#L484) |
| [A02 A04 A06 X06 X13] deterministic viewport requests produce one scoped step preserving the explicit ratio | 否 | [tests/workspace-actions.test.ts:511](../tests/workspace-actions.test.ts#L511) |
| workspace phrasing keeps quoted titles intact and treats layout pronouns as selection operands | 否 | [tests/workspace-actions.test.ts:523](../tests/workspace-actions.test.ts#L523) |
| layout uses the IDs captured for the request and preserves the later selection | 否 | [tests/workspace-actions.test.ts:538](../tests/workspace-actions.test.ts#L538) |
| catalog intents share operation and subject vocabulary without executing incomplete or negated requests | 否 | [tests/workspace-actions.test.ts:560](../tests/workspace-actions.test.ts#L560) |
| the same requested switch state is idempotent and reads back the owner state | 否 | [tests/workspace-actions.test.ts:575](../tests/workspace-actions.test.ts#L575) |
| catalog sequences require every clause and keep quoted names and unsupported temporary restoration intact | 否 | [tests/workspace-actions.test.ts:585](../tests/workspace-actions.test.ts#L585) |
| copy aliases bind a selection operand and the owner copies captured IDs after a reselect | 否 | [tests/workspace-actions.test.ts:609](../tests/workspace-actions.test.ts#L609) |
| the retired developer entry is absent while the group manager retains its validated owner command | 否 | [tests/workspace-actions.test.ts:637](../tests/workspace-actions.test.ts#L637) |
| expanded group and connection actions verify owners, reject stale revisions and preserve atomic undo | 否 | [tests/workspace-actions.test.ts:647](../tests/workspace-actions.test.ts#L647) |
| expanded editor, selection and connection label controls return actual owner state | 否 | [tests/workspace-actions.test.ts:679](../tests/workspace-actions.test.ts#L679) |
| captured cut deletes only its original object in one undo and captured paste rejects a replaced clipboard | 否 | [tests/workspace-actions.test.ts:708](../tests/workspace-actions.test.ts#L708) |
| a version-two local save writes a local artifact while the original UI save still uses its owner command | 否 | [tests/workspace-actions.test.ts:731](../tests/workspace-actions.test.ts#L731) |
| local action aliases reject a foreign command and named palette targets survive a later reselect | 否 | [tests/workspace-actions.test.ts:774](../tests/workspace-actions.test.ts#L774) |
| captured duplication places one object set with only internal relations and one undo without replacing the clipboard | 否 | [tests/workspace-actions.test.ts:803](../tests/workspace-actions.test.ts#L803) |
| duplicate contracts reject conflicting placement and lost targets before writing and index links resolve real commands | 否 | [tests/workspace-actions.test.ts:852](../tests/workspace-actions.test.ts#L852) |
| a missing fragment instantiator prevents the complete duplicate transaction | 否 | [tests/workspace-actions.test.ts:878](../tests/workspace-actions.test.ts#L878) |
| local document actions edit the current cloud-backed book through normal owner transactions | 否 | [tests/workspace-actions.test.ts:899](../tests/workspace-actions.test.ts#L899) |

### tests/workspace-persistence.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| session-only UI state is removed while colors, connections and functional preferences persist | 否 | [tests/workspace-persistence.test.ts:15](../tests/workspace-persistence.test.ts#L15) |
| recovery journal filtering drops layout-only transactions and retains mixed functional settings | 否 | [tests/workspace-persistence.test.ts:53](../tests/workspace-persistence.test.ts#L53) |

### tests/workspace-semantic-bridge.test.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| connection label literals cover selected or named incident edges without hiding extra tasks | 否 | [tests/workspace-semantic-bridge.test.ts:28](../tests/workspace-semantic-bridge.test.ts#L28) |
| editor-area aliases route to existing editor actions without granting operations to questions or changing literal titles | 否 | [tests/workspace-semantic-bridge.test.ts:39](../tests/workspace-semantic-bridge.test.ts#L39) |
| an explicit trailing line style is a covered connection parameter and does not need model planning | 否 | [tests/workspace-semantic-bridge.test.ts:48](../tests/workspace-semantic-bridge.test.ts#L48) |
| unknown application imperatives and weak title matches enter operation parsing while questions remain chat | 否 | [tests/workspace-semantic-bridge.test.ts:58](../tests/workspace-semantic-bridge.test.ts#L58) |
| expanded local controls accept independent polite, reveal, state and numeric expressions | 否 | [tests/workspace-semantic-bridge.test.ts:79](../tests/workspace-semantic-bridge.test.ts#L79) |
| endpoint and history variants stay on existing local owners | 否 | [tests/workspace-semantic-bridge.test.ts:104](../tests/workspace-semantic-bridge.test.ts#L104) |
| native main Agent loads a skill, observes actual workspace metadata and opens the real editor through the same tool transcript | 否 | [tests/workspace-semantic-bridge.test.ts:152](../tests/workspace-semantic-bridge.test.ts#L152) |
| model workspace plans execute actual editors and ignore unrelated document changes while protecting referenced objects | 否 | [tests/workspace-semantic-bridge.test.ts:179](../tests/workspace-semantic-bridge.test.ts#L179) |
| requirements retain quoted titles and coordinates and coverage cannot hide a known omitted action | 否 | [tests/workspace-semantic-bridge.test.ts:193](../tests/workspace-semantic-bridge.test.ts#L193) |
| expanded local surface and state expressions compile fully and incomplete compounds cannot run a partial native action | 否 | [tests/workspace-semantic-bridge.test.ts:214](../tests/workspace-semantic-bridge.test.ts#L214) |
| a missing compound clause is corrected once before any editor opens and token usage includes both calls | 否 | [tests/workspace-semantic-bridge.test.ts:243](../tests/workspace-semantic-bridge.test.ts#L243) |
| false coverage and unsupported subclauses stop the whole compound before any workspace mutation | 否 | [tests/workspace-semantic-bridge.test.ts:260](../tests/workspace-semantic-bridge.test.ts#L260) |
| the model observes real metadata and chooses its later editor target without sending bodies or repeating queries | 否 | [tests/workspace-semantic-bridge.test.ts:269](../tests/workspace-semantic-bridge.test.ts#L269) |
| model mapping corrects explicit target substitution before any editor opens | 否 | [tests/workspace-semantic-bridge.test.ts:287](../tests/workspace-semantic-bridge.test.ts#L287) |
| model dependency and existence branches use the existing owner lookup result in one plan | 否 | [tests/workspace-semantic-bridge.test.ts:303](../tests/workspace-semantic-bridge.test.ts#L303) |
| ordinary version-two sequences stop later editors when an earlier target cannot be resolved | 否 | [tests/workspace-semantic-bridge.test.ts:314](../tests/workspace-semantic-bridge.test.ts#L314) |
| opposite existence branches do not depend on a deliberately skipped sibling branch | 否 | [tests/workspace-semantic-bridge.test.ts:329](../tests/workspace-semantic-bridge.test.ts#L329) |
| local pronoun bindings survive real title revalidation and open the same immersive editor without a model | 否 | [tests/workspace-semantic-bridge.test.ts:344](../tests/workspace-semantic-bridge.test.ts#L344) |
| an unsupported local document/workspace combination delegates the whole request without partially opening the editor | 否 | [tests/workspace-semantic-bridge.test.ts:357](../tests/workspace-semantic-bridge.test.ts#L357) |
| observation dependencies remain revision-bound through later model rounds | 否 | [tests/workspace-semantic-bridge.test.ts:367](../tests/workspace-semantic-bridge.test.ts#L367) |
| query feedback is rechecked locally before the final action even when it has no explicit source arguments | 否 | [tests/workspace-semantic-bridge.test.ts:382](../tests/workspace-semantic-bridge.test.ts#L382) |
| repeated queries, invented observations and body-reading observation phases cannot execute mutations | 否 | [tests/workspace-semantic-bridge.test.ts:399](../tests/workspace-semantic-bridge.test.ts#L399) |
| cancellation after an observation stops the continuation before it opens an editor | 否 | [tests/workspace-semantic-bridge.test.ts:415](../tests/workspace-semantic-bridge.test.ts#L415) |
| new observations allow continued planning after correction instead of the former four-call premature exit | 否 | [tests/workspace-semantic-bridge.test.ts:427](../tests/workspace-semantic-bridge.test.ts#L427) |
| a partial real owner plan continues after a model decision without reopening its completed editor | 否 | [tests/workspace-semantic-bridge.test.ts:443](../tests/workspace-semantic-bridge.test.ts#L443) |
| persistent failure stops after one continuation with no progress and cancellation never resumes | 否 | [tests/workspace-semantic-bridge.test.ts:466](../tests/workspace-semantic-bridge.test.ts#L466) |
| document changes during a continuation decision preserve the failed receipt without resuming stale targets | 否 | [tests/workspace-semantic-bridge.test.ts:484](../tests/workspace-semantic-bridge.test.ts#L484) |
| distinct observations eventually stop at the shared request budget before any final mutation | 否 | [tests/workspace-semantic-bridge.test.ts:500](../tests/workspace-semantic-bridge.test.ts#L500) |
| model steps can use the existing 24-step owner limit instead of the former 12-step parsing limit | 否 | [tests/workspace-semantic-bridge.test.ts:510](../tests/workspace-semantic-bridge.test.ts#L510) |
| model interface plans bind only the sender and expose no document directory or assistant ids | 否 | [tests/workspace-semantic-bridge.test.ts:521](../tests/workspace-semantic-bridge.test.ts#L521) |
| captured selection changes and cancellation reject model plans before execution; document edits still require review | 否 | [tests/workspace-semantic-bridge.test.ts:539](../tests/workspace-semantic-bridge.test.ts#L539) |
| membership-only model parsing tolerates concurrent body updates and retains the original body on apply | 否 | [tests/workspace-semantic-bridge.test.ts:561](../tests/workspace-semantic-bridge.test.ts#L561) |
| model auto-execution exposes a stable receipt before dispatch so recovery does not repeat a toggle | 否 | [tests/workspace-semantic-bridge.test.ts:580](../tests/workspace-semantic-bridge.test.ts#L580) |

### e2e/account-persistence-preferences.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| multiple phrases and legacy layout entries remain manageable without a defaults tab | 否 | [e2e/account-persistence-preferences.spec.ts:47](../e2e/account-persistence-preferences.spec.ts#L47) |
| assistant preferences keep switches compact and open a responsive form on demand | 否 | [e2e/account-persistence-preferences.spec.ts:95](../e2e/account-persistence-preferences.spec.ts#L95) |
| assistant phrases are learned from a correction, confirmed in settings, and loaded on another device | 否 | [e2e/account-persistence-preferences.spec.ts:145](../e2e/account-persistence-preferences.spec.ts#L145) |
| three verified horizontal arrangements suggest an account preference without enabling it | 否 | [e2e/account-persistence-preferences.spec.ts:215](../e2e/account-persistence-preferences.spec.ts#L215) |
| personal cadence and retention restore on fresh devices, including disabled and unlimited, without transferring recovery copies | 否 | [e2e/account-persistence-preferences.spec.ts:264](../e2e/account-persistence-preferences.spec.ts#L264) |
| concurrent device preference edits retain local choices until explicit account conflict resolution | 否 | [e2e/account-persistence-preferences.spec.ts:288](../e2e/account-persistence-preferences.spec.ts#L288) |
| a failed account preference write rolls back both local policies and retention cleanup | 否 | [e2e/account-persistence-preferences.spec.ts:305](../e2e/account-persistence-preferences.spec.ts#L305) |

### e2e/ai-visual-system.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| model selector follows the selected name and keeps composer actions visible in narrow windows | 否 | [e2e/ai-visual-system.spec.ts:8](../e2e/ai-visual-system.spec.ts#L8) |
| assistant views share control typography, spacing and section headings | 否 | [e2e/ai-visual-system.spec.ts:56](../e2e/ai-visual-system.spec.ts#L56) |
| assistant controls retain the shared panel foreground in dark appearance | 否 | [e2e/ai-visual-system.spec.ts:105](../e2e/ai-visual-system.spec.ts#L105) |

### e2e/cloud-reauthorization.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `Cloudflare reconnect is reachable ${expiredAtStartup ? 'on expired login' : 'after a control API rejection'} and preserves the local book` | 是 | [e2e/cloud-reauthorization.spec.ts:3](../e2e/cloud-reauthorization.spec.ts#L3) |

### e2e/cloud-storage.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `a local book is saved as a separate named cloud book${failFirstUpload ? ' after a failed upload is retried' : ''}` | 是 | [e2e/cloud-storage.spec.ts:52](../e2e/cloud-storage.spec.ts#L52) |
| real-time book saving uploads changed blocks, survives a held save and reopens complete content | 否 | [e2e/cloud-storage.spec.ts:105](../e2e/cloud-storage.spec.ts#L105) |
| local storage cleanup preserves recovery records, pending drafts and shortcut settings | 否 | [e2e/cloud-storage.spec.ts:131](../e2e/cloud-storage.spec.ts#L131) |
| custom shortcuts restore from the account and edits update a single account record | 否 | [e2e/cloud-storage.spec.ts:149](../e2e/cloud-storage.spec.ts#L149) |
| shortcut debounce queues behind a held cloud refresh without an uncaught nested-dispatch error | 否 | [e2e/cloud-storage.spec.ts:166](../e2e/cloud-storage.spec.ts#L166) |

### e2e/connection-junctions.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `three selected ${title ? 'title' : 'body'} links route by junction side and body arrows appear only at physical inputs` | 是 | [e2e/connection-junctions.spec.ts:54](../e2e/connection-junctions.spec.ts#L54) |
| a right-click adds one movable junction, labels follow its branch and deleting it restores the node connection | 否 | [e2e/connection-junctions.spec.ts:126](../e2e/connection-junctions.spec.ts#L126) |
| `multiple ${outputs ? 'outgoing' : 'incoming'} lines share exactly one junction and deleting its trunk leaves the branches intact` | 是 | [e2e/connection-junctions.spec.ts:158](../e2e/connection-junctions.spec.ts#L158) |
| junction drag snaps to node references and its actions are configurable in shortcut centre | 否 | [e2e/connection-junctions.spec.ts:180](../e2e/connection-junctions.spec.ts#L180) |
| title routes and their text boxes stay dashed before and after shared junction routing | 否 | [e2e/connection-junctions.spec.ts:213](../e2e/connection-junctions.spec.ts#L213) |
| title dashes keep actual gaps and solid arrows, routed junctions face each counterpart horizontally and follow overview visibility | 否 | [e2e/connection-junctions.spec.ts:238](../e2e/connection-junctions.spec.ts#L238) |
| a node can connect into a junction and its separate port can pull out a new connection without moving the point | 否 | [e2e/connection-junctions.spec.ts:293](../e2e/connection-junctions.spec.ts#L293) |

### e2e/connection-presentation.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| Ctrl double click opens a text-box side editor while ordinary double click retains inline editing | 否 | [e2e/connection-presentation.spec.ts:45](../e2e/connection-presentation.spec.ts#L45) |
| `the same ${boxes ? 'box' : 'card'} pair accepts solid and dashed lines without replacing either` | 是 | [e2e/connection-presentation.spec.ts:57](../e2e/connection-presentation.spec.ts#L57) |
| drag previews switch immediately between solid body targets and dashed title targets | 否 | [e2e/connection-presentation.spec.ts:71](../e2e/connection-presentation.spec.ts#L71) |
| `text boxes connect to the ${side} title port and keep their own anchor centred` | 是 | [e2e/connection-presentation.spec.ts:86](../e2e/connection-presentation.spec.ts#L86) |
| same-size node and text-box conversions automatically preserve solid/body and dashed/title attachment | 否 | [e2e/connection-presentation.spec.ts:99](../e2e/connection-presentation.spec.ts#L99) |
| `${titleRoute ? 'dashed' : 'solid'} junction branches enter nodes and text boxes horizontally without a shaft-to-arrow corner` | 是 | [e2e/connection-presentation.spec.ts:120](../e2e/connection-presentation.spec.ts#L120) |
| `junction-to-text-box inherits ${upper ? 'dashed' : 'solid'} style across target regions and arrow reconnection` | 是 | [e2e/connection-presentation.spec.ts:145](../e2e/connection-presentation.spec.ts#L145) |
| `resizing ${id} labels repeatedly, cancelling and dragging nodes leaves interaction usable` | 是 | [e2e/connection-presentation.spec.ts:169](../e2e/connection-presentation.spec.ts#L169) |
| dragging an arrow moves its existing shaft, arrow and label during preview, commits in place and cancels cleanly | 否 | [e2e/connection-presentation.spec.ts:202](../e2e/connection-presentation.spec.ts#L202) |
| `box-to-box uses only the target ${targetUpper ? 'upper' : 'lower'} half when starting in the ${sourceUpper ? 'upper' : 'lower'} half and keeps centred anchors` | 是 | [e2e/connection-presentation.spec.ts:232](../e2e/connection-presentation.spec.ts#L232) |
| `title arrow from ${source === 'a' ? 'card' : 'box'} switches to body and back to title during reconnection` | 是 | [e2e/connection-presentation.spec.ts:253](../e2e/connection-presentation.spec.ts#L253) |
| box-to-box arrow reconnection switches upper and lower target regions live without moving the centre anchor | 否 | [e2e/connection-presentation.spec.ts:277](../e2e/connection-presentation.spec.ts#L277) |
| vertically stacked text-box title links use the same side in preview, after commit, movement, conversion and undo | 否 | [e2e/connection-presentation.spec.ts:297](../e2e/connection-presentation.spec.ts#L297) |

### e2e/critical-workflows.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| book library switches books without the in-canvas unsaved confirmation | 否 | [e2e/critical-workflows.spec.ts:360](../e2e/critical-workflows.spec.ts#L360) |
| starts with governed plugin views and no runtime isolation failure | 否 | [e2e/critical-workflows.spec.ts:488](../e2e/critical-workflows.spec.ts#L488) |
| the brand returns home while cloud sync stays in its governed panel | 否 | [e2e/critical-workflows.spec.ts:503](../e2e/critical-workflows.spec.ts#L503) |
| refresh keeps book data and color preferences but closes every session-only panel | 否 | [e2e/critical-workflows.spec.ts:596](../e2e/critical-workflows.spec.ts#L596) |
| saving a read-only cloud book opens the takeover panel after the failure notice | 否 | [e2e/critical-workflows.spec.ts:631](../e2e/critical-workflows.spec.ts#L631) |
| cloud book names can be edited inline in the library and sync panel | 否 | [e2e/critical-workflows.spec.ts:712](../e2e/critical-workflows.spec.ts#L712) |
| cloud books can be confirmed and deleted from the library and sync panel | 否 | [e2e/critical-workflows.spec.ts:1007](../e2e/critical-workflows.spec.ts#L1007) |
| shell, canvas, editor and AI surfaces keep their visual contract | 否 | [e2e/critical-workflows.spec.ts:1141](../e2e/critical-workflows.spec.ts#L1141) |
| a missing external correction file is exposed as a clickable canvas association item | 否 | [e2e/critical-workflows.spec.ts:1156](../e2e/critical-workflows.spec.ts#L1156) |
| opening another canvas resolves unsaved work before opening the native file picker | 否 | [e2e/critical-workflows.spec.ts:1185](../e2e/critical-workflows.spec.ts#L1185) |
| opening a native book keeps its handle for direct subsequent saves | 否 | [e2e/critical-workflows.spec.ts:1252](../e2e/critical-workflows.spec.ts#L1252) |
| Ctrl+S saves the current book, reuses its native handle, and blocks browser page saving | 否 | [e2e/critical-workflows.spec.ts:1339](../e2e/critical-workflows.spec.ts#L1339) |
| toolbar creation, global undo and redo remain routed and responsive | 否 | [e2e/critical-workflows.spec.ts:1393](../e2e/critical-workflows.spec.ts#L1393) |
| clicking one selected node collapses a multi-selection while dragging preserves it | 否 | [e2e/critical-workflows.spec.ts:1409](../e2e/critical-workflows.spec.ts#L1409) |
| dragging one selected node into AI inserts every selected node reference | 否 | [e2e/critical-workflows.spec.ts:1461](../e2e/critical-workflows.spec.ts#L1461) |
| double-clicking a text node opens the editor without focusing the canvas | 否 | [e2e/critical-workflows.spec.ts:1509](../e2e/critical-workflows.spec.ts#L1509) |
| ordinary and Shift double-clicks arbitrate editor panes and right-side panels | 否 | [e2e/critical-workflows.spec.ts:1522](../e2e/critical-workflows.spec.ts#L1522) |
| node resize shows edge guides and snaps the resized frame to nearby nodes | 否 | [e2e/critical-workflows.spec.ts:1546](../e2e/critical-workflows.spec.ts#L1546) |
| toolbar palette changes only the selected object and opens beside it | 否 | [e2e/critical-workflows.spec.ts:1577](../e2e/critical-workflows.spec.ts#L1577) |
| canvas cards convert to canvas-backed editable text boxes and remember both sizes | 否 | [e2e/critical-workflows.spec.ts:1659](../e2e/critical-workflows.spec.ts#L1659) |
| shortcut center exposes and applies the text-box presentation shortcut | 否 | [e2e/critical-workflows.spec.ts:1856](../e2e/critical-workflows.spec.ts#L1856) |
| title-bar ports create persistent connections on facing left and right title edges | 否 | [e2e/critical-workflows.spec.ts:1881](../e2e/critical-workflows.spec.ts#L1881) |
| overlapping ordinary endpoints keep their port directions and solid target arrow | 否 | [e2e/critical-workflows.spec.ts:2216](../e2e/critical-workflows.spec.ts#L2216) |
| editor text color stays in the editor while canvas previews keep their default ink | 否 | [e2e/critical-workflows.spec.ts:2273](../e2e/critical-workflows.spec.ts#L2273) |
| default editor writing ink automatically follows dark and light paper backgrounds | 否 | [e2e/critical-workflows.spec.ts:2298](../e2e/critical-workflows.spec.ts#L2298) |
| editor undo and redo reload the authoritative revision and remain editable | 否 | [e2e/critical-workflows.spec.ts:2323](../e2e/critical-workflows.spec.ts#L2323) |
| canvas node, editor and selected-node counts use the same visible-character metric | 否 | [e2e/critical-workflows.spec.ts:2343](../e2e/critical-workflows.spec.ts#L2343) |
| dragging selected editor text moves once and undo and redo replay it | 否 | [e2e/critical-workflows.spec.ts:2367](../e2e/critical-workflows.spec.ts#L2367) |
| annotated editor text keeps its annotation through drag, copy, cut and paste | 否 | [e2e/critical-workflows.spec.ts:2385](../e2e/critical-workflows.spec.ts#L2385) |
| dragging selected editor text to another input copies without changing the source | 否 | [e2e/critical-workflows.spec.ts:2435](../e2e/critical-workflows.spec.ts#L2435) |
| selected and whole-canvas replacement remain usable after undo | 否 | [e2e/critical-workflows.spec.ts:2453](../e2e/critical-workflows.spec.ts#L2453) |
| selected and whole-canvas replacement refresh an already open editor | 否 | [e2e/critical-workflows.spec.ts:2519](../e2e/critical-workflows.spec.ts#L2519) |
| current replacement keeps next navigation after the replaced occurrence | 否 | [e2e/critical-workflows.spec.ts:2565](../e2e/critical-workflows.spec.ts#L2565) |
| current replacement keeps previous navigation before the replaced occurrence | 否 | [e2e/critical-workflows.spec.ts:2595](../e2e/critical-workflows.spec.ts#L2595) |
| search navigation highlights title hits and opens the matching body editor | 否 | [e2e/critical-workflows.spec.ts:2624](../e2e/critical-workflows.spec.ts#L2624) |
| dragging selected editor text to the canvas creates a copy without changing the source | 否 | [e2e/critical-workflows.spec.ts:2673](../e2e/critical-workflows.spec.ts#L2673) |
| native fullscreen exit also closes immersive writing when the browser consumes Escape | 否 | [e2e/critical-workflows.spec.ts:2696](../e2e/critical-workflows.spec.ts#L2696) |
| editor opens beside floating tools, renames once and closes without a stuck command | 否 | [e2e/critical-workflows.spec.ts:2733](../e2e/critical-workflows.spec.ts#L2733) |
| completion leaves the caret outside its node link and rapid format changes stay synchronized | 否 | [e2e/critical-workflows.spec.ts:2757](../e2e/critical-workflows.spec.ts#L2757) |
| format brush waits for the final drag range and double click resets all formatting with one undo | 否 | [e2e/critical-workflows.spec.ts:2826](../e2e/critical-workflows.spec.ts#L2826) |
| typing before a formatted range preserves its characters through newlines, paste, IME and reopen | 否 | [e2e/critical-workflows.spec.ts:2896](../e2e/critical-workflows.spec.ts#L2896) |
| styled text stays painted during typing, completion and correction replacement | 否 | [e2e/critical-workflows.spec.ts:2943](../e2e/critical-workflows.spec.ts#L2943) |
| node and text box hover use the selection outline at full size and overview zoom | 否 | [e2e/critical-workflows.spec.ts:3002](../e2e/critical-workflows.spec.ts#L3002) |
| completion follows a multiline caret and Escape dismisses only the active candidate list | 否 | [e2e/critical-workflows.spec.ts:3039](../e2e/critical-workflows.spec.ts#L3039) |
| command palette and Escape close surfaces without leaking shortcuts into editors | 否 | [e2e/critical-workflows.spec.ts:3066](../e2e/critical-workflows.spec.ts#L3066) |
| command palette text follows the luminance of its own panel background | 否 | [e2e/critical-workflows.spec.ts:3088](../e2e/critical-workflows.spec.ts#L3088) |
| governed panels, popup controls and notices follow the panel background luminance | 否 | [e2e/critical-workflows.spec.ts:3124](../e2e/critical-workflows.spec.ts#L3124) |
| global color presets keep canvas strokes adaptive on bright, dark and eye-care backgrounds | 否 | [e2e/critical-workflows.spec.ts:3200](../e2e/critical-workflows.spec.ts#L3200) |
| a custom-color connection uses the shared gray highlight and restores its picker color afterwards | 否 | [e2e/critical-workflows.spec.ts:3270](../e2e/critical-workflows.spec.ts#L3270) |
| global color settings preview, save, undo and redo the connection curve color | 否 | [e2e/critical-workflows.spec.ts:3312](../e2e/critical-workflows.spec.ts#L3312) |
| a selected canvas node creates a visible annotation marker and editor | 否 | [e2e/critical-workflows.spec.ts:3350](../e2e/critical-workflows.spec.ts#L3350) |
| an editor caret creates a visible inline annotation without losing the selection | 否 | [e2e/critical-workflows.spec.ts:3389](../e2e/critical-workflows.spec.ts#L3389) |
| unfinished IME text stays inside its active control until composition commits | 否 | [e2e/critical-workflows.spec.ts:3411](../e2e/critical-workflows.spec.ts#L3411) |
| immersive writing can create and reopen inline annotations without leaving the session | 否 | [e2e/critical-workflows.spec.ts:3448](../e2e/critical-workflows.spec.ts#L3448) |
| immersive line breaks and deletions preserve the writing viewport | 否 | [e2e/critical-workflows.spec.ts:3489](../e2e/critical-workflows.spec.ts#L3489) |
| inline annotation anchors never jump left while ordinary or immersive text is inserted before them | 否 | [e2e/critical-workflows.spec.ts:3525](../e2e/critical-workflows.spec.ts#L3525) |
| a selected group creates a visible annotation pinned to its frame | 否 | [e2e/critical-workflows.spec.ts:3589](../e2e/critical-workflows.spec.ts#L3589) |
| Alt dragging a connected node keeps its existing connection anchored to the original | 否 | [e2e/critical-workflows.spec.ts:3622](../e2e/critical-workflows.spec.ts#L3622) |
| Alt dragging a group duplicates the complete group instead of moving the original | 否 | [e2e/critical-workflows.spec.ts:3676](../e2e/critical-workflows.spec.ts#L3676) |
| independent AI assistants can be selected and deleted from the toolbar menu | 否 | [e2e/critical-workflows.spec.ts:3696](../e2e/critical-workflows.spec.ts#L3696) |
| AI transcript copy keeps the native clipboard and paste stays inside the composer | 否 | [e2e/critical-workflows.spec.ts:3727](../e2e/critical-workflows.spec.ts#L3727) |
| double-clicking the AI conversation scrollbar jumps to the latest conversation | 否 | [e2e/critical-workflows.spec.ts:3761](../e2e/critical-workflows.spec.ts#L3761) |
| AI memory and the unified skills library open through their governed panel actions | 否 | [e2e/critical-workflows.spec.ts:3800](../e2e/critical-workflows.spec.ts#L3800) |
| unsaved books clearly distinguish browser recovery from a real book file | 否 | [e2e/critical-workflows.spec.ts:3834](../e2e/critical-workflows.spec.ts#L3834) |
| AI connection form keeps the routine connection path clear | 否 | [e2e/critical-workflows.spec.ts:3855](../e2e/critical-workflows.spec.ts#L3855) |

### e2e/editor-formatting.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| paragraph formats are independent, caret parameters follow navigation and mixed selections can be unified | 否 | [e2e/editor-formatting.spec.ts:50](../e2e/editor-formatting.spec.ts#L50) |
| terminal blank paragraph can be styled and typed without changing earlier paragraphs | 否 | [e2e/editor-formatting.spec.ts:100](../e2e/editor-formatting.spec.ts#L100) |

### e2e/group-connections.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| double clicking a junction preserves automatic routing and positions while new links still preview | 否 | [e2e/group-connections.spec.ts:67](../e2e/group-connections.spec.ts#L67) |
| `mixed selection moves nodes, a box, a group and a junction together when dragging the ${start}` | 是 | [e2e/group-connections.spec.ts:95](../e2e/group-connections.spec.ts#L95) |
| reconnecting the only dashed group edge keeps its junction line type and updates in place | 否 | [e2e/group-connections.spec.ts:167](../e2e/group-connections.spec.ts#L167) |
| `${kind} drags adopt the junction ${title ? 'dashed' : 'solid'} style during preview and commit in both directions` | 是 | [e2e/group-connections.spec.ts:185](../e2e/group-connections.spec.ts#L185) |
| dragging a routed group leaves its point fixed during preview, commit and undo | 否 | [e2e/group-connections.spec.ts:224](../e2e/group-connections.spec.ts#L224) |
| invisible group ports retain dragging and connect to the upper-left title port inside another group | 否 | [e2e/group-connections.spec.ts:235](../e2e/group-connections.spec.ts#L235) |
| removing a member keeps the group connector on its remaining frame throughout preview and commit | 否 | [e2e/group-connections.spec.ts:248](../e2e/group-connections.spec.ts#L248) |
| `Alt copying a grouped ${textBox ? 'text box' : 'node'} keeps its original group frame and connections fixed throughout preview` | 是 | [e2e/group-connections.spec.ts:274](../e2e/group-connections.spec.ts#L274) |
| Ctrl dragging selected nodes and text boxes adds or removes the whole batch, with cancellation and ordinary Ctrl clicks | 否 | [e2e/group-connections.spec.ts:313](../e2e/group-connections.spec.ts#L313) |
| `title ${side} port stays chosen through preview and commit, then selects the current side beyond the alignment band and undo` | 是 | [e2e/group-connections.spec.ts:356](../e2e/group-connections.spec.ts#L356) |
| groups connect at side midpoints, can receive node/title links and update immediately after member resizing | 否 | [e2e/group-connections.spec.ts:384](../e2e/group-connections.spec.ts#L384) |
| group output can reach an ordinary node or a node title, retaining the correct solid/dashed style | 否 | [e2e/group-connections.spec.ts:425](../e2e/group-connections.spec.ts#L425) |
| `group-to-text-box uses target ${upper ? 'upper' : 'lower'} region and keeps its anchor centred` | 是 | [e2e/group-connections.spec.ts:439](../e2e/group-connections.spec.ts#L439) |
| `group source and target ports retain expanded screen hit areas at ${zoom}% zoom` | 是 | [e2e/group-connections.spec.ts:456](../e2e/group-connections.spec.ts#L456) |
| Alt dragging an entire group displays its copied frame before committing, while the original stays fixed | 否 | [e2e/group-connections.spec.ts:486](../e2e/group-connections.spec.ts#L486) |
| `copying a routed group through ${method} leaves its junction and routed links behind` | 是 | [e2e/group-connections.spec.ts:501](../e2e/group-connections.spec.ts#L501) |

### e2e/helpers/agent-options-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| all skills share five files and one assistant switch without individual tool checkboxes | 否 | [e2e/helpers/agent-options-scenario.ts:15](../e2e/helpers/agent-options-scenario.ts#L15) |
| skill selection preserves memory-owned titles and the settings icon reflects general, selected and open states | 否 | [e2e/helpers/agent-options-scenario.ts:26](../e2e/helpers/agent-options-scenario.ts#L26) |
| bundle editing preserves drafts and imported originals and fits light, narrow and dark views | 否 | [e2e/helpers/agent-options-scenario.ts:38](../e2e/helpers/agent-options-scenario.ts#L38) |
| a user creates and edits natural-language roles, then its custom automation tools create and run a real canvas workflow | 否 | [e2e/helpers/agent-options-scenario.ts:49](../e2e/helpers/agent-options-scenario.ts#L49) |

### e2e/helpers/ai-text-book-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| AI finished TXT renamed to e8 opens, previews links, edits, saves and reopens | 否 | [e2e/helpers/ai-text-book-scenario.ts:9](../e2e/helpers/ai-text-book-scenario.ts#L9) |
| incomplete AI TXT is rejected before replacing the current document | 否 | [e2e/helpers/ai-text-book-scenario.ts:71](../e2e/helpers/ai-text-book-scenario.ts#L71) |

### e2e/helpers/assistant-feedback-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| assistant settings own memory and header identity and references use friendly names at compact widths | 否 | [e2e/helpers/assistant-feedback-scenario.ts:4](../e2e/helpers/assistant-feedback-scenario.ts#L4) |
| local command mode runs explicit commands with workflow tools enabled without any model connection | 否 | [e2e/helpers/assistant-feedback-scenario.ts:23](../e2e/helpers/assistant-feedback-scenario.ts#L23) |
| mixed local creations request missing group members and a specified partition commits and undoes once | 否 | [e2e/helpers/assistant-feedback-scenario.ts:31](../e2e/helpers/assistant-feedback-scenario.ts#L31) |

### e2e/helpers/assistant-flow-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| assistant input and output stay fixed when reverse-dragged and moved across their text nodes | 否 | [e2e/helpers/assistant-flow-scenario.ts:15](../e2e/helpers/assistant-flow-scenario.ts#L15) |

### e2e/helpers/assistant-link-rules-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| assistant task/material/display links switch style by object and ordinary links retain their own style | 否 | [e2e/helpers/assistant-link-rules-scenario.ts:14](../e2e/helpers/assistant-link-rules-scenario.ts#L14) |

### e2e/helpers/canvas-control-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| reported connection labels and new title links keep the original line and use zero model calls | 否 | [e2e/helpers/canvas-control-scenario.ts:38](../e2e/helpers/canvas-control-scenario.ts#L38) |
| Gemini app corrections end on a user turn and continue through actual canvas query results | 否 | [e2e/helpers/canvas-control-scenario.ts:63](../e2e/helpers/canvas-control-scenario.ts#L63) |
| reported editor-area opening and trailing dashed connection stay local with zero tokens and node-only mentions | 否 | [e2e/helpers/canvas-control-scenario.ts:80](../e2e/helpers/canvas-control-scenario.ts#L80) |
| one user goal survives five-call rejection, prepares a missing-edge repair and reaccepts actual results | 否 | [e2e/helpers/canvas-control-scenario.ts:97](../e2e/helpers/canvas-control-scenario.ts#L97) |
| an unterminated native tool stream cannot create a node and retry commits it exactly once | 否 | [e2e/helpers/canvas-control-scenario.ts:126](../e2e/helpers/canvas-control-scenario.ts#L126) |
| workspace native tools load a skill, observe real sizes and open the actual wider card | 否 | [e2e/helpers/canvas-control-scenario.ts:142](../e2e/helpers/canvas-control-scenario.ts#L142) |
| bound prose native submission or JSON compatibility creates one owner-bound card and undoes once | 否 | [e2e/helpers/canvas-control-scenario.ts:178](../e2e/helpers/canvas-control-scenario.ts#L178) |
| general skill loading keeps JSON transport after a model rejects native tools | 否 | [e2e/helpers/canvas-control-scenario.ts:202](../e2e/helpers/canvas-control-scenario.ts#L202) |
| main agent loads a skill then queries and range reads real canvas content before answering | 否 | [e2e/helpers/canvas-control-scenario.ts:225](../e2e/helpers/canvas-control-scenario.ts#L225) |
| per-assistant work options preload a selected skill without sending unsupported reasoning parameters | 否 | [e2e/helpers/canvas-control-scenario.ts:261](../e2e/helpers/canvas-control-scenario.ts#L261) |
| a local skill imports, updates and removes through the options dialog without changing canvas nodes | 否 | [e2e/helpers/canvas-control-scenario.ts:293](../e2e/helpers/canvas-control-scenario.ts#L293) |
| a standard skill ZIP loads reference text only on demand without creating canvas nodes | 否 | [e2e/helpers/canvas-control-scenario.ts:307](../e2e/helpers/canvas-control-scenario.ts#L307) |
| three useful observation rounds continue to the actual editor without the former planning cutoff | 否 | [e2e/helpers/canvas-control-scenario.ts:329](../e2e/helpers/canvas-control-scenario.ts#L329) |
| a single long answer is followed by revision-bound middle readback without altering canvas content | 否 | [e2e/helpers/canvas-control-scenario.ts:361](../e2e/helpers/canvas-control-scenario.ts#L361) |
| long conversation checkpoints survive project export and reopen while original text and canvas controls remain intact | 否 | [e2e/helpers/canvas-control-scenario.ts:392](../e2e/helpers/canvas-control-scenario.ts#L392) |
| reported group and focus phrases execute locally while renamed labels show the real name | 否 | [e2e/helpers/canvas-control-scenario.ts:445](../e2e/helpers/canvas-control-scenario.ts#L445) |
| an authentication error clears the generating bubble and leaves retry available | 否 | [e2e/helpers/canvas-control-scenario.ts:497](../e2e/helpers/canvas-control-scenario.ts#L497) |
| review differences and execution feedback follow real apply undo and redo | 否 | [e2e/helpers/canvas-control-scenario.ts:507](../e2e/helpers/canvas-control-scenario.ts#L507) |
| same-request former and latter references preserve the actual editor target locally | 否 | [e2e/helpers/canvas-control-scenario.ts:532](../e2e/helpers/canvas-control-scenario.ts#L532) |
| parallel local editor targets and unpunctuated immersive dependencies avoid all model calls | 否 | [e2e/helpers/canvas-control-scenario.ts:543](../e2e/helpers/canvas-control-scenario.ts#L543) |
| expanded polite controls and same-request pronouns remain local with real editor state | 否 | [e2e/helpers/canvas-control-scenario.ts:564](../e2e/helpers/canvas-control-scenario.ts#L564) |
| incomplete model coverage is corrected before either editor opens | 否 | [e2e/helpers/canvas-control-scenario.ts:591](../e2e/helpers/canvas-control-scenario.ts#L591) |
| the selected model observes actual sizes before choosing and opening the wider card | 否 | [e2e/helpers/canvas-control-scenario.ts:628](../e2e/helpers/canvas-control-scenario.ts#L628) |
| unrecognized interface wording reaches the selected model once and executes without canvas metadata | 否 | [e2e/helpers/canvas-control-scenario.ts:661](../e2e/helpers/canvas-control-scenario.ts#L661) |
| a weak title lookup reaches model parsing and returns real connection endpoints | 否 | [e2e/helpers/canvas-control-scenario.ts:695](../e2e/helpers/canvas-control-scenario.ts#L695) |
| a real command-like title and a missing explicit target both remain local without paid guessing | 否 | [e2e/helpers/canvas-control-scenario.ts:736](../e2e/helpers/canvas-control-scenario.ts#L736) |
| switching to a configured model and opening the captured selected node use no model | 否 | [e2e/helpers/canvas-control-scenario.ts:752](../e2e/helpers/canvas-control-scenario.ts#L752) |
| simple surface sequences and assistant views execute without model requests | 否 | [e2e/helpers/canvas-control-scenario.ts:792](../e2e/helpers/canvas-control-scenario.ts#L792) |
| simple switches tools and missing-value acknowledgements never call a model | 否 | [e2e/helpers/canvas-control-scenario.ts:824](../e2e/helpers/canvas-control-scenario.ts#L824) |
| settings page instructions execute locally with a configured provider and zero model calls | 否 | [e2e/helpers/canvas-control-scenario.ts:867](../e2e/helpers/canvas-control-scenario.ts#L867) |
| delete-all means canvas nodes and remains a reviewed single undo with zero model calls | 否 | [e2e/helpers/canvas-control-scenario.ts:891](../e2e/helpers/canvas-control-scenario.ts#L891) |
| switching a named card to a text box and entering immersive writing use no model | 否 | [e2e/helpers/canvas-control-scenario.ts:910](../e2e/helpers/canvas-control-scenario.ts#L910) |
| semantic decomposition links a transformed result to a new object without sending unrelated prose | 否 | [e2e/helpers/canvas-control-scenario.ts:930](../e2e/helpers/canvas-control-scenario.ts#L930) |
| independent semantic actions in one clause cannot share one editor operation | 否 | [e2e/helpers/canvas-control-scenario.ts:980](../e2e/helpers/canvas-control-scenario.ts#L980) |
| semantic result dependencies also append to an existing node through review and one undo | 否 | [e2e/helpers/canvas-control-scenario.ts:1009](../e2e/helpers/canvas-control-scenario.ts#L1009) |
| placeholder prose fails before creating an empty or misleading result | 否 | [e2e/helpers/canvas-control-scenario.ts:1051](../e2e/helpers/canvas-control-scenario.ts#L1051) |
| a complete previous rewrite can be put into a new node locally without generating it again | 否 | [e2e/helpers/canvas-control-scenario.ts:1065](../e2e/helpers/canvas-control-scenario.ts#L1065) |
| stopping an active streamed answer closes its model connection and records cancellation | 否 | [e2e/helpers/canvas-control-scenario.ts:1120](../e2e/helpers/canvas-control-scenario.ts#L1120) |
| stopping context preparation remains available after reopening the assistant | 否 | [e2e/helpers/canvas-control-scenario.ts:1157](../e2e/helpers/canvas-control-scenario.ts#L1157) |
| `stopping ${mode} aborts the model request and rejects its late response` | 是 | [e2e/helpers/canvas-control-scenario.ts:1185](../e2e/helpers/canvas-control-scenario.ts#L1185) |
| reported zoom, autosave, shortcut and numbered immersive commands execute through actual owners without model calls | 否 | [e2e/helpers/canvas-control-scenario.ts:1217](../e2e/helpers/canvas-control-scenario.ts#L1217) |
| group management exposes actual names, renaming and member counts | 否 | [e2e/helpers/canvas-control-scenario.ts:1243](../e2e/helpers/canvas-control-scenario.ts#L1243) |
| `local removal from a numbered group handles pending body update ${bodyUpdate} and undoes once` | 是 | [e2e/helpers/canvas-control-scenario.ts:1271](../e2e/helpers/canvas-control-scenario.ts#L1271) |
| reported review supports select all, deselect all, editable titles and collision recovery without partial writes | 否 | [e2e/helpers/canvas-control-scenario.ts:1324](../e2e/helpers/canvas-control-scenario.ts#L1324) |
| semantic fallback uses the chosen model and waits for confirmation while model selection stays beside the composer | 否 | [e2e/helpers/canvas-control-scenario.ts:1371](../e2e/helpers/canvas-control-scenario.ts#L1371) |
| conversational theme names apply all three complete presets locally and the chooser matches the interface | 否 | [e2e/helpers/canvas-control-scenario.ts:1411](../e2e/helpers/canvas-control-scenario.ts#L1411) |
| supported canvas controls keep themes backgrounds and annotations local with a configured model | 否 | [e2e/helpers/canvas-control-scenario.ts:1454](../e2e/helpers/canvas-control-scenario.ts#L1454) |
| writing the last complete answer into a named card is a local operation with zero extra tokens | 否 | [e2e/helpers/canvas-control-scenario.ts:1488](../e2e/helpers/canvas-control-scenario.ts#L1488) |
| the reported character sequence connects the named nodes and writes directly into the role card | 否 | [e2e/helpers/canvas-control-scenario.ts:1523](../e2e/helpers/canvas-control-scenario.ts#L1523) |
| creating a card with prose asks the model only for text and writes the locally bound card | 否 | [e2e/helpers/canvas-control-scenario.ts:1577](../e2e/helpers/canvas-control-scenario.ts#L1577) |
| reported counted grouping keeps outside cards separate and unpunctuated targets receive generated prose | 否 | [e2e/helpers/canvas-control-scenario.ts:1601](../e2e/helpers/canvas-control-scenario.ts#L1601) |
| a delegated biography name is generated once and updates only the bound field on approval | 否 | [e2e/helpers/canvas-control-scenario.ts:1640](../e2e/helpers/canvas-control-scenario.ts#L1640) |
| `reported card batch with ${verb} groups blanks and connects roles offline` | 是 | [e2e/helpers/canvas-control-scenario.ts:1676](../e2e/helpers/canvas-control-scenario.ts#L1676) |
| numbered dashed connections and all-dashed shared junctions use zero cloud tokens | 否 | [e2e/helpers/canvas-control-scenario.ts:1697](../e2e/helpers/canvas-control-scenario.ts#L1697) |
| preview-only layout and status follow-ups remain local through apply and undo | 否 | [e2e/helpers/canvas-control-scenario.ts:1720](../e2e/helpers/canvas-control-scenario.ts#L1720) |
| native assistant actions work offline and reject a changed cut selection | 否 | [e2e/helpers/canvas-control-scenario.ts:1752](../e2e/helpers/canvas-control-scenario.ts#L1752) |
| a distant chosen draft sends one exact version and keeps its first sentence | 否 | [e2e/helpers/canvas-control-scenario.ts:1791](../e2e/helpers/canvas-control-scenario.ts#L1791) |
| implicit card creation creates six cards, a group and five edges locally without duplicates on follow-up | 否 | [e2e/helpers/canvas-control-scenario.ts:1824](../e2e/helpers/canvas-control-scenario.ts#L1824) |
| local language understanding creates both requested cards with zero model calls and chats in one request | 否 | [e2e/helpers/canvas-control-scenario.ts:1858](../e2e/helpers/canvas-control-scenario.ts#L1858) |
| only checked preview items are applied and verified offline | 否 | [e2e/helpers/canvas-control-scenario.ts:1900](../e2e/helpers/canvas-control-scenario.ts#L1900) |
| a typo in a relative layout request uses current named cards and an exact gap after earlier canvas turns | 否 | [e2e/helpers/canvas-control-scenario.ts:1928](../e2e/helpers/canvas-control-scenario.ts#L1928) |
| DeepSeek writes a biography into a uniquely named blank card in one request | 否 | [e2e/helpers/canvas-control-scenario.ts:1971](../e2e/helpers/canvas-control-scenario.ts#L1971) |
| a named nonempty card continues in one request and preserves its previous paragraphs | 否 | [e2e/helpers/canvas-control-scenario.ts:2009](../e2e/helpers/canvas-control-scenario.ts#L2009) |
| bound summaries, field batches and range rewrites each write through one request | 否 | [e2e/helpers/canvas-control-scenario.ts:2045](../e2e/helpers/canvas-control-scenario.ts#L2045) |
| unresolved narrative requests use the current model and a clarification never produces partial writes | 否 | [e2e/helpers/canvas-control-scenario.ts:2107](../e2e/helpers/canvas-control-scenario.ts#L2107) |
| a rejecting model endpoint cannot interfere with a complete local canvas command | 否 | [e2e/helpers/canvas-control-scenario.ts:2128](../e2e/helpers/canvas-control-scenario.ts#L2128) |
| missing descriptive targets stay local and an exact follow-up can rename the real card | 否 | [e2e/helpers/canvas-control-scenario.ts:2143](../e2e/helpers/canvas-control-scenario.ts#L2143) |
| reported all-node layouts run offline without selection and log scope, counts and commit states | 否 | [e2e/helpers/canvas-control-scenario.ts:2162](../e2e/helpers/canvas-control-scenario.ts#L2162) |
| reported character-card writing binds the actual node and puts generated content into its reviewed plan | 否 | [e2e/helpers/canvas-control-scenario.ts:2195](../e2e/helpers/canvas-control-scenario.ts#L2195) |
| creating a character card uses the canvas offline and respects review mode | 否 | [e2e/helpers/canvas-control-scenario.ts:2252](../e2e/helpers/canvas-control-scenario.ts#L2252) |
| real-time operation log distinguishes model wait, pending review, application and undo | 否 | [e2e/helpers/canvas-control-scenario.ts:2291](../e2e/helpers/canvas-control-scenario.ts#L2291) |
| natural character creation keeps the local title and requests only background prose | 否 | [e2e/helpers/canvas-control-scenario.ts:2343](../e2e/helpers/canvas-control-scenario.ts#L2343) |
| mixed text and canvas operations show one preview and undo together | 否 | [e2e/helpers/canvas-control-scenario.ts:2366](../e2e/helpers/canvas-control-scenario.ts#L2366) |
| formal natural memory is reviewed and recorded offline | 否 | [e2e/helpers/canvas-control-scenario.ts:2401](../e2e/helpers/canvas-control-scenario.ts#L2401) |
| natural corrections reach later memory answers as complete versioned original evidence | 否 | [e2e/helpers/canvas-control-scenario.ts:2426](../e2e/helpers/canvas-control-scenario.ts#L2426) |
| named comparison sends both sources and saves the result only after confirmation | 否 | [e2e/helpers/canvas-control-scenario.ts:2460](../e2e/helpers/canvas-control-scenario.ts#L2460) |
| retrieval settings are governed, show honest versions and retain mode without a model connection | 否 | [e2e/helpers/canvas-control-scenario.ts:2492](../e2e/helpers/canvas-control-scenario.ts#L2492) |
| keyword canvas filters resolve and move the same local result set with zero model calls | 否 | [e2e/helpers/canvas-control-scenario.ts:2526](../e2e/helpers/canvas-control-scenario.ts#L2526) |
| a described paragraph is rewritten in place and a short follow-up uses the applied text | 否 | [e2e/helpers/canvas-control-scenario.ts:2544](../e2e/helpers/canvas-control-scenario.ts#L2544) |
| natural group follow-up, bulk presentation and background use local reviewed changes | 否 | [e2e/helpers/canvas-control-scenario.ts:2579](../e2e/helpers/canvas-control-scenario.ts#L2579) |
| flexible arrangement uses a local default gap without sending a title directory | 否 | [e2e/helpers/canvas-control-scenario.ts:2622](../e2e/helpers/canvas-control-scenario.ts#L2622) |
| natural canvas follow-ups use a newly created node and clarify partial titles offline | 否 | [e2e/helpers/canvas-control-scenario.ts:2657](../e2e/helpers/canvas-control-scenario.ts#L2657) |
| natural named connection and follow-ups reuse the preview and work offline without a model | 否 | [e2e/helpers/canvas-control-scenario.ts:2697](../e2e/helpers/canvas-control-scenario.ts#L2697) |
| natural connecting draws offline from named endpoints and from selection, and undoes in one step | 否 | [e2e/helpers/canvas-control-scenario.ts:2747](../e2e/helpers/canvas-control-scenario.ts#L2747) |
| offline duplicate-name choices resume the requested direction and keep the chosen endpoint | 否 | [e2e/helpers/canvas-control-scenario.ts:2788](../e2e/helpers/canvas-control-scenario.ts#L2788) |
| a named canvas query finds the protagonist and a short follow-up changes the real weapon line without model calls | 否 | [e2e/helpers/canvas-control-scenario.ts:2820](../e2e/helpers/canvas-control-scenario.ts#L2820) |
| designing a protagonist fills the selected blank node directly and undo restores the blank node | 否 | [e2e/helpers/canvas-control-scenario.ts:2864](../e2e/helpers/canvas-control-scenario.ts#L2864) |
| paragraph rewrite sends a bound range and applies only the replacement with one undo | 否 | [e2e/helpers/canvas-control-scenario.ts:2891](../e2e/helpers/canvas-control-scenario.ts#L2891) |
| native role follow-ups retain constraints and task totals separate new tasks from retries | 否 | [e2e/helpers/canvas-control-scenario.ts:2922](../e2e/helpers/canvas-control-scenario.ts#L2922) |
| explicit selected-node recolor makes no model call, remains reviewed and undoes normally | 否 | [e2e/helpers/canvas-control-scenario.ts:2953](../e2e/helpers/canvas-control-scenario.ts#L2953) |
| new objects generate directly by default and one undo reverses the whole generated batch | 否 | [e2e/helpers/canvas-control-scenario.ts:2982](../e2e/helpers/canvas-control-scenario.ts#L2982) |
| a 17-operation review scrolls inside a short viewport with apply always visible | 否 | [e2e/helpers/canvas-control-scenario.ts:3000](../e2e/helpers/canvas-control-scenario.ts#L3000) |
| Gemini 404 keeps the selected model and a deliberate model change makes retry use the new endpoint | 否 | [e2e/helpers/canvas-control-scenario.ts:3020](../e2e/helpers/canvas-control-scenario.ts#L3020) |
| a prose response containing canvas actions is rejected without a paid plan repair | 否 | [e2e/helpers/canvas-control-scenario.ts:3054](../e2e/helpers/canvas-control-scenario.ts#L3054) |
| `AI prose ${failure} failure releases its task and allows an explicit retry` | 是 | [e2e/helpers/canvas-control-scenario.ts:3073](../e2e/helpers/canvas-control-scenario.ts#L3073) |
| AI node editing binds the selected object and refuses a review after the user edits it | 否 | [e2e/helpers/canvas-control-scenario.ts:3091](../e2e/helpers/canvas-control-scenario.ts#L3091) |
| AI canvas control reviews a mixed plan, applies once, undoes, saves and reopens | 否 | [e2e/helpers/canvas-control-scenario.ts:3128](../e2e/helpers/canvas-control-scenario.ts#L3128) |

### e2e/helpers/collaboration-execution-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| collaboration budget and actual source trace remain usable through a blocked downstream retry | 否 | [e2e/helpers/collaboration-execution-scenario.ts:14](../e2e/helpers/collaboration-execution-scenario.ts#L14) |

### e2e/helpers/collaboration-loop-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| loop switch repeats revision work, displays verdict history and releases the final consumer only after acceptance | 否 | [e2e/helpers/collaboration-loop-scenario.ts:15](../e2e/helpers/collaboration-loop-scenario.ts#L15) |

### e2e/helpers/collaboration-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| double clicking assistant padding or transparent edge ports reopens the same chat at every detail level | 否 | [e2e/helpers/collaboration-scenario.ts:36](../e2e/helpers/collaboration-scenario.ts#L36) |
| assistant hover keeps the shared text-node frame without a task popup | 否 | [e2e/helpers/collaboration-scenario.ts:50](../e2e/helpers/collaboration-scenario.ts#L50) |
| assistant cards use text-node drag connections, shared names and ordinary Delete with undo | 否 | [e2e/helpers/collaboration-scenario.ts:76](../e2e/helpers/collaboration-scenario.ts#L76) |
| assistant cards wire real text results, scale with the canvas and retain the same chat session | 否 | [e2e/helpers/collaboration-scenario.ts:119](../e2e/helpers/collaboration-scenario.ts#L119) |
| compact run control retries a failed task and publishes its real text result at forty percent | 否 | [e2e/helpers/collaboration-scenario.ts:199](../e2e/helpers/collaboration-scenario.ts#L199) |

### e2e/helpers/cooperative-loop-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| shared input accepts multiple loops and lane captions and grips stay centered above or below after moving cards | 否 | [e2e/helpers/cooperative-loop-scenario.ts:15](../e2e/helpers/cooperative-loop-scenario.ts#L15) |

### e2e/helpers/four-stage-collaboration-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| outline to volume to chapter to prose auto-connects generated text, reads exact sources and survives reopen | 否 | [e2e/helpers/four-stage-collaboration-scenario.ts:39](../e2e/helpers/four-stage-collaboration-scenario.ts#L39) |

### e2e/helpers/group-workflow-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| group ports bind assistant inputs and outputs and downstream waits for published group text | 否 | [e2e/helpers/group-workflow-scenario.ts:16](../e2e/helpers/group-workflow-scenario.ts#L16) |

### e2e/helpers/instruction-experience-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| instruction directory is searchable without an account and follows plugin availability | 否 | [e2e/helpers/instruction-experience-scenario.ts:4](../e2e/helpers/instruction-experience-scenario.ts#L4) |
| large independent creation reports batches and the reported compound request stays under the atomic limit | 否 | [e2e/helpers/instruction-experience-scenario.ts:49](../e2e/helpers/instruction-experience-scenario.ts#L49) |

### e2e/helpers/multi-upstream-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| native multi-upstream fan-in connects both parents and waits before passing both real results | 否 | [e2e/helpers/multi-upstream-scenario.ts:16](../e2e/helpers/multi-upstream-scenario.ts#L16) |

### e2e/helpers/nested-loop-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| local and nested back edges execute inside out and lost capture or Escape cannot leave connecting active | 否 | [e2e/helpers/nested-loop-scenario.ts:15](../e2e/helpers/nested-loop-scenario.ts#L15) |

### e2e/helpers/unified-settings-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| unified assistant settings follow real canvas connections and manage standard skills and share native palette and send controls | 否 | [e2e/helpers/unified-settings-scenario.ts:16](../e2e/helpers/unified-settings-scenario.ts#L16) |

### e2e/helpers/workflow-connections-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| assistant header drops stay solid and visible textbox content flows through native canvas writes | 否 | [e2e/helpers/workflow-connections-scenario.ts:14](../e2e/helpers/workflow-connections-scenario.ts#L14) |

### e2e/helpers/workflow-gates-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `starting an outside consumer preserves its loop gate ${exhausted?'when the reviewer exhausts':'until retry acceptance'}` | 是 | [e2e/helpers/workflow-gates-scenario.ts:30](../e2e/helpers/workflow-gates-scenario.ts#L30) |
| a mutually gated cross-link is rejected and the remaining one-way loops complete normally | 否 | [e2e/helpers/workflow-gates-scenario.ts:47](../e2e/helpers/workflow-gates-scenario.ts#L47) |

### e2e/helpers/workspace-actions-scenario.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| offline named duplication preserves internal relations and the entire copy undoes once | 否 | [e2e/helpers/workspace-actions-scenario.ts:12](../e2e/helpers/workspace-actions-scenario.ts#L12) |
| local sequences compose settings and views and archive the real conversation after commit | 否 | [e2e/helpers/workspace-actions-scenario.ts:52](../e2e/helpers/workspace-actions-scenario.ts#L52) |
| pane ratios bind the open panes for fractional and three-part instructions | 否 | [e2e/helpers/workspace-actions-scenario.ts:88](../e2e/helpers/workspace-actions-scenario.ts#L88) |
| the assistant belongs to the canvas and restores its draft after returning from the library | 否 | [e2e/helpers/workspace-actions-scenario.ts:134](../e2e/helpers/workspace-actions-scenario.ts#L134) |
| developer plan tooling is absent from the command palette | 否 | [e2e/helpers/workspace-actions-scenario.ts:185](../e2e/helpers/workspace-actions-scenario.ts#L185) |
| offline assistant focuses the actual card at exactly 60 percent and opens the minimap | 否 | [e2e/helpers/workspace-actions-scenario.ts:195](../e2e/helpers/workspace-actions-scenario.ts#L195) |

### e2e/junction-horizontal-routing.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| bottom and middle fan-outs use horizontal ports throughout point dragging and undo | 否 | [e2e/junction-horizontal-routing.spec.ts:55](../e2e/junction-horizontal-routing.spec.ts#L55) |
| point plus sits above; outgoing drafts choose left/right and incoming drafts face their source | 否 | [e2e/junction-horizontal-routing.spec.ts:69](../e2e/junction-horizontal-routing.spec.ts#L69) |
| title pairs use left-left when the source is left, and right-right after relative positions reverse | 否 | [e2e/junction-horizontal-routing.spec.ts:97](../e2e/junction-horizontal-routing.spec.ts#L97) |
| a solid input cannot be attached to a dashed junction and rejection leaves the original graph intact | 否 | [e2e/junction-horizontal-routing.spec.ts:113](../e2e/junction-horizontal-routing.spec.ts#L113) |
| junction branches choose facing ports even when dropped on the far-side output, then flip while moving | 否 | [e2e/junction-horizontal-routing.spec.ts:123](../e2e/junction-horizontal-routing.spec.ts#L123) |

### e2e/junction-movement.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| multiple junctions drag and nudge together, retain spacing, undo once and cancel with Escape | 否 | [e2e/junction-movement.spec.ts:33](../e2e/junction-movement.spec.ts#L33) |
| junction release coordinates commit even without a final pointermove, and immediate drags never snap back | 否 | [e2e/junction-movement.spec.ts:57](../e2e/junction-movement.spec.ts#L57) |
| `moving one ${textBox ? 'text box' : 'node'} keeps junctions fixed during preview, commit and undo` | 是 | [e2e/junction-movement.spec.ts:81](../e2e/junction-movement.spec.ts#L81) |
| `copying connected ${textBox ? 'boxes' : 'nodes'} through ${method} leaves routed lines and points behind` | 是 | [e2e/junction-movement.spec.ts:104](../e2e/junction-movement.spec.ts#L104) |
| a junction can leave the culled viewport and return without losing its drag capture | 否 | [e2e/junction-movement.spec.ts:131](../e2e/junction-movement.spec.ts#L131) |

### e2e/junction-smooth-fanout.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| the reported short-wide, tall fan-out has a continuous trunk and shared junction tangents on both sides | 否 | [e2e/junction-smooth-fanout.spec.ts:70](../e2e/junction-smooth-fanout.spec.ts#L70) |
| split-delete-reconnect follows the complete user workflow with the junction on either side | 否 | [e2e/junction-smooth-fanout.spec.ts:87](../e2e/junction-smooth-fanout.spec.ts#L87) |
| point drags switch left/right live and attach to nodes, text boxes and groups without a release jump | 否 | [e2e/junction-smooth-fanout.spec.ts:139](../e2e/junction-smooth-fanout.spec.ts#L139) |
| the four reported solid and dashed layouts use broad curves with a shared junction direction | 否 | [e2e/junction-smooth-fanout.spec.ts:183](../e2e/junction-smooth-fanout.spec.ts#L183) |
| free point drags use the point centre even when all existing legs approach from the opposite side | 否 | [e2e/junction-smooth-fanout.spec.ts:212](../e2e/junction-smooth-fanout.spec.ts#L212) |
| many-to-many paths remain smooth while each branch stays independently selectable and deletable | 否 | [e2e/junction-smooth-fanout.spec.ts:240](../e2e/junction-smooth-fanout.spec.ts#L240) |
| selecting then dragging a junction keeps the last preview after release without rotating its preference | 否 | [e2e/junction-smooth-fanout.spec.ts:263](../e2e/junction-smooth-fanout.spec.ts#L263) |
| a curve near a selected junction can be selected normally without starting direction adjustment | 否 | [e2e/junction-smooth-fanout.spec.ts:296](../e2e/junction-smooth-fanout.spec.ts#L296) |
| `edge panning follows a held ${kind} drag and stops on release` | 是 | [e2e/junction-smooth-fanout.spec.ts:316](../e2e/junction-smooth-fanout.spec.ts#L316) |
| cancelling an edge drag restores its camera and objects without a continuing pan | 否 | [e2e/junction-smooth-fanout.spec.ts:349](../e2e/junction-smooth-fanout.spec.ts#L349) |
| Shift+L connects a node title or text box title to a selected junction and toggles it off | 否 | [e2e/junction-smooth-fanout.spec.ts:363](../e2e/junction-smooth-fanout.spec.ts#L363) |
| global junction color previews, commits and undoes independently; all matching themes remain readable | 否 | [e2e/junction-smooth-fanout.spec.ts:376](../e2e/junction-smooth-fanout.spec.ts#L376) |
| `focus with no selection includes every object and ${oversized ? 'centres oversized contents at the current zoom' : 'fits compact contents'}` | 是 | [e2e/junction-smooth-fanout.spec.ts:404](../e2e/junction-smooth-fanout.spec.ts#L404) |
| 40% overview previews direct hovered links and reveals full selected relationships through junctions | 否 | [e2e/junction-smooth-fanout.spec.ts:416](../e2e/junction-smooth-fanout.spec.ts#L416) |
| repeated clicks cycle overlapping curves without opening text editing and retain multiselect and undo | 否 | [e2e/junction-smooth-fanout.spec.ts:442](../e2e/junction-smooth-fanout.spec.ts#L442) |
| overlap cycling also works in batched rendering and survives deleting one of 601 coincident curves | 否 | [e2e/junction-smooth-fanout.spec.ts:472](../e2e/junction-smooth-fanout.spec.ts#L472) |
| overlapping junction clicks cycle points and a following drag moves the selected point only | 否 | [e2e/junction-smooth-fanout.spec.ts:493](../e2e/junction-smooth-fanout.spec.ts#L493) |
| `junction move and connect controls remain separated at ${level}% and their gap is inert` | 是 | [e2e/junction-smooth-fanout.spec.ts:509](../e2e/junction-smooth-fanout.spec.ts#L509) |
| reference lines and snapping are configurable separately in the shortcut centre | 否 | [e2e/junction-smooth-fanout.spec.ts:528](../e2e/junction-smooth-fanout.spec.ts#L528) |
| `moving a ${title ? 'title' : 'body'} junction close to a node keeps arrow size, line width and dash spacing unchanged` | 是 | [e2e/junction-smooth-fanout.spec.ts:543](../e2e/junction-smooth-fanout.spec.ts#L543) |

### e2e/minimap.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| minimap distinguishes colored node blocks, outlined text boxes and groups, and preserves click navigation | 否 | [e2e/minimap.spec.ts:60](../e2e/minimap.spec.ts#L60) |
| minimap group fills support keyboard focus and disappear when their provider is disabled without hiding nodes | 否 | [e2e/minimap.spec.ts:106](../e2e/minimap.spec.ts#L106) |
| dragging from a block pans live and never focuses; cancelling restores the initial view and releases interaction | 否 | [e2e/minimap.spec.ts:126](../e2e/minimap.spec.ts#L126) |
| minimap can be assigned a shortcut, toggled and hot-disabled without leaving navigation controls | 否 | [e2e/minimap.spec.ts:150](../e2e/minimap.spec.ts#L150) |
| minimap surface and click hints invert with the actual canvas background, including color preview cancellation | 否 | [e2e/minimap.spec.ts:180](../e2e/minimap.spec.ts#L180) |

### e2e/node-unbounded-width.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `${textBox ? 'text box' : 'node'} dragging exceeds the former width limit and undo restores its size` | 是 | [e2e/node-unbounded-width.spec.ts:3](../e2e/node-unbounded-width.spec.ts#L3) |

### e2e/recovery-management.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| single, selected and clear operations preserve current document and undo across restart | 否 | [e2e/recovery-management.spec.ts:48](../e2e/recovery-management.spec.ts#L48) |
| old recovery records paginate and retention is opt-in, confirmed and durable | 否 | [e2e/recovery-management.spec.ts:90](../e2e/recovery-management.spec.ts#L90) |
| deletion releases recovery-only chunks while preserving shared content and personal data | 否 | [e2e/recovery-management.spec.ts:124](../e2e/recovery-management.spec.ts#L124) |

### e2e/rule-import-cancel.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| Escape cancels rule selection before the underlying settings page and it can be reopened | 否 | [e2e/rule-import-cancel.spec.ts:19](../e2e/rule-import-cancel.spec.ts#L19) |
| missing-rule prompt can be dismissed and file chooser cancellation releases the surface | 否 | [e2e/rule-import-cancel.spec.ts:37](../e2e/rule-import-cancel.spec.ts#L37) |
| Escape while reading a selected file prevents a late import from replacing existing rules | 否 | [e2e/rule-import-cancel.spec.ts:55](../e2e/rule-import-cancel.spec.ts#L55) |

### e2e/search-empty-selection.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `search clears a nonmatching selected ${textBox ? 'text box' : 'node'} and automatically navigates to a canvas match` | 是 | [e2e/search-empty-selection.spec.ts:3](../e2e/search-empty-selection.spec.ts#L3) |

### e2e/settings-center.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| settings shares navigation across owner pages and keeps command search independent | 否 | [e2e/settings-center.spec.ts:17](../e2e/settings-center.spec.ts#L17) |
| command preferences filter sources and custom bindings and remove stopped plugin pages | 否 | [e2e/settings-center.spec.ts:55](../e2e/settings-center.spec.ts#L55) |
| narrow screens keep navigation, content, and close controls reachable | 否 | [e2e/settings-center.spec.ts:78](../e2e/settings-center.spec.ts#L78) |

### e2e/startup-recovery.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| startup failure offers non-destructive safe entry and confirmed local recovery cleanup | 否 | [e2e/startup-recovery.spec.ts:77](../e2e/startup-recovery.spec.ts#L77) |

### e2e/toolbar-context-menus.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| `junction remains in its fixed menu slot for ${lines} selected lines and batches into one undo` | 是 | [e2e/toolbar-context-menus.spec.ts:56](../e2e/toolbar-context-menus.spec.ts#L56) |
| connection icon menu toggles body/title separately and adds/removes a selected-line junction with one undo | 否 | [e2e/toolbar-context-menus.spec.ts:86](../e2e/toolbar-context-menus.spec.ts#L86) |
| toolbar hover menu supports keyboard navigation, Escape focus restoration and delayed pointer close | 否 | [e2e/toolbar-context-menus.spec.ts:123](../e2e/toolbar-context-menus.spec.ts#L123) |
| arrangement dropdown has vertical fixed layouts while primary clicks cycle grid horizontal vertical | 否 | [e2e/toolbar-context-menus.spec.ts:138](../e2e/toolbar-context-menus.spec.ts#L138) |
| group icon switches to add or kick directly without a dropdown or dialog | 否 | [e2e/toolbar-context-menus.spec.ts:163](../e2e/toolbar-context-menus.spec.ts#L163) |

### portable-e2e/portable-startup.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| portable recovery management clears historical copies and preserves the current book | 否 | [portable-e2e/portable-startup.spec.ts:7](../portable-e2e/portable-startup.spec.ts#L7) |
| the generated single HTML starts from the library and edits without external assets | 否 | [portable-e2e/portable-startup.spec.ts:27](../portable-e2e/portable-startup.spec.ts#L27) |

### portable-e2e/settings-center.spec.ts

| 场景 | 标题是否动态 | 来源 |
| --- | --- | --- |
| portable settings navigates owner pages, applies dark appearance and closes cleanly | 否 | [portable-e2e/settings-center.spec.ts:5](../portable-e2e/settings-center.spec.ts#L5) |

## 直接 DOM 事件入口

补充 JSX 回调扫描没有单独表示的直接 DOM 监听位置。共享钩子、委托监听和转发回调应结合源文件阅读，不把它们重复计为独立工具。

| 事件 | 目标 | 来源 |
| --- | --- | --- |
| abort | init.signal | [src/core/network-access.ts:213](../src/core/network-access.ts#L213) |
| abort | signal | [src/core/network-access.ts:273](../src/core/network-access.ts#L273) |
| abort | signal | [src/core/plugin-manager.ts:675](../src/core/plugin-manager.ts#L675) |
| abort | task.rootController.signal | [src/core/task-scheduler.ts:201](../src/core/task-scheduler.ts#L201) |
| abort | signal | [src/core/worker-service.ts:90](../src/core/worker-service.ts#L90) |
| message | worker | [src/core/worker-service.ts:135](../src/core/worker-service.ts#L135) |
| error | worker | [src/core/worker-service.ts:136](../src/core/worker-service.ts#L136) |
| messageerror | worker | [src/core/worker-service.ts:137](../src/core/worker-service.ts#L137) |
| scroll | feed | [src/plugins/ai-assistant/AIChatScrollbar.tsx:89](../src/plugins/ai-assistant/AIChatScrollbar.tsx#L89) |
| abort | signal | [src/plugins/ai-assistant/generation-runtime.ts:538](../src/plugins/ai-assistant/generation-runtime.ts#L538) |
| abort | signal | [src/plugins/ai-assistant/model.ts:1612](../src/plugins/ai-assistant/model.ts#L1612) |
| abort | signal | [src/plugins/ai-provider/model.ts:472](../src/plugins/ai-provider/model.ts#L472) |
| abort | signal | [src/plugins/ai-provider/model.ts:519](../src/plugins/ai-provider/model.ts#L519) |
| wheel | surface | [src/plugins/canvas/CanvasSurface.tsx:501](../src/plugins/canvas/CanvasSurface.tsx#L501) |
| pointermove | window | [src/plugins/connections/ConnectionLayer.tsx:616](../src/plugins/connections/ConnectionLayer.tsx#L616) |
| scroll | root | [src/plugins/editor/EditorAssistOverlays.tsx:140](../src/plugins/editor/EditorAssistOverlays.tsx#L140) |
| resize | globalThis | [src/plugins/editor/EditorDock.tsx:650](../src/plugins/editor/EditorDock.tsx#L650) |
| abort | signal | [src/plugins/import-export/file-write-coordinator.ts:48](../src/plugins/import-export/file-write-coordinator.ts#L48) |
| abort | signal | [src/plugins/semantic-provider/model.ts:552](../src/plugins/semantic-provider/model.ts#L552) |
| cancel | input | [src/plugins/text-assist/TextAssistAssociationNotice.tsx:28](../src/plugins/text-assist/TextAssistAssociationNotice.tsx#L28) |
| abort | signal | [src/plugins/text-assist/plugin.ts:1036](../src/plugins/text-assist/plugin.ts#L1036) |
| abort | signal | [src/plugins/text-assist/plugin.ts:1049](../src/plugins/text-assist/plugin.ts#L1049) |
| abort | signal | [src/services/async-control.ts:20](../src/services/async-control.ts#L20) |
| keydown | window | [src/shell/InfiniteCanvasShell.tsx:90](../src/shell/InfiniteCanvasShell.tsx#L90) |
| keyup | window | [src/shell/InfiniteCanvasShell.tsx:91](../src/shell/InfiniteCanvasShell.tsx#L91) |
| blur | window | [src/shell/InfiniteCanvasShell.tsx:92](../src/shell/InfiniteCanvasShell.tsx#L92) |
| keydown | globalThis.document | [src/shell/InfiniteCanvasShell.tsx:173](../src/shell/InfiniteCanvasShell.tsx#L173) |
| keydown | globalThis.document | [src/shell/InfiniteCanvasShell.tsx:174](../src/shell/InfiniteCanvasShell.tsx#L174) |
| fullscreenchange | globalThis.document | [src/shell/InfiniteCanvasShell.tsx:175](../src/shell/InfiniteCanvasShell.tsx#L175) |
| resize | globalThis | [src/shell/InfiniteCanvasShell.tsx:312](../src/shell/InfiniteCanvasShell.tsx#L312) |
| resize | globalThis | [src/ui/FloatingPanel.tsx:76](../src/ui/FloatingPanel.tsx#L76) |
| wheel | element | [src/ui/use-non-passive-wheel.ts:18](../src/ui/use-non-passive-wheel.ts#L18) |
| message | globalThis | [src/workers/builtin.worker.ts:56](../src/workers/builtin.worker.ts#L56) |

## 实际发现的浏览器用例

由本轮 Playwright --list 得到，含循环展开与实际注册的 helper 场景。发现用例不表示执行通过；托管与单 HTML 是不同项目，名称相同也分别保留。

| 形态 | 场景 | 来源 |
| --- | --- | --- |
| hosted | multiple phrases and legacy layout entries remain manageable without a defaults tab | [e2e/account-persistence-preferences.spec.ts:47](../e2e/account-persistence-preferences.spec.ts#L47) |
| hosted | assistant preferences keep switches compact and open a responsive form on demand | [e2e/account-persistence-preferences.spec.ts:95](../e2e/account-persistence-preferences.spec.ts#L95) |
| hosted | assistant phrases are learned from a correction, confirmed in settings, and loaded on another device | [e2e/account-persistence-preferences.spec.ts:145](../e2e/account-persistence-preferences.spec.ts#L145) |
| hosted | three verified horizontal arrangements suggest an account preference without enabling it | [e2e/account-persistence-preferences.spec.ts:215](../e2e/account-persistence-preferences.spec.ts#L215) |
| hosted | personal cadence and retention restore on fresh devices, including disabled and unlimited, without transferring recovery copies | [e2e/account-persistence-preferences.spec.ts:264](../e2e/account-persistence-preferences.spec.ts#L264) |
| hosted | concurrent device preference edits retain local choices until explicit account conflict resolution | [e2e/account-persistence-preferences.spec.ts:288](../e2e/account-persistence-preferences.spec.ts#L288) |
| hosted | a failed account preference write rolls back both local policies and retention cleanup | [e2e/account-persistence-preferences.spec.ts:305](../e2e/account-persistence-preferences.spec.ts#L305) |
| hosted | shared input accepts multiple loops and lane captions and grips stay centered above or below after moving cards | [e2e/helpers/cooperative-loop-scenario.ts:15](../e2e/helpers/cooperative-loop-scenario.ts#L15) |
| hosted | loop switch repeats revision work, displays verdict history and releases the final consumer only after acceptance | [e2e/helpers/collaboration-loop-scenario.ts:15](../e2e/helpers/collaboration-loop-scenario.ts#L15) |
| hosted | local and nested back edges execute inside out and lost capture or Escape cannot leave connecting active | [e2e/helpers/nested-loop-scenario.ts:15](../e2e/helpers/nested-loop-scenario.ts#L15) |
| hosted | starting an outside consumer preserves its loop gate until retry acceptance | [e2e/helpers/workflow-gates-scenario.ts:30](../e2e/helpers/workflow-gates-scenario.ts#L30) |
| hosted | starting an outside consumer preserves its loop gate when the reviewer exhausts | [e2e/helpers/workflow-gates-scenario.ts:30](../e2e/helpers/workflow-gates-scenario.ts#L30) |
| hosted | a mutually gated cross-link is rejected and the remaining one-way loops complete normally | [e2e/helpers/workflow-gates-scenario.ts:47](../e2e/helpers/workflow-gates-scenario.ts#L47) |
| hosted | native multi-upstream fan-in connects both parents and waits before passing both real results | [e2e/helpers/multi-upstream-scenario.ts:16](../e2e/helpers/multi-upstream-scenario.ts#L16) |
| hosted | outline to volume to chapter to prose auto-connects generated text, reads exact sources and survives reopen | [e2e/helpers/four-stage-collaboration-scenario.ts:39](../e2e/helpers/four-stage-collaboration-scenario.ts#L39) |
| hosted | assistant header drops stay solid and visible textbox content flows through native canvas writes | [e2e/helpers/workflow-connections-scenario.ts:14](../e2e/helpers/workflow-connections-scenario.ts#L14) |
| hosted | group ports bind assistant inputs and outputs and downstream waits for published group text | [e2e/helpers/group-workflow-scenario.ts:16](../e2e/helpers/group-workflow-scenario.ts#L16) |
| hosted | assistant input and output stay fixed when reverse-dragged and moved across their text nodes | [e2e/helpers/assistant-flow-scenario.ts:15](../e2e/helpers/assistant-flow-scenario.ts#L15) |
| hosted | collaboration budget and actual source trace remain usable through a blocked downstream retry | [e2e/helpers/collaboration-execution-scenario.ts:14](../e2e/helpers/collaboration-execution-scenario.ts#L14) |
| hosted | double clicking assistant padding or transparent edge ports reopens the same chat at every detail level | [e2e/helpers/collaboration-scenario.ts:36](../e2e/helpers/collaboration-scenario.ts#L36) |
| hosted | assistant hover keeps the shared text-node frame without a task popup | [e2e/helpers/collaboration-scenario.ts:50](../e2e/helpers/collaboration-scenario.ts#L50) |
| hosted | assistant cards use text-node drag connections, shared names and ordinary Delete with undo | [e2e/helpers/collaboration-scenario.ts:76](../e2e/helpers/collaboration-scenario.ts#L76) |
| hosted | assistant cards wire real text results, scale with the canvas and retain the same chat session | [e2e/helpers/collaboration-scenario.ts:119](../e2e/helpers/collaboration-scenario.ts#L119) |
| hosted | compact run control retries a failed task and publishes its real text result at forty percent | [e2e/helpers/collaboration-scenario.ts:199](../e2e/helpers/collaboration-scenario.ts#L199) |
| hosted | AI finished TXT renamed to e8 opens, previews links, edits, saves and reopens | [e2e/helpers/ai-text-book-scenario.ts:9](../e2e/helpers/ai-text-book-scenario.ts#L9) |
| hosted | incomplete AI TXT is rejected before replacing the current document | [e2e/helpers/ai-text-book-scenario.ts:71](../e2e/helpers/ai-text-book-scenario.ts#L71) |
| hosted | unified assistant settings follow real canvas connections and manage standard skills and share native palette and send controls | [e2e/helpers/unified-settings-scenario.ts:16](../e2e/helpers/unified-settings-scenario.ts#L16) |
| hosted | all skills share five files and one assistant switch without individual tool checkboxes | [e2e/helpers/agent-options-scenario.ts:15](../e2e/helpers/agent-options-scenario.ts#L15) |
| hosted | skill selection preserves memory-owned titles and the settings icon reflects general, selected and open states | [e2e/helpers/agent-options-scenario.ts:26](../e2e/helpers/agent-options-scenario.ts#L26) |
| hosted | bundle editing preserves drafts and imported originals and fits light, narrow and dark views | [e2e/helpers/agent-options-scenario.ts:38](../e2e/helpers/agent-options-scenario.ts#L38) |
| hosted | a user creates and edits natural-language roles, then its custom automation tools create and run a real canvas workflow | [e2e/helpers/agent-options-scenario.ts:49](../e2e/helpers/agent-options-scenario.ts#L49) |
| hosted | model selector follows the selected name and keeps composer actions visible in narrow windows | [e2e/ai-visual-system.spec.ts:8](../e2e/ai-visual-system.spec.ts#L8) |
| hosted | assistant views share control typography, spacing and section headings | [e2e/ai-visual-system.spec.ts:56](../e2e/ai-visual-system.spec.ts#L56) |
| hosted | assistant controls retain the shared panel foreground in dark appearance | [e2e/ai-visual-system.spec.ts:105](../e2e/ai-visual-system.spec.ts#L105) |
| hosted | assistant settings own memory and header identity and references use friendly names at compact widths | [e2e/helpers/assistant-feedback-scenario.ts:4](../e2e/helpers/assistant-feedback-scenario.ts#L4) |
| hosted | local command mode runs explicit commands with workflow tools enabled without any model connection | [e2e/helpers/assistant-feedback-scenario.ts:23](../e2e/helpers/assistant-feedback-scenario.ts#L23) |
| hosted | mixed local creations request missing group members and a specified partition commits and undoes once | [e2e/helpers/assistant-feedback-scenario.ts:31](../e2e/helpers/assistant-feedback-scenario.ts#L31) |
| hosted | assistant task/material/display links switch style by object and ordinary links retain their own style | [e2e/helpers/assistant-link-rules-scenario.ts:14](../e2e/helpers/assistant-link-rules-scenario.ts#L14) |
| hosted | reported connection labels and new title links keep the original line and use zero model calls | [e2e/helpers/canvas-control-scenario.ts:38](../e2e/helpers/canvas-control-scenario.ts#L38) |
| hosted | Gemini app corrections end on a user turn and continue through actual canvas query results | [e2e/helpers/canvas-control-scenario.ts:63](../e2e/helpers/canvas-control-scenario.ts#L63) |
| hosted | reported editor-area opening and trailing dashed connection stay local with zero tokens and node-only mentions | [e2e/helpers/canvas-control-scenario.ts:80](../e2e/helpers/canvas-control-scenario.ts#L80) |
| hosted | one user goal survives five-call rejection, prepares a missing-edge repair and reaccepts actual results | [e2e/helpers/canvas-control-scenario.ts:97](../e2e/helpers/canvas-control-scenario.ts#L97) |
| hosted | an unterminated native tool stream cannot create a node and retry commits it exactly once | [e2e/helpers/canvas-control-scenario.ts:126](../e2e/helpers/canvas-control-scenario.ts#L126) |
| hosted | workspace native tools load a skill, observe real sizes and open the actual wider card | [e2e/helpers/canvas-control-scenario.ts:142](../e2e/helpers/canvas-control-scenario.ts#L142) |
| hosted | bound prose native submission or JSON compatibility creates one owner-bound card and undoes once | [e2e/helpers/canvas-control-scenario.ts:178](../e2e/helpers/canvas-control-scenario.ts#L178) |
| hosted | general skill loading keeps JSON transport after a model rejects native tools | [e2e/helpers/canvas-control-scenario.ts:202](../e2e/helpers/canvas-control-scenario.ts#L202) |
| hosted | main agent loads a skill then queries and range reads real canvas content before answering | [e2e/helpers/canvas-control-scenario.ts:225](../e2e/helpers/canvas-control-scenario.ts#L225) |
| hosted | per-assistant work options preload a selected skill without sending unsupported reasoning parameters | [e2e/helpers/canvas-control-scenario.ts:261](../e2e/helpers/canvas-control-scenario.ts#L261) |
| hosted | a local skill imports, updates and removes through the options dialog without changing canvas nodes | [e2e/helpers/canvas-control-scenario.ts:293](../e2e/helpers/canvas-control-scenario.ts#L293) |
| hosted | a standard skill ZIP loads reference text only on demand without creating canvas nodes | [e2e/helpers/canvas-control-scenario.ts:307](../e2e/helpers/canvas-control-scenario.ts#L307) |
| hosted | three useful observation rounds continue to the actual editor without the former planning cutoff | [e2e/helpers/canvas-control-scenario.ts:329](../e2e/helpers/canvas-control-scenario.ts#L329) |
| hosted | a single long answer is followed by revision-bound middle readback without altering canvas content | [e2e/helpers/canvas-control-scenario.ts:361](../e2e/helpers/canvas-control-scenario.ts#L361) |
| hosted | long conversation checkpoints survive project export and reopen while original text and canvas controls remain intact | [e2e/helpers/canvas-control-scenario.ts:392](../e2e/helpers/canvas-control-scenario.ts#L392) |
| hosted | reported group and focus phrases execute locally while renamed labels show the real name | [e2e/helpers/canvas-control-scenario.ts:445](../e2e/helpers/canvas-control-scenario.ts#L445) |
| hosted | an authentication error clears the generating bubble and leaves retry available | [e2e/helpers/canvas-control-scenario.ts:497](../e2e/helpers/canvas-control-scenario.ts#L497) |
| hosted | review differences and execution feedback follow real apply undo and redo | [e2e/helpers/canvas-control-scenario.ts:507](../e2e/helpers/canvas-control-scenario.ts#L507) |
| hosted | same-request former and latter references preserve the actual editor target locally | [e2e/helpers/canvas-control-scenario.ts:532](../e2e/helpers/canvas-control-scenario.ts#L532) |
| hosted | parallel local editor targets and unpunctuated immersive dependencies avoid all model calls | [e2e/helpers/canvas-control-scenario.ts:543](../e2e/helpers/canvas-control-scenario.ts#L543) |
| hosted | expanded polite controls and same-request pronouns remain local with real editor state | [e2e/helpers/canvas-control-scenario.ts:564](../e2e/helpers/canvas-control-scenario.ts#L564) |
| hosted | incomplete model coverage is corrected before either editor opens | [e2e/helpers/canvas-control-scenario.ts:591](../e2e/helpers/canvas-control-scenario.ts#L591) |
| hosted | the selected model observes actual sizes before choosing and opening the wider card | [e2e/helpers/canvas-control-scenario.ts:628](../e2e/helpers/canvas-control-scenario.ts#L628) |
| hosted | unrecognized interface wording reaches the selected model once and executes without canvas metadata | [e2e/helpers/canvas-control-scenario.ts:661](../e2e/helpers/canvas-control-scenario.ts#L661) |
| hosted | a weak title lookup reaches model parsing and returns real connection endpoints | [e2e/helpers/canvas-control-scenario.ts:695](../e2e/helpers/canvas-control-scenario.ts#L695) |
| hosted | a real command-like title and a missing explicit target both remain local without paid guessing | [e2e/helpers/canvas-control-scenario.ts:736](../e2e/helpers/canvas-control-scenario.ts#L736) |
| hosted | switching to a configured model and opening the captured selected node use no model | [e2e/helpers/canvas-control-scenario.ts:752](../e2e/helpers/canvas-control-scenario.ts#L752) |
| hosted | simple surface sequences and assistant views execute without model requests | [e2e/helpers/canvas-control-scenario.ts:792](../e2e/helpers/canvas-control-scenario.ts#L792) |
| hosted | simple switches tools and missing-value acknowledgements never call a model | [e2e/helpers/canvas-control-scenario.ts:824](../e2e/helpers/canvas-control-scenario.ts#L824) |
| hosted | settings page instructions execute locally with a configured provider and zero model calls | [e2e/helpers/canvas-control-scenario.ts:867](../e2e/helpers/canvas-control-scenario.ts#L867) |
| hosted | delete-all means canvas nodes and remains a reviewed single undo with zero model calls | [e2e/helpers/canvas-control-scenario.ts:891](../e2e/helpers/canvas-control-scenario.ts#L891) |
| hosted | switching a named card to a text box and entering immersive writing use no model | [e2e/helpers/canvas-control-scenario.ts:910](../e2e/helpers/canvas-control-scenario.ts#L910) |
| hosted | semantic decomposition links a transformed result to a new object without sending unrelated prose | [e2e/helpers/canvas-control-scenario.ts:930](../e2e/helpers/canvas-control-scenario.ts#L930) |
| hosted | independent semantic actions in one clause cannot share one editor operation | [e2e/helpers/canvas-control-scenario.ts:980](../e2e/helpers/canvas-control-scenario.ts#L980) |
| hosted | semantic result dependencies also append to an existing node through review and one undo | [e2e/helpers/canvas-control-scenario.ts:1009](../e2e/helpers/canvas-control-scenario.ts#L1009) |
| hosted | placeholder prose fails before creating an empty or misleading result | [e2e/helpers/canvas-control-scenario.ts:1051](../e2e/helpers/canvas-control-scenario.ts#L1051) |
| hosted | a complete previous rewrite can be put into a new node locally without generating it again | [e2e/helpers/canvas-control-scenario.ts:1065](../e2e/helpers/canvas-control-scenario.ts#L1065) |
| hosted | rewrite into a named new node generates only prose and creates an undoable result: rewrite-first | [e2e/helpers/canvas-control-scenario.ts:1085](../e2e/helpers/canvas-control-scenario.ts#L1085) |
| hosted | rewrite into a named new node generates only prose and creates an undoable result: create-first | [e2e/helpers/canvas-control-scenario.ts:1085](../e2e/helpers/canvas-control-scenario.ts#L1085) |
| hosted | rewrite into a named new node generates only prose and creates an undoable result: fill-without-title | [e2e/helpers/canvas-control-scenario.ts:1085](../e2e/helpers/canvas-control-scenario.ts#L1085) |
| hosted | rewrite into a named new node generates only prose and creates an undoable result: created-first | [e2e/helpers/canvas-control-scenario.ts:1085](../e2e/helpers/canvas-control-scenario.ts#L1085) |
| hosted | rewrite into a named new node generates only prose and creates an undoable result: created-body-field | [e2e/helpers/canvas-control-scenario.ts:1085](../e2e/helpers/canvas-control-scenario.ts#L1085) |
| hosted | stopping an active streamed answer closes its model connection and records cancellation | [e2e/helpers/canvas-control-scenario.ts:1120](../e2e/helpers/canvas-control-scenario.ts#L1120) |
| hosted | stopping context preparation remains available after reopening the assistant | [e2e/helpers/canvas-control-scenario.ts:1157](../e2e/helpers/canvas-control-scenario.ts#L1157) |
| hosted | stopping answer aborts the model request and rejects its late response | [e2e/helpers/canvas-control-scenario.ts:1185](../e2e/helpers/canvas-control-scenario.ts#L1185) |
| hosted | stopping planning aborts the model request and rejects its late response | [e2e/helpers/canvas-control-scenario.ts:1185](../e2e/helpers/canvas-control-scenario.ts#L1185) |
| hosted | reported zoom, autosave, shortcut and numbered immersive commands execute through actual owners without model calls | [e2e/helpers/canvas-control-scenario.ts:1217](../e2e/helpers/canvas-control-scenario.ts#L1217) |
| hosted | group management exposes actual names, renaming and member counts | [e2e/helpers/canvas-control-scenario.ts:1243](../e2e/helpers/canvas-control-scenario.ts#L1243) |
| hosted | local removal from a numbered group handles pending body update false and undoes once | [e2e/helpers/canvas-control-scenario.ts:1271](../e2e/helpers/canvas-control-scenario.ts#L1271) |
| hosted | local removal from a numbered group handles pending body update true and undoes once | [e2e/helpers/canvas-control-scenario.ts:1271](../e2e/helpers/canvas-control-scenario.ts#L1271) |
| hosted | reported review supports select all, deselect all, editable titles and collision recovery without partial writes | [e2e/helpers/canvas-control-scenario.ts:1324](../e2e/helpers/canvas-control-scenario.ts#L1324) |
| hosted | semantic fallback uses the chosen model and waits for confirmation while model selection stays beside the composer | [e2e/helpers/canvas-control-scenario.ts:1371](../e2e/helpers/canvas-control-scenario.ts#L1371) |
| hosted | conversational theme names apply all three complete presets locally and the chooser matches the interface | [e2e/helpers/canvas-control-scenario.ts:1411](../e2e/helpers/canvas-control-scenario.ts#L1411) |
| hosted | supported canvas controls keep themes backgrounds and annotations local with a configured model | [e2e/helpers/canvas-control-scenario.ts:1454](../e2e/helpers/canvas-control-scenario.ts#L1454) |
| hosted | writing the last complete answer into a named card is a local operation with zero extra tokens | [e2e/helpers/canvas-control-scenario.ts:1488](../e2e/helpers/canvas-control-scenario.ts#L1488) |
| hosted | the reported character sequence connects the named nodes and writes directly into the role card | [e2e/helpers/canvas-control-scenario.ts:1523](../e2e/helpers/canvas-control-scenario.ts#L1523) |
| hosted | creating a card with prose asks the model only for text and writes the locally bound card | [e2e/helpers/canvas-control-scenario.ts:1577](../e2e/helpers/canvas-control-scenario.ts#L1577) |
| hosted | reported counted grouping keeps outside cards separate and unpunctuated targets receive generated prose | [e2e/helpers/canvas-control-scenario.ts:1601](../e2e/helpers/canvas-control-scenario.ts#L1601) |
| hosted | a delegated biography name is generated once and updates only the bound field on approval | [e2e/helpers/canvas-control-scenario.ts:1640](../e2e/helpers/canvas-control-scenario.ts#L1640) |
| hosted | reported card batch with 造 groups blanks and connects roles offline | [e2e/helpers/canvas-control-scenario.ts:1676](../e2e/helpers/canvas-control-scenario.ts#L1676) |
| hosted | reported card batch with 建 groups blanks and connects roles offline | [e2e/helpers/canvas-control-scenario.ts:1676](../e2e/helpers/canvas-control-scenario.ts#L1676) |
| hosted | reported card batch with 新建 groups blanks and connects roles offline | [e2e/helpers/canvas-control-scenario.ts:1676](../e2e/helpers/canvas-control-scenario.ts#L1676) |
| hosted | reported card batch with 创建 groups blanks and connects roles offline | [e2e/helpers/canvas-control-scenario.ts:1676](../e2e/helpers/canvas-control-scenario.ts#L1676) |
| hosted | numbered dashed connections and all-dashed shared junctions use zero cloud tokens | [e2e/helpers/canvas-control-scenario.ts:1697](../e2e/helpers/canvas-control-scenario.ts#L1697) |
| hosted | preview-only layout and status follow-ups remain local through apply and undo | [e2e/helpers/canvas-control-scenario.ts:1720](../e2e/helpers/canvas-control-scenario.ts#L1720) |
| hosted | native assistant actions work offline and reject a changed cut selection | [e2e/helpers/canvas-control-scenario.ts:1752](../e2e/helpers/canvas-control-scenario.ts#L1752) |
| hosted | a distant chosen draft sends one exact version and keeps its first sentence | [e2e/helpers/canvas-control-scenario.ts:1791](../e2e/helpers/canvas-control-scenario.ts#L1791) |
| hosted | implicit card creation creates six cards, a group and five edges locally without duplicates on follow-up | [e2e/helpers/canvas-control-scenario.ts:1824](../e2e/helpers/canvas-control-scenario.ts#L1824) |
| hosted | local language understanding creates both requested cards with zero model calls and chats in one request | [e2e/helpers/canvas-control-scenario.ts:1858](../e2e/helpers/canvas-control-scenario.ts#L1858) |
| hosted | only checked preview items are applied and verified offline | [e2e/helpers/canvas-control-scenario.ts:1900](../e2e/helpers/canvas-control-scenario.ts#L1900) |
| hosted | a typo in a relative layout request uses current named cards and an exact gap after earlier canvas turns | [e2e/helpers/canvas-control-scenario.ts:1928](../e2e/helpers/canvas-control-scenario.ts#L1928) |
| hosted | DeepSeek writes a biography into a uniquely named blank card in one request | [e2e/helpers/canvas-control-scenario.ts:1971](../e2e/helpers/canvas-control-scenario.ts#L1971) |
| hosted | a named nonempty card continues in one request and preserves its previous paragraphs | [e2e/helpers/canvas-control-scenario.ts:2009](../e2e/helpers/canvas-control-scenario.ts#L2009) |
| hosted | bound summaries, field batches and range rewrites each write through one request | [e2e/helpers/canvas-control-scenario.ts:2045](../e2e/helpers/canvas-control-scenario.ts#L2045) |
| hosted | unresolved narrative requests use the current model and a clarification never produces partial writes | [e2e/helpers/canvas-control-scenario.ts:2107](../e2e/helpers/canvas-control-scenario.ts#L2107) |
| hosted | a rejecting model endpoint cannot interfere with a complete local canvas command | [e2e/helpers/canvas-control-scenario.ts:2128](../e2e/helpers/canvas-control-scenario.ts#L2128) |
| hosted | missing descriptive targets stay local and an exact follow-up can rename the real card | [e2e/helpers/canvas-control-scenario.ts:2143](../e2e/helpers/canvas-control-scenario.ts#L2143) |
| hosted | reported all-node layouts run offline without selection and log scope, counts and commit states | [e2e/helpers/canvas-control-scenario.ts:2162](../e2e/helpers/canvas-control-scenario.ts#L2162) |
| hosted | reported character-card writing binds the actual node and puts generated content into its reviewed plan | [e2e/helpers/canvas-control-scenario.ts:2195](../e2e/helpers/canvas-control-scenario.ts#L2195) |
| hosted | creating a character card uses the canvas offline and respects review mode | [e2e/helpers/canvas-control-scenario.ts:2252](../e2e/helpers/canvas-control-scenario.ts#L2252) |
| hosted | real-time operation log distinguishes model wait, pending review, application and undo | [e2e/helpers/canvas-control-scenario.ts:2291](../e2e/helpers/canvas-control-scenario.ts#L2291) |
| hosted | natural character creation keeps the local title and requests only background prose | [e2e/helpers/canvas-control-scenario.ts:2343](../e2e/helpers/canvas-control-scenario.ts#L2343) |
| hosted | mixed text and canvas operations show one preview and undo together | [e2e/helpers/canvas-control-scenario.ts:2366](../e2e/helpers/canvas-control-scenario.ts#L2366) |
| hosted | formal natural memory is reviewed and recorded offline | [e2e/helpers/canvas-control-scenario.ts:2401](../e2e/helpers/canvas-control-scenario.ts#L2401) |
| hosted | natural corrections reach later memory answers as complete versioned original evidence | [e2e/helpers/canvas-control-scenario.ts:2426](../e2e/helpers/canvas-control-scenario.ts#L2426) |
| hosted | named comparison sends both sources and saves the result only after confirmation | [e2e/helpers/canvas-control-scenario.ts:2460](../e2e/helpers/canvas-control-scenario.ts#L2460) |
| hosted | retrieval settings are governed, show honest versions and retain mode without a model connection | [e2e/helpers/canvas-control-scenario.ts:2492](../e2e/helpers/canvas-control-scenario.ts#L2492) |
| hosted | keyword canvas filters resolve and move the same local result set with zero model calls | [e2e/helpers/canvas-control-scenario.ts:2526](../e2e/helpers/canvas-control-scenario.ts#L2526) |
| hosted | a described paragraph is rewritten in place and a short follow-up uses the applied text | [e2e/helpers/canvas-control-scenario.ts:2544](../e2e/helpers/canvas-control-scenario.ts#L2544) |
| hosted | natural group follow-up, bulk presentation and background use local reviewed changes | [e2e/helpers/canvas-control-scenario.ts:2579](../e2e/helpers/canvas-control-scenario.ts#L2579) |
| hosted | flexible arrangement uses a local default gap without sending a title directory | [e2e/helpers/canvas-control-scenario.ts:2622](../e2e/helpers/canvas-control-scenario.ts#L2622) |
| hosted | natural canvas follow-ups use a newly created node and clarify partial titles offline | [e2e/helpers/canvas-control-scenario.ts:2657](../e2e/helpers/canvas-control-scenario.ts#L2657) |
| hosted | natural named connection and follow-ups reuse the preview and work offline without a model | [e2e/helpers/canvas-control-scenario.ts:2697](../e2e/helpers/canvas-control-scenario.ts#L2697) |
| hosted | natural connecting draws offline from named endpoints and from selection, and undoes in one step | [e2e/helpers/canvas-control-scenario.ts:2747](../e2e/helpers/canvas-control-scenario.ts#L2747) |
| hosted | offline duplicate-name choices resume the requested direction and keep the chosen endpoint | [e2e/helpers/canvas-control-scenario.ts:2788](../e2e/helpers/canvas-control-scenario.ts#L2788) |
| hosted | a named canvas query finds the protagonist and a short follow-up changes the real weapon line without model calls | [e2e/helpers/canvas-control-scenario.ts:2820](../e2e/helpers/canvas-control-scenario.ts#L2820) |
| hosted | designing a protagonist fills the selected blank node directly and undo restores the blank node | [e2e/helpers/canvas-control-scenario.ts:2864](../e2e/helpers/canvas-control-scenario.ts#L2864) |
| hosted | paragraph rewrite sends a bound range and applies only the replacement with one undo | [e2e/helpers/canvas-control-scenario.ts:2891](../e2e/helpers/canvas-control-scenario.ts#L2891) |
| hosted | native role follow-ups retain constraints and task totals separate new tasks from retries | [e2e/helpers/canvas-control-scenario.ts:2922](../e2e/helpers/canvas-control-scenario.ts#L2922) |
| hosted | explicit selected-node recolor makes no model call, remains reviewed and undoes normally | [e2e/helpers/canvas-control-scenario.ts:2953](../e2e/helpers/canvas-control-scenario.ts#L2953) |
| hosted | new objects generate directly by default and one undo reverses the whole generated batch | [e2e/helpers/canvas-control-scenario.ts:2982](../e2e/helpers/canvas-control-scenario.ts#L2982) |
| hosted | a 17-operation review scrolls inside a short viewport with apply always visible | [e2e/helpers/canvas-control-scenario.ts:3000](../e2e/helpers/canvas-control-scenario.ts#L3000) |
| hosted | Gemini 404 keeps the selected model and a deliberate model change makes retry use the new endpoint | [e2e/helpers/canvas-control-scenario.ts:3020](../e2e/helpers/canvas-control-scenario.ts#L3020) |
| hosted | a prose response containing canvas actions is rejected without a paid plan repair | [e2e/helpers/canvas-control-scenario.ts:3054](../e2e/helpers/canvas-control-scenario.ts#L3054) |
| hosted | AI prose format failure releases its task and allows an explicit retry | [e2e/helpers/canvas-control-scenario.ts:3073](../e2e/helpers/canvas-control-scenario.ts#L3073) |
| hosted | AI prose scope failure releases its task and allows an explicit retry | [e2e/helpers/canvas-control-scenario.ts:3073](../e2e/helpers/canvas-control-scenario.ts#L3073) |
| hosted | AI node editing binds the selected object and refuses a review after the user edits it | [e2e/helpers/canvas-control-scenario.ts:3091](../e2e/helpers/canvas-control-scenario.ts#L3091) |
| hosted | AI canvas control reviews a mixed plan, applies once, undoes, saves and reopens | [e2e/helpers/canvas-control-scenario.ts:3128](../e2e/helpers/canvas-control-scenario.ts#L3128) |
| hosted | Cloudflare reconnect is reachable on expired login and preserves the local book | [e2e/cloud-reauthorization.spec.ts:3](../e2e/cloud-reauthorization.spec.ts#L3) |
| hosted | Cloudflare reconnect is reachable after a control API rejection and preserves the local book | [e2e/cloud-reauthorization.spec.ts:3](../e2e/cloud-reauthorization.spec.ts#L3) |
| hosted | a local book is saved as a separate named cloud book | [e2e/cloud-storage.spec.ts:52](../e2e/cloud-storage.spec.ts#L52) |
| hosted | a local book is saved as a separate named cloud book after a failed upload is retried | [e2e/cloud-storage.spec.ts:52](../e2e/cloud-storage.spec.ts#L52) |
| hosted | real-time book saving uploads changed blocks, survives a held save and reopens complete content | [e2e/cloud-storage.spec.ts:105](../e2e/cloud-storage.spec.ts#L105) |
| hosted | local storage cleanup preserves recovery records, pending drafts and shortcut settings | [e2e/cloud-storage.spec.ts:131](../e2e/cloud-storage.spec.ts#L131) |
| hosted | custom shortcuts restore from the account and edits update a single account record | [e2e/cloud-storage.spec.ts:149](../e2e/cloud-storage.spec.ts#L149) |
| hosted | shortcut debounce queues behind a held cloud refresh without an uncaught nested-dispatch error | [e2e/cloud-storage.spec.ts:166](../e2e/cloud-storage.spec.ts#L166) |
| hosted | three selected body links route by junction side and body arrows appear only at physical inputs | [e2e/connection-junctions.spec.ts:54](../e2e/connection-junctions.spec.ts#L54) |
| hosted | three selected title links route by junction side and body arrows appear only at physical inputs | [e2e/connection-junctions.spec.ts:54](../e2e/connection-junctions.spec.ts#L54) |
| hosted | a right-click adds one movable junction, labels follow its branch and deleting it restores the node connection | [e2e/connection-junctions.spec.ts:126](../e2e/connection-junctions.spec.ts#L126) |
| hosted | multiple incoming lines share exactly one junction and deleting its trunk leaves the branches intact | [e2e/connection-junctions.spec.ts:158](../e2e/connection-junctions.spec.ts#L158) |
| hosted | multiple outgoing lines share exactly one junction and deleting its trunk leaves the branches intact | [e2e/connection-junctions.spec.ts:158](../e2e/connection-junctions.spec.ts#L158) |
| hosted | junction drag snaps to node references and its actions are configurable in shortcut centre | [e2e/connection-junctions.spec.ts:180](../e2e/connection-junctions.spec.ts#L180) |
| hosted | title routes and their text boxes stay dashed before and after shared junction routing | [e2e/connection-junctions.spec.ts:213](../e2e/connection-junctions.spec.ts#L213) |
| hosted | title dashes keep actual gaps and solid arrows, routed junctions face each counterpart horizontally and follow overview visibility | [e2e/connection-junctions.spec.ts:238](../e2e/connection-junctions.spec.ts#L238) |
| hosted | a node can connect into a junction and its separate port can pull out a new connection without moving the point | [e2e/connection-junctions.spec.ts:293](../e2e/connection-junctions.spec.ts#L293) |
| hosted | Ctrl double click opens a text-box side editor while ordinary double click retains inline editing | [e2e/connection-presentation.spec.ts:45](../e2e/connection-presentation.spec.ts#L45) |
| hosted | the same card pair accepts solid and dashed lines without replacing either | [e2e/connection-presentation.spec.ts:57](../e2e/connection-presentation.spec.ts#L57) |
| hosted | the same box pair accepts solid and dashed lines without replacing either | [e2e/connection-presentation.spec.ts:57](../e2e/connection-presentation.spec.ts#L57) |
| hosted | drag previews switch immediately between solid body targets and dashed title targets | [e2e/connection-presentation.spec.ts:71](../e2e/connection-presentation.spec.ts#L71) |
| hosted | text boxes connect to the 左 title port and keep their own anchor centred | [e2e/connection-presentation.spec.ts:86](../e2e/connection-presentation.spec.ts#L86) |
| hosted | text boxes connect to the 右 title port and keep their own anchor centred | [e2e/connection-presentation.spec.ts:86](../e2e/connection-presentation.spec.ts#L86) |
| hosted | same-size node and text-box conversions automatically preserve solid/body and dashed/title attachment | [e2e/connection-presentation.spec.ts:99](../e2e/connection-presentation.spec.ts#L99) |
| hosted | solid junction branches enter nodes and text boxes horizontally without a shaft-to-arrow corner | [e2e/connection-presentation.spec.ts:120](../e2e/connection-presentation.spec.ts#L120) |
| hosted | dashed junction branches enter nodes and text boxes horizontally without a shaft-to-arrow corner | [e2e/connection-presentation.spec.ts:120](../e2e/connection-presentation.spec.ts#L120) |
| hosted | junction-to-text-box inherits dashed style across target regions and arrow reconnection | [e2e/connection-presentation.spec.ts:145](../e2e/connection-presentation.spec.ts#L145) |
| hosted | junction-to-text-box inherits solid style across target regions and arrow reconnection | [e2e/connection-presentation.spec.ts:145](../e2e/connection-presentation.spec.ts#L145) |
| hosted | resizing solid labels repeatedly, cancelling and dragging nodes leaves interaction usable | [e2e/connection-presentation.spec.ts:169](../e2e/connection-presentation.spec.ts#L169) |
| hosted | resizing dashed labels repeatedly, cancelling and dragging nodes leaves interaction usable | [e2e/connection-presentation.spec.ts:169](../e2e/connection-presentation.spec.ts#L169) |
| hosted | dragging an arrow moves its existing shaft, arrow and label during preview, commits in place and cancels cleanly | [e2e/connection-presentation.spec.ts:202](../e2e/connection-presentation.spec.ts#L202) |
| hosted | box-to-box uses only the target lower half when starting in the lower half and keeps centred anchors | [e2e/connection-presentation.spec.ts:232](../e2e/connection-presentation.spec.ts#L232) |
| hosted | box-to-box uses only the target upper half when starting in the lower half and keeps centred anchors | [e2e/connection-presentation.spec.ts:232](../e2e/connection-presentation.spec.ts#L232) |
| hosted | box-to-box uses only the target lower half when starting in the upper half and keeps centred anchors | [e2e/connection-presentation.spec.ts:232](../e2e/connection-presentation.spec.ts#L232) |
| hosted | box-to-box uses only the target upper half when starting in the upper half and keeps centred anchors | [e2e/connection-presentation.spec.ts:232](../e2e/connection-presentation.spec.ts#L232) |
| hosted | title arrow from card switches to body and back to title during reconnection | [e2e/connection-presentation.spec.ts:253](../e2e/connection-presentation.spec.ts#L253) |
| hosted | title arrow from box switches to body and back to title during reconnection | [e2e/connection-presentation.spec.ts:253](../e2e/connection-presentation.spec.ts#L253) |
| hosted | box-to-box arrow reconnection switches upper and lower target regions live without moving the centre anchor | [e2e/connection-presentation.spec.ts:277](../e2e/connection-presentation.spec.ts#L277) |
| hosted | vertically stacked text-box title links use the same side in preview, after commit, movement, conversion and undo | [e2e/connection-presentation.spec.ts:297](../e2e/connection-presentation.spec.ts#L297) |
| hosted | book library switches books without the in-canvas unsaved confirmation | [e2e/critical-workflows.spec.ts:360](../e2e/critical-workflows.spec.ts#L360) |
| hosted | starts with governed plugin views and no runtime isolation failure | [e2e/critical-workflows.spec.ts:488](../e2e/critical-workflows.spec.ts#L488) |
| hosted | the brand returns home while cloud sync stays in its governed panel | [e2e/critical-workflows.spec.ts:503](../e2e/critical-workflows.spec.ts#L503) |
| hosted | refresh keeps book data and color preferences but closes every session-only panel | [e2e/critical-workflows.spec.ts:596](../e2e/critical-workflows.spec.ts#L596) |
| hosted | saving a read-only cloud book opens the takeover panel after the failure notice | [e2e/critical-workflows.spec.ts:631](../e2e/critical-workflows.spec.ts#L631) |
| hosted | cloud book names can be edited inline in the library and sync panel | [e2e/critical-workflows.spec.ts:712](../e2e/critical-workflows.spec.ts#L712) |
| hosted | cloud books can be confirmed and deleted from the library and sync panel | [e2e/critical-workflows.spec.ts:1007](../e2e/critical-workflows.spec.ts#L1007) |
| hosted | shell, canvas, editor and AI surfaces keep their visual contract | [e2e/critical-workflows.spec.ts:1141](../e2e/critical-workflows.spec.ts#L1141) |
| hosted | a missing external correction file is exposed as a clickable canvas association item | [e2e/critical-workflows.spec.ts:1156](../e2e/critical-workflows.spec.ts#L1156) |
| hosted | opening another canvas resolves unsaved work before opening the native file picker | [e2e/critical-workflows.spec.ts:1185](../e2e/critical-workflows.spec.ts#L1185) |
| hosted | opening a native book keeps its handle for direct subsequent saves | [e2e/critical-workflows.spec.ts:1252](../e2e/critical-workflows.spec.ts#L1252) |
| hosted | Ctrl+S saves the current book, reuses its native handle, and blocks browser page saving | [e2e/critical-workflows.spec.ts:1339](../e2e/critical-workflows.spec.ts#L1339) |
| hosted | toolbar creation, global undo and redo remain routed and responsive | [e2e/critical-workflows.spec.ts:1393](../e2e/critical-workflows.spec.ts#L1393) |
| hosted | clicking one selected node collapses a multi-selection while dragging preserves it | [e2e/critical-workflows.spec.ts:1409](../e2e/critical-workflows.spec.ts#L1409) |
| hosted | dragging one selected node into AI inserts every selected node reference | [e2e/critical-workflows.spec.ts:1461](../e2e/critical-workflows.spec.ts#L1461) |
| hosted | double-clicking a text node opens the editor without focusing the canvas | [e2e/critical-workflows.spec.ts:1509](../e2e/critical-workflows.spec.ts#L1509) |
| hosted | ordinary and Shift double-clicks arbitrate editor panes and right-side panels | [e2e/critical-workflows.spec.ts:1522](../e2e/critical-workflows.spec.ts#L1522) |
| hosted | node resize shows edge guides and snaps the resized frame to nearby nodes | [e2e/critical-workflows.spec.ts:1546](../e2e/critical-workflows.spec.ts#L1546) |
| hosted | toolbar palette changes only the selected object and opens beside it | [e2e/critical-workflows.spec.ts:1577](../e2e/critical-workflows.spec.ts#L1577) |
| hosted | canvas cards convert to canvas-backed editable text boxes and remember both sizes | [e2e/critical-workflows.spec.ts:1659](../e2e/critical-workflows.spec.ts#L1659) |
| hosted | shortcut center exposes and applies the text-box presentation shortcut | [e2e/critical-workflows.spec.ts:1856](../e2e/critical-workflows.spec.ts#L1856) |
| hosted | title-bar ports create persistent connections on facing left and right title edges | [e2e/critical-workflows.spec.ts:1881](../e2e/critical-workflows.spec.ts#L1881) |
| hosted | overlapping ordinary endpoints keep their port directions and solid target arrow | [e2e/critical-workflows.spec.ts:2216](../e2e/critical-workflows.spec.ts#L2216) |
| hosted | editor text color stays in the editor while canvas previews keep their default ink | [e2e/critical-workflows.spec.ts:2273](../e2e/critical-workflows.spec.ts#L2273) |
| hosted | default editor writing ink automatically follows dark and light paper backgrounds | [e2e/critical-workflows.spec.ts:2298](../e2e/critical-workflows.spec.ts#L2298) |
| hosted | editor undo and redo reload the authoritative revision and remain editable | [e2e/critical-workflows.spec.ts:2323](../e2e/critical-workflows.spec.ts#L2323) |
| hosted | canvas node, editor and selected-node counts use the same visible-character metric | [e2e/critical-workflows.spec.ts:2343](../e2e/critical-workflows.spec.ts#L2343) |
| hosted | dragging selected editor text moves once and undo and redo replay it | [e2e/critical-workflows.spec.ts:2367](../e2e/critical-workflows.spec.ts#L2367) |
| hosted | annotated editor text keeps its annotation through drag, copy, cut and paste | [e2e/critical-workflows.spec.ts:2385](../e2e/critical-workflows.spec.ts#L2385) |
| hosted | dragging selected editor text to another input copies without changing the source | [e2e/critical-workflows.spec.ts:2435](../e2e/critical-workflows.spec.ts#L2435) |
| hosted | selected and whole-canvas replacement remain usable after undo | [e2e/critical-workflows.spec.ts:2453](../e2e/critical-workflows.spec.ts#L2453) |
| hosted | selected and whole-canvas replacement refresh an already open editor | [e2e/critical-workflows.spec.ts:2519](../e2e/critical-workflows.spec.ts#L2519) |
| hosted | current replacement keeps next navigation after the replaced occurrence | [e2e/critical-workflows.spec.ts:2565](../e2e/critical-workflows.spec.ts#L2565) |
| hosted | current replacement keeps previous navigation before the replaced occurrence | [e2e/critical-workflows.spec.ts:2595](../e2e/critical-workflows.spec.ts#L2595) |
| hosted | search navigation highlights title hits and opens the matching body editor | [e2e/critical-workflows.spec.ts:2624](../e2e/critical-workflows.spec.ts#L2624) |
| hosted | dragging selected editor text to the canvas creates a copy without changing the source | [e2e/critical-workflows.spec.ts:2673](../e2e/critical-workflows.spec.ts#L2673) |
| hosted | native fullscreen exit also closes immersive writing when the browser consumes Escape | [e2e/critical-workflows.spec.ts:2696](../e2e/critical-workflows.spec.ts#L2696) |
| hosted | editor opens beside floating tools, renames once and closes without a stuck command | [e2e/critical-workflows.spec.ts:2733](../e2e/critical-workflows.spec.ts#L2733) |
| hosted | completion leaves the caret outside its node link and rapid format changes stay synchronized | [e2e/critical-workflows.spec.ts:2757](../e2e/critical-workflows.spec.ts#L2757) |
| hosted | format brush waits for the final drag range and double click resets all formatting with one undo | [e2e/critical-workflows.spec.ts:2826](../e2e/critical-workflows.spec.ts#L2826) |
| hosted | typing before a formatted range preserves its characters through newlines, paste, IME and reopen | [e2e/critical-workflows.spec.ts:2896](../e2e/critical-workflows.spec.ts#L2896) |
| hosted | styled text stays painted during typing, completion and correction replacement | [e2e/critical-workflows.spec.ts:2943](../e2e/critical-workflows.spec.ts#L2943) |
| hosted | node and text box hover use the selection outline at full size and overview zoom | [e2e/critical-workflows.spec.ts:3002](../e2e/critical-workflows.spec.ts#L3002) |
| hosted | completion follows a multiline caret and Escape dismisses only the active candidate list | [e2e/critical-workflows.spec.ts:3039](../e2e/critical-workflows.spec.ts#L3039) |
| hosted | command palette and Escape close surfaces without leaking shortcuts into editors | [e2e/critical-workflows.spec.ts:3066](../e2e/critical-workflows.spec.ts#L3066) |
| hosted | command palette text follows the luminance of its own panel background | [e2e/critical-workflows.spec.ts:3088](../e2e/critical-workflows.spec.ts#L3088) |
| hosted | governed panels, popup controls and notices follow the panel background luminance | [e2e/critical-workflows.spec.ts:3124](../e2e/critical-workflows.spec.ts#L3124) |
| hosted | global color presets keep canvas strokes adaptive on bright, dark and eye-care backgrounds | [e2e/critical-workflows.spec.ts:3200](../e2e/critical-workflows.spec.ts#L3200) |
| hosted | a custom-color connection uses the shared gray highlight and restores its picker color afterwards | [e2e/critical-workflows.spec.ts:3270](../e2e/critical-workflows.spec.ts#L3270) |
| hosted | global color settings preview, save, undo and redo the connection curve color | [e2e/critical-workflows.spec.ts:3312](../e2e/critical-workflows.spec.ts#L3312) |
| hosted | a selected canvas node creates a visible annotation marker and editor | [e2e/critical-workflows.spec.ts:3350](../e2e/critical-workflows.spec.ts#L3350) |
| hosted | an editor caret creates a visible inline annotation without losing the selection | [e2e/critical-workflows.spec.ts:3389](../e2e/critical-workflows.spec.ts#L3389) |
| hosted | unfinished IME text stays inside its active control until composition commits | [e2e/critical-workflows.spec.ts:3411](../e2e/critical-workflows.spec.ts#L3411) |
| hosted | immersive writing can create and reopen inline annotations without leaving the session | [e2e/critical-workflows.spec.ts:3448](../e2e/critical-workflows.spec.ts#L3448) |
| hosted | immersive line breaks and deletions preserve the writing viewport | [e2e/critical-workflows.spec.ts:3489](../e2e/critical-workflows.spec.ts#L3489) |
| hosted | inline annotation anchors never jump left while ordinary or immersive text is inserted before them | [e2e/critical-workflows.spec.ts:3525](../e2e/critical-workflows.spec.ts#L3525) |
| hosted | a selected group creates a visible annotation pinned to its frame | [e2e/critical-workflows.spec.ts:3589](../e2e/critical-workflows.spec.ts#L3589) |
| hosted | Alt dragging a connected node keeps its existing connection anchored to the original | [e2e/critical-workflows.spec.ts:3622](../e2e/critical-workflows.spec.ts#L3622) |
| hosted | Alt dragging a group duplicates the complete group instead of moving the original | [e2e/critical-workflows.spec.ts:3676](../e2e/critical-workflows.spec.ts#L3676) |
| hosted | independent AI assistants can be selected and deleted from the toolbar menu | [e2e/critical-workflows.spec.ts:3696](../e2e/critical-workflows.spec.ts#L3696) |
| hosted | AI transcript copy keeps the native clipboard and paste stays inside the composer | [e2e/critical-workflows.spec.ts:3727](../e2e/critical-workflows.spec.ts#L3727) |
| hosted | double-clicking the AI conversation scrollbar jumps to the latest conversation | [e2e/critical-workflows.spec.ts:3761](../e2e/critical-workflows.spec.ts#L3761) |
| hosted | AI memory and the unified skills library open through their governed panel actions | [e2e/critical-workflows.spec.ts:3800](../e2e/critical-workflows.spec.ts#L3800) |
| hosted | unsaved books clearly distinguish browser recovery from a real book file | [e2e/critical-workflows.spec.ts:3834](../e2e/critical-workflows.spec.ts#L3834) |
| hosted | AI connection form keeps the routine connection path clear | [e2e/critical-workflows.spec.ts:3855](../e2e/critical-workflows.spec.ts#L3855) |
| hosted | paragraph formats are independent, caret parameters follow navigation and mixed selections can be unified | [e2e/editor-formatting.spec.ts:50](../e2e/editor-formatting.spec.ts#L50) |
| hosted | terminal blank paragraph can be styled and typed without changing earlier paragraphs | [e2e/editor-formatting.spec.ts:100](../e2e/editor-formatting.spec.ts#L100) |
| hosted | double clicking a junction preserves automatic routing and positions while new links still preview | [e2e/group-connections.spec.ts:67](../e2e/group-connections.spec.ts#L67) |
| hosted | mixed selection moves nodes, a box, a group and a junction together when dragging the point | [e2e/group-connections.spec.ts:95](../e2e/group-connections.spec.ts#L95) |
| hosted | mixed selection moves nodes, a box, a group and a junction together when dragging the node | [e2e/group-connections.spec.ts:95](../e2e/group-connections.spec.ts#L95) |
| hosted | mixed selection moves nodes, a box, a group and a junction together when dragging the box | [e2e/group-connections.spec.ts:95](../e2e/group-connections.spec.ts#L95) |
| hosted | mixed selection moves nodes, a box, a group and a junction together when dragging the group | [e2e/group-connections.spec.ts:95](../e2e/group-connections.spec.ts#L95) |
| hosted | reconnecting the only dashed group edge keeps its junction line type and updates in place | [e2e/group-connections.spec.ts:167](../e2e/group-connections.spec.ts#L167) |
| hosted | group drags adopt the junction solid style during preview and commit in both directions | [e2e/group-connections.spec.ts:185](../e2e/group-connections.spec.ts#L185) |
| hosted | box drags adopt the junction solid style during preview and commit in both directions | [e2e/group-connections.spec.ts:185](../e2e/group-connections.spec.ts#L185) |
| hosted | group drags adopt the junction dashed style during preview and commit in both directions | [e2e/group-connections.spec.ts:185](../e2e/group-connections.spec.ts#L185) |
| hosted | box drags adopt the junction dashed style during preview and commit in both directions | [e2e/group-connections.spec.ts:185](../e2e/group-connections.spec.ts#L185) |
| hosted | dragging a routed group leaves its point fixed during preview, commit and undo | [e2e/group-connections.spec.ts:224](../e2e/group-connections.spec.ts#L224) |
| hosted | invisible group ports retain dragging and connect to the upper-left title port inside another group | [e2e/group-connections.spec.ts:235](../e2e/group-connections.spec.ts#L235) |
| hosted | removing a member keeps the group connector on its remaining frame throughout preview and commit | [e2e/group-connections.spec.ts:248](../e2e/group-connections.spec.ts#L248) |
| hosted | Alt copying a grouped node keeps its original group frame and connections fixed throughout preview | [e2e/group-connections.spec.ts:274](../e2e/group-connections.spec.ts#L274) |
| hosted | Alt copying a grouped text box keeps its original group frame and connections fixed throughout preview | [e2e/group-connections.spec.ts:274](../e2e/group-connections.spec.ts#L274) |
| hosted | Ctrl dragging selected nodes and text boxes adds or removes the whole batch, with cancellation and ordinary Ctrl clicks | [e2e/group-connections.spec.ts:313](../e2e/group-connections.spec.ts#L313) |
| hosted | title 左 port stays chosen through preview and commit, then selects the current side beyond the alignment band and undo | [e2e/group-connections.spec.ts:356](../e2e/group-connections.spec.ts#L356) |
| hosted | title 右 port stays chosen through preview and commit, then selects the current side beyond the alignment band and undo | [e2e/group-connections.spec.ts:356](../e2e/group-connections.spec.ts#L356) |
| hosted | groups connect at side midpoints, can receive node/title links and update immediately after member resizing | [e2e/group-connections.spec.ts:384](../e2e/group-connections.spec.ts#L384) |
| hosted | group output can reach an ordinary node or a node title, retaining the correct solid/dashed style | [e2e/group-connections.spec.ts:425](../e2e/group-connections.spec.ts#L425) |
| hosted | group-to-text-box uses target upper region and keeps its anchor centred | [e2e/group-connections.spec.ts:439](../e2e/group-connections.spec.ts#L439) |
| hosted | group-to-text-box uses target lower region and keeps its anchor centred | [e2e/group-connections.spec.ts:439](../e2e/group-connections.spec.ts#L439) |
| hosted | group source and target ports retain expanded screen hit areas at 40% zoom | [e2e/group-connections.spec.ts:456](../e2e/group-connections.spec.ts#L456) |
| hosted | group source and target ports retain expanded screen hit areas at 100% zoom | [e2e/group-connections.spec.ts:456](../e2e/group-connections.spec.ts#L456) |
| hosted | Alt dragging an entire group displays its copied frame before committing, while the original stays fixed | [e2e/group-connections.spec.ts:486](../e2e/group-connections.spec.ts#L486) |
| hosted | copying a routed group through keyboard leaves its junction and routed links behind | [e2e/group-connections.spec.ts:501](../e2e/group-connections.spec.ts#L501) |
| hosted | copying a routed group through toolbar leaves its junction and routed links behind | [e2e/group-connections.spec.ts:501](../e2e/group-connections.spec.ts#L501) |
| hosted | copying a routed group through alt leaves its junction and routed links behind | [e2e/group-connections.spec.ts:501](../e2e/group-connections.spec.ts#L501) |
| hosted | instruction directory is searchable without an account and follows plugin availability | [e2e/helpers/instruction-experience-scenario.ts:4](../e2e/helpers/instruction-experience-scenario.ts#L4) |
| hosted | large independent creation reports batches and the reported compound request stays under the atomic limit | [e2e/helpers/instruction-experience-scenario.ts:49](../e2e/helpers/instruction-experience-scenario.ts#L49) |
| hosted | bottom and middle fan-outs use horizontal ports throughout point dragging and undo | [e2e/junction-horizontal-routing.spec.ts:55](../e2e/junction-horizontal-routing.spec.ts#L55) |
| hosted | point plus sits above; outgoing drafts choose left/right and incoming drafts face their source | [e2e/junction-horizontal-routing.spec.ts:69](../e2e/junction-horizontal-routing.spec.ts#L69) |
| hosted | title pairs use left-left when the source is left, and right-right after relative positions reverse | [e2e/junction-horizontal-routing.spec.ts:97](../e2e/junction-horizontal-routing.spec.ts#L97) |
| hosted | a solid input cannot be attached to a dashed junction and rejection leaves the original graph intact | [e2e/junction-horizontal-routing.spec.ts:113](../e2e/junction-horizontal-routing.spec.ts#L113) |
| hosted | junction branches choose facing ports even when dropped on the far-side output, then flip while moving | [e2e/junction-horizontal-routing.spec.ts:123](../e2e/junction-horizontal-routing.spec.ts#L123) |
| hosted | multiple junctions drag and nudge together, retain spacing, undo once and cancel with Escape | [e2e/junction-movement.spec.ts:33](../e2e/junction-movement.spec.ts#L33) |
| hosted | junction release coordinates commit even without a final pointermove, and immediate drags never snap back | [e2e/junction-movement.spec.ts:57](../e2e/junction-movement.spec.ts#L57) |
| hosted | moving one node keeps junctions fixed during preview, commit and undo | [e2e/junction-movement.spec.ts:81](../e2e/junction-movement.spec.ts#L81) |
| hosted | moving one text box keeps junctions fixed during preview, commit and undo | [e2e/junction-movement.spec.ts:81](../e2e/junction-movement.spec.ts#L81) |
| hosted | copying connected nodes through keyboard leaves routed lines and points behind | [e2e/junction-movement.spec.ts:104](../e2e/junction-movement.spec.ts#L104) |
| hosted | copying connected nodes through toolbar leaves routed lines and points behind | [e2e/junction-movement.spec.ts:104](../e2e/junction-movement.spec.ts#L104) |
| hosted | copying connected nodes through alt leaves routed lines and points behind | [e2e/junction-movement.spec.ts:104](../e2e/junction-movement.spec.ts#L104) |
| hosted | copying connected boxes through keyboard leaves routed lines and points behind | [e2e/junction-movement.spec.ts:104](../e2e/junction-movement.spec.ts#L104) |
| hosted | copying connected boxes through toolbar leaves routed lines and points behind | [e2e/junction-movement.spec.ts:104](../e2e/junction-movement.spec.ts#L104) |
| hosted | copying connected boxes through alt leaves routed lines and points behind | [e2e/junction-movement.spec.ts:104](../e2e/junction-movement.spec.ts#L104) |
| hosted | a junction can leave the culled viewport and return without losing its drag capture | [e2e/junction-movement.spec.ts:131](../e2e/junction-movement.spec.ts#L131) |
| hosted | the reported short-wide, tall fan-out has a continuous trunk and shared junction tangents on both sides | [e2e/junction-smooth-fanout.spec.ts:70](../e2e/junction-smooth-fanout.spec.ts#L70) |
| hosted | split-delete-reconnect follows the complete user workflow with the junction on either side | [e2e/junction-smooth-fanout.spec.ts:87](../e2e/junction-smooth-fanout.spec.ts#L87) |
| hosted | point drags switch left/right live and attach to nodes, text boxes and groups without a release jump | [e2e/junction-smooth-fanout.spec.ts:139](../e2e/junction-smooth-fanout.spec.ts#L139) |
| hosted | the four reported solid and dashed layouts use broad curves with a shared junction direction | [e2e/junction-smooth-fanout.spec.ts:183](../e2e/junction-smooth-fanout.spec.ts#L183) |
| hosted | free point drags use the point centre even when all existing legs approach from the opposite side | [e2e/junction-smooth-fanout.spec.ts:212](../e2e/junction-smooth-fanout.spec.ts#L212) |
| hosted | many-to-many paths remain smooth while each branch stays independently selectable and deletable | [e2e/junction-smooth-fanout.spec.ts:240](../e2e/junction-smooth-fanout.spec.ts#L240) |
| hosted | selecting then dragging a junction keeps the last preview after release without rotating its preference | [e2e/junction-smooth-fanout.spec.ts:263](../e2e/junction-smooth-fanout.spec.ts#L263) |
| hosted | a curve near a selected junction can be selected normally without starting direction adjustment | [e2e/junction-smooth-fanout.spec.ts:296](../e2e/junction-smooth-fanout.spec.ts#L296) |
| hosted | edge panning follows a held node drag and stops on release | [e2e/junction-smooth-fanout.spec.ts:316](../e2e/junction-smooth-fanout.spec.ts#L316) |
| hosted | edge panning follows a held box drag and stops on release | [e2e/junction-smooth-fanout.spec.ts:316](../e2e/junction-smooth-fanout.spec.ts#L316) |
| hosted | edge panning follows a held junction drag and stops on release | [e2e/junction-smooth-fanout.spec.ts:316](../e2e/junction-smooth-fanout.spec.ts#L316) |
| hosted | edge panning follows a held group drag and stops on release | [e2e/junction-smooth-fanout.spec.ts:316](../e2e/junction-smooth-fanout.spec.ts#L316) |
| hosted | edge panning follows a held lasso drag and stops on release | [e2e/junction-smooth-fanout.spec.ts:316](../e2e/junction-smooth-fanout.spec.ts#L316) |
| hosted | cancelling an edge drag restores its camera and objects without a continuing pan | [e2e/junction-smooth-fanout.spec.ts:349](../e2e/junction-smooth-fanout.spec.ts#L349) |
| hosted | Shift+L connects a node title or text box title to a selected junction and toggles it off | [e2e/junction-smooth-fanout.spec.ts:363](../e2e/junction-smooth-fanout.spec.ts#L363) |
| hosted | global junction color previews, commits and undoes independently; all matching themes remain readable | [e2e/junction-smooth-fanout.spec.ts:376](../e2e/junction-smooth-fanout.spec.ts#L376) |
| hosted | focus with no selection includes every object and fits compact contents | [e2e/junction-smooth-fanout.spec.ts:404](../e2e/junction-smooth-fanout.spec.ts#L404) |
| hosted | focus with no selection includes every object and centres oversized contents at the current zoom | [e2e/junction-smooth-fanout.spec.ts:404](../e2e/junction-smooth-fanout.spec.ts#L404) |
| hosted | 40% overview previews direct hovered links and reveals full selected relationships through junctions | [e2e/junction-smooth-fanout.spec.ts:416](../e2e/junction-smooth-fanout.spec.ts#L416) |
| hosted | repeated clicks cycle overlapping curves without opening text editing and retain multiselect and undo | [e2e/junction-smooth-fanout.spec.ts:442](../e2e/junction-smooth-fanout.spec.ts#L442) |
| hosted | overlap cycling also works in batched rendering and survives deleting one of 601 coincident curves | [e2e/junction-smooth-fanout.spec.ts:472](../e2e/junction-smooth-fanout.spec.ts#L472) |
| hosted | overlapping junction clicks cycle points and a following drag moves the selected point only | [e2e/junction-smooth-fanout.spec.ts:493](../e2e/junction-smooth-fanout.spec.ts#L493) |
| hosted | junction move and connect controls remain separated at 100% and their gap is inert | [e2e/junction-smooth-fanout.spec.ts:509](../e2e/junction-smooth-fanout.spec.ts#L509) |
| hosted | junction move and connect controls remain separated at 40% and their gap is inert | [e2e/junction-smooth-fanout.spec.ts:509](../e2e/junction-smooth-fanout.spec.ts#L509) |
| hosted | junction move and connect controls remain separated at 240% and their gap is inert | [e2e/junction-smooth-fanout.spec.ts:509](../e2e/junction-smooth-fanout.spec.ts#L509) |
| hosted | reference lines and snapping are configurable separately in the shortcut centre | [e2e/junction-smooth-fanout.spec.ts:528](../e2e/junction-smooth-fanout.spec.ts#L528) |
| hosted | moving a body junction close to a node keeps arrow size, line width and dash spacing unchanged | [e2e/junction-smooth-fanout.spec.ts:543](../e2e/junction-smooth-fanout.spec.ts#L543) |
| hosted | moving a title junction close to a node keeps arrow size, line width and dash spacing unchanged | [e2e/junction-smooth-fanout.spec.ts:543](../e2e/junction-smooth-fanout.spec.ts#L543) |
| hosted | minimap distinguishes colored node blocks, outlined text boxes and groups, and preserves click navigation | [e2e/minimap.spec.ts:60](../e2e/minimap.spec.ts#L60) |
| hosted | minimap group fills support keyboard focus and disappear when their provider is disabled without hiding nodes | [e2e/minimap.spec.ts:106](../e2e/minimap.spec.ts#L106) |
| hosted | dragging from a block pans live and never focuses; cancelling restores the initial view and releases interaction | [e2e/minimap.spec.ts:126](../e2e/minimap.spec.ts#L126) |
| hosted | minimap can be assigned a shortcut, toggled and hot-disabled without leaving navigation controls | [e2e/minimap.spec.ts:150](../e2e/minimap.spec.ts#L150) |
| hosted | minimap surface and click hints invert with the actual canvas background, including color preview cancellation | [e2e/minimap.spec.ts:180](../e2e/minimap.spec.ts#L180) |
| hosted | node dragging exceeds the former width limit and undo restores its size | [e2e/node-unbounded-width.spec.ts:3](../e2e/node-unbounded-width.spec.ts#L3) |
| hosted | text box dragging exceeds the former width limit and undo restores its size | [e2e/node-unbounded-width.spec.ts:3](../e2e/node-unbounded-width.spec.ts#L3) |
| hosted | single, selected and clear operations preserve current document and undo across restart | [e2e/recovery-management.spec.ts:48](../e2e/recovery-management.spec.ts#L48) |
| hosted | old recovery records paginate and retention is opt-in, confirmed and durable | [e2e/recovery-management.spec.ts:90](../e2e/recovery-management.spec.ts#L90) |
| hosted | deletion releases recovery-only chunks while preserving shared content and personal data | [e2e/recovery-management.spec.ts:124](../e2e/recovery-management.spec.ts#L124) |
| hosted | Escape cancels rule selection before the underlying settings page and it can be reopened | [e2e/rule-import-cancel.spec.ts:19](../e2e/rule-import-cancel.spec.ts#L19) |
| hosted | missing-rule prompt can be dismissed and file chooser cancellation releases the surface | [e2e/rule-import-cancel.spec.ts:37](../e2e/rule-import-cancel.spec.ts#L37) |
| hosted | Escape while reading a selected file prevents a late import from replacing existing rules | [e2e/rule-import-cancel.spec.ts:55](../e2e/rule-import-cancel.spec.ts#L55) |
| hosted | search clears a nonmatching selected node and automatically navigates to a canvas match | [e2e/search-empty-selection.spec.ts:3](../e2e/search-empty-selection.spec.ts#L3) |
| hosted | search clears a nonmatching selected text box and automatically navigates to a canvas match | [e2e/search-empty-selection.spec.ts:3](../e2e/search-empty-selection.spec.ts#L3) |
| hosted | settings shares navigation across owner pages and keeps command search independent | [e2e/settings-center.spec.ts:17](../e2e/settings-center.spec.ts#L17) |
| hosted | command preferences filter sources and custom bindings and remove stopped plugin pages | [e2e/settings-center.spec.ts:55](../e2e/settings-center.spec.ts#L55) |
| hosted | narrow screens keep navigation, content, and close controls reachable | [e2e/settings-center.spec.ts:78](../e2e/settings-center.spec.ts#L78) |
| hosted | startup failure offers non-destructive safe entry and confirmed local recovery cleanup | [e2e/startup-recovery.spec.ts:77](../e2e/startup-recovery.spec.ts#L77) |
| hosted | junction remains in its fixed menu slot for parallel selected lines and batches into one undo | [e2e/toolbar-context-menus.spec.ts:56](../e2e/toolbar-context-menus.spec.ts#L56) |
| hosted | junction remains in its fixed menu slot for mixed selected lines and batches into one undo | [e2e/toolbar-context-menus.spec.ts:56](../e2e/toolbar-context-menus.spec.ts#L56) |
| hosted | junction remains in its fixed menu slot for unrelated selected lines and batches into one undo | [e2e/toolbar-context-menus.spec.ts:56](../e2e/toolbar-context-menus.spec.ts#L56) |
| hosted | connection icon menu toggles body/title separately and adds/removes a selected-line junction with one undo | [e2e/toolbar-context-menus.spec.ts:86](../e2e/toolbar-context-menus.spec.ts#L86) |
| hosted | toolbar hover menu supports keyboard navigation, Escape focus restoration and delayed pointer close | [e2e/toolbar-context-menus.spec.ts:123](../e2e/toolbar-context-menus.spec.ts#L123) |
| hosted | arrangement dropdown has vertical fixed layouts while primary clicks cycle grid horizontal vertical | [e2e/toolbar-context-menus.spec.ts:138](../e2e/toolbar-context-menus.spec.ts#L138) |
| hosted | group icon switches to add or kick directly without a dropdown or dialog | [e2e/toolbar-context-menus.spec.ts:163](../e2e/toolbar-context-menus.spec.ts#L163) |
| hosted | offline named duplication preserves internal relations and the entire copy undoes once | [e2e/helpers/workspace-actions-scenario.ts:12](../e2e/helpers/workspace-actions-scenario.ts#L12) |
| hosted | local sequences compose settings and views and archive the real conversation after commit | [e2e/helpers/workspace-actions-scenario.ts:52](../e2e/helpers/workspace-actions-scenario.ts#L52) |
| hosted | pane ratios bind the open panes for fractional and three-part instructions | [e2e/helpers/workspace-actions-scenario.ts:88](../e2e/helpers/workspace-actions-scenario.ts#L88) |
| hosted | the assistant belongs to the canvas and restores its draft after returning from the library | [e2e/helpers/workspace-actions-scenario.ts:134](../e2e/helpers/workspace-actions-scenario.ts#L134) |
| hosted | developer plan tooling is absent from the command palette | [e2e/helpers/workspace-actions-scenario.ts:185](../e2e/helpers/workspace-actions-scenario.ts#L185) |
| hosted | offline assistant focuses the actual card at exactly 60 percent and opens the minimap | [e2e/helpers/workspace-actions-scenario.ts:195](../e2e/helpers/workspace-actions-scenario.ts#L195) |
| portable | unified assistant settings follow real canvas connections and manage standard skills and share native palette and send controls | [e2e/helpers/unified-settings-scenario.ts:16](../e2e/helpers/unified-settings-scenario.ts#L16) |
| portable | all skills share five files and one assistant switch without individual tool checkboxes | [e2e/helpers/agent-options-scenario.ts:15](../e2e/helpers/agent-options-scenario.ts#L15) |
| portable | skill selection preserves memory-owned titles and the settings icon reflects general, selected and open states | [e2e/helpers/agent-options-scenario.ts:26](../e2e/helpers/agent-options-scenario.ts#L26) |
| portable | bundle editing preserves drafts and imported originals and fits light, narrow and dark views | [e2e/helpers/agent-options-scenario.ts:38](../e2e/helpers/agent-options-scenario.ts#L38) |
| portable | a user creates and edits natural-language roles, then its custom automation tools create and run a real canvas workflow | [e2e/helpers/agent-options-scenario.ts:49](../e2e/helpers/agent-options-scenario.ts#L49) |
| portable | shared input accepts multiple loops and lane captions and grips stay centered above or below after moving cards | [e2e/helpers/cooperative-loop-scenario.ts:15](../e2e/helpers/cooperative-loop-scenario.ts#L15) |
| portable | loop switch repeats revision work, displays verdict history and releases the final consumer only after acceptance | [e2e/helpers/collaboration-loop-scenario.ts:15](../e2e/helpers/collaboration-loop-scenario.ts#L15) |
| portable | local and nested back edges execute inside out and lost capture or Escape cannot leave connecting active | [e2e/helpers/nested-loop-scenario.ts:15](../e2e/helpers/nested-loop-scenario.ts#L15) |
| portable | starting an outside consumer preserves its loop gate until retry acceptance | [e2e/helpers/workflow-gates-scenario.ts:30](../e2e/helpers/workflow-gates-scenario.ts#L30) |
| portable | starting an outside consumer preserves its loop gate when the reviewer exhausts | [e2e/helpers/workflow-gates-scenario.ts:30](../e2e/helpers/workflow-gates-scenario.ts#L30) |
| portable | a mutually gated cross-link is rejected and the remaining one-way loops complete normally | [e2e/helpers/workflow-gates-scenario.ts:47](../e2e/helpers/workflow-gates-scenario.ts#L47) |
| portable | native multi-upstream fan-in connects both parents and waits before passing both real results | [e2e/helpers/multi-upstream-scenario.ts:16](../e2e/helpers/multi-upstream-scenario.ts#L16) |
| portable | outline to volume to chapter to prose auto-connects generated text, reads exact sources and survives reopen | [e2e/helpers/four-stage-collaboration-scenario.ts:39](../e2e/helpers/four-stage-collaboration-scenario.ts#L39) |
| portable | assistant header drops stay solid and visible textbox content flows through native canvas writes | [e2e/helpers/workflow-connections-scenario.ts:14](../e2e/helpers/workflow-connections-scenario.ts#L14) |
| portable | group ports bind assistant inputs and outputs and downstream waits for published group text | [e2e/helpers/group-workflow-scenario.ts:16](../e2e/helpers/group-workflow-scenario.ts#L16) |
| portable | assistant input and output stay fixed when reverse-dragged and moved across their text nodes | [e2e/helpers/assistant-flow-scenario.ts:15](../e2e/helpers/assistant-flow-scenario.ts#L15) |
| portable | collaboration budget and actual source trace remain usable through a blocked downstream retry | [e2e/helpers/collaboration-execution-scenario.ts:14](../e2e/helpers/collaboration-execution-scenario.ts#L14) |
| portable | double clicking assistant padding or transparent edge ports reopens the same chat at every detail level | [e2e/helpers/collaboration-scenario.ts:36](../e2e/helpers/collaboration-scenario.ts#L36) |
| portable | assistant hover keeps the shared text-node frame without a task popup | [e2e/helpers/collaboration-scenario.ts:50](../e2e/helpers/collaboration-scenario.ts#L50) |
| portable | assistant cards use text-node drag connections, shared names and ordinary Delete with undo | [e2e/helpers/collaboration-scenario.ts:76](../e2e/helpers/collaboration-scenario.ts#L76) |
| portable | assistant cards wire real text results, scale with the canvas and retain the same chat session | [e2e/helpers/collaboration-scenario.ts:119](../e2e/helpers/collaboration-scenario.ts#L119) |
| portable | compact run control retries a failed task and publishes its real text result at forty percent | [e2e/helpers/collaboration-scenario.ts:199](../e2e/helpers/collaboration-scenario.ts#L199) |
| portable | AI finished TXT renamed to e8 opens, previews links, edits, saves and reopens | [e2e/helpers/ai-text-book-scenario.ts:9](../e2e/helpers/ai-text-book-scenario.ts#L9) |
| portable | incomplete AI TXT is rejected before replacing the current document | [e2e/helpers/ai-text-book-scenario.ts:71](../e2e/helpers/ai-text-book-scenario.ts#L71) |
| portable | assistant settings own memory and header identity and references use friendly names at compact widths | [e2e/helpers/assistant-feedback-scenario.ts:4](../e2e/helpers/assistant-feedback-scenario.ts#L4) |
| portable | local command mode runs explicit commands with workflow tools enabled without any model connection | [e2e/helpers/assistant-feedback-scenario.ts:23](../e2e/helpers/assistant-feedback-scenario.ts#L23) |
| portable | mixed local creations request missing group members and a specified partition commits and undoes once | [e2e/helpers/assistant-feedback-scenario.ts:31](../e2e/helpers/assistant-feedback-scenario.ts#L31) |
| portable | assistant task/material/display links switch style by object and ordinary links retain their own style | [e2e/helpers/assistant-link-rules-scenario.ts:14](../e2e/helpers/assistant-link-rules-scenario.ts#L14) |
| portable | reported connection labels and new title links keep the original line and use zero model calls | [e2e/helpers/canvas-control-scenario.ts:38](../e2e/helpers/canvas-control-scenario.ts#L38) |
| portable | Gemini app corrections end on a user turn and continue through actual canvas query results | [e2e/helpers/canvas-control-scenario.ts:63](../e2e/helpers/canvas-control-scenario.ts#L63) |
| portable | reported editor-area opening and trailing dashed connection stay local with zero tokens and node-only mentions | [e2e/helpers/canvas-control-scenario.ts:80](../e2e/helpers/canvas-control-scenario.ts#L80) |
| portable | one user goal survives five-call rejection, prepares a missing-edge repair and reaccepts actual results | [e2e/helpers/canvas-control-scenario.ts:97](../e2e/helpers/canvas-control-scenario.ts#L97) |
| portable | an unterminated native tool stream cannot create a node and retry commits it exactly once | [e2e/helpers/canvas-control-scenario.ts:126](../e2e/helpers/canvas-control-scenario.ts#L126) |
| portable | workspace native tools load a skill, observe real sizes and open the actual wider card | [e2e/helpers/canvas-control-scenario.ts:142](../e2e/helpers/canvas-control-scenario.ts#L142) |
| portable | bound prose native submission or JSON compatibility creates one owner-bound card and undoes once | [e2e/helpers/canvas-control-scenario.ts:178](../e2e/helpers/canvas-control-scenario.ts#L178) |
| portable | general skill loading keeps JSON transport after a model rejects native tools | [e2e/helpers/canvas-control-scenario.ts:202](../e2e/helpers/canvas-control-scenario.ts#L202) |
| portable | main agent loads a skill then queries and range reads real canvas content before answering | [e2e/helpers/canvas-control-scenario.ts:225](../e2e/helpers/canvas-control-scenario.ts#L225) |
| portable | per-assistant work options preload a selected skill without sending unsupported reasoning parameters | [e2e/helpers/canvas-control-scenario.ts:261](../e2e/helpers/canvas-control-scenario.ts#L261) |
| portable | a local skill imports, updates and removes through the options dialog without changing canvas nodes | [e2e/helpers/canvas-control-scenario.ts:293](../e2e/helpers/canvas-control-scenario.ts#L293) |
| portable | a standard skill ZIP loads reference text only on demand without creating canvas nodes | [e2e/helpers/canvas-control-scenario.ts:307](../e2e/helpers/canvas-control-scenario.ts#L307) |
| portable | three useful observation rounds continue to the actual editor without the former planning cutoff | [e2e/helpers/canvas-control-scenario.ts:329](../e2e/helpers/canvas-control-scenario.ts#L329) |
| portable | a single long answer is followed by revision-bound middle readback without altering canvas content | [e2e/helpers/canvas-control-scenario.ts:361](../e2e/helpers/canvas-control-scenario.ts#L361) |
| portable | long conversation checkpoints survive project export and reopen while original text and canvas controls remain intact | [e2e/helpers/canvas-control-scenario.ts:392](../e2e/helpers/canvas-control-scenario.ts#L392) |
| portable | reported group and focus phrases execute locally while renamed labels show the real name | [e2e/helpers/canvas-control-scenario.ts:445](../e2e/helpers/canvas-control-scenario.ts#L445) |
| portable | an authentication error clears the generating bubble and leaves retry available | [e2e/helpers/canvas-control-scenario.ts:497](../e2e/helpers/canvas-control-scenario.ts#L497) |
| portable | review differences and execution feedback follow real apply undo and redo | [e2e/helpers/canvas-control-scenario.ts:507](../e2e/helpers/canvas-control-scenario.ts#L507) |
| portable | same-request former and latter references preserve the actual editor target locally | [e2e/helpers/canvas-control-scenario.ts:532](../e2e/helpers/canvas-control-scenario.ts#L532) |
| portable | parallel local editor targets and unpunctuated immersive dependencies avoid all model calls | [e2e/helpers/canvas-control-scenario.ts:543](../e2e/helpers/canvas-control-scenario.ts#L543) |
| portable | expanded polite controls and same-request pronouns remain local with real editor state | [e2e/helpers/canvas-control-scenario.ts:564](../e2e/helpers/canvas-control-scenario.ts#L564) |
| portable | incomplete model coverage is corrected before either editor opens | [e2e/helpers/canvas-control-scenario.ts:591](../e2e/helpers/canvas-control-scenario.ts#L591) |
| portable | the selected model observes actual sizes before choosing and opening the wider card | [e2e/helpers/canvas-control-scenario.ts:628](../e2e/helpers/canvas-control-scenario.ts#L628) |
| portable | unrecognized interface wording reaches the selected model once and executes without canvas metadata | [e2e/helpers/canvas-control-scenario.ts:661](../e2e/helpers/canvas-control-scenario.ts#L661) |
| portable | a weak title lookup reaches model parsing and returns real connection endpoints | [e2e/helpers/canvas-control-scenario.ts:695](../e2e/helpers/canvas-control-scenario.ts#L695) |
| portable | a real command-like title and a missing explicit target both remain local without paid guessing | [e2e/helpers/canvas-control-scenario.ts:736](../e2e/helpers/canvas-control-scenario.ts#L736) |
| portable | switching to a configured model and opening the captured selected node use no model | [e2e/helpers/canvas-control-scenario.ts:752](../e2e/helpers/canvas-control-scenario.ts#L752) |
| portable | simple surface sequences and assistant views execute without model requests | [e2e/helpers/canvas-control-scenario.ts:792](../e2e/helpers/canvas-control-scenario.ts#L792) |
| portable | simple switches tools and missing-value acknowledgements never call a model | [e2e/helpers/canvas-control-scenario.ts:824](../e2e/helpers/canvas-control-scenario.ts#L824) |
| portable | settings page instructions execute locally with a configured provider and zero model calls | [e2e/helpers/canvas-control-scenario.ts:867](../e2e/helpers/canvas-control-scenario.ts#L867) |
| portable | delete-all means canvas nodes and remains a reviewed single undo with zero model calls | [e2e/helpers/canvas-control-scenario.ts:891](../e2e/helpers/canvas-control-scenario.ts#L891) |
| portable | switching a named card to a text box and entering immersive writing use no model | [e2e/helpers/canvas-control-scenario.ts:910](../e2e/helpers/canvas-control-scenario.ts#L910) |
| portable | semantic decomposition links a transformed result to a new object without sending unrelated prose | [e2e/helpers/canvas-control-scenario.ts:930](../e2e/helpers/canvas-control-scenario.ts#L930) |
| portable | independent semantic actions in one clause cannot share one editor operation | [e2e/helpers/canvas-control-scenario.ts:980](../e2e/helpers/canvas-control-scenario.ts#L980) |
| portable | semantic result dependencies also append to an existing node through review and one undo | [e2e/helpers/canvas-control-scenario.ts:1009](../e2e/helpers/canvas-control-scenario.ts#L1009) |
| portable | placeholder prose fails before creating an empty or misleading result | [e2e/helpers/canvas-control-scenario.ts:1051](../e2e/helpers/canvas-control-scenario.ts#L1051) |
| portable | a complete previous rewrite can be put into a new node locally without generating it again | [e2e/helpers/canvas-control-scenario.ts:1065](../e2e/helpers/canvas-control-scenario.ts#L1065) |
| portable | rewrite into a named new node generates only prose and creates an undoable result: rewrite-first | [e2e/helpers/canvas-control-scenario.ts:1085](../e2e/helpers/canvas-control-scenario.ts#L1085) |
| portable | rewrite into a named new node generates only prose and creates an undoable result: create-first | [e2e/helpers/canvas-control-scenario.ts:1085](../e2e/helpers/canvas-control-scenario.ts#L1085) |
| portable | rewrite into a named new node generates only prose and creates an undoable result: fill-without-title | [e2e/helpers/canvas-control-scenario.ts:1085](../e2e/helpers/canvas-control-scenario.ts#L1085) |
| portable | rewrite into a named new node generates only prose and creates an undoable result: created-first | [e2e/helpers/canvas-control-scenario.ts:1085](../e2e/helpers/canvas-control-scenario.ts#L1085) |
| portable | rewrite into a named new node generates only prose and creates an undoable result: created-body-field | [e2e/helpers/canvas-control-scenario.ts:1085](../e2e/helpers/canvas-control-scenario.ts#L1085) |
| portable | stopping an active streamed answer closes its model connection and records cancellation | [e2e/helpers/canvas-control-scenario.ts:1120](../e2e/helpers/canvas-control-scenario.ts#L1120) |
| portable | stopping context preparation remains available after reopening the assistant | [e2e/helpers/canvas-control-scenario.ts:1157](../e2e/helpers/canvas-control-scenario.ts#L1157) |
| portable | stopping answer aborts the model request and rejects its late response | [e2e/helpers/canvas-control-scenario.ts:1185](../e2e/helpers/canvas-control-scenario.ts#L1185) |
| portable | stopping planning aborts the model request and rejects its late response | [e2e/helpers/canvas-control-scenario.ts:1185](../e2e/helpers/canvas-control-scenario.ts#L1185) |
| portable | reported zoom, autosave, shortcut and numbered immersive commands execute through actual owners without model calls | [e2e/helpers/canvas-control-scenario.ts:1217](../e2e/helpers/canvas-control-scenario.ts#L1217) |
| portable | group management exposes actual names, renaming and member counts | [e2e/helpers/canvas-control-scenario.ts:1243](../e2e/helpers/canvas-control-scenario.ts#L1243) |
| portable | local removal from a numbered group handles pending body update false and undoes once | [e2e/helpers/canvas-control-scenario.ts:1271](../e2e/helpers/canvas-control-scenario.ts#L1271) |
| portable | local removal from a numbered group handles pending body update true and undoes once | [e2e/helpers/canvas-control-scenario.ts:1271](../e2e/helpers/canvas-control-scenario.ts#L1271) |
| portable | reported review supports select all, deselect all, editable titles and collision recovery without partial writes | [e2e/helpers/canvas-control-scenario.ts:1324](../e2e/helpers/canvas-control-scenario.ts#L1324) |
| portable | semantic fallback uses the chosen model and waits for confirmation while model selection stays beside the composer | [e2e/helpers/canvas-control-scenario.ts:1371](../e2e/helpers/canvas-control-scenario.ts#L1371) |
| portable | conversational theme names apply all three complete presets locally and the chooser matches the interface | [e2e/helpers/canvas-control-scenario.ts:1411](../e2e/helpers/canvas-control-scenario.ts#L1411) |
| portable | supported canvas controls keep themes backgrounds and annotations local with a configured model | [e2e/helpers/canvas-control-scenario.ts:1454](../e2e/helpers/canvas-control-scenario.ts#L1454) |
| portable | writing the last complete answer into a named card is a local operation with zero extra tokens | [e2e/helpers/canvas-control-scenario.ts:1488](../e2e/helpers/canvas-control-scenario.ts#L1488) |
| portable | the reported character sequence connects the named nodes and writes directly into the role card | [e2e/helpers/canvas-control-scenario.ts:1523](../e2e/helpers/canvas-control-scenario.ts#L1523) |
| portable | creating a card with prose asks the model only for text and writes the locally bound card | [e2e/helpers/canvas-control-scenario.ts:1577](../e2e/helpers/canvas-control-scenario.ts#L1577) |
| portable | reported counted grouping keeps outside cards separate and unpunctuated targets receive generated prose | [e2e/helpers/canvas-control-scenario.ts:1601](../e2e/helpers/canvas-control-scenario.ts#L1601) |
| portable | a delegated biography name is generated once and updates only the bound field on approval | [e2e/helpers/canvas-control-scenario.ts:1640](../e2e/helpers/canvas-control-scenario.ts#L1640) |
| portable | reported card batch with 造 groups blanks and connects roles offline | [e2e/helpers/canvas-control-scenario.ts:1676](../e2e/helpers/canvas-control-scenario.ts#L1676) |
| portable | reported card batch with 建 groups blanks and connects roles offline | [e2e/helpers/canvas-control-scenario.ts:1676](../e2e/helpers/canvas-control-scenario.ts#L1676) |
| portable | reported card batch with 新建 groups blanks and connects roles offline | [e2e/helpers/canvas-control-scenario.ts:1676](../e2e/helpers/canvas-control-scenario.ts#L1676) |
| portable | reported card batch with 创建 groups blanks and connects roles offline | [e2e/helpers/canvas-control-scenario.ts:1676](../e2e/helpers/canvas-control-scenario.ts#L1676) |
| portable | numbered dashed connections and all-dashed shared junctions use zero cloud tokens | [e2e/helpers/canvas-control-scenario.ts:1697](../e2e/helpers/canvas-control-scenario.ts#L1697) |
| portable | preview-only layout and status follow-ups remain local through apply and undo | [e2e/helpers/canvas-control-scenario.ts:1720](../e2e/helpers/canvas-control-scenario.ts#L1720) |
| portable | native assistant actions work offline and reject a changed cut selection | [e2e/helpers/canvas-control-scenario.ts:1752](../e2e/helpers/canvas-control-scenario.ts#L1752) |
| portable | a distant chosen draft sends one exact version and keeps its first sentence | [e2e/helpers/canvas-control-scenario.ts:1791](../e2e/helpers/canvas-control-scenario.ts#L1791) |
| portable | implicit card creation creates six cards, a group and five edges locally without duplicates on follow-up | [e2e/helpers/canvas-control-scenario.ts:1824](../e2e/helpers/canvas-control-scenario.ts#L1824) |
| portable | local language understanding creates both requested cards with zero model calls and chats in one request | [e2e/helpers/canvas-control-scenario.ts:1858](../e2e/helpers/canvas-control-scenario.ts#L1858) |
| portable | only checked preview items are applied and verified offline | [e2e/helpers/canvas-control-scenario.ts:1900](../e2e/helpers/canvas-control-scenario.ts#L1900) |
| portable | a typo in a relative layout request uses current named cards and an exact gap after earlier canvas turns | [e2e/helpers/canvas-control-scenario.ts:1928](../e2e/helpers/canvas-control-scenario.ts#L1928) |
| portable | DeepSeek writes a biography into a uniquely named blank card in one request | [e2e/helpers/canvas-control-scenario.ts:1971](../e2e/helpers/canvas-control-scenario.ts#L1971) |
| portable | a named nonempty card continues in one request and preserves its previous paragraphs | [e2e/helpers/canvas-control-scenario.ts:2009](../e2e/helpers/canvas-control-scenario.ts#L2009) |
| portable | bound summaries, field batches and range rewrites each write through one request | [e2e/helpers/canvas-control-scenario.ts:2045](../e2e/helpers/canvas-control-scenario.ts#L2045) |
| portable | unresolved narrative requests use the current model and a clarification never produces partial writes | [e2e/helpers/canvas-control-scenario.ts:2107](../e2e/helpers/canvas-control-scenario.ts#L2107) |
| portable | a rejecting model endpoint cannot interfere with a complete local canvas command | [e2e/helpers/canvas-control-scenario.ts:2128](../e2e/helpers/canvas-control-scenario.ts#L2128) |
| portable | missing descriptive targets stay local and an exact follow-up can rename the real card | [e2e/helpers/canvas-control-scenario.ts:2143](../e2e/helpers/canvas-control-scenario.ts#L2143) |
| portable | reported all-node layouts run offline without selection and log scope, counts and commit states | [e2e/helpers/canvas-control-scenario.ts:2162](../e2e/helpers/canvas-control-scenario.ts#L2162) |
| portable | reported character-card writing binds the actual node and puts generated content into its reviewed plan | [e2e/helpers/canvas-control-scenario.ts:2195](../e2e/helpers/canvas-control-scenario.ts#L2195) |
| portable | creating a character card uses the canvas offline and respects review mode | [e2e/helpers/canvas-control-scenario.ts:2252](../e2e/helpers/canvas-control-scenario.ts#L2252) |
| portable | real-time operation log distinguishes model wait, pending review, application and undo | [e2e/helpers/canvas-control-scenario.ts:2291](../e2e/helpers/canvas-control-scenario.ts#L2291) |
| portable | natural character creation keeps the local title and requests only background prose | [e2e/helpers/canvas-control-scenario.ts:2343](../e2e/helpers/canvas-control-scenario.ts#L2343) |
| portable | mixed text and canvas operations show one preview and undo together | [e2e/helpers/canvas-control-scenario.ts:2366](../e2e/helpers/canvas-control-scenario.ts#L2366) |
| portable | formal natural memory is reviewed and recorded offline | [e2e/helpers/canvas-control-scenario.ts:2401](../e2e/helpers/canvas-control-scenario.ts#L2401) |
| portable | natural corrections reach later memory answers as complete versioned original evidence | [e2e/helpers/canvas-control-scenario.ts:2426](../e2e/helpers/canvas-control-scenario.ts#L2426) |
| portable | named comparison sends both sources and saves the result only after confirmation | [e2e/helpers/canvas-control-scenario.ts:2460](../e2e/helpers/canvas-control-scenario.ts#L2460) |
| portable | retrieval settings are governed, show honest versions and retain mode without a model connection | [e2e/helpers/canvas-control-scenario.ts:2492](../e2e/helpers/canvas-control-scenario.ts#L2492) |
| portable | keyword canvas filters resolve and move the same local result set with zero model calls | [e2e/helpers/canvas-control-scenario.ts:2526](../e2e/helpers/canvas-control-scenario.ts#L2526) |
| portable | a described paragraph is rewritten in place and a short follow-up uses the applied text | [e2e/helpers/canvas-control-scenario.ts:2544](../e2e/helpers/canvas-control-scenario.ts#L2544) |
| portable | natural group follow-up, bulk presentation and background use local reviewed changes | [e2e/helpers/canvas-control-scenario.ts:2579](../e2e/helpers/canvas-control-scenario.ts#L2579) |
| portable | flexible arrangement uses a local default gap without sending a title directory | [e2e/helpers/canvas-control-scenario.ts:2622](../e2e/helpers/canvas-control-scenario.ts#L2622) |
| portable | natural canvas follow-ups use a newly created node and clarify partial titles offline | [e2e/helpers/canvas-control-scenario.ts:2657](../e2e/helpers/canvas-control-scenario.ts#L2657) |
| portable | natural named connection and follow-ups reuse the preview and work offline without a model | [e2e/helpers/canvas-control-scenario.ts:2697](../e2e/helpers/canvas-control-scenario.ts#L2697) |
| portable | natural connecting draws offline from named endpoints and from selection, and undoes in one step | [e2e/helpers/canvas-control-scenario.ts:2747](../e2e/helpers/canvas-control-scenario.ts#L2747) |
| portable | offline duplicate-name choices resume the requested direction and keep the chosen endpoint | [e2e/helpers/canvas-control-scenario.ts:2788](../e2e/helpers/canvas-control-scenario.ts#L2788) |
| portable | a named canvas query finds the protagonist and a short follow-up changes the real weapon line without model calls | [e2e/helpers/canvas-control-scenario.ts:2820](../e2e/helpers/canvas-control-scenario.ts#L2820) |
| portable | designing a protagonist fills the selected blank node directly and undo restores the blank node | [e2e/helpers/canvas-control-scenario.ts:2864](../e2e/helpers/canvas-control-scenario.ts#L2864) |
| portable | paragraph rewrite sends a bound range and applies only the replacement with one undo | [e2e/helpers/canvas-control-scenario.ts:2891](../e2e/helpers/canvas-control-scenario.ts#L2891) |
| portable | native role follow-ups retain constraints and task totals separate new tasks from retries | [e2e/helpers/canvas-control-scenario.ts:2922](../e2e/helpers/canvas-control-scenario.ts#L2922) |
| portable | explicit selected-node recolor makes no model call, remains reviewed and undoes normally | [e2e/helpers/canvas-control-scenario.ts:2953](../e2e/helpers/canvas-control-scenario.ts#L2953) |
| portable | new objects generate directly by default and one undo reverses the whole generated batch | [e2e/helpers/canvas-control-scenario.ts:2982](../e2e/helpers/canvas-control-scenario.ts#L2982) |
| portable | a 17-operation review scrolls inside a short viewport with apply always visible | [e2e/helpers/canvas-control-scenario.ts:3000](../e2e/helpers/canvas-control-scenario.ts#L3000) |
| portable | Gemini 404 keeps the selected model and a deliberate model change makes retry use the new endpoint | [e2e/helpers/canvas-control-scenario.ts:3020](../e2e/helpers/canvas-control-scenario.ts#L3020) |
| portable | a prose response containing canvas actions is rejected without a paid plan repair | [e2e/helpers/canvas-control-scenario.ts:3054](../e2e/helpers/canvas-control-scenario.ts#L3054) |
| portable | AI prose format failure releases its task and allows an explicit retry | [e2e/helpers/canvas-control-scenario.ts:3073](../e2e/helpers/canvas-control-scenario.ts#L3073) |
| portable | AI prose scope failure releases its task and allows an explicit retry | [e2e/helpers/canvas-control-scenario.ts:3073](../e2e/helpers/canvas-control-scenario.ts#L3073) |
| portable | AI node editing binds the selected object and refuses a review after the user edits it | [e2e/helpers/canvas-control-scenario.ts:3091](../e2e/helpers/canvas-control-scenario.ts#L3091) |
| portable | AI canvas control reviews a mixed plan, applies once, undoes, saves and reopens | [e2e/helpers/canvas-control-scenario.ts:3128](../e2e/helpers/canvas-control-scenario.ts#L3128) |
| portable | instruction directory is searchable without an account and follows plugin availability | [e2e/helpers/instruction-experience-scenario.ts:4](../e2e/helpers/instruction-experience-scenario.ts#L4) |
| portable | large independent creation reports batches and the reported compound request stays under the atomic limit | [e2e/helpers/instruction-experience-scenario.ts:49](../e2e/helpers/instruction-experience-scenario.ts#L49) |
| portable | portable recovery management clears historical copies and preserves the current book | [portable-e2e/portable-startup.spec.ts:7](../portable-e2e/portable-startup.spec.ts#L7) |
| portable | the generated single HTML starts from the library and edits without external assets | [portable-e2e/portable-startup.spec.ts:27](../portable-e2e/portable-startup.spec.ts#L27) |
| portable | portable settings navigates owner pages, applies dark appearance and closes cleanly | [portable-e2e/settings-center.spec.ts:5](../portable-e2e/settings-center.spec.ts#L5) |
| portable | offline named duplication preserves internal relations and the entire copy undoes once | [e2e/helpers/workspace-actions-scenario.ts:12](../e2e/helpers/workspace-actions-scenario.ts#L12) |
| portable | local sequences compose settings and views and archive the real conversation after commit | [e2e/helpers/workspace-actions-scenario.ts:52](../e2e/helpers/workspace-actions-scenario.ts#L52) |
| portable | pane ratios bind the open panes for fractional and three-part instructions | [e2e/helpers/workspace-actions-scenario.ts:88](../e2e/helpers/workspace-actions-scenario.ts#L88) |
| portable | the assistant belongs to the canvas and restores its draft after returning from the library | [e2e/helpers/workspace-actions-scenario.ts:134](../e2e/helpers/workspace-actions-scenario.ts#L134) |
| portable | developer plan tooling is absent from the command palette | [e2e/helpers/workspace-actions-scenario.ts:185](../e2e/helpers/workspace-actions-scenario.ts#L185) |
| portable | offline assistant focuses the actual card at exactly 60 percent and opens the minimap | [e2e/helpers/workspace-actions-scenario.ts:195](../e2e/helpers/workspace-actions-scenario.ts#L195) |
