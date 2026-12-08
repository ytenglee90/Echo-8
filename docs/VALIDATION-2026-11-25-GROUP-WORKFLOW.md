# 验证记录：助手群组输入输出与流程资料能力

日期：2026-11-25。对应 ADR-0205。交付入口：`artifacts/Echo-8.html`。

## 本次改动

- 群组原拖线入口声明 `connections.targets@2`，能通过共有命中规则连接助手，不复制连线渲染或写入逻辑。
- 输入群组读取当前成员的文字节点正文、文本框可见文字；实线为主要输入，虚线为插入资料。助手设置只读显示连接到的群组。
- 输出群组通过 `canvasControl.execute@1` 接收真实新文字节点，保留原成员。创建、写入、成员变更和协作来源登记同事务提交，原生撤销/重做生效。
- 群组介入的上游依赖参与启动范围、就绪检查和循环检测。多个生产者并发汇入时合并当前成员，消费者等全部生产者发布；输入群组仍检查领取时的成员与修订。
- 101 成员群组分批读取，向同一组写成果后得到 102 个成员，无丢失。既有群组成员更新不再误用新对象批次 80 项上限，模型主动修改的范围授权和新建/删除批次限制不变。
- 自动化选项恢复完整流程所需的创建、改名、覆写、追加、局部修改、连线和群组管理，共 20 项；不提供外观、全局历史或通用删除工具。旧检查点执行时仍按当前能力逐动作重新准入。
- 文本框沿原文字命名指令写可见内容，撤销 AI 专属的 300 字符上限；节点 title 与正文共同受现有十万字符事务预算保护，1200 字符可见输出及撤销/重做通过。

公共 `objectBindings@1`、来源 `content@1` 和既有命令继续使用；经理工具 schema 补齐已有群组字段，按组内成员范围读取资料。AI 插件 dataVersion 6、本机技能载荷 5、记忆与外层书籍格式不变。已有迁移继续接受旧书。

## 最终检查

| 检查 | 结果 | 日志 |
| --- | --- | --- |
| TypeScript | 通过 | `local-data/group-workflow-final-typecheck.log` |
| ESLint | 通过 | `local-data/group-workflow-final-lint.log` |
| 全量单元测试 | 991/991 | `local-data/group-workflow-final-unit.log` |
| 群组、授权、可见文字及原子历史定向单元 | 18/18，包含于全量 | `local-data/group-workflow-focused-unit.log` |
| 全量托管 Playwright | 345/345 | `local-data/group-workflow-final-hosted.log` |
| 从源码构建单 HTML | 通过 | `local-data/group-workflow-final-build.log` |
| 最终单 HTML 全量 file:// | 134/134 | `local-data/group-workflow-final-portable.log` |
| Firefox/WebKit 托管群组与能力定向 | 4/4 | `local-data/group-workflow-cross-hosted-verified.log` |
| Firefox/WebKit 最终 HTML 定向 | 4/4 | `local-data/group-workflow-cross-file-verified.log` |
| 浏览器极限画布：2000 节点、1600 连线、2000 万字符正文 | 1/1 | `local-data/group-workflow-performance.log` |

新增界面场景实际从群组端口拖入助手、从助手拖到成果群组，再从成果群组连到下游。先检查设置中的输入输出名称和原生实线，再从下游启动，确认上游先执行，第二次模型请求包含上游真实成果文字，最终出现两份原生文字成果。模型接口全部为本地模拟，不消耗用户模型 Token。

首次原生拖线测试发现群组未声明新版目标能力并修复。跨浏览器夹具曾把目标落在成员标题区，另一次超出视口的群组焦点导致 WebKit 滚动；最终夹具使对象完全在视口内，使用真实群组端口中心，保留三条原生连线、无虚线、双阶段实际请求和成果可见性全部断言。未以重试或跳过代替最终通过。Firefox 使用自动审查允许的普通本机权限，未关闭浏览器安全设置。

## 成品

- `artifacts/Echo-8.html`：3,085,297 字节。
- SHA-256：`4954e6ea9d03ea47514a00ac48775d849a979483b1c604f9404ccb6cb4a0f4f8`，与 `artifacts/SHA256SUMS.txt` 一致。
