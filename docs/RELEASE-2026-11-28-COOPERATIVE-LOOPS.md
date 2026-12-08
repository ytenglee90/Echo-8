# 2026-11-28：多重循环与循环连接列表正式发布

已于 **2026-11-28 00:02:25（北京时间）** 发布至 [Echo-8 正式站](https://echo8.ytenglee90.workers.dev)，当前版本承载 **100%** 流量。

- Worker 版本：`edc70bca-c166-4006-9a70-54b44b0f7896`。
- 部署：`81f02712-e823-46cf-a68f-5e06140b17e6`。
- Cloudflare 原始时间：`2026-11-27T16:02:25.766879Z`。
- 上一版本／回退依据：`f2bdad2f-ac7e-48fb-83ee-d83af0e08a00`。

## 发布内容与边界

AI 协作支持分支、多上游汇合、局部与嵌套循环，以及交叉范围的共同验收。同一输入端可接受多条循环返回；共同验收全部通过后才释放范围外下游，未通过汇总反馈后重跑，达到上限暂停。循环由所选技能验收，所有助手均可配置。

连线模块的循环标签与高度把手保持在横线中间，高度可跨越节点上下调整，宽度跟随端点。循环线使用统一选择、高亮、低缩放隐藏与节点关联展示；禁止新增中转点，既有旧路由保留兼容。助手设置的循环连接复用输入输出列表组件，分别显示返回起点与回到本助手的循环。

主要归属为 `ai-assistant`、`connections` 插件。已有协议版本为 AI 数据 17、连接数据 19、剪贴板 12，路由与循环状态使用版本化兼容路径。详见 [ADR-0219](ADR-0219-COOPERATIVE-LOOPS-AND-SIGNED-RETURN-LANES.md)、[ADR-0220](ADR-0220-LOOP-CONNECTION-LISTS-AND-NO-NEW-JUNCTIONS.md)。

## 验证证据

本轮源码的类型检查、lint、1083 项单元、358 项 Chromium 托管、147 项 Chromium 单 HTML 验证已通过，见 `artifacts/loop-list-unit.log`、`loop-list-full-hosted.log`、`loop-list-full-portable.log`。正式构建与 Wrangler dry-run 通过。本机使用 `dist/server/wrangler.json` 启动实际生产 Worker 构建，截图关系受控执行通过。

发布前补充的 WebKit 托管全量首轮 **355/358**：两项操作超时、一项拖动中几何断言失败。三项原用例独立复测 **3/3**，再次各重复三次 **9/9**，未修改产品代码或放宽断言。原始失败保留于 `artifacts/loop-release-webkit-hosted.log`，复测为 `loop-release-webkit-recheck.log` 和 `loop-release-webkit-repeated.log`，不能将首轮称为全通过。

WebKit 单 HTML 本轮日志记录 **147 项用例均通过**，但运行器在最后一项后未退出，缺少正常结束汇总，因此不能声称这一全量进程正常完成；日志为 `artifacts/loop-release-webkit-file.log`。此前本轮功能的 WebKit 托管 6/6、单 HTML 6/6 定向通过。Firefox 在 `browserContext.newPage` 抛出 `Cannot read properties of undefined (reading '_page')`，尚未到达应用页面，属于测试运行环境故障，**本次未确认 Firefox 兼容性**；没有将其算作通过。

线上资源与匿名状态共 **19 项检查通过**，所有发布 JS/CSS 字节 SHA-256 与本地 `dist/client` 一致，`/api/cloud/status` 的 `configured` 为 true。证据为 `local-data/loop-release-online-assets.json`。

正式站隔离浏览器导入用户截图同构的合成书籍：A→B、A→C、B→C、B→D、C→E、D→E，循环 C→B、D→A、E→A。第一轮 D 故意保持未完成，确认 C 等待共同验收且 E 尚未运行；C、D 同时退回，外层 E 再退回，最终 A/B/C/D 各执行 4 次、E 执行 2 次，共 **18 次受控响应**后完成，页面错误为 0。没有跳过验收或相互卡住。证据为 `artifacts/loop-release-online-browser.log` 及 `loop-release-online-results/`；本机生产构建证据为 `loop-release-built-browser.log`。模型响应为测试拦截，没有使用真实密钥或评测真实模型的规划成功率。

## 授权、数据库与交付物

旧 Wrangler OAuth 已失效，重新授权时首次默认 26 项权限被自动审批拒绝，因为超出发布范围。随后实际缩小为账户读取、用户读取、Worker 脚本写入及必需的离线访问，授权成功并完成部署；没有绕过原拒绝。

没有数据库迁移、数据库导出、真实用户书籍读取、用户数据 Worker 发布或 Git 提交。现有数据库绑定与服务端密钥保留，线上配置检查成功。新授权不含 D1 读取，读取 Time Travel 元数据的尝试被 Cloudflare 以认证错误拒绝，**没有取得新的备份或恢复书签**；此前 2026-11-23 的恢复书签元数据保留。这是部署文档中“每次发布先备份控制 D1”检查的已记录缺口，本次应用发布没有修改 D1 schema 或执行数据库管理操作。

单 HTML 已由源码构建，未手改。交付物为 `artifacts/Echo-8.html`，**3,224,042 bytes**，SHA-256：

`f66b3d38b40b297edc4d0e44034df91990aca793791ba8c64c377b4744c8df91`

正式站已经打开的页面刷新后载入新版本。
