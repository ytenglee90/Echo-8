# 2026-11-23：节点引用、工作方式与本地操作回归

本轮根据用户截图修正编辑区打开、带尾随线型的连线、本轮 Token 和技能面板，并把 `@` 菜单收敛为画布节点引用。实现决定见 [ADR 0188](ADR-0188-NODE-MENTIONS-AND-LOCAL-WORKSPACE-PHRASES.md)。主 Agent 结果验收与真实模型成绩仍以 [上一轮报告](VALIDATION-2026-11-23-GOAL-ACCEPTANCE.md) 为准，本轮未新增真实模型正确率成绩。

## 行为验证

- `打开周明瑞编辑区` 打开真实编辑器，回读原正文；不再因“编辑区”别名被分到只有只读工具的聊天路径。
- `周明瑞连接到未命名节点，虚线` 复用已提取的线型参数，按原有审查应用真实连线；一次撤销移除连线，两个节点正文及编辑器保持正确。
- 上述两句在隔离浏览器配置可用模型后仍产生 **0 次模型 HTTP 请求**；回复显示输入、输出 Token 均为 0，无估算标签。复杂语义操作仍按真实模型用量记账。
- 输入 `@` 只显示画布文字节点，支持筛选、同名身份和原有拖入引用；旧操作/记忆命令不再作为候选。旧手工输入及保存的对话标记兼容。
- 技能面板沿用既有模态插槽与共享 AI 样式；核对浅色、暗调、390px 窄窗、页脚可达、Escape、保存重开、原生文件/文件夹导入。导入刷新技能目录不丢失未保存的处理强度和预选。
- 内置指南改用节点引用、自然语言任务和记忆管理示例，只影响新空白画布的初始内容，不覆盖已有节点。

定向 Chromium 3/3、托管 Firefox/WebKit 6/6 通过；最终单 HTML 的 Firefox/WebKit 节点引用、本地编辑区与虚线连线用例 2/2 通过。对应测试：`e2e/helpers/canvas-control-scenario.ts`、`e2e/ai-visual-system.spec.ts`、`e2e/critical-workflows.spec.ts`。

## 静态、浏览器与性能

类型检查、lint、902 项单元测试、`git diff --check` 通过。正式站和单 HTML 均由最终源码重新构建，Cloudflare dry-run 通过。

首次 Chromium 全量 330/331：唯一失败是预期的界面文案/指南变化导致旧视觉基线不匹配。人工查看实际截图和差异后更新三个浏览器的基线，未放宽图像容差；三浏览器视觉用例 3/3 通过。原始失败证据保留在 `local-data/assistant-ui-hosted.log`。

最终托管 Chromium 全量 **331/331 通过**，最终单 HTML Chromium 全量 **119/119 通过**，后者直接通过 `file://` 打开本轮成品。

2000 节点、1600 连线、2000 万字符压力检查连续三次通过；原门槛未调整：

| 指标 | 三次范围 |
| --- | --- |
| 打开画布 | 4686.78–4765.92 ms |
| 小地图 | 164.02–180.84 ms |
| 打开编辑器 | 280.93–292.56 ms |
| 输入 | 452.21–526.07 ms |

逐次指标在 `local-data/assistant-ui-delivery-pressure-results/**/performance-metrics.json`。

本轮补测 Firefox/WebKit 的新功能及视觉基线。先前完整兼容门禁及一项 WebKit 曲线测试初次失败、独立连续复测通过的事实，仍保留在上一轮报告；没有把定向补测写成新的全量跨浏览器成绩。

## 数据与权限边界

记忆原文、索引、会话原文及现有画布功能保留；无新增书籍格式、公开持久协议或数据库迁移。节点引用沿用 sourceId，编辑区与连线沿用原有所有者指令、修订、事务和撤销。技能提供工作方法，不改变工具权限。

## 发布记录

已于 2026-11-23 15:45（北京时间）发布至 [正式站](https://echo8.ytenglee90.workers.dev)。Worker `a3109b80-667c-4686-aa4e-37c577b2bb44`，部署 `c343bea4-e549-454e-a61e-3cf275bda293`，部署查询确认新版本 100% 流量。回退依据 `d58fdd91-6e2a-4f02-8816-041f81100e7c`；原始时间 `2026-11-23T07:45:54.799722Z`。

首页、匿名云状态及 17 个生产 JS/CSS 共 **19 项线上检查通过**，资源 SHA-256 与本地生产包逐字节一致。部署记录、资源检查和回退元数据分别在 `local-data/assistant-ui-release-receipt.json`、`assistant-ui-online-assets.json`、`assistant-ui-release-rollback.json`。

线上隔离 Chromium 首轮 8/9：一个用例在导入测试书籍之前加载静态脚本时出现 `net::ERR_CONNECTION_CLOSED`，随后动态模块导入失败并进入框架错误页。其余八项通过；该失败未进入节点引用或画布操作步骤。原始网络、控制台和截图证据保留在 `local-data/assistant-ui-online.log` 及 `assistant-ui-online-results`，没有用自动重试隐藏失败。

不改产品、不放宽断言，独立重跑同一九项，**9/9 全部通过（51.6 秒）**：真实编辑区与零模型虚线连线、节点专用引用、技能面板、主 Agent 缺项修正、工具流中断拒绝与重试、改写结果绑定、过期修订拒绝、混合计划审查/撤销/保存重开及 TXT 画布导入导出。测试使用隔离浏览器、合成书籍与受控模型响应，不读取真实用户书籍或传输真实模型密钥。复测证据为 `local-data/assistant-ui-online-retest.log` 和 `assistant-ui-online-retest-results`。

最终单 HTML 为 **2,915,712 bytes**，SHA-256 `de81c7b59710b15f34fc1129d25a18e43e56293e516d8bb9ee9176b538d75642`，与 `artifacts/SHA256SUMS.txt` 一致。源码和分发文件的配置密钥扫描结果保留于 `local-data/assistant-ui-integrity.json`，扫描后产品改动仅为内置指南文案及移除多余空行；最终构建哈希见 `assistant-ui-delivery-integrity.json`。
