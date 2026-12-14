# Markdown 即时写作与快捷键验证（2026-12-11）

## 本次交付

- 普通编辑器统一即时编辑与格式展示；移除模式切换、独立预览按钮和说明入口。修复深色系统下标题原生选项的前景背景配对。
- 沉浸写作复用同一 Markdown 正文投影，隐藏顶部设置栏与底部统计栏。普通编辑器继续显示 Markdown 快捷工具和统计。
- TXT/Word 正文导出输出可读文本；编辑器、选区、画布节点及已选节点统计排除 Markdown 格式、链接地址和代码围栏语言，保留原有正文标点与 Emoji 口径。
- 快捷键中心新增“Markdown 写作”分类及 17 个可自定义格式操作；退役旧排版快捷键和已知偏好，不重新分配其原有按键。
- 所有正文更改仍经过修订校验、既有增量指令、事务和历史。新公开协议为 `content.metrics@4`、`statistics.selected@2` 与 `editor.markdown.<action>@1`；旧指标、旧排版指令及 `.e8` 原文/格式数据保留。文件格式和插件持久数据版本不变。见 [ADR-0270](../ADR-0270-LIVE-MARKDOWN-AND-READABLE-TEXT.md) 与 [ADR-0271](../ADR-0271-MARKDOWN-SHORTCUT-CENTER.md)。
- `artifacts/Echo-8.html` 已由源码最终重建：3,686,524 字节；SHA-256 为 `908774e6700f6656808c57494bc10c13d5bec21bdb42c7dccf7543eef809adbb`，与生成的 `SHA256SUMS.txt` 一致。没有手改成品或远程部署。

## 已通过的检查

- 最终 `pnpm run typecheck`、`pnpm run lint`、注册审计均通过。审计覆盖两种组成、30 个插件、98 个快捷键，无审计网络请求。pnpm 均使用 `--config.verify-deps-before-run=false` 复用已安装依赖。
- 最终定向合同/单元测试 13 项全部通过，覆盖投影、Unicode/分块/选区字数、TXT/Word 输出、旧指标与源文兼容、意图验证、快捷键赋值和目标路由、停用释放、重新启用及偏好隔离。
- Chromium 最终 Markdown 定向检查：真实 `file://` 成品 8 项通过、托管客户端 8 项通过。覆盖输入/组合/粘贴、活动行符号、单步撤销、保存重开、纯文本导出、画布和编辑器计数一致、无切换/说明、无沉浸设置及统计栏、快捷键中心实际绑定和执行。
- WebKit 同一组 8 项分别在托管客户端和 `file://` 成品完成验证：首轮各 7 项通过；原生下拉检查中的 Escape 在 WebKit 关闭了编辑器，改为直接选择选项后，该项在两种入口分别复测通过，Chromium 同项复测也通过。没有更改产品逻辑或跳过断言。
- 最终相关托管界面回归 13 项通过，包含普通布局视觉基线、正文颜色、原有字符口径、选区格式、补全/纠错、组合输入和保存重开。视觉基线已按新工具栏更新并人工查看；最终普通编辑、纯正文沉浸与快捷键中心截图也已人工查看。
- 大画布浏览器门禁通过：2,000 节点、1,600 连线、20,000,000 字符正文，总用时 17.3 秒。日志为 `test-results/markdown-unified-performance.log`。
- 本次修改范围 `git -c core.whitespace=cr-at-eol diff --check` 通过。最终重新构建成品的哈希与之前完成上述定向验证的成品相同。

## 全量检查与环境限制

- 最终全量单元测试：1,542 / 1,543 通过。唯一失败为 `tests/workflow-feedback.test.ts:112` 的既有经理技能版本断言期待 3，当前技能为 4；与本次修改无关，未改动。由于测试命令使用 `&&`，注册审计另行执行并通过。日志为 `test-results/markdown-shortcuts-unit-final.log`。
- 本轮便携全量浏览器回归：219 通过、1 跳过、1 失败。失败为循环连线高度拖动/撤销场景；单独复测同一场景通过，记录在 `test-results/markdown-unified-loop-recheck`。后续统一界面、计数及快捷键增量修改采用上述最终定向验证，未宣称最终成品重新全量通过。全量日志为 `test-results/markdown-live-portable-full.log`。
- 标准 Vinext 托管开发入口在 Cloudflare runner 的 `getWorkerEntryExportTypes` 阶段发生内部错误，因此界面测试使用相同 `HostedInfiniteCanvasApplication` 加真实后台 Worker 的静态客户端构建及临时本地服务；这不代表完整服务端验证通过。
- 该托管客户端中途全量浏览器运行为 421 通过、9 失败。涉及本次工具栏视觉、统计提示及用户随后取消的说明/沉浸工具栏断言均已更新并定向复测通过；其余两个云端重新授权、独立 composer-draft 页面、AI 连接表单和规则导入取消场景仍未通过。静态服务不提供完整云端路由与独立页面；没有修改无关功能或静默跳过失败。全量日志为 `test-results/markdown-live-hosted-full.log`。
- Firefox 的两种入口均在 `browserContext.newPage` 阶段报 `Cannot read properties of undefined (reading '_page')`，未进入应用。没有以关闭沙箱的方式绕过该环境问题，也没有宣称 Firefox 通过。原始记录为 `test-results/markdown-shortcuts-cross-hosted.log` 和 `test-results/markdown-shortcuts-cross-portable.log`。
- 便携跨浏览器进程在 16 项用例均输出结果后未结束清理，已终止该测试进程；上述 WebKit 结果依据逐项输出及标题菜单的独立成功复测，不宣称该次命令整体成功。临时本地测试服务也已关闭。

各浏览器输出目录保留了失败 trace、错误上下文和最终截图。历史 [Markdown 工具验证](markdown-writing-2026-12-11.md) 记录上一阶段的源码/预览方案，本文件和较新的 ADR 描述最终行为。
