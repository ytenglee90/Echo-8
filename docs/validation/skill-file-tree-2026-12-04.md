# 标准 Skill 文件树编辑器验收

日期：2026-12-04。模块：AI 助手插件。设计与兼容决策见 [ADR-0251](../ADR-0251-STANDARD-SKILL-FILE-TREE.md)。

后续修正：统一模板的三个目录现已固定显示，包括空目录；最新产物与测试记录见[固定目录验收](skill-fixed-template-2026-12-04.md)。下文保留本轮原始验收记录。

## 交付行为

- 技能编辑器使用实际目录：左侧文件树，右侧编辑文件；`references/`、`scripts/`、`assets/` 及其它目录按包内文件出现。
- 新建技能只有 `SKILL.md`。标准标识、显示名称、用途描述及 Markdown 规则与源码视图共享同一份内容；修改标准技能名称不擅自改写正文。
- 支持新建文本文件、多文件上传、文本编辑、可选文件改名和删除。改名保留 Markdown 相对引用；二进制附件按原字节导出。原件、旧必读文件和已登记的契约/工具文件保留稳定路径。
- 普通标准技能导入保留直接正文、未知供应商字段、目录与原始入口副本；长规则沿用已有无损适配。外部脚本不因导入或编辑而执行。
- 不增加独立“自动检查”配置、重复成果预览或混合“参考文件”列表。检查要求仍由技能本身表达。
- 桌面为双栏，窄屏为上下布局；文件树具有独立的有界滚动区，页脚保存按钮保持可达。390px 浏览器场景和额外 320px 检查均无横向溢出。

## 协议与数据兼容

新增 `metadata.echo8-layout=2`，标准入口无需固定四份附属文档。已有布局 1 及其必读规则不被删除、合并或自动改稿。保存继续使用原有 `ai.skills.saveBundle@1`、修订校验和个人工作区事务。

个人技能资产内部载荷升级为 **9**，兼容读取 1–8；未知版本拒绝覆盖，新布局拒绝以旧载荷版本伪装保存。资产键、外层 schemaVersion、画布/书籍文件格式、授权、工具协议和执行预算均未改变。技能仍不作为书籍正文或文档撤销数据携带。

## 最终验证

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| `pnpm run typecheck` | 通过 | `artifacts/validation/skill-file-tree/typecheck-verified.log` |
| `pnpm run lint` | 通过 | `artifacts/validation/skill-file-tree/lint-final.log` |
| `pnpm run test` | **1366/1366 通过** | `artifacts/validation/skill-file-tree/unit-final-verified.log` |
| `pnpm run test:e2e --workers=3` | **397/397 通过** | `artifacts/validation/skill-file-tree/hosted-final.log` |
| `pnpm run build:portable` | 通过，从源码生成 | `artifacts/validation/skill-file-tree/build-portable-final.log` |
| `pnpm run test:portable --workers=2` | **185/185 通过** | `artifacts/validation/skill-file-tree/portable-final.log` |
| WebKit 托管技能与专业库回归 | **10/10 通过** | `artifacts/validation/skill-file-tree/webkit-hosted-final.log` |
| WebKit file:// 技能与专业库回归 | **7/7 通过** | `artifacts/validation/skill-file-tree/webkit-file.log` |
| 320px 编辑器布局 | 无横向溢出，文件树高度 210px | 实际 Chromium 页面检查 |

新增用例覆盖单文件保存和规则读取、版本迁移与降级拒绝、标准源码编辑、未知字段、相对引用改名、路径文件/目录冲突、草稿恢复、附件字节、脚本不执行、保存重开及真实 ZIP 导出。旧版专业技能与协作执行由完整回归继续覆盖。

开发轮曾发现旧测试仍断言载荷 8 和固定七文件导出，现已按新契约更新并保留原件字节检查；窄屏目录被挤压的问题已修复并补充高度断言。最终全量回归在代码冻结和最后一次构建后执行，以上计数只采用最终日志，未将早期失败结果计为通过。

## Firefox 环境限制

Firefox 定向测试在应用加载之前失败：`browserContext.newPage: Cannot read properties of undefined (reading '_page')`。另用未加载应用的独立浏览器实例执行 `browser.newPage()`，得到相同错误；WebKit 独立页面创建正常。已安装/确认三种浏览器运行时，未关闭 Firefox 沙箱或放宽测试断言。本次没有取得 Firefox 验收结果，完整跨浏览器门禁不能记为通过。

## 构建产物

- `artifacts/Echo-8.html`：3,595,223 字节。
- SHA-256：`cf6d9b7af83767d05e86e0d93538feece7fa0a6f3d94544fd1896cc5f60b43a1`，与 `artifacts/SHA256SUMS.txt` 一致。
- 桌面/窄屏截图：`artifacts/validation/skill-file-tree/hosted-final-results/ai-visual-system-standard--a0fa9-s-scripts-and-binary-assets-chromium/`。

所有浏览器回归使用隔离上下文、合成技能/书籍与受控模型返回，未发布网站或调用真实模型。测试临时服务在交付前关闭。
