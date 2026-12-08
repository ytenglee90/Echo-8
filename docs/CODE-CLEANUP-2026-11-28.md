# Echo-8 代码审查与清理（2026-11-28）

本次修改位于 `Canvas-App/infinite-canvas/`，保留清理前已有的功能改动。公开命令、能力、权限、书籍格式、插件数据版本和迁移均未改变。

对 `src` 的 559 个 TypeScript/TSX 文件进行依赖、引用和重复声明扫描，其中 2 个生成文件未参与重写。删除候选另经应用入口、测试和仓库引用核查；扫描不等同于逐行证明全部业务逻辑正确。

## 已处理

- AI 助手：移除没有入口和调用的 `AIPromptTemplateCenter`、`AIRoleAutomationFields`、`AIMemoryShortcut`，及其专用 CSS。当前技能编辑器、助手设置中的记忆库、旧命令别名和历史数据读取保留。
- AI 助手：移除无人使用的 `ROLE_TEMPLATES` 和自动化选项转导出；内置技能及经理角色定义仍由当前实现维护。
- 连线边界：移除 AI 模块遗留的 `collaborationPorts`，以及画布能力注册不再使用的 `run`、`labels` 回调参数。助手只提供自身几何和逻辑关系，实际端口与路由继续由连线所有者处理。
- 导入：合并 18 个模块中的 23 处重复声明，保留所有仍使用的绑定和原有运行时依赖顺序；长导入按行排版。源码对照确认其余实现体未改变。
- 架构检查：用 TypeScript AST 识别静态导入、转导出、动态导入、内联类型导入及 `import = require`，避免把注释或文本误当依赖。跨插件检查支持 `@/` 别名；增加协议与共享服务的依赖方向约束，以及重复静态导入检查。
- 工具脚本：功能目录导出时，在副本上移除组件字段，清除未使用的解构变量，不改变导出字段集合。

## 经核查保留

- 无静态调用的框架入口、便携入口、声明合并注册表、兼容协议常量和迁移，不能作为无用实现删除。
- 两个模型提供者的配置校验和局部异步 UI 状态虽然相似，分别承担不同的所有权和生命周期；未引入跨插件私有依赖或为短小重复增加通用框架。
- 工作区已有图片、历史日志、原始失败证据、本地模型、第三方数据和其他未提交改动不属于本次清理对象。

## 验证

| 检查 | 结果 | 日志 |
| --- | --- | --- |
| `pnpm run typecheck` | 通过 | `typecheck-final.log` |
| `pnpm run lint` | 通过 | `lint-final.log` |
| `pnpm run test` | 1,085/1,085 通过 | `unit-final.log` |
| 架构与 CSS 定向检查 | 最后调整依赖解析后，24/24 通过 | `boundaries-final.log` |
| `pnpm run test:e2e` | 托管 Chromium 358/358 通过 | `hosted.log` |
| `pnpm run build:portable` | 通过，由源码生成成品 | `build-portable-final.log` |
| `pnpm run test:portable` | 真实 `file://` Chromium 147/147 通过 | `portable.log` |

浏览器回归使用两个 worker。日志、修改前副本、独立清理 diff 和源码对照位于忽略目录 `local-data/code-cleanup-2026-11-28/`。首轮 CSS 重复选择器失败和脚本 lint 失败单独保留，修正后使用新日志复查。浏览器结果的范围为 Chromium。

`artifacts/Echo-8.html` 为 3,222,017 字节，SHA-256 为 `a07e3a4f655e8d703d483e96fc0144a5fe31b72ee1650cb71aa996216d971b05`，与 `SHA256SUMS.txt` 一致。便携 HTML 只通过正式构建生成，本次未部署。
