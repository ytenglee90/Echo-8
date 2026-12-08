# 助手记忆隔离、多成果循环与助手概览发布

已于 **2026-11-30 11:10:07（北京时间）** 发布，新版承载 **100%** 流量。

地址：[Echo-8 正式站](https://echo8.ytenglee90.workers.dev)。Worker 为 `b4187ed9-a604-44ae-b598-4970ce20d684`，部署为 `d445b2c0-cadc-4b57-8970-3dc1610c83bb`。Cloudflare 原始时间 `2026-11-30T03:10:07.127963Z`。

回退依据为发布前的 Worker `edc70bca-c166-4006-9a70-54b44b0f7896`，对应部署 `81f02712-e823-46cf-a68f-5e06140b17e6`。

## 内容与兼容边界

本次发布当前工作区的已验证源码，包括助手胶囊卡与小地图概览、循环高度把手焦点修复、多成果循环及逐份验收、助手记忆身份隔离与逐卡只读授权。分别由 `ai-assistant`、`connections`、`minimap` 等既有所有者实现；发布操作没有新增功能代码。

AI 数据版本为 19，按照既有产品决定明确拒绝旧版 AI 数据，不进行归属猜测或旧权限转换。旧书籍加载失败不能替换当前文档。文字成果带 `assistantOrigin@1`，上下文归属查询为 `context.access@1`；外层书籍容器不变。详见 [ADR-0224](ADR-0224-ASSISTANT-MEMORY-ISOLATION.md)、[助手记忆隔离验证](VALIDATION-2026-11-29-ASSISTANT-MEMORY-ISOLATION.md)、[多成果循环验证](VALIDATION-2026-11-28-MULTI-OUTPUT-LOOPS.md)及[助手概览验证](VALIDATION-2026-11-28-ASSISTANT-CAPSULES.md)。

## 验证

- 沿用同一最终源码的 1115/1115 单元、361/361 Chromium 托管、150/150 Chromium file:// 全量记录，以及收尾修改后的定向复验；本次没有改动产品源码。
- 本次冻结安装、typecheck、lint、生产依赖漏洞审计、生产构建、单 HTML 构建与 Wrangler dry-run 均通过。单 HTML 字节及 SHA-256 与上一轮最终验证一致。
- 本次压力检查通过：2000 节点、1600 连线、2000 万正文字符，打开及正式队列就绪 8138 ms，小地图 376 ms，编辑器 446 ms。
- 实际生产 Worker 构建的 Chromium 核心流程 7/7 通过，覆盖记忆默认隔离、干净助手、助手概览与生命周期、群组多成果回连、技能及来源读取、原文记忆纠正、双来源比较、应用/撤销/保存重开。
- WebKit 实际生产构建全量首轮 353/361，通过进程正常汇总；8 项失败由 1 项动画断言、6 项写死地址及 1 项拖动静止断言组成。动画原按 `translateX` 字符串比对，生产 CSS 压缩为等价的 `translate`；工作区操作场景写死开发端口 3000，未使用测试配置中的地址。前者改为严格比对 DOMMatrix 的实际平移矩阵，Chromium/WebKit 各 1/1 复测通过；后者使用配置的 baseURL，Chromium 托管、WebKit 托管和 WebKit file:// 各 6/6 复测通过。只调整测试，没有改变产品逻辑或减小断言范围。
- WebKit file:// 全量记录 150 个用例均通过，但最后一项后运行器未正常退出、没有完整结束汇总，因此不能声称该全量进程正常通过。清理对应进程后，包含最后保存重开场景的关键流程复验 8/8 通过，并正常退出；修改后的公共测试辅助代码另有 6/6 独立复验。
- WebKit 托管首轮另有一项文本框拖动结束后的相机静止断言失败，原用例独立重复 3 次均通过，未修改该用例或产品代码；首轮波动与完整原日志保留，不能将首轮写为全绿。调整后的测试通过类型与 lint 检查。
- Firefox 本次在 `browserContext.newPage` 报 `Cannot read properties of undefined (reading '_page')`，尚未加载应用；停止于首个环境故障，其他 6 项未运行，不计为兼容性通过。

详细证据保存在忽略目录 `local-data/release-2026-11-30/`。`snapshot.json` 留存源码、部署配置、锁文件及构建产物共 757 个文件的 SHA-256。工作区已有未提交修改，本次不创建 Git 提交或推送。

## 上线核验

部署前重新核对 757 个文件全部未变，使用 `vinext-cloudflare deploy --skip-build --config dist/server/wrangler.json` 直接发布已验证构建。部署查询确认新 Worker 承载 100% 流量，回执为 `receipt.json`。

正式站 19 项资源与状态检查通过：首页及匿名 `/api/cloud/status` 返回 200，`configured` 为 true、`authenticated` 为 false；17 个 JS/CSS 文件的 SHA-256 与本地 `dist/client` 一致。

正式站 Chromium 与 WebKit 各 8 项核心流程，共 **16/16 通过并正常结束**。受限环境首轮 Chromium 8/8 通过，WebKit 8 项均在打开页面时遇到证书链错误；随后在宿主环境复核两种浏览器，未关闭证书校验。原日志 `online-browser.log` 与最终日志 `online-host-browser.log` 均保留。模型接口为隔离模拟，未使用个人 API Key。

本次本地 Worker 预览及完成后的测试遗留进程已清理。没有自动刷新用户已打开的页面。

## 数据库与授权

使用现有、限定范围的 Worker 发布 OAuth 权限。只读查询 D1 Time Travel 元数据被 Cloudflare 以 Authentication error 10000 拒绝，当前授权没有 D1 读取权限，因此本次没有取得新的数据库备份或恢复书签。该检查缺口保留，不记为备份成功。未执行数据库迁移、用户数据 Worker 发布或数据库内容导出。

## 便携交付物

`artifacts/Echo-8.html` 已从源码重新生成，3,242,403 字节，SHA-256：

`32d2113fe36f0afeb18f2048d97c5a9f51f64b5b933002192d753ed697098813`

同目录纠错规则及 `SHA256SUMS.txt` 一并保留。
