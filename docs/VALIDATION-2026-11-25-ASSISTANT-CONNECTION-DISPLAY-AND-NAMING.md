# 2026-11-25 助手连接展示、命名和技能状态验证

对应 ADR-0203，拥有者为 AI 插件。所有代码与构建产物均位于 Canvas-App 项目内。

## 用户五项要求

1. 设置内增加只读的已连接输入、输出和总数。实际连接包括文字节点、文本框、助手和群组，沿中转点解析；区分实线传递与虚线参考。每侧最多 20 项，独立滚动、分页，只查已连接对象的元数据，不返回正文。
2. 加入协作画布改用面板加号图标；助手设置／技能改用书本图标，复用统一 Icon 组件。
3. 按用户后一个选项删除助手名称框，不再因选用、切换或清空技能改名。原记忆卡改名继续有效，并在同一个事务中同步会话和画布助手卡名称；保留既有运行记录。
4. 无技能时图标为灰色；已选技能或打开设置时显示灰底和主题前景色，浅色为黑图标。无障碍状态分别表达是否选用技能、是否打开面板。
5. 清空技能后使用通用助手，不带固定角色规则或协作调度权限。保存统一技能设置时清除旧 Prompt 模板绑定，避免旧会话残留模板继续生效。

并发改名回归发现原后台索引结果回调使用普通 dispatch 可能与前台指令冲突；已改为任务内使用既有 `control.dispatch`，实际提交后任务才完成，无新增指令或持久格式。

## 检查结果

| 检查 | 结果 | 日志 |
| --- | --- | --- |
| TypeScript | 通过 | `local-data/assistant-connected-package-typecheck.log` |
| ESLint | 通过 | `local-data/assistant-connected-package-lint.log` |
| 全量单元 | 985/985 通过 | `local-data/assistant-connected-verified-unit.log` |
| 最后图标样式调整后的定向单元与样式边界 | 15/15 通过 | `local-data/assistant-connected-package-unit.log` |
| 全量托管界面，4 workers | 342/342 通过 | `local-data/assistant-connected-verified-hosted.log` |
| 单 HTML 构建 | 通过 | `local-data/assistant-connected-package-build.log` |
| 全量 `file://` 回归，4 workers | 131/131 通过 | `local-data/assistant-connected-verified-portable.log` |
| 最终打包文件图标、连线和标题定向 | 3/3 通过 | `local-data/assistant-connected-package-file.log` |
| Firefox/WebKit 托管定向 | 6/6 通过 | `local-data/assistant-connected-cross-hosted.log` |
| 最终打包文件 Firefox/WebKit 定向 | 6/6 通过 | `local-data/assistant-connected-package-cross-file.log` |

覆盖选择经理、切换正文、清空技能时名称不变；原记忆卡改名同步及运行记录保留；无技能无角色指令和调度工具；旧模板绑定清除；真实连接关系、中转点、插入、群组和文本框、分页、查询无正文或历史副作用。窄屏和暗色设置沿用现有界面回归。

移除旧名称框后，更新两处仍查找该输入框的旧界面用例。视觉基线经差异图检查，只变更用户指定的两处图标。样式边界检查拒绝过一次重复选择器，合并后全量通过。Firefox 受限环境不能创建页面，使用自动审查允许的正常本机权限运行原测试，未关闭安全设置。

本次测试使用本地提供者夹具与请求拦截，未调用真实或付费模型。新增公开只读查询 `ai.agent.connections@1`；书籍、记忆、本机技能格式和迁移版本不变，旧指令保持兼容。

## 交付物

- `artifacts/Echo-8.html`，3,083,367 字节，由源码构建生成。
- SHA-256：`ed3f09ea9da4a47f9cffdedbaeb4755c5fccd0756ee597b63fa587a83d59903c`。
