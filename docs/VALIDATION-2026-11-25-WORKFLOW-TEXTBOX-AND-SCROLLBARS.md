# 2026-11-25 流程能力、文本框与列表宽度验证

对应 ADR-0204。修改由 AI 插件、公共连线命中协议及各自的统一样式拥有，继续通过原画布所有者指令创建、连接和写入对象。

## 完成内容和原因

1. 助手上部原来被当成插入／标题区，普通拖线落在那里就会变虚线。修正为全卡普通拖入均选择左右流程端点，新建助手关系默认实线；显式参考保持虚线。未重写已有用户指定线型。
2. 文本框可见内容在标题，原协作按隐藏正文读写，因而会读空或写入后看不见。现在按可见文字长度、节点修订和版本化字段快照读取，以原画布标题更新指令写回，并把真实可见成果传给下游。原隐藏正文保留；长于原 300 字符限制的输出明确失败，不能暗写正文或截断。
3. 能力从 34 项收敛到 10 项，只提供搭建流程、读取资料和运行协调。编辑保存会移除退休的通用编辑授权；模型请求不再提供改色、移动、删除、撤销等通用工具，恢复旧检查点也不能调用它们。旧元数据仍可解析，普通画布控制仍走原指令。
4. 短列表不再固定预留滚动条槽，选中背景和行内容撑满内部宽度，实际溢出时才显示滚动条。

文本框来源增加 `content:{version:1,field:'title',nodeRevision}`。AI 插件数据版本升级至 6，兼容迁移 5，阻止旧构建把新来源误当正文。书籍外层、记忆、个人技能载荷 5 和标准 SKILL.md/ZIP 格式未变。

## 验证结果

| 检查 | 结果 | 日志 |
| --- | --- | --- |
| TypeScript | 通过 | `local-data/assistant-workflow-publish-typecheck.log` |
| ESLint | 通过 | `local-data/assistant-workflow-publish-lint.log` |
| 全量单元 | 987/987 通过 | `local-data/assistant-workflow-publish-unit.log` |
| 最终来源、迁移及文本框定向单元 | 72/72 通过 | `local-data/assistant-workflow-publish-focused.log` |
| 全量托管 Playwright，4 workers | 344/344 通过 | `local-data/assistant-workflow-verified-hosted.log` |
| 单 HTML 构建 | 通过 | `local-data/assistant-workflow-publish-build.log` |
| 最终 HTML 全量 `file://`，4 workers | 133/133 通过 | `local-data/assistant-workflow-publish-portable.log` |
| 整理夹具位置后的最终文件定向 | 2/2 通过 | `local-data/assistant-workflow-layout-verified.log` |
| Firefox/WebKit 托管定向 | 4/4 通过 | `local-data/assistant-workflow-publish-cross-hosted.log` |
| Firefox/WebKit 最终 HTML 定向 | 4/4 通过 | `local-data/assistant-workflow-publish-cross-file.log` |

新增界面场景实际拖动上游助手输出到下游顶部，确认仍为实线；连接空正文但有可见文字的输入、输出文本框，通过两次本地模拟模型生成，确认请求包含输入框文字和真实上游成果，最终输出直接显示在原文本框。全部创建、写入、连线均走项目原指令。另一场景把技能列表减为三项，验证无溢出、滚动条槽为 auto、行右侧与容器边缘差不超过 2px，并检查能力只有 10 项。

单元覆盖可见文本框范围读取、实际画布标题写入、下游来源 ID／修订、标题变更拒绝过期结果、过长输出不写入、数据 5 迁移与旧版 5 拒绝版本 6、退休工具在旧检查点执行时被拒绝、原连线中转点及普通画布操作回归。

本次没有调用真实或付费模型。Firefox 以自动审查允许的正常本机进程权限测试，未关闭安全设置。测试只调整了旧能力数、旧助手顶部隐式插入和旧插件数据版本断言；未放宽功能断言。

## 交付物

- `artifacts/Echo-8.html`：3,082,691 字节，由源码构建。
- SHA-256：`63b3815d38f62ed4d9fdcba96a2dcc57e366ec44e720c16443aea3793de7c920`。
