# 2026-11-23：连线标注、新建与 Gemini 纠错验证

本轮修正用户两张截图中的三个问题。架构决定与所有者见 [ADR 0189](ADR-0189-CONNECTION-CREATION-LABELS-AND-GEMINI-CORRECTIONS.md)。

## 已验证行为

- “周明瑞的连线添加文本，你好”查真实关联边，包括指向周明瑞的入向线，准备并应用标签，不再将局部节点目录未列出连线误认为全画布无连线。
- “给选中的连接线添加文本，你好”使用实际选中边；支持文本/文字/标签/备注、逗号/冒号及引用。多条命名关联线不擅自选择。标签中的“再见”等内容不被当成后续动作；额外任务不会被吞进标签。
- “未命名节点连接到周明瑞的标题”创建缺少的虚线，保留原实线的 ID、属性和标签；一次撤销只移除新线。批量连接同样保留原线；明确修改线型的操作仍走旧线 ID。
- Gemini 纠错请求保留助手回复及系统约束，最后非空 contents 项为 user。受控接口会以截图相同 400 拒绝非法结尾；修正后完成实际画布查询并返回答案。流式与非流式发送载荷均有单元验证；新模型不再发送弃用的 temperature，旧模型仍保留。

原句与线协议缺口已通过失败测试复现。开发记录保留于 `local-data/connection-report-red.log`、`connection-report-owner-red.log`。Chromium 定向最终 2/2 通过，包含真实渲染标签、连线身份和形状、原正文、独立撤销、零模型请求与零 Token，以及 Gemini 三轮受控续行。早期定向脚本错误（混入历史计划断言、在渲染路径而非命中路径读取 ID）已修正，原线保留的验证要求未降低。

## 全量门禁

| 检查 | 结果 |
| --- | --- |
| 类型检查、lint、diff whitespace | 通过 |
| 单元 | 906/906 |
| Chromium 托管 | 333/333 |
| Chromium 实际单 HTML file:// | 121/121 |
| 大画布压力 | 1/1，通过；延用原门槛 |
| Firefox 托管 | 333/333 |
| WebKit 托管 | 首轮 331/333；两项独立复测分别 3/3，详见下文 |
| Firefox/WebKit 单 HTML | 242/242（各 121），9.4 分钟 |

压力规模为 2000 节点、1600 连线、2000 万字符；打开 4689.96 ms，小地图 165.80 ms，编辑器 280.41 ms，输入 519.25 ms。证据在 `local-data/connection-final-pressure-results/**/performance-metrics.json`。

Chromium 全量证据分别在 `local-data/connection-final-hosted.log`、`connection-final-portable.log`；跨浏览器使用独立配置和输出目录，全量结束后以各自退出码与日志统计记录，不读取同名前缀的旧日志作为本轮结果。2026-11-14 的三份旧日志另备份于 `local-data/connection-20261114-before-20261123-label-fix`。

托管跨浏览器全量首轮 664/666（15.6 分钟），两项 WebKit 失败均保留：

1. 新标注用例等待点击 `.connection-label-text`，但 WebKit 的 SVG 命中路径截获了对标签文字的点击。实际标签已为“你好”。测试改用连线已有的 Enter 选择入口，并明确断言原线 `aria-pressed=true`；其余标签、新线、ID、形状、正文、撤销及零请求断言不变。该完整用例独立连续 3/3 通过；修订后的 Chromium、Firefox 两项定向也各 2/2 通过。没有修改产品几何或使用强制点击。
2. 原 `edge panning follows a held node drag and stops on release` 的松手后 12 帧变换不变断言初次失败。产品拖动代码及原断言均未改，独立连续 3/3 通过；初次问题未稳定复现，不能称原始全量完全通过，也不能据此认定已消除一切 WebKit 拖动时序风险。

对应证据为 `local-data/connection-final-cross-hosted.log`、`connection-label-20261123-webkit-selection.log`、`connection-label-20261123-selection-exit.json`、`connection-label-20261123-webkit-pan.log` 及各自独立结果目录。

## 产物与边界

正式 `build:portable` 和生产构建均通过；没有手工编辑成品。最终单 HTML **2,917,500 bytes**，SHA-256：

`45671d79fce0212e1768b136910405ec122d9f5b4a61720c8ff25a45a957e2b3`

校验清单匹配。102 个生产文本文件的常见凭证模式扫描未命中；记录为 `local-data/connection-label-20261123-integrity.json`。该模式扫描不等同于识别任意形态密钥。

记忆原文、索引、保存历史及书籍格式保留；不迁移数据库，不扩大技能或工具权限。实际 Gemini 接口未进行付费评测，本轮受控续行不能当成模型回答正确率成绩。

## 发布

生产 dry-run、当前部署回退元数据及 D1 Time Travel 恢复书签已保存；没有运行迁移、导出用户数据库或新增 Git 提交。

已于 2026-11-23 16:49（北京时间）发布至 [正式站](https://echo8.ytenglee90.workers.dev)。Worker `f2bdad2f-ac7e-48fb-83ee-d83af0e08a00`，部署 `dd91f732-4b21-4573-8eb2-b7d18a82b579`，部署查询确认 100% 流量。原始时间 `2026-11-23T08:49:24.361838Z`；回退依据 `a3109b80-667c-4686-aa4e-37c577b2bb44`。

发布门禁保留托管 WebKit 的两项首轮失败及独立复测，并核对失败集合恰为上述两项；未把原退出码改成 0。记录在 `local-data/connection-label-20261123-readiness.json`。部署回执为 `connection-label-20261123-release-receipt.json`。

线上首页、匿名云状态与 17 个 JS/CSS 共 **19 项检查通过**，静态资源字节哈希与本地生产构建一致。隔离 Chromium **11/11 通过（1.7 分钟）**，包含两条截图操作及 Gemini 受控纠错、编辑区打开、节点引用、技能面板、主 Agent 补漏、工具流中断、修订保护、混合计划撤销/保存重开与 TXT 画布导入导出。使用合成书籍和受控模型响应，不访问用户真实书籍、API 密钥或付费 Gemini 接口。

线上记录分别为 `local-data/connection-label-20261123-online-assets.json`、`connection-label-20261123-online.log`、`connection-label-20261123-online-results`。
