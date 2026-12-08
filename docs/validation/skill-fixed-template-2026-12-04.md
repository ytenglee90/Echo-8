# 统一 Skill 模板固定目录验收

日期：2026-12-04。归属：AI 助手插件。补充 [ADR-0251](../ADR-0251-STANDARD-SKILL-FILE-TREE.md) 和[前轮文件树验收](skill-file-tree-2026-12-04.md)。

## 修改

`SKILL.md`、`references/`、`scripts/`、`assets/` 作为统一模板入口固定显示，新建、内置和导入技能使用相同规则。没有文件的目录标记“暂无文件”；其它包内目录和文件继续按实际内容呈现。

目录展开与收起为编辑器局部状态。选中目录会设置新建/上传位置；在收起目录中新建或上传文件后会展开并显示该文件。删除最后一个文件后模板目录保留，保存重开后仍显示。空目录是派生界面，不写占位文件，不改变技能包、载荷版本、公开协议、权限和画布格式。旧的同名根文件也独立保留，不被虚拟目录隐藏。

## 验证

- 类型检查、lint：通过，见 `artifacts/validation/skill-fixed-template/typecheck.log` 和 `lint.log`。
- 全量单元测试：**1367/1367 通过**，见 `unit.log`；定向技能测试 **12/12 通过**，见 `targeted-unit.log`。
- 托管 Chromium：**398 项均已确认通过**；完整轮次 383 项通过，15 项因服务尚未就绪连接失败，随后对这 15 项原用例补跑 **15/15 通过**。日志为 `hosted.log`、`hosted-startup-recheck.log`，不将原始失败轮次记为一次全绿运行。
- Chromium file://：**186/186 通过**，见 `portable.log`。
- WebKit 托管与 file://：各 **3/3 通过**，见 `webkit-hosted.log`、`webkit-file.log`。

浏览器新增用例验证空目录默认显示、目录选择、新建、上传、最后文件删除、保存重开及导出。文件全部删除后仍导出单个 `SKILL.md`，证明界面空目录未增加包内内容。已有协作经理、大纲和新建技能均验证三目录始终可见。保存/导出/附件字节、旧技能规则、源码/表单切换等既有回归继续运行。

托管测试启动时有 15 项在服务就绪前遭遇 `ERR_CONNECTION_REFUSED`，对应 15 份错误记录均为连接拒绝。服务就绪后按原测试标题补跑 **15/15 通过**；原始日志和复测日志分别保留为 `hosted.log` 与 `hosted-startup-recheck.log`，没有修改断言或产品逻辑绕过失败。

浏览器安装命令在创建本机 `ms-playwright/__dirlock` 时遇到 `EPERM`；本机已有 Chromium/WebKit 运行时，以上实际页面回归使用现有运行时完成，未扩大文件权限。

## 产物

从源码重新构建 `artifacts/Echo-8.html`，3,595,827 字节；SHA-256：`c1f23916df6f4aa351e3cee7109b4a5821a829f7e728861777ff259a6a5765bd`，与 `artifacts/SHA256SUMS.txt` 一致。

旧技能实测截图：`artifacts/validation/skill-fixed-template/collaboration-manager-template.png`。空技能截图：`artifacts/validation/skill-fixed-template/portable-results/ai-agent-options-the-unifi-66a96-file-deletion-and-reopening-chromium-file/unified-empty-template.png`。

本轮没有变更导入或脚本执行兼容性，也未重新声明 Firefox 验收通过；前轮记录的 Firefox 页面创建环境故障保持独立说明。浏览器测试使用隔离上下文及合成资料，未修改用户正在打开的页面或个人技能。
