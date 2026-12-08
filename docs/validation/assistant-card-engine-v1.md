# 助手卡引擎首版验收

日期：2026年11月30日。范围：文字、结构化成果、现有技能资料工具及画布工作流。设计依据：[ADR 0225](../ADR-0225-ASSISTANT-CARD-ENGINE.md)。使用方法：[通用引擎指南](../ASSISTANT-ENGINE-GUIDE.zh-CN.md)。

后续：[2026年12月1日边界审计](assistant-card-engine-audit-2026-12-01.md) 在既有回归继续通过的情况下复现了额外缺口；对应闭环见 [六类问题修复验收](assistant-card-engine-hardening-2026-12-01.md)。本页保留首版验收记录。

## 实施结果

| 归属 | 实现 |
| --- | --- |
| AI 助手插件 | 编译并冻结技能、来源、目标、群组与模型身份；按真实连接调度；有界工具准入、回执与分页；候选暂存、恢复和结构复核 |
| 技能层 | 显式选用且按顺序加载；必读资源完整读取；普通通用任务、内容检查技能；可选 text/JSON 结构契约 |
| 现有流程协调器 | 先后、并行、汇合、逐份与嵌套循环；无法判断时暂停；变更后重跑受影响分支；保持原生事务和撤销 |
| 核心通用服务 | 恢复日志确认屏障、串行批次和失败保留；同源独占执行租约与生命周期释放 |
| 设置界面 | 移除固定交接审校开关；旧规则归档与普通技能转换；实际工具回执及纯内存模式提示 |

生产引擎删除固定年龄算术、章节覆盖、终章与最低汉字策略，不再自动增加业务审校调用。旧审校规则作为惰性归档保存。历史业务评估脚本改用独立的普通检查技能适配器，不参与生产工作流。

公开兼容变化：AI 数据 19→20；engine v1、工具操作回执 v1、技能成果契约 v1、loopVerdict.resolution v1；新增 persistence.barrier@1 与 execution.lease@1；trace@1 兼容增加操作分页。外层书籍容器未改。既有拒绝 AI 数据 1 至 18 的规则保留。

## 验证记录

| 检查 | 结果 | 日志 |
| --- | --- | --- |
| pnpm run typecheck | 通过 | artifacts/assistant-engine-typecheck.log |
| pnpm run lint | 通过 | artifacts/assistant-engine-lint.log |
| pnpm run test | 1120/1120 通过，无跳过 | artifacts/assistant-engine-unit.log |
| 结构契约与恢复边界定向测试 | 100/100 通过 | artifacts/assistant-engine-contract-boundary-target.log |
| pnpm run build:portable | 通过；由源码生成单 HTML | artifacts/assistant-engine-build-portable.log |
| Chromium 托管全量 | 364/364 通过 | artifacts/assistant-engine-hosted.log |
| Chromium file:// 全量 | 153/153 通过；最终构建 | artifacts/assistant-engine-portable.log |
| Chromium 最终引擎与流程回归 | 21/21 通过 | artifacts/assistant-engine-browser-final-target.log |
| WebKit 托管助手与流程回归 | 29/29 通过 | artifacts/assistant-engine-webkit-hosted.log |
| WebKit file:// 助手与流程回归 | 26/26 通过 | artifacts/assistant-engine-webkit-portable.log |
| WebKit file:// 最终构建引擎回归 | 3/3 通过 | artifacts/assistant-engine-webkit-file-final.log |
| 浏览器压力回归 | 通过；2000 节点、1600 连线、2000 万字符正文 | artifacts/assistant-engine-performance.log |

托管验证使用 PLAYWRIGHT_TEST=true 的独立本地开发服务，以及 PLAYWRIGHT_EXTERNAL_SERVER=true、PLAYWRIGHT_PORT=3015。每个并行套件使用独立输出目录，避免 Playwright 清理另一套件的跟踪文件。所有模型响应由测试夹具拦截；这些结果验证引擎行为与真实本地状态，不宣称验证远端模型的业务质量。

压力场景实际打开耗时约 4.78 秒，小地图约 187 毫秒，全选约 270 毫秒，打开 2000 万字符编辑区约 292 毫秒，输入并验证约 542 毫秒。结果为本次本机测量，原始指标保存在 artifacts/assistant-engine-performance-results 下的 performance-metrics.json。测试服务已关闭。

关键行为覆盖：三类不同业务技能共用同一引擎；零隐藏审校调用；技能顺序和未选技能拒绝；排队输入变更；目标冲突与有序交接；工具回执分页、32 次上限及恢复未知；日志在途写入、失败重试与零发送结算；跨窗口锁争用与释放；模型身份变化；旧检查无损迁移和界面转换；无依据的循环判断暂停；候选暂存及恢复发布都不能绕过冻结结构契约；原生撤销、重做、保存、重开及插件热拔插。

## 环境限制

已尝试 pnpm run test:cross-browser。Firefox 在 browserContext.newPage 阶段报 Cannot read properties of undefined (reading '_page')，应用尚未加载。独立启动 Firefox 并新建空白页的脚本复现相同错误，见 artifacts/assistant-engine-firefox-empty-page.log。因此停止重复的 Firefox 失败，并单独完成 WebKit 定向兼容回归；不能把完整跨浏览器门禁标记为通过。浏览器安装命令未在本次环境中完成，现有 Chromium 与 WebKit 运行时实际可用。

浏览器同源执行锁不代表跨设备独占。纯内存 session 模式不提供刷新恢复保证。页面关闭后继续执行的服务、图片、音频、视频与任意技能脚本执行均不属于首版范围。

## 构建产物

最终产物：artifacts/Echo-8.html，3,246,245 字节。

SHA-256：cfef2eeba40f710f0b99ba1cd3533eb20c31c04416f9377a38c87089a2bc8d67。构建脚本同步更新 artifacts/SHA256SUMS.txt。未手改成品 HTML，未执行部署。
