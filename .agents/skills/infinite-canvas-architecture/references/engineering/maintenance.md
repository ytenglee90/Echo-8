# 维护开发技能

仓库内 `.agents/skills/infinite-canvas-architecture` 是唯一规则源。全局仅供发现，转到当前 checkout。AGENTS.md 规定工作区和强制门禁；ARCHITECTURE.md 说明实现结构；ADR-INDEX.md 是决策状态入口。不要将产品内个人技能和开发工具混用。

1. 改决策时在索引登记一个编号、一条状态，明确部分失效的范围和后续编号。整篇失效用“历史”开头并给出替代依据。在 [目录配置](../../scripts/catalog.mjs) 选择受影响的主题，区分首读与按需追溯。更新相应专项约束、真实源码入口与定向测试，确认旧决定不再被当成现行行为。
2. 插件 ID 和声明文件由 [共同发现逻辑](../../../../../scripts/lib/discover-plugins.mjs) 读取，分组、权限与运行时行为仍由注册审计验证。增加插件要在主题列出所有者。新增模式和专题同时覆盖成功、冲突、失败和只读案例。
3. 从仓库根执行 `pnpm run architecture:maps`，检查四张表的差异。`pnpm run test:architecture-skill` 只读核对文件、索引、命令、技能元数据、导航和行为反例。它随普通 test 运行。CI 不读个人目录。
4. 本地有全局入口时另运行 `node .agents/skills/infinite-canvas-architecture/scripts/check-skill-consistency.mjs --global`。全局只保留入口和界面元数据。入口预览用同目录的 `global-entry.mjs`，不自动写用户目录。更新前保留本机改动。
5. 对行为变化，选一个真实任务从冷启动走完：记录是否定位正确所有者、有效决策、不能采用的旧行为、最小回归与无法验证项。例：编辑器只显示可读字数、原文仍须保留；工作流未获回执不能报完成；跨书续接必须拒绝。实际错误先判断是路由、参考、程序还是夹具问题，再加回归。脚本只证明结构与路由，不能证明模型的全部判断正确。
