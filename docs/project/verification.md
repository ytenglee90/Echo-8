# 验证记录与复现边界

## RELEASE-20261215

2026-12-15，按负责人“发布和提交”要求验证当前工作树，范围见[发布决定](decisions.md#release-20261215)。Windows 本机 Node 24.21.0、pnpm 11.19.0，沿用已安装的 Chromium。仅在命令环境匹配原有 pnpm 存储布局并禁止自动安装；冻结安装使用离线缓存。Python 使用宿主实际运行时，系统 python.exe 商店别名无法启动，不计为检查通过。

| 检查 | 最终结果 |
|---|---|
| governance.py check、echo8-catalog.mjs | 退出 0；30 个 manifest、195 条能力声明一致，保留静态检查范围限制 |
| pnpm install --frozen-lockfile --offline | 退出 0；锁文件和依赖声明未变 |
| pnpm audit --prod | 退出 0；未发现已知生产依赖漏洞 |
| typecheck、lint | 退出 0；锁测试夹具修订后再次通过 |
| 锁取消定向复验 | 正常宿主与 --no-experimental-global-navigator 各 5/5；修订前后失败与通过分别保留 |
| pnpm run test | 最终复跑 1,575 项单元和 3 项工程检查器测试通过，双入口注册审计通过，零网络请求 |
| pnpm run test:e2e | Chromium 446/446，通过；4 workers，零重试、零跳过，禁止更新快照 |
| pnpm run test:performance-browser | 1/1，通过原 2,000 节点、1,600 连线与 2,000 万字符场景 |
| pnpm run build | 托管生产构建退出 0 |
| pnpm run build:portable | 退出 0；重新生成 HTML、规则与 SHA256 清单，HTML 3,689,842 字节 |
| pnpm run test:portable | 真实 file:// 237/237，通过；4 workers，零重试、零跳过；额外交付书用例使用既有 synthetic-45.e8 合成书 |

HTML SHA-256 为 `84457971f9687fd5d09508f557e5cbf31efa7de3f08b446eb84c019b82ae8a9a`，规则 SHA-256 为 `de6a2fcbafa11f7ef01cfe08996cb63d0d0c4d8479d761efb2d5eb69159e927a`，均已独立读回核验。保留既有单文件体积和 Vinext 路由静态分类提示。

上一版 GitHub run 49249775936 的单元失败已定位为 Node 22 缺少 Web Locks 时，迟到原生锁测试误用了同步进程锁。通过关闭 navigator 在本机复现原断言失败，再仅修订测试夹具；保留拒绝和释放断言，并新增持锁数量检查。产品 src、app、cloud 与浏览器验收启动时的逐文件摘要一致。托管全部用例完成后，Windows 测试服务收尾未退出；核实 PID 与专用 3057 端口后仅结束本轮 vinext 服务，其 workerd 随之退出，测试正常报告 446 passed、退出 0。性能回归改用显式管理的隔离服务，结束后关闭，无产品或门禁改动。

原线上 Worker 版本为 `9008dee8-26fb-41a9-9597-a88786437cba`。已记录 D1 Time Travel 当前恢复书签，完整数据库导出被自动审批拒绝且未执行；采用 Cloudflare 原生备份记录，不进行数据迁移或恢复。GitHub main 远端预检与本地基线一致，推送凭据已用 dry-run 核验。

产品与规范已提交为 `ae42fbe6257eec3d609ab2a09d5b615670f1f99e`。使用已通过门禁的 dist 构建执行 `pnpm exec vinext-cloudflare deploy --skip-build --config dist/server/wrangler.json`，退出 0，现有主站 [echo8.ytenglee90.workers.dev](https://echo8.ytenglee90.workers.dev) 的新 Worker 版本为 `ae000c1e-f1fc-49de-bc0a-e610e1dcdf7b`。既有 CONTROL_DB、ASSETS、Origin 绑定保留；没有执行数据库、个人数据 Worker 升级或秘密更新。

2026-12-15T14:32:28Z，独立全新 Chromium 上下文对正式网址完成线上冒烟：HTTP 200、书库启动、新建本机节点、正文编辑、打开纯正文浮窗、窄窗编辑、系统关闭后原画布保留修改均通过。未捕获页面异常或本站 5xx，无模型请求；未登录个人账户或修改远端书籍。截图与脱敏 JSON 保存在本机日志目录。后续提交仅补充发布和交接记录，不改变已部署产品源码。

本机日志和恢复元数据位于忽略目录 `test-results/release-20261215/`。本次没有验证其他浏览器、真实个人书籍、原生系统输入法、付费模型或跨设备云端授权流程；不宣称这些范围通过。正式交付的浏览器范围沿用负责人已批准的 Chromium 限定，现有 CI 配置保持原样。

**BF-20261214 · 2026-12-15 · [接入基线已批准](decisions.md#bf-20261214-v14)**。工作目录为 `Canvas-App/infinite-canvas/`，HEAD 见[基线](architecture-baseline.md)。Windows，Node v24.21.0，pnpm 11.19.0。Kit 需要 Python 3.10+，本机使用 Codex 随附的 Python 3.12.16，表中 python 指该解释器。项目验证命令、源目录及禁止依赖以[验证配置](verification.json)为准。未授权自动安装、依赖修复或环境持久变更。

## ENGINEERING-SKILL-V1

2026-12-15，负责人明确授权创建基于 V1.4 的新工程技能并替换旧技能。范围与决定见 [ADR-0275](../ADR-0275-V14-ENGINEERING-SKILL.md)和[授权记录](decisions.md#engineering-skill-v1)。本次不修改产品源码、公开协议、格式或部署配置。

修改前归档本次涉及文件及当时工作树中的未提交/未跟踪文件，共 154 个条目，逐项读回校验 SHA-256。本机恢复点为 `local-data/maintenance/engineering-skill-replacement-20261215-155532/before.zip` 及同目录 manifest.json；其中包含旧项目技能的 43 个文件和旧用户入口的 2 个文件。删除前重新核对文件集合与摘要，保护旧技能里已有的未提交修改。归档为忽略的恢复材料，不是活动规则来源。

最终结果：项目旧技能的 43 个文件与用户级旧入口的 2 个文件已删除，新工程技能和用户级发现入口已安装并核对摘要。活动入口、源码工具和包命令中已无旧技能引用；旧名称仅保留在显式退役记录及本机恢复归档中。新项目技能已手动用于本次代码审查，宿主新会话发现仍未验证。

| 检查 | 实际结果 |
|---|---|
| 工程技能与项目知识 | 47 份文档、275 份 ADR 和 1 个已审项目技能通过；3 项检查器负例测试通过 |
| 治理与目录 | 普通治理检查通过；30 个插件、195 条能力声明、接入路径及命令顺序比对通过；T0 编排回归 10/10 |
| typecheck / lint | 均退出 0 |
| test | 1,575 项业务单元测试通过，注册审计通过，审计网络请求 0 |
| test:e2e | 2 个 worker、独立端口 61584，446/446 通过，原命令退出 0 |
| build:portable | 退出 0，重建 HTML、规则与校验表；HTML 3,689,842 字节 |
| test:portable | 2 个 worker，236 项通过，1 项按条件跳过，退出 0。跳过项需要 ECHO8_ACCEPTANCE_BOOK，本次未提供外部交付书 |

从浏览器验收开始到便携测试结束，src、app、cloud 的逐文件摘要保持一致。产物覆盖前另存 before-build.zip。未修改业务源码、依赖、锁文件或断言；测试范围为本地 Chromium，无生产部署。

原生 `pnpm run test:engineering` 首次触发 pnpm 11 的依赖自动安装检查并在无 TTY 下中止，没有执行测试或完成安装。之后沿用项目检查器的临时环境：保持实际全局虚拟仓库布局、依赖不一致时报错、禁止 Corepack 联网；原脚本通过，未修改依赖或锁文件。

托管用例全部完成后，开发服务器已关闭监听但 Node 进程未退出；核对本轮 PID、启动时间和全部 446 项完成记录后停止该进程，原测试命令正常退出 0。外层日志包装器随后因 GBK 输出错误中止；确认原命令结果后，在临时子进程设置 UTF-8 并继续构建和便携回归。未改项目启动或测试配置。

系统 `skill-creator` 的 quick_validate.py 尝试执行时缺少 PyYAML，未成功运行；没有为此安装依赖。新技能的 YAML、名称、描述、UI 调用和本地引用已通过项目的 Node/YAML 检查器。当前会话启动时已暴露旧技能元数据，磁盘替换不能撤回已加载上下文；新会话的自动发现和触发仍待验证。

## T3-callers

2026-12-15 · [追加范围](decisions.md#t3-callers)涉及 7 个源文件和[工作区动作测试](../../tests/workspace-actions.test.ts)。以下结果基于 54755c0 的现有工作树，包含之前的试点及编辑器改动。

- 用项目的 TypeScript 编译器核对 [13 处直接请求](contracts.md#t3)的共享类型来源、请求表达式和异步结果。内存中将 nodeId 拼成 nodeID，13 处均报 TS2561。将每个 `length` 的原表达式转为字符串，改动前 1 处报 TS2322，改动后 13 处均报错。最初用常量替换还触发了未使用变量诊断，改为 String(原表达式) 后只产生预期的类型错误。6 个文件去掉类型和注释后的 JavaScript 一致。
- 工作区读取、比较和摘录预览的 JavaScript 有变化。使用模拟正文服务对比改动前后 504、168、504 组参数的校验、调用和结果，共 1,176 组一致。在内存模式下使用应用内核运行的 3 项回归在改动前后均通过，包括 UTF-16 切片、字符串参数、长度上限和过期修订。编辑器 4 种长度的初读、改写、撤销及缺失节点复核通过。
- 就绪检查、目录核对、类型检查和 lint 通过。定向测试 179 项及内核 9 项通过，含 2,000 万字符正文、热停用、TXT 和 DOCX 导出。首次 `pnpm run test` 的 11 项导航、1,575 项 Node 测试和双入口注册检查通过。
- 托管回归期间，[ADR-0275](../ADR-0275-V14-ENGINEERING-SKILL.md) 更新了工程入口。工作树检查发现这一变化后暂停构建。确认产品源码、依赖、浏览器用例和构建命令一致后，按新入口重新通过就绪、目录、类型和 lint 检查。再次运行 `pnpm run test`，通过 3 项工程检查器测试、1,575 项 Node 测试和双入口注册核对。
- 按顺序执行 `pnpm run test:e2e`（446/446）、`pnpm run build:portable` 和 `pnpm run test:portable`（237/237）。HTML 共 3,689,842 字节，SHA-256 前 16 位 84457971f9687fd5。两份规则资源不变，已复核校验表。保留 Vite 的 500 kB 分块警告。两套均使用本地 Chromium、4 个 worker，禁止更新快照。与上轮用例 ID 和标题一致，无跳过或重试。便携版使用 45 卡合成书，未使用真实书籍、测试其他浏览器或部署。

本机忽略目录 `test-results/t3-unify-20261215/` 留存编译对照、模拟测试、回归日志与报告。摘要 evidence.json 的 SHA-256 为 cf998f6a41fd1ae87371d45d20865b453b0c390a49a5c9c666ab641c076e2e59。

## T3

2026-12-15 · [G4 单点试用](decisions.md#t3)。核对同一 HEAD 54755c0 上两份工作树。首次 T3 只变动 [ContentReadRequest、ContentReadResult](../../src/protocols/content.ts)、[提供者](../../src/plugins/text-node/capability-runtime.ts)、[编辑器](../../src/plugins/editor/editor-runtime.ts) 与[内核回归](../../tests/kernel-contract.test.ts)共 4 个文件。恢复验收时工作树另有 37 个文件差异，包含 [ADR-0274](../ADR-0274-DETACHED-EDITOR-WINDOW.md) 所述浮窗变更。这 4 个 T3 文件的摘要保持一致。保留两个阶段的本机归档，未回退其他改动。

### 契约与兼容

- 按 TypeScript 调用表达式核对 [13 处直接请求](contracts.md#t3)。在内存中分别拼错 totalLength 和 nodeId，将 revision 和 length 改为字符串。接入前提供者和调用处均未报错，接入后四种错误分别被 TS2322 或 TS2561 拦截。正常源码通过类型检查。使用项目编译选项去掉注释比较三份产品文件，前后 JavaScript 字节相同。
- [B21](behavior-baseline.md#b21) 在接入共享声明前后均通过。另在独立 Node 进程内临时导出实际 readWholeDocument，使用内存内核、文本节点插件与编辑器视图客户端，对照同一批长度 0、5、65,538、262,144 的正文。初读、改写、撤销均相符，缺失节点按预期拒绝。生产代码未增加导出。
- 首轮定向内核 11/11、架构边界与编辑器、纠错、工作区动作合计 86/86。首次全量 Node 1,570/1,570，命令注册核对通过。托管 438/439，退出 1，停止当轮构建。唯一失败在 [rule-import-cancel.spec.ts](../../e2e/rule-import-cancel.spec.ts) 原第 52 行，按 Escape 后 5 秒内设置中心仍在。原报告与追踪保留。

### 当前工作树验收

原失败场景单进程开启追踪重跑 5 次均通过。当前工作树先通过一次托管 446 项、构建和便携 237 项。另以受控 File.text 在读取规则文件时暂停。进入忙碌状态后，原用例按“选择新的纠错规则”查找的状态已为零，但导入面板仍在。此时 Escape 只取消导入，设置中心保留。放行读取并等待整个面板消失后，Escape 关闭设置中心。两条诊断路径均通过。原追踪中开始设置文件到发送 Escape 约 15 毫秒。试验证实了等待条件的缺口，未确定首轮失败的唯一原因。

[回归用例](../../e2e/rule-import-cancel.spec.ts)改为先确认选择界面已出现，再按原 15 秒上限等待整个导入面板退出。保留最终关闭断言，未改产品。在修改后的测试文件上用 2 个 worker、`--repeat-each=5 --trace=on` 复测 3 项，15/15 通过。下表记录最终验收。

| 项目 | 结果 |
|---|---|
| 就绪检查、目录、类型和 lint | 各退出 0。使用 `python -B tools/governance.py check --ready`、`node --experimental-strip-types tools/echo8-catalog.mjs`、`pnpm run typecheck`、`pnpm run lint` |
| 定向与全量 | 11 项内核通过，编辑器夹具和编译输出重验一致。`pnpm run test` 中 11 项仓库导航测试、1,574 项 Node 测试和双入口注册核对通过 |
| `pnpm run test:e2e` | Chromium 托管 446/446，原失败用例在全量中通过 |
| `pnpm run build:portable` | 退出 0。HTML 为 3,689,744 字节，SHA-256 前 16 位 b2a9336c24e6ab48。与恢复验收时的 HTML、两份规则资源及校验表逐项一致。保留 Vite 的 500 kB 分块警告 |
| `pnpm run test:portable` | Chromium file:// 237/237，含上轮 45 卡合成书 |

两套 Chromium 全量测试均为 4 个 worker，使用隔离目录、离线资产与 `--update-snapshots=none`。对照收集清单，原用例 ID 和标题均保留，每套增加 7 项。无跳过或自动重试。目录和单测命令包含原有链接及导航一致性检查。未修改 CI、安装依赖、使用真实交付书或部署，未做其他浏览器兼容测试。

本机忽略目录 `test-results/t3-20261215/` 保留两次归档、编译实验、编辑器夹具、报告和追踪。摘要 evidence.json 的 SHA-256 为 1441a7a04a9ae936025d01a45385d2ab60e4396494c76c8f9bc772172511f146。目录可能被清理，复核以保留的测试代码和本节范围为准。

## T2-ACD

2026-12-15，按[本次范围](decisions.md#t2-acd)仅使用 Chromium 153.0.8010.12。Windows 11 22631，i7-14700K，28 个逻辑处理器，约 32 GiB 内存。与[接入基线](#基线就绪检查)的 1,127 份文件摘要一致。浏览器用已安装依赖、离线语言资产和合成数据，每轮新建本地 vinext 开发服务、独立端口及输出目录，结束后关闭。原有超时和断言保持不变，无自动重试或快照更新。

前置 `python -B tools/governance.py check --ready`、`node --experimental-strip-types tools/echo8-catalog.mjs`、`pnpm run typecheck`、`pnpm run lint` 各退出 0。仓库画布技能涉及的操作限前置参考阅读与目录命令内置的 checkLinks。后续按项目源码、原测试和实测数据独立取证。T2-A 暴露的失败保留，T2-C、T2-D 为独立诊断，未继续构建或发布。未执行全量交付流程或重建便携成品。

本机忽略目录 `test-results/t2-acd-20261215/` 保留 67 份既有改动的归档 `orig.zip`、测试日志、临时探针和追踪。`evidence.json` 包含用例 ID、测量值和 131 份文件的摘要，SHA-256 为 `220dbd543b3d765320e5f5a2922ff046b3b506e1a5a2654502a7e944cadf94fa`。本机目录可能随测试清理。

### T2-A

对照原始报告，27 项中 17 项等待书库超时、9 项耗尽整例时限、1 项合成工作流仍在运行。原集合只跨 8 个文件。[配置](../../playwright.config.ts)按文件并行，为达到 14 个并发进程，从 account-persistence-preferences、connection-junctions、editor-formatting、empty-canvas、group-connections、minimap、persistence-checkpoint、workspace-actions 各加入首个用例。用同一份 35 项 ID 清单逐轮复制为选择文件。执行 `pnpm run test:e2e --workers=N --last-failed --last-failed-file <副本> --update-snapshots=none --add-reporter=json --output <分轮目录>`。并发峰值根据用例起止时间核对。每份报告均无跳过、无重试。P95 取排序后第 34 个用例的耗时。

| 进程峰值 | 开始前的服务状态 | 通过 | 原 27 项通过 | 总秒数 | P95 秒 | 最低系统可用 GiB | 退出码 |
|---|---|---|---|---|---|---|---|
| 2 | 新服务 | 35 | 27 | 55.86 | 6.75 | 13.79 | 0 |
| 6 | 新服务 | 35 | 27 | 39.91 | 10.23 | 11.45 | 0 |
| 14 | 新服务 | 34 | 26 | 44.64 | 19.93 | 8.12 | 1 |
| 14 | 预先打开一次书库 | 34 | 26 | 42.62 | 16.48 | 8.17 | 1 |
| 14 | 新服务 | 34 | 26 | 44.04 | 19.08 | 8.57 | 1 |
| 14 | 预先打开一次书库 | 34 | 26 | 42.40 | 16.55 | 8.53 | 1 |

各轮均先请求服务根路径确认可用。预热另用独立浏览器打开书库再退出。首次预热脚本未找到直接依赖 playwright，退出 1，尚未跑用例。改用仓库已安装的 @playwright/test 后完成两轮。未安装依赖。

4 轮 14 并发均在 [critical-workflows.spec.ts](../../e2e/critical-workflows.spec.ts) 第 504 行用例进入第 10 行时，等待书库可见超过 5 秒，尚未检查首页按钮。另用 `observe.mjs` 同时导航独立浏览器，记录原 5 秒窗口内的结果后继续观察。2 个页面均在导航完成后约 1.83 秒观测到书库。14 个页面均超出窗口，最终在约 5.10–5.15 秒观测到书库，未记录页面异常、失败请求或 HTTP 错误。时间包含自动化轮询。结果支持高并发下书库就绪延后。未定位唯一瓶颈，也无法覆盖原 27 项的全部原因。保留默认配置，后续分段测量脚本请求、执行与首次渲染。

### T2-C

[正式性能测试](../../browser-performance/extreme-canvas.spec.ts)用 `pnpm run test:performance-browser --workers=1 --repeat-each=3 --update-snapshots=none`，退出 0，3/3 通过。三次共享本轮开发服务，浏览器上下文独立。每次 2,000 个节点、1,600 条连线、一个 2,000 万 UTF-16 单元的正文，使用有换行的合成内容。[原预算](../PERFORMANCE-BUDGETS.md)保持不变。

| 毫秒 | 第一次 | 第二次 | 第三次 | 上限 |
|---|---|---|---|---|
| 开书至命令可用 | 8,186 | 6,125 | 5,905 | 15,000 |
| 小地图 | 451 | 481 | 443 | 5,000 |
| 全选 | 418 | 461 | 377 | 5,000 |
| 编辑器打开 | 513 | 531 | 489 | 5,000 |
| 首次输入至断言通过 | 1,194 | 1,174 | 1,107 | 5,000 |

从[内核契约](../../tests/kernel-contract.test.ts)提取原夹具及长文和搜索两例，仅加计时输出，分别在 3 个新 Node 进程运行，6/6 通过。306 块。创建 24.2–27.8 毫秒、中部编辑 1.61–1.71 毫秒、保存 317–408 毫秒、解析 196–199 毫秒。正向补丁 84,676 字节。2,000 节点搜索用例含建图和检索共 4.29–4.33 秒，字面查询约 14 毫秒。

独立观测副本沿用原交互，普通视口挂载 20 张卡，全选后 16 张。保持小地图打开，逐次插入 24 个中文字符并核对正文。含自动化和追踪开销的插入至断言 P95 为 1,459 毫秒。另关闭诊断追踪，用相同画布各插入 12 个中文字符，直接在页面内从 beforeinput 计到动画帧回调。该值反映调度延迟，无法直接代表屏幕实际显示时刻或原生输入法表现。

| 正文长度 | 首帧中位毫秒 | 首帧 P95 毫秒 | 第二帧中位毫秒 | 输入前后强制回收后 JS 堆 MiB |
|---|---|---|---|---|
| 2 万 | 68.3 | 188.1 | 170.5 | 56.0 → 59.7 |
| 2,000 万 | 187.2 | 226.7 | 362.6 | 76.6 → 98.5 |

另在长文中插入 36 个字符，编辑区 DOM 的 textContent 由 262,016 增至 262,052 个 UTF-16 单元。每 12 次回收后的 JS 堆依次约 95、104、104 MiB，最终校验后约 94 MiB。短时采样无法判定长期泄漏。对 Chromium 主线程 9,993 个 CPU 样本按栈中最近的 src 文件归类，[字符统计](../../src/services/text-metrics.ts)占 40.5%，[插件上下文](../../src/core/plugin-manager.ts)占 16.2%，[选区恢复](../../src/plugins/editor/dom-text-selection.ts)占 9.0%。可见 [countContentChunks](../../src/plugins/text-node/operations.ts)、[摘要读取](../../src/plugins/text-node/plugin.ts)与受控输入选区恢复调用链。样本包括后台统计和回收。后续应分别验证每条路径对延迟的影响，保持修订、可读字数与选区语义。

### T2-D

Node 使用 `node --experimental-strip-types --test --test-concurrency=1`，各组均退出 0。分项计数包含重复执行。

- 10 份服务与插件测试 37/37，覆盖注册冲突、惰性加载、[持久化屏障](../../tests/persistence-barrier-checkpoint.test.ts)、历史压缩、工作区恢复、混合移动与连线。内核筛选 37/37，含热停用、历史、迁移、长文、搜索和 B15–B19。[合成工作流](../../tests/ai-collaboration.test.ts) 2/2，验证停用后不重发和持久化拒绝后的回滚。
- 用同一内核夹具另做 2 项压力试验，2/2 通过。文本插件 50 次暂停与 50 次停用交替，每轮关闭后资源为零，旧历史可撤销重做，重启两次仍只有一份 UI 贡献，资源恢复为 83 项。每 10 轮序列化、解析并在新内核逐条校验，10 次一致。另模拟提供者注册后启动失败 50 次，清理后重新启动，每轮调用仅响应一次。
- 独立重复 10 轮，每轮 11 项，110/110 通过。包括上述工作流两例、在途请求停用、[旧书及写入失败 B15–B19](behavior-baseline.md)、任务占满时的日志确认、失败重试与快照期间的日志隔离。
- Chromium 以 2 个进程运行 [恢复管理](../../e2e/recovery-management.spec.ts)、[安全启动](../../e2e/startup-recovery.spec.ts)与[检查点](../../e2e/persistence-checkpoint.spec.ts)三份测试，5/5 通过。未读取真实交付书、调用付费模型、演练生产备份恢复或发布。

## 基线就绪检查

2026-12-15，按[正式接入决定](decisions.md#bf-20261214-v14)复核。HEAD 与 [T2-F1](#t2-f1) 一致。核对该轮 7 份浏览器报告和[合成书补验](#合成书补验)的便携全量报告，8 份摘要均相符。源码、测试、工具及 4 份输出与受测版本一致。托管 439/439、便携 230/230 均为此前本地 Chromium 的结果，后者使用合成书。

复核范围包含未提交改动。按 Git 索引和未忽略的未跟踪文件，取 `src/`、`app/`、`tests/`、`e2e/`、`portable-e2e/`、`scripts/`、`tools/`、`artifacts/`、`.github/workflows/` 下的普通文件，另含 `package.json`、`pnpm-lock.yaml`、`public/Echo-8-text-assist-rules.txt` 与项目目录的 [module-catalog.json](module-catalog.json)、[capability-catalog.json](capability-catalog.json)、[verification.json](verification.json)。按仓库相对路径的 Unicode 码点升序排列，每行写入文件原始字节的 SHA-256 小写十六进制值、两个空格、以斜杠分隔的路径和 LF。共 1,127 个文件，合并文本的 UTF-8 字节 SHA-256 为 `2bba6c0034e8e307eaa6968dc6e307498deeb3858ab42ed6d3c40c96f6c93d56`。

登记前归档 67 份未提交文件并读回校验。本机忽略目录 `test-results/v14-adopt-20261215/` 中的 `before.zip`（SHA-256 前 16 位 788e30de046538fe）和 `before.json` 用于本次差异复核，可能被后续测试清理。

| 本轮命令 | 退出码 | 核对结果 |
|---|---|---|
| `python -B tools/governance.py check` | 0 | 普通检查通过。启发式扫描 654 个 JS/TS 文件，匹配 3,213 处相对导入 |
| `python -B tools/governance.py check --ready` | 0 | 档案与接入记录均为 approved，指令审查为 reviewed，4 项冲突已解决 |
| `node --experimental-strip-types tools/echo8-catalog.mjs` | 0 | 30 个插件清单、195 条能力声明（含核心）一致。核对 41 份文档的本地链接、接入证据路径和脚本名 |
| `python -B -m unittest tools.test_verification -v` | 0 | 10/10 通过，覆盖命令顺序、前置拒绝、启动失败、失败即停和成品保护 |
| `git diff --check` | 0 | 仅提示部分已有文件在 Git 下次处理时将转换行尾 |

另以 `unittest.mock` 在内存中逐次替换检查器读取的单一字段。档案为 draft、接入为 draft、接入授权引用为空、指令审查为 blocked 时，`check(ready=True)` 均返回对应错误。还原读取方式后通过。未改磁盘审批数据。对照接入前的 1,706 份文件，差异仅在 [INDEX](../INDEX.md) 和 13 份项目记录。另核对这 14 份文件中的 360 处本地引用（含 73 个章节定位），均可解析。

本轮只核对接入就绪状态、目录和工具回归。未执行会重新构建成品的组合命令 `verify`，未重跑浏览器、远端 CI 或部署。检查器只验证结构和已配置的规则，不能认证授权、运行时行为或发布就绪。

## 合成书补验

**2026-12-15 · 本地 Chromium 153.0.8010.12。** 上轮 [T2-F1](#t2-f1) 的 229 通过、1 条件跳过保持原记录。本次使用合成输入单独补验，未提供外部交付书。核对上轮 7 份浏览器报告摘要及验收清单，源码、测试、依赖清单及 4 份成品与上次验证时一致，差异仅为后补的 9 份项目记录。沿用上轮 HTML（SHA-256 前 16 位 d8aad33691ec9523）、离线环境及原超时。未重建成品或重跑托管全量。

1. 用 [workflowHarness](../../tests/helpers/workflow-harness.ts) 的内存内核及固定响应提供者创建 5 条相互独立、各含 9 个串行任务的链，并行上限 4。调用 `ai.collaboration.start@1`，等待 45 项全部发布并各有唯一成果。用原生写入器生成 v2 书籍，经独立内核重开后卡片、成果 ID 和修订相同。生成时 45 次本地模拟调用，重开时 0 次。
2. 仅给本轮便携测试进程设置 `ECHO8_ACCEPTANCE_BOOK` 指向该合成书。先在 `pnpm run test:portable` 后指定 [delivery-book-acceptance.spec.ts](../../portable-e2e/delivery-book-acceptance.spec.ts) 和 `--workers=1 --trace=on`。原用例 1/1 通过。追踪只含 file 与 blob 请求。在下述副本检查通过后，再执行全量 `pnpm run test:portable --workers=2 --update-snapshots=none`，两次输出分目录并附加 JSON 报告。全量 230/230 通过，零跳过、零重试，两次退出 0。与上轮全部用例 ID 及标题一致。
3. 另用两个离线浏览器上下文经书库打开、等待[命令可用](../../e2e/helpers/canvas-ready.ts)、检查 45 张卡片均为已完成，再从命令面板[另存本地副本](../../e2e/helpers/workflow-artifacts.ts)。第二次打开第一份副本。原件与两份副本经[解析器](../../src/plugins/import-export/codec.ts)读回，8 个文档命名空间逐项一致，含 45 份正文和 125 条连接。未发现页面异常或外部请求。文档修订依次为 681、682、683，保存时间有变化。内存夹具的 7 个插件描述在便携另存后变为 31 个，原 7 个标识均保留。文件摘要不同，未要求逐字节相同。

本机忽略目录 `test-results/t2-synthetic-20261215/` 留存合成书、额外探针脚本、报告及脱敏摘要 `evidence.json`（SHA-256 前 16 位 ed8596126e6b8589）。该目录可能清理。普通治理检查、目录检查通过。此次补验覆盖状态恢复、数据往返和离线边界，不能证明用户的实际交付书可用、外部服务兼容或生产恢复就绪。

## T2-F1

**2026-12-14 · [专项授权](decisions.md#t2-f1) · 编辑器首字偏移已修复，Chromium 合成数据回归通过。** [首次 T2](#t2) 的失败证据继续保留。沿用原工作树、离线环境、浏览器版本、2 个 worker、零自动重试、原断言和超时。验证对象为 54755c0 及本地未提交工作。用例清单按 ID、名称对照，原托管 438 项和便携 229 项全部保留，两端各增同一项 [B20 回归](../../e2e/helpers/markdown-editor-scenario.ts)。

| 检查 | 本轮实测 |
|---|---|
| 修复前最小场景 | 暂停浏览器时钟推进，在点击与下一帧之间用键盘输入首字。原实现得到 `快速输入保*持稳定*`，原断言预算 5 秒内未恢复，退出 1 |
| 修复后定向浏览器诊断 | 编辑器初验 10/10。最终版帧内用例重复 3/3，覆盖组合期间的点击、双次切换及单步撤销重做。原[节点链接用例](../../e2e/critical-workflows.spec.ts)第 2767 行重复 10/10。三轮均退出 0，独立于托管全量 |
| 普通治理检查、目录、类型和 lint | 各退出 0。目录核对 30 个插件、195 条能力声明。审批字段仍为草稿 |
| Node 定向测试 | 下方 V1.4 的边界等 35 项、内核契约 14 项，加 `node --experimental-strip-types --test tests/editor-markdown.test.ts tests/markdown-shortcuts.test.ts` 7 项。56/56 通过，覆盖无效请求、目标视图、过期清理、快捷键、停用重启和旧格式保存重开 |
| `pnpm run test` | 退出 0。技能导航 11/11、Node 1569/1569，零跳过或取消。注册审计通过，网络请求为 0 |
| 历史子集及 `pnpm run test:e2e` | 均退出 0。历史子集 27/27，全量 439/439，均无跳过。历史 27 项及原失败用例在全量中也逐项通过 |
| `pnpm run build:portable` | 托管全量成功后备份并核验 4 份文件。构建退出 0，生成 3,683,243 字节的 [Echo-8.html](../../artifacts/Echo-8.html)。Vite 提示压缩后的 JS 块超过 500 kB。未调整预算。两份规则内容未变，[校验表](../../artifacts/SHA256SUMS.txt)与实际 SHA-256 一致 |
| `pnpm run test:portable` | 退出 0。通过 file:// 验收 230 项中的 229 项，0 失败，1 项按原条件跳过。含 [离线启动](../../portable-e2e/portable-startup.spec.ts)、无意外外链、编辑和保存重开。未提供 `ECHO8_ACCEPTANCE_BOOK`，未运行[外部交付书场景](../../portable-e2e/delivery-book-acceptance.spec.ts) |

**对照。** 复用 [T2](#t2) 的 Playwright 参数、历史 ID 和本地服务隔离方式。原例用 `--repeat-each=10`，新增场景指定 `e2e/editor-formatting.spec.ts --grep "Markdown includes the first character" --repeat-each=3`。全量命令均按实际清单逐项核对。另在托管全量用例结束后，以原探针观察 3 个独立新页面。点击后 5.3–5.8 ms 已选中斜体占位文字，首字 beforeinput 出现在 27.3–28.3 ms，三次均得到 `快速输入*保持稳定*`。时间只描述本机顺序，不作为新阈值。核对各次服务归属后关闭，端口已释放。

**边界。** 见本机忽略目录 `test-results/t2-f1-20261214-721b/` 中的运行记录、追踪、备份和脱敏摘要 `t2-f1-evidence.json`（SHA-256 前 16 位 e270853d71fe7d09）。本轮仅覆盖本地 Chromium，未实测操作系统输入法、其他浏览器或高并发根因，未接触真实书籍、生产服务或部署。公开协议、书籍格式、依赖和 CI 均未改变。T3 暂缓。

## T2

**2026-12-14 · B3 浏览器验收未通过。** [批准范围](decisions.md#t2)内的本地 Chromium 托管全量退出 1。依[原顺序](../../.agents/workflows/verify-echo-8.md)停止构建和便携验收。未执行发布、跨浏览器、真实项目 `verify` 或 `check --ready`，T3 暂缓。

沿用上述环境和原工作树。Playwright 1.63.0、Chromium 153.0.8010.12，已具备 6 份本地语言资源。仅在子进程设置 `ECHO8_OFFLINE_TESTS=1`、`COREPACK_ENABLE_NETWORK=0`、`pnpm_config_verify_deps_before_run=error`、`pnpm_config_enable_global_virtual_store=false` 并关闭遥测。使用合成书籍、隔离上下文和独占的 localhost 3000 端口。保留原断言与超时，未更新快照。

| 实际顺序 | 本轮结果 |
|---|---|
| 普通治理检查、目录、`pnpm run typecheck` 与 `pnpm run lint` | 各退出 0。档案与接入仍为 draft |
| 下方 V1.4 的两组 Node 定向命令 | 边界等 35/35、内核契约 14/14，各退出 0 |
| `pnpm run test` | 退出 0。技能导航 11/11、Node 1568/1568，注册审计通过。托管活跃 29/30、便携 30/30，审计网络请求为 0 |
| Playwright 清单与历史失败子集 | 三次 `--list` 均退出 0。托管 64 文件 438 项、历史子集 8 文件 27 项、便携 47 文件 229 项。按原失败 ID 执行子集 27/27 通过，退出 0 |
| `pnpm run test:e2e` | 约 10 分 32 秒，438 项 ID 与清单相同，437 通过、1 失败、0 跳过、0 重试，退出 1。历史 27 项均通过，含刷新后书籍及偏好、取消拖动、恢复管理和模拟同步 |
| `build:portable` 与便携实跑 | 未构建，未在 file:// 执行任何一项。229 项仅收集。未提供 `ECHO8_ACCEPTANCE_BOOK`，真实书籍验收仍未覆盖 |
| 失败诊断，单独计数 | 原[编辑器用例](../../e2e/critical-workflows.spec.ts)第 2767 行重复 10 次，2 通过、8 次同一断言失败，0 跳过、0 重试，退出 1 |

**复现参数。** 运行 `pnpm run test:e2e` 时附加 `--workers=2 --update-snapshots=none --output <独立目录> --add-reporter=json`，各轮指定独立的 `PLAYWRIGHT_JSON_OUTPUT_FILE`。子集另加 `--trace=on --last-failed --last-failed-file <原失败清单副本>`，来源为本机 kit-v11-20261214-4wh2fk 下的 hosted/.last-run.json。全量按默认配置保留失败追踪。单例诊断另加 `e2e/critical-workflows.spec.ts:2767 --repeat-each=10 --trace=on`。三轮均在结果全部写出、启动器仍等待服务退出时，核对进程父链、日志 PID 与监听端口后关闭本轮服务。已确认端口释放。

**历史 27 项。** 对照原 14 个 worker 的失败追踪与本轮 2 个 worker 的同一批用例。以下时间仅描述本机观测。

- 17 个书库断言原先都超过 5 秒预算。原导航耗时中位数 3141 ms，16 例结束时仍有源码请求未完成且未见 Worker 脚本请求。子集 17 例均在导航开始后 460–522 ms 发出 Worker 脚本请求并获 HTTP 200，书库断言用时 868–922 ms。请求时间不能代表 Worker 就绪。两批记录均未见页面异常或控制台错误。并发、缓存和运行顺序仍可能影响启动，未证实高并发失败的唯一原因。
- 原 9 个超时用例本轮子集各耗时 2861–7027 ms。工作流夹具从设置路由至失败收尾约 15818 ms，未进入页面导航。本轮准备与读取约 1902 ms，随后导航 58 ms，该例共 9932 ms。

**新增失败 B20。** 第 2827 行点击斜体，紧接着输入“保持稳定”。第 2830 行预期末尾为 `快速输入*保持稳定*`，实际为 `快速输入保*持稳定*`，等待 5 秒仍未改变。前面的节点链接、原生输入回退、加粗及无编辑器报错断言均通过。

另在同一诊断服务用 [合成书籍](../../e2e/helpers/text-node-fixture.ts) 打开新文本节点，仅输入“快速输入”、点击斜体、立即逐字输入“保持稳定”。在 3 个独立页面用点击、beforeinput 和 DOM 变更记录顺序，均复现。以点击为零点，首字在 3.1–3.2 ms 写入，下一帧回调在 18.8–18.9 ms，斜体占位文本在 24.0–24.6 ms 才被选中。探针属于诊断，不计入套件。未验证错误格式是否落盘，也未测真实输入法或发生率。

[工具栏](../../src/plugins/editor/EditorFormatBar.tsx)发出 `editor.markdown@1` 后，[编辑器](../../src/plugins/editor/model.ts)校验目标并发出临时意图。[路由](../../src/core/message-router.ts)按帧分发，[写作区](../../src/plugins/editor/EditorWritingArea.tsx)收到时才按当前选区计算编辑。首字先进入正文，后续字符替换占位文字。该顺序足以解释本次偏移。此为修复前的调用链，后续见 [T2-F1](#t2-f1)。

**证据与恢复。** 本机忽略目录 `test-results/t2-20261214-46ce25i/` 保留各轮日志、JSON、trace 及脱敏摘要 `t2-evidence.json`（SHA-256 前 16 位 462600538b11e2af）。其中包含全部 27 项对照、时间线与原报告摘要。该目录可能随测试清理。执行前备份 59 份已有变更，复核记录写入前 1706 份文件摘要全部一致。规则文件、HTML 与校验表共 4 份均未改变，无需回写。没有修改产品、测试、依赖、CI、协议或文件格式。

## V1.4 升级复核 · 2026-12-14

工作目录、HEAD、Node 与 Python 同上。以下为本轮独立执行的检查，使用已装依赖和离线夹具。未调用发布流程。

| 命令或检查 | 结果与范围 |
|---|---|
| `python -B tools/governance.py check` | 退出 0。扫描 654 个 JS/TS 文件、3211 处相对导入匹配。项目档案与 Brownfield 接入仍为 draft。检查器不会认证批准、自动触发或 V1.4 参考资料质量 |
| `node --experimental-strip-types tools/echo8-catalog.mjs` | 退出 0。30 个插件、195 条能力声明、41 份文档的本地引用、接入证据路径与应用脚本名一致 |
| `python -B -m unittest tools.test_verification -v` | 退出 0，10/10 通过。验证项目 T0 的失败停止、禁止隐式安装、命令次序和模拟成品保护 |
| `python -B -m unittest discover -s tests` | 在项目临时目录复制 V1.4 发行包，仅给临时副本换用项目检查器。退出 0，22/22 通过。包括非法导入、重复安装和审批负例。所有测试档案都与实际项目隔离 |
| `node --experimental-strip-types --test --test-concurrency=2` | 退出 0，35/35 通过。依次指定 tests 下的 architecture-boundary、audit-boundaries、junction-movement、workspace-persistence、persistence-barrier-checkpoint，各加 .test.ts。覆盖依赖、事务回退、停用、撤销和日志确认 |
| 内核契约定向测试，命令见下方 | 退出 0，14/14 通过，含 T1 的 5 项合成旧书场景。两轮 Node 均无取消或跳过，定向结果仅代表所选用例 |
| V1.4 资料与入口交叉核对 | 8 份 JSON 无重复键，29 项指令来源、4 项已解决冲突。复核当前 51 个技能入口摘要，另保留 27 个历史路径。三级入口、知识索引、项目文档和参考资料的 285 处本地引用与所用标题锚点可达。十项目标均映射到宪法和需求，7 个上游的 20 条 URL 记录与本地索引一致，未验证网络可达性 |
| `git diff --check` | 退出 0。Git 提示部分文件将按现有配置转为 CRLF，未改行尾配置。未跟踪文件另做字节和内容核对 |

```powershell
node --experimental-strip-types --test --test-name-pattern="^(native v1|text plugin hot-stop|plugin hot-stop|content catalog|selection deletes nodes|palette theme activation|interaction sessions|registered actions execute|TXT and DOCX export)" tests/kernel-contract.test.ts
```

**C2 内存实验。** 使用 `node --experimental-strip-types --input-type=module -` 临时输入脚本，启动仅含 textNodePlugin 的 memory-only 内核。通过 node.create 建立正文 A、一个 U+1F600、B 及 262144 个 x，合计 262148 个 UTF-16 单元，修订为 1。直接请求 content.read@1，默认返回 65536 个单元，请求 300000 返回 262144，起点 1 长度 2 返回完整表情，缺失节点拒绝。起点 −1 长度 1 时回传 −1 和 A，起点 300000 长度 1 时回传 300000 和空串。退出 0。见 [C2 调用方](contracts.md)，仅是现状观察，未引入永久用例或新契约。

**工作区保护。** 写入前将 58 项原文件归档到本机忽略目录 `test-results/kit-v14-mnvdchyt/pre-merge.zip`，逐项读回核对。162 项升级前摘要涵盖分发包、项目知识、技能、验证配置、已有修改、CI、包清单及便携成品等。对比后新增 3 份知识文件、修改 16 份导航或项目文档与记录（含工作区入口），其余 146 项摘要一致。临时归档可能被清理，不含个人书籍、账户或生产数据，不能用于产品数据恢复。无 Git 暂存或提交。

**历史日志核查。** 以下来自本机 `test-results/kit-v11-20261214-4wh2fk/`，未在本轮启动浏览器。按用例路径和行号将 test-e2e-native.log 的 27 项失败与 hosted-retry.log 的 27 项通过逐一匹配。两个日志的 SHA-256 前 12 位分别为 388049a30ad8 和 c8e291948785。

- 17 项在 5000 ms 内未找到书库区域，其中 16 项指向 critical-workflows.spec.ts 第 10 行，另 1 项指向 startup-recovery.spec.ts 第 79 行。它们未到达各自的后续业务断言。
- 9 项首个报告为测试时限耗尽，含 8 项 30 秒、1 项 60 秒。另 1 项在 execution-overview-scenario.ts 第 12 行等待合成工作流完成，触发 workflow-harness.ts 第 26 行的 15 秒断言，当时状态仍为 running。
- hosted-full.log 与 portable-test.log 只能确认 4 个 worker 下分别收集 438 和 229 项，缺少最终汇总。两个 .last-run.json 均显示 passed 和空失败列表，仅含状态与失败 ID，无法确认测试集合、版本或数量。并发、运行顺序、缓存与服务状态均需在 [T2](transition-plan.md) 核实。

**本轮未执行。** 未运行项目 `check --ready`、`verify`，未重新执行六项应用交付门禁、浏览器或发布验证，未重建 HTML。T0 与 T1 的旧结果不计入本轮。未验证新会话自动加载或上游浮动链接，未安装、联网、接触真实资料或部署。

## T0、T1 复验 · 2026-12-14

负责人批准范围见[分项决策](decisions.md#t0)。在同一工作目录和上述运行时执行。以下结果更新前次接入时的指令审查和本机启动状态。原始失败保留在后文。

| 复验 | 结果 |
|---|---|
| `python -B -m unittest tools.test_verification -v` | 项目[回归](../../tools/test_verification.py) 10/10。修改前首批 8 项中 5 项失败，包含四类越过失败步骤的反例及启动命令不匹配。修正后新增环境与脚本替换反例，全部通过 |
| `python -B -m unittest discover -s tests` | 临时复制原始 Kit，只把临时目录的检查器换为项目版，22/22 通过。发行包未改，测试目录已自动释放 |
| `node --experimental-strip-types tools/echo8-catalog.mjs` | 退出 0。核对 30 个插件、195 条能力、39 份文档及原生脚本名与顺序 |
| `pnpm run typecheck`、`pnpm run lint` | 经项目版 run_step 独立调用，各退出 0。已核对更换启动入口后使用原 package.json 脚本 |
| `node --experimental-strip-types --test --test-name-pattern="^native v1" tests/kernel-contract.test.ts` | 5/5。首版夹具遗漏空会话换书确认，等待超时。补走原确认命令后通过。成功样本本机定向一轮约 66 ms，包含生成、迁移、编辑、另存与独立重开。详见 [B15–B19](behavior-baseline.md) |
| `pnpm run test` | 退出 0。11 项技能导航、1,568 项 Node 测试全部通过，无跳过或取消。包含上述 5 项。注册审计通过，托管 29/30、便携 30/30 活跃，审计网络请求为 0 |

T0 通过隔离子进程验证首项失败、浏览器失败、启动异常、构建失败和最后一项失败。前置拒绝时无子任务，失败后不再调用后续命令，已有模拟成品未被覆盖。全部成功时按顺序各执行一次。仅指令冲突 IC-03 关闭，未代填真实项目审批。

Windows 的 node --run 最小复现仍返回 0xC0000409。项目改用 pnpm run，Windows 解析本机 pnpm.cmd。前次最小复现临时包改为非 package.json 后缀，避免被 pnpm 探测为新工作区成员。验证子进程优先尊重显式存储布局，否则从现有 pnpm 元数据恢复布尔布局选项。禁止 Corepack 联网取包，依赖不一致立即失败。没有执行重装或改动全局配置。实测采用离线夹具与已安装依赖，未开启构建及浏览器流程。

本次核对 157 项工作区快照。项目修改集中在验证工具、验证配置和知识记录，另新增项目回归脚本并在既有内核测试末尾追加用例。运行 pnpm 后，Git 忽略的 node_modules/.pnpm-workspace-state-v1.json 更新了校验记录，项目成员及存储布局符合原配置。依赖清单、锁文件、CI、技能、发行包与便携成品摘要不变。没有修改产品实现，未做 Git 暂存或提交。

## 历史记录 · V1.3 预检后独立检查

| 命令或检查 | 结果与覆盖 |
|---|---|
| `python -B -m unittest discover -s ../../ai-engineering-kit/tests -v` | 退出 0，22 项通过。使用临时目录中的隔离样例，覆盖工具本身，未对真实项目写入审批 |
| `node node_modules/typescript/bin/tsc --noEmit --incremental false` | 退出 0，无产物或增量缓存写入 |
| `node --run lint` | 两次异常退出，Windows 返回 -1073740791。Python 子进程在独立临时 package 中用 `node --run smoke` 仅调用 node --version，返回 3221226505，均为 0xC0000409。未定位启动器根因，未推断其他五个命令已经执行 |
| `node node_modules/eslint/bin/eslint.js . --ignore-pattern dist --ignore-pattern .next` | 退出 0，沿用项目 lint 的完整参数直接执行 ESLint。保留上行失败记录 |
| `node --experimental-strip-types --test --test-concurrency=2` 加下列文件 | 退出 0，273/273 通过，失败、取消、跳过均为 0。约 77.7 秒。使用本机夹具复核 B01–B13 相关断言，不含浏览器 |
| `python -B tools/governance.py check` | 退出 0，结构检查通过。扫描 654 个 JS/TS 文件、3,211 处相对导入匹配，配置有 13 条禁止导入规则。提示指令 blocked、架构与 Brownfield 记录仍为 draft |
| `node --experimental-strip-types tools/echo8-catalog.mjs` | 首次退出 1，历史文件引用见下文。修正后退出 0。30 份插件清单、195 条能力声明与项目目录一致，39 份文档的本地引用、接入证据路径和脚本名称通过检查 |

定向测试输入为 tests 目录下的 13 个文件，每个名称追加 .test.ts，按下列顺序传入。检查过程启用 ECHO8_OFFLINE_TESTS=1，关闭 Wrangler 指标。云书籍走本地 Worker 与夹具。

```text
architecture-boundary  audit-boundaries  kernel-contract
junction-movement  markdown-export-metrics  file-write-coordinator
persistence-barrier-checkpoint  workspace-persistence
ai-collaboration-execution  assistant-workflow-lifecycle
cloud-book  cloud-book-packing  markdown-shortcuts
```

## 首轮接入验收与工具限制

- 第一次目录检查发现仓库 AGENTS 将旧版 pycorrector-data.generated.ts 写作当前可用路径。核对实际[生成脚本](../../scripts/generate-pycorrector-text-assist.mjs)后，保留禁改约束、历史文件名和所在目录，将现行输出单列。未重建生成物，未调整检查器或忽略项。
- 另行以 Python 核对三级入口、知识库和相关文档的相对链接，解析项目目录全部 7 份 JSON 并检查重复键。核对 26 个指令来源、4 项冲突引用、68 项技能来源及摘要，确认 IC-03 单独开放。宿主未公开的实际加载行为仍为 unknown。
- 45 个模块条目含 15 项系统职责与 30 个插件。按插件清单计 459 个命令、65 个查询。195 条能力声明含 191 条插件声明和 4 条内核注册，按实际契约名去重为 160 个。数量不代表每项行为已经实测。
- 对比 V1.3 合并前的 45 项归档与 96 项摘要。发行包 50 个文件、仓库 .agents 下 45 个文件、包清单、锁文件、CI、成品和纠错规则保持原样。档案仅 4 项字段发生增补或版本变化。V1.3 新增 10 个文件、修改 7 个，含工作区入口。自首轮开始，产品仓库累计 5 个已跟踪文件修改、48 个未跟踪文件，另有外层两个入口。业务源码与测试没有 Git 变更，无暂存。未对个人数据做内容扫描。
- `git diff --check` 退出 0。Git 提示已有跟踪文件下次写入可能按配置从 LF 转成 CRLF。未调整行尾配置。Git 只对本次进程指定实际仓库为可信目录，未修改全局配置。

[检查器](../../tools/governance.py)负责结构、记录一致性和配置中的依赖规则，不能证明实际审批、宿主选择、模块所有权或运行时正确性。扫描范围限 src，正则解析不覆盖所有动态导入、别名、云端和跨进程依赖，原有 AST、注册及浏览器测试继续保留。安装器会复制源目录下的 docs 与 tools，后续接入其他项目应使用干净发行包。

[目录检查](../../tools/echo8-catalog.mjs)比较两个启动入口、磁盘发现结果、声明及内核构造阶段的能力注册，只读检查引用。不会启动内核或打开资料。可加 `--preview` 将候选数据输出到标准输出，逐项审阅再更新目录，保留手工维护的系统职责、状态与证据。清单中的 required_by 和 optional_for 不覆盖动态调用。

## V1.1 暂停前的证据

以下是同一源码提交下前一轮记录。首轮 pnpm 发现 enableGlobalVirtualStore 差异，typecheck、lint、test、test:e2e 均在启动前因拒绝重建依赖目录退出 1。随后仅对该命令环境设置 pnpm_config_verify_deps_before_run=warn，使用已安装依赖离线执行，未修改全局配置。原始结果和重试分开保留。

| 项目 | 当时结果 |
|---|---|
| 工具与静态验证 | V1.1 工具自测 14 项通过。pnpm 的 typecheck 和 lint 各退出 0 |
| pnpm 的 test | 退出 0。11 项技能导航回归和 1,563 项 Node 测试通过。注册审计为便携 30/30、托管 29/30 活跃，各 47 个动作、98 个快捷键、6 组，网络请求为 0 |
| test:e2e 托管 Chromium | 首轮 14 workers，438 项中 411 通过、27 失败，退出 1，包含超时和断言失败。仅复跑失败集，2 workers 下 27/27 通过，退出 0。两轮结束时均需收尾本地服务。尚无一次完整通过证据 |
| build:portable | 当时构建退出 0，Vite 有超过 500 kB 的分块警告。HTML 3,682,651 字节，SHA-256 为 d3d7493719f2827400c9c5f87ec6486aace6677d2b3e6ef157ba6eeb0ebb50ed，构建前后相同。规则文件和校验表未变 |
| test:portable 与托管完整复跑 | 4 workers 分别计划 229、438 项，因用户暂停而中断，未获完整结果。不计通过 |

## T0、T1 结束时的未执行项

未执行真实项目 `check --ready` 或 `verify`，档案和 Brownfield 接入仍未整体批准。本批单独执行目录、类型、lint、定向及 Node 测试。T2 的 test:e2e、build:portable、test:portable 仍需另行确认，未重建成品。普通检查通过不能证明应用和发布就绪。

未执行新会话自动加载回归、远端 CI、跨浏览器全套、正式性能门禁、联网审计、付费模型、真实用户文件读写、生产备份恢复或部署。建议按[提案](transition-plan.md)推进完整托管、便携验证。

## 编辑器浮窗与可选置顶 · 2026-12-15

本会话按负责人新增功能授权完成 ADR-0274。最终源码通过类型检查、lint 和目录检查，未修改依赖或强制门禁。pnpm 默认依赖预检因本机 enableGlobalVirtualStore 差异要求重装，首次命令在启动前退出；后续仅为命令设置 pnpm_config_verify_deps_before_run=warn，使用已安装依赖，不更改持久配置。Chromium 安装核验已执行，本机缓存可用。

| 检查 | 实际结果 |
|---|---|
| typecheck、lint | 最终退出 0 |
| test | 1575 项单元测试与 11 项技能导航测试通过，注册审计通过，未发起网络请求 |
| test:e2e | 最终 4 workers 完整执行 445/445，通过，零跳过与重试；本地独立 vinext 服务，PLAYWRIGHT_EXTERNAL_SERVER=true |
| test:performance-browser | Chromium 1/1，通过，覆盖 2000 节点、1600 连线和 2000 万字符 |
| build:portable | 退出 0，重建 Echo-8.html 和校验表，3692041 字节 |
| test:portable | 真实 file://，4 workers 完整执行 236/236，通过，零跳过与重试；ECHO8_ACCEPTANCE_BOOK 仅指向既有 synthetic-45.e8 合成书 |
| governance.py check、echo8-catalog.mjs | 退出 0，结构及目录通过。658 份源码、30 个插件和 195 条能力声明；静态检查的范围限制保持原样 |
| git diff --check | 退出 0 |

本机忽略目录 test-results 保留 editor-window-unit-final.log、editor-window-hosted-clean.log、editor-window-performance.log、editor-window-build.log 与 editor-window-portable.log。浏览器场景输出分别在 editor-window-hosted-clean 与 editor-window-portable，附带实际浮窗及置顶截图。文件摘要收录于 editor-window-delivery-evidence.json。

过程中的失败已修正并重新验证。门户包装使旧直接子元素定位失效，同时影响窗格宽度测量，已保持原断言语义并修正定位，新增浮窗时分隔条拖动回归。已有普通窗格不应在进入沉浸时再次搬动 DOM，已令返回画布操作幂等，原生全屏退出回归先连续 3/3，再在最终 445 项全量中通过。窗口提前卸载恢复与迟到置顶取消也有单元测试。主界面视觉差异核对仅为新增浮窗图标的 39 个像素，更新对应 Chromium 基准图，未放宽图像断言。

前期另做过 Firefox、WebKit 定向诊断，用户随后明确这两个浏览器无需测试，因此后续交付只执行 Chromium。未降低默认浏览器沙箱。最终 236 项便携回归验证 file:// 中真实普通浮窗与 Document Picture-in-Picture。实际操作系统跨软件遮挡、原生中文候选窗口、真实用户交付书及生产环境尚未人工验证。构建有既有单文件体积警告，不影响构建成功或离线资源检查。

HTML SHA-256 为 6af8430f5a80a728b22a1e286c78282b18293e5cf684e202e66da6c5a81a9ab8。个人配置文件未修改。测试服务已结束，清理了本次本地开发服务生成的临时数据库。未提交、推送或部署。

## 浮窗问题修复与极简界面 · 2026-12-15

负责人反馈实际窗口缩放裁切文字、置顶无效及编辑时文字消失，并要求浮窗仅保留正文、关闭和置顶。沿用本会话授权与 ADR-0274，未更改应用公开命令或持久格式。前一轮固定 Playwright 视口遗漏了实际桌面窗口的宽度和原生置顶创建问题，本轮新增真实窗口覆盖。

实际 340 像素窗口的内容宽度为 324 像素，修复前正文为约 549 像素且置顶按钮在视口之外。修复编辑器网格列最小内容宽度后，正文可随窄窗换行。普通浮窗去掉节点标题、格式栏、导出、返回与统计，仅保留正文和两个按钮。关闭浮窗恢复原画布编辑会话。主界面仍保留原工具栏。

最小可见 Chromium 页面确认，由辅助弹窗自身调用 Document Picture-in-Picture 会卡住，主画布调用则成功。修复后用户在浮窗的同次点击同步调用主画布 API。新增 headless:false Chromium 用例通过真实 340 像素窗口及原生画中画句柄、picture-in-picture 显示模式检查，再切回主页面继续输入、取消置顶并读回。

| 检查 | 本轮最终结果 |
|---|---|
| typecheck、lint | 退出 0 |
| test | 1575 项单元测试、11 项导航测试及注册审计通过 |
| test:e2e | 448/448，Chromium，4 workers，完整通过，零跳过、零重试 |
| test:performance-browser | 1/1，2000 节点、1600 连线、2000 万字符场景通过 |
| build:portable | 退出 0，重建 HTML 与校验表，3692788 字节；保留已有单包体积警告 |
| test:portable | 真实 file:// 完整通过 239/239，4 workers，零跳过、零重试；使用既有 synthetic-45.e8 合成书 |
| governance.py check、echo8-catalog.mjs、git diff --check | 退出 0，结构及目录验证的既有限制不变 |

9 项窗口场景覆盖精简界面、格式及撤销接续、关闭恢复、弹窗拦截、置顶拒绝、窗格分隔条、260/320/480/800 像素反复缩放、逐字键入、中文组合替换、换行和删除，以及可见桌面原生置顶。便携与托管共用用例。文字消失未复现为已提交正文被清空，已修正明确复现的视觉裁切；输入路径和返回后原文读回均通过。测试期间曾尝试暂停主画布帧回调作额外诊断，该探针也未复现内容清空，未据此改动正文写入语义。

本机 test-results 留存 window-fix-unit-final.log、window-fix-hosted-final.log、window-fix-performance.log、window-fix-build-final.log 和 window-fix-portable-final.log。原生可见窗口截图在 window-fix-portable-final 下，另有复现与最小页面探针。window-fix-delivery-evidence.json 记录关键源码、产物及日志摘要。旧辅助弹窗路径曾有可见桌面失败，修复后新增回归在托管与便携全量中均通过。仅测试 Chromium，未新增 Firefox 或 WebKit 验收。

普通弹窗的原生标题和地址栏仍由浏览器显示，网页不能完全隐藏。实际用户使用的个人 Edge、原生手写输入法及其他软件遮挡情形没有逐一人工验收。桌面工具在独立测试窗口中输入长中文确认可见，跨软件遮挡人工检查受工具状态和用户输入干扰，未将 API 自动化等同于该项人工通过。

本次 HTML SHA-256 为 cb522cdb5e3087f8371e04431d2a713de069536e79eb4ea56ec84deb6463af48。未改依赖、强制门禁、个人书籍或配置，未推送或部署。本次服务与额外独立浏览器已结束。

## 纯正文浮窗与置顶退役 · 2026-12-15

按负责人本会话截图及“删除吧，置顶没用。关闭按钮重复”要求，取消置顶功能及应用内关闭按钮，保留普通浮窗及系统标题栏关闭。editor 和共享 UI 拥有此次变更，正文、书籍格式及应用指令保持兼容，临时窗口意图升级为 v2，旧 v1 意图忽略，见 ADR-0274 当前有效修订。清理了画中画创建、挂起、停放、取消和恢复逻辑，以及已无调用方的图标和样式。

| 检查 | 结果 |
|---|---|
| typecheck、lint | 退出 0 |
| 定向检查 | 15 项单元检查和 7 项 Chromium 窗口用例通过 |
| test | 1574 项单元测试、11 项技能导航测试及注册审计通过，零网络请求 |
| test:e2e | Chromium 完整通过 446/446，4 workers，零跳过、零重试 |
| test:performance-browser | 1/1，通过原 2000 节点、1600 连线、2000 万字符场景 |
| build:portable | 退出 0，重建 HTML 与校验表，3689744 字节；仅保留已有单包体积警告 |
| test:portable | 真实 file:// 完整通过 237/237，4 workers，零跳过、零重试；使用原 synthetic-45.e8 合成书 |
| governance.py check、echo8-catalog.mjs、git diff --check | 退出 0，沿用原静态检查的范围限制 |

窗口回归保留正文、格式及撤销接续、系统关闭恢复、父页面导航、所有者卸载、弹窗拦截、分隔条、窄窗换行、组合输入、删除及真实桌面窗口测试。仅退役置顶专属场景，新增 v2 生命周期及旧 v1 意图不触发操作的单元验证。可见桌面 Chromium 与 file:// 场景均断言浮窗没有应用按钮。产物核对 documentPictureInPicture、置顶浮窗、关闭浮窗 三处字符串均不存在，打开浮窗入口仍存在。正文及历史无迁移。

本机忽略目录 test-results 保留 text-only-floating-unit.log、text-only-floating-hosted.log、text-only-floating-performance.log、text-only-floating-build.log、text-only-floating-portable.log 和 text-only-floating-delivery-evidence.json；实窗截图在 text-only-floating-directed 与 text-only-floating-portable 下。本轮仅 Chromium。曾在改写测试时有语法错误，已修正后完成最终类型、lint、单元和双入口全量验证，未降低断言。

HTML SHA-256 为 b2a9336c24e6ab488e2422736f72c5557e0f4afd9a95e9c6d8e42e51d515ae6d。普通浮窗的浏览器原生标题栏、地址栏保持浏览器控制。本地测试服务已停止，未修改用户书籍、依赖或强制门禁，未推送或部署。
