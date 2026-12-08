# 2026-11-25 助手设置与细分技能能力验证

对应 ADR-0202。变更由 AI 插件拥有，复用原画布所有者指令、公共连线、会话、调色盘和历史服务。

## 完成的用户要求

- 删除截图划叉的目录导入、恢复内置技能、行内导出、复制为新角色入口及底部“已删除…”等完成提示。保留统一新建、文件/ZIP 导入、导出所选图标及行内修改/删除。
- 卡片双击打开同一个助手会话；正常与概览详情均有效，覆盖卡片空白和左右透明连接端口边缘。运行按钮保持自身操作。
- 删除设置里的当前任务、成果名称、画布任务开关和输入输出选择列表。普通任务从聊天同步，成果默认自动命名，实际输入输出由画布连线决定；设置保存保留原绑定。
- 34 项能力分组展示、独立滚动，执行时重新校验权限。兼容旧的粗分组，不给旧技能额外增加撤销、重做或定位权限。
- 新能力使用 automation v3 / ai.skills.automation@2；本机技能载荷升级为 5，兼容读取 1–4。书籍、AI 文档数据 5、记忆、标准 SKILL.md/ZIP 格式不变。
- 发现并修复历史工具完成回复清空重做分支的问题；工具完成回执不占用画布撤销边界。

## 检查结果

| 检查 | 结果 | 记录 |
| --- | --- | --- |
| `pnpm run typecheck` | 通过 | `local-data/assistant-delivery-typecheck.log` |
| `pnpm run lint` | 通过 | `local-data/assistant-delivery-lint.log` |
| `pnpm run test` | 983/983 通过 | `local-data/assistant-delivery-unit.log` |
| 托管全量 Playwright，4 workers | 341/341 通过 | `local-data/assistant-hosted-bounded.log` |
| 最后运行回执修复后定向托管 | 5/5 通过 | `local-data/assistant-delivery-hosted.log` |
| `pnpm run build:portable` | 通过 | `local-data/assistant-delivery-build.log` |
| 最终 HTML `file://` 全量，4 workers | 130/130 通过 | `local-data/assistant-delivery-portable.log` |
| Firefox 托管定向 | 4/4 通过 | `local-data/assistant-cross-firefox.log` |
| WebKit 托管定向 | 4/4 通过 | `local-data/assistant-final-cross-hosted.log` 中 WebKit 结果 |
| 最终 HTML Firefox/WebKit `file://` 定向 | 8/8 通过 | `local-data/assistant-delivery-cross-file.log` |

初次全量运行默认启动 14 个浏览器 worker，三项旧的启动断言在启动屏超过 5 秒；单独复测通过，限制为 4 个 worker 后全量通过，未修改产品或放宽断言。并行套件初次共用 Playwright 输出目录曾产生 trace 文件冲突，后续使用不同输出目录。移除目录导入后，将旧目录上传用例改为验证同一技能包 ZIP 的按需资料读取。视觉差异经实际/差异图核对，仅来自既有帮助文字和统计变化，更新对应基线。

Firefox 在受限进程环境中不能创建页面，使用获自动审查允许的正常本机权限运行原测试，未关闭浏览器安全功能。未调用真实或付费模型，提供者均为本地夹具或请求拦截。

新增单元验证聊天只赋值一次、自动名称、实际成果 ID 和下游内容、创建与覆写/追加的权限隔离、连线颜色与结构权限隔离、解散群组保留节点、运行控制细项、即时撤销权限、资产兼容及真实对话工具撤销后保持重做。界面覆盖 100%/40%/89% 双击、滚动、入口删除、保存保留连线、窄屏、暗色及技能 ZIP 读取。

## 最终交付物

- `artifacts/Echo-8.html`：3,076,998 字节，由源码构建生成。
- SHA-256：`3b265b1f3de76032457fcf091efc41680f942a779e5f5aaf6e78b34df2a2539a`。
