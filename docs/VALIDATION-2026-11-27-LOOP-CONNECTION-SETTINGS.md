# 循环连接列表与取消新增中转点：交付验证

日期：2026-11-27。决策见 [ADR-0220](ADR-0220-LOOP-CONNECTION-LISTS-AND-NO-NEW-JUNCTIONS.md)。

## 完成的操作

- 助手设置的“循环连接”采用输入、输出共用的列表组件和样式，显示总数、返回起点、所有回到本助手的验收助手，以及各自最多轮数或文本轮数说明。点击名称定位原助手卡；本助手未开启自己的循环时仍能查看收到的多条回线。
- 循环线不再添加中转点。工具栏选项禁用，右键添加手势忽略；单条、批量、按选线、工具栏指令、鼠标位置快捷键和上下文指令统一拒绝。混合批量不会部分修改普通线。
- 旧文件中已有的循环中转点继续保留、移动、解除、重连及保存恢复；普通线中转点操作继续可用。循环线原有高度、箭头、标签、高亮、循环执行规则保持可用。

## 结果

| 检查 | 结果 | 日志 |
| --- | --- | --- |
| TypeScript / ESLint | 通过 | artifacts/loop-list-typecheck-release.log、artifacts/loop-list-lint.log |
| 全量单元 | 1083/1083 | artifacts/loop-list-unit.log |
| Chromium 托管全量 | 358/358 | artifacts/loop-list-full-hosted.log |
| 最终单 HTML Chromium file:// 全量 | 147/147 | artifacts/loop-list-full-portable.log |
| WebKit 托管循环定向 | 6/6 | artifacts/loop-list-webkit-hosted.log |
| WebKit file:// 循环定向 | 6/6 | artifacts/loop-list-webkit-file.log |
| 列表截图与定位复核 | 1/1 | artifacts/loop-list-visual-final.log |

Firefox 在创建页面前发生 `browserContext.newPage: Cannot read properties of undefined (reading '_page')`。这是浏览器运行时故障，未取得产品兼容性结论；日志 `artifacts/loop-list-firefox.log`。

定向内核检查验证每个被拒绝的添加动作后，连接图、AI 图及历史数量均不变；包含普通线的批量也整体回滚。旧循环路由通过旧文件夹具导入，验证移动、删除两侧线段、解除中转点、控制属性、重连、保存恢复及插件热停用后的撤销。浏览器验证列表两向内容、计数、轮数、共用列表边框、定位选择、禁用工具栏、右键无副作用，以及原有居中、反向高度、分支汇合与共同验收执行。

界面截图：[多条回到本助手的循环](../artifacts/loop-list-visual-final/ai-collaboration-shared-in-9e9c1-or-below-after-moving-cards-chromium-file/incoming-loop-list.png)、[返回起点](../artifacts/loop-list-visual-final/ai-collaboration-shared-in-9e9c1-or-below-after-moving-cards-chromium-file/loop-entry-list.png)。

## 模块、格式和成品

改动属于连接插件与 AI 助手设置。未增加公开消息字段、持久数据或协议版本：AI 数据 17、连接数据 19、剪贴板 12、书籍外层、技能和记忆格式保持。列表仅使用已有图及草稿，定位走标准指令；中转点拒绝发生在连接所有者的事务前校验。

通过 `pnpm run build:portable` 生成 `artifacts/Echo-8.html`，没有手工编辑成品。构建日志 `artifacts/loop-list-build.log`。

- 大小：3,224,042 bytes。
- SHA-256：`f66b3d38b40b297edc4d0e44034df91990aca793791ba8c64c377b4744c8df91`，与 `artifacts/SHA256SUMS.txt` 一致。
