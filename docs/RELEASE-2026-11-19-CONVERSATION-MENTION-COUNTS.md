# 2026-11-19 · 历史提及计数修复发布

[Echo-8 正式站](https://echo8.ytenglee90.workers.dev) 于 **2026-11-19 20:01（北京时间）** 发布本次修复。

- Worker 版本：`5ca9a269-ed54-4a08-abd2-48553c3ae98e`。
- 部署 ID：`d6acef90-1d39-4503-a528-87a9bf5eabca`。
- Cloudflare 部署查询确认新版本承载 **100%** 流量。
- 上一版本/回退依据：`0bae67a2-79e8-49ec-b332-b5acb2fb570d`。
- 原始部署时间：`2026-11-19T12:01:41.320306Z`。

## 行为

“我们一共说过几次聚焦”这类问题进入本地历史提及统计。任意字面主题可用，不再从疑问句的前八个词截取主题。计数直接依据当前对话与允许的历史原文，包含画布操作消息，分别呈现用户消息、助手回复、出现位置及对话轮次，并附有来源的原文样例。统计不调用模型；重复存档不会多算，同秒真实重发不会被去掉。覆盖不足只能给出下限，不能声称没有提过。

本次沿用现有 AI 助手的范围读取、任务调度、取消、修订校验、聊天事务和引用，不新增公开协议或书籍格式。没有数据库迁移、用户数据库导出/修改或个人数据 Worker 部署。技术决策见 ADR-0174，完整验证见 [验证记录](VALIDATION-2026-11-19-CONVERSATION-MENTION-COUNTS.md)。

## 验证与发布证据

本地类型、lint、**820** 项单元、**317** 项托管 Chromium、**106** 项实际单 HTML、相关 WebKit 托管/单文件各 1 项、浏览器压力流程均通过。Firefox 空白页创建阶段即出现既有 `_page` 环境故障，未完成兼容验证。没有把定向 WebKit 测试称为全量跨浏览器通过。

从已验证源码重建生产包，Cloudflare dry-run 核对绑定后用 `--skip-build` 发布。

正式站 Chromium 四项关键流程全部通过：

1. 真实创建并执行两次聚焦后，原句统计返回用户消息 2 条、助手回复 2 条、2 个轮次和原文；零模型调用。
2. 首轮原文回查及确认/修改/废弃/分支的离线审查记录。
3. 年龄由 29 改为 28 后，请求包含新旧原文和有效值，回答显示覆盖信息。
4. 四款本地语义模型可选择，检索模式保留。

以上使用隔离浏览器上下文、测试书籍与模拟模型地址，不使用用户真实模型密钥或修改用户书籍。原句统计的线上截图为 `local-data/mention-count-online-results/canvas-control-reported-gr-db24b-d-labels-show-the-real-name-chromium-online/conversation-mention-count.png`。

首页、匿名云状态及 17 个脚本/样式共 **19 项检查全部通过**，静态资源 SHA-256 与本地生产构建完全相同，线上包含新的字面统计实现。

证据：`local-data/mention-count-release-deploy.log`、`mention-count-deployments-before.json`、`mention-count-deployments-after.json`、`mention-count-online.log`、`mention-count-online-assets.json`。

## 交付物

单文件 `artifacts/Echo-8.html` 大小 **2,688,706 bytes**；SHA-256：

`965da2a06fd4b81c0feee42a56e8f5009678aad1a76bbb997c407c818dfb1c42`

当前已打开的旧页面需刷新以加载新版，无需清空本地书籍数据。字面提及统计不等同于同义表达的完整语义归并、实际执行次数或独立讨论次数，扫描边界继续按验证记录披露。本次未新增 Git 提交，保留原有工作区文档与修改。
