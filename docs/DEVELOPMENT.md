# Echo-8 开发与交接

在包含 `package.json` 和 `AGENTS.md` 的 `infinite-canvas/` 目录工作。开始前阅读 [AGENTS.md](../AGENTS.md)、[工程治理与接入状态](INDEX.md)、[Echo-8 工程技能](../.agents/skills/echo8-engineering/SKILL.md)、相关契约与有效 ADR。`GEMINI.md` 和 `.agents/rules` 仅为工具入口，工程技能按需引用已接入的 V1.4 规范。治理检查另需 Python 3.10+ 标准库，见[验证说明](project/verification.md)。

## 环境与安装

需要 Node.js >=22.13.0 和 `package.json` 指定的 pnpm。依赖以 `pnpm-lock.yaml` 为准：

```powershell
pnpm install --frozen-lockfile
pnpm run dev
```

原生依赖构建许可集中在 `pnpm-workspace.yaml`，不向未知依赖开放构建脚本。

## 换设备后继续使用 Codex

可以从 GitHub 克隆，或解压开发迁移包。迁移包中的 `Echo-8/Canvas-App/infinite-canvas/` 是开发项目，包含完整 Git 历史、打包时的未提交及未跟踪开发文件、源码、锁文件、仓库工程规范与技能、测试、迁移、许可证和便携成品。历史包中的旧入口以当前 AGENTS 和 INDEX 为准。不包含依赖、本机书籍、浏览器数据、登录凭据或构建缓存；解压后的工作区根目录只有入口说明和 `Canvas-App/`。

```powershell
git clone https://github.com/ytenglee90/Echo-8.git
cd Echo-8
git status --short
git log -1 --oneline
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm run dev
```

解压方式不必再次克隆，先进入 `Echo-8/Canvas-App/infinite-canvas/`，再执行上述检查和安装命令。使用 Node.js >=22.13.0、pnpm 11.19.0；缺少指定 pnpm 时可先运行 `npm install --global pnpm@11.19.0`。Linux 浏览器运行库缺失时使用 `pnpm exec playwright install --with-deps chromium`。依赖和浏览器需要在新设备重新安装，不复制旧设备的 `node_modules`。

在 Codex 中打开包含 `package.json` 的 `infinite-canvas/` 文件夹，先让它读取 `AGENTS.md` 和本文，再读取[当前交接](project/debt-handoff.md)获取最新状态。项目规范与工程技能随仓库携带；后续开发仍在同一源码目录中进行。GitHub 推送身份、Cloudflare 身份和本机环境变量需要在新设备独立配置，环境变量格式见 `.env.example`、`.dev.vars.example`，部署见项目内 Cloudflare 文档。

源码迁移包不迁移画布书籍或浏览器恢复副本；书籍通过正式保存的 `.e8` 文件或既有云同步单独转移。旧 `.echo8` 请保留原件，将副本改名为 `.e8` 再打开。容器仍须通过[文件格式](FILE-FORMAT.md)校验。个人 AI 配置同样不随源码分发。`Canvas-App/archives/` 的旧资料归档仅保存在本机；如需携带其中的书籍或资料，另行复制该归档。

在 Codex 中可以使用以下开场指令：

> 请先阅读 AGENTS.md、.agents/skills/echo8-engineering/SKILL.md、docs/INDEX.md 和 docs/project/debt-handoff.md，检查 Git 状态并保留所有现有改动，按 AI Engineering Kit V1.4 继续处理当前任务。

## 再次打包

在项目目录使用 PowerShell 7：

```powershell
pnpm run build:portable
pwsh -NoProfile -File scripts/Export-DevelopmentBundle.ps1
```

压缩包输出到 `Canvas-App/packages/`。脚本保留隐藏的 `.agents/` 和 `.git/`，使用当前工作目录文件而非仅导出最后一次 Git 提交；归档完成后逐文件校验 SHA-256，并生成 ZIP 的 `.sha256` 校验文件。内部 `DEVELOPMENT-MANIFEST.json` 列出每个开发文件的路径、大小和校验值。脚本排除依赖、缓存、测试结果、日志、真实环境变量和本机 AI 配置，且拒绝打包含凭据配置的 Git 配置文件。

## 验收与交付

日常执行以[交付流程](DELIVERY.md)为准：先影响与定向验证，冻结后完整CI一次；不要求本机、push、PR、main重复执行。以下列出完整流水线的职责，顺序唯一来源为verification.json，不是每次提交再手工运行一遍的清单。成品由CI构建、验收并作为artifact/Release分发，发布复用原字节，不回写源码提交。

```powershell
pnpm run typecheck
pnpm run lint
pnpm run test
pnpm exec playwright install chromium
pnpm run test:e2e
pnpm run test:performance-browser
pnpm run build
pnpm run build:portable
pnpm run test:portable
```

当前验收结果以本次运行记录为准，不沿用旧交接包的测试数量。单 HTML 只能从源码构建，输出到 `artifacts/Echo-8.html`，连同纠错规则与 SHA256 清单分发；不直接修改生成文件。Cloudflare 部署步骤见 [部署说明](CLOUDFLARE-BYOC-DEPLOYMENT.zh-CN.md)。

## 代码归属

- `src/core` 负责内核协调，`src/protocols` 定义公开数据契约，`src/services` 放跨功能复用的计算、校验和适配逻辑。
- 功能实现随所属插件放在 `src/plugins`。助手的本地指令解析和分类器在 `ai-assistant/language`，画布控制的群组引用解析在 `canvas-control`。插件间通过内核路由的公开消息与能力协作。
- `src/ui` 提供共享控件和交互工具，`src/shell` 负责装配界面。书库和云同步共用 `BookNameEditor`，各自提交重命名命令。工作区窄屏布局和通知样式在 `app/styles/workspace-layout.css`。
- 测试位于 `tests`、`e2e`、`portable-e2e`、`browser-performance` 和 `language-e2e`，构建与夹具脚本位于 `scripts`。

Playwright 启动时会清空当前套件的输出目录。每份配置都要指定独立的 `outputDir`，例如性能测试使用 `test-results/performance/`。需要留存的记录放在这些子目录之外。

## 本机资料与清理

`local-data/` 只用于本机书籍、个人连接及数据库备份，全部排除于 Git 和发布产物。API Key、浏览器本地数据库、授权句柄、个人配置和会话记录不可放入源码或交接包。依赖、构建缓存与测试诊断可再生成；源码、迁移、许可证和未知插件兼容逻辑不能按“重复文件”删除。

压力夹具按需运行 `pnpm run fixture:brutal` 与 `pnpm run verify:brutal`，不随源码仓库分发。项目工程技能在 `.agents/skills/` 维护，工程规范与项目知识通过 [INDEX.md](INDEX.md) 导航；`pnpm run test:engineering` 检查知识链接、ADR 索引和工程技能。

浏览器运行、测试与发布仅维护 Chromium。项目四个 Playwright 配置分别用于托管、单 HTML、性能及工作区语言；自动门禁拒绝未登记配置和其他设备目标。完整验收后执行 `pnpm run test:architecture:report`，以同源码证据逐项确认十大目标。
