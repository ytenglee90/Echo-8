# 共同循环与双向居中回线验证

日期：2026-11-27。实现决策见 [ADR-0219](ADR-0219-COOPERATIVE-LOOPS-AND-SIGNED-RETURN-LANES.md)。

## 交付行为

- 同一助手输入端可连接多位验收助手的循环回线。相交且非完整包含的范围共同验收，全部通过才向范围外放行，任一未通过合并反馈并重跑共同范围。完整包含的范围继续按嵌套规则运行。
- 已单独通过的验收助手等待同组伙伴，重跑后也重新验收。任一助手到达自己的轮数上限，整个共同组暂停，不能用单项重试、修订重试或继续绕过。
- 文字框、文字编辑器、文字命中区域和高度把手共享横线中点；移动两端卡片、调整高度或缩放后仍居中。高度可以从下方移至上方再移回，保留右输出到左输入的箭头。
- WebKit 的重叠标签会截获同一 SVG 内把手按下事件；把手改在连接插件自己的 SVG 交互层绘制，共用既有层级，最终测试覆盖把手与另一条回线文字框重叠的场景。

## 自动流程证据

生产内核确定性模型覆盖：同一起点并行验收、一位先通过时外部等待、失败反馈交给真实起点、共同范围重跑、不同起点交叉组置于外层循环、外层重跑与祖先历史归档、待共同验收时暂停/保存/恢复、各自轮数上限不同且通过者先到限、重试入口限制。原有普通互等拒绝和完整验收范围闭包继续保留。

四任务图及循环配置穷举：610 个可执行配置均能推进，6 个放行互等配置均拒绝；2440 个局部启动范围均保留完整验收并能推进。日志 `artifacts/loop-joint-unit-final.log`。这验证声明的图及执行器，没有付费模型调用，不代表模型仅凭目标每次都会正确拆分任务。

100 卡片各运行 100 次配置检查、范围闭包与生产任务/循环就绪计算：

| 场景 | 循环 / 共同组 | p50 | p95 | 最大 |
| --- | --- | --- | --- | --- |
| 4 组各 25 卡嵌套 | 96 / 96 | 5.74ms | 11.66ms | 21.71ms |
| 共享起点的并行验收 | 99 / 1 | 3.69ms | 5.18ms | 5.66ms |

本机观测，非跨机器保证；本次包含每卡就绪检查，不与以前只测范围/顺序的值直接比较。脚本与日志：`artifacts/loop-joint-load.ts`、`artifacts/loop-joint-load.log`。

## 检查结果

- typecheck、lint：通过，`artifacts/loop-joint-typecheck-final.log`、`artifacts/loop-joint-lint-final.log`。
- 单元全量：1082/1082，`artifacts/loop-joint-unit-final.log`。包含迁移、未知记录保留、旧高度、新有符号高度、修订冲突、单次历史、撤销/重做和保存恢复。
- Chromium 托管全量 358 项：首次 354 通过，4 项启动/既有交互等待失败；这 4 项单独复核全部通过，日志 `artifacts/loop-joint-full-hosted.log`、`artifacts/loop-joint-hosted-retry.log`。最终把手交互层修改后，协作流程文件全部 17 项再次通过，`artifacts/loop-joint-hosted-final.log`。
- 最终单 HTML Chromium file:// 全量：147/147，`artifacts/loop-joint-portable-final.log`。包含实际文件启动、意外外部资源/页面错误检查，以及新回线交互与共同验收。测试先关闭首次出现的可选纠错规则提示，避免它覆盖上方把手；此前失败和定位日志保留。
- 最终 WebKit 托管及 file://：各 6/6，通过共同回线、反向高度/重叠把手、单层、嵌套、外部启动等待验收、验收到限、互等拒绝。日志 `artifacts/loop-joint-webkit-hosted-release.log`、`artifacts/loop-joint-webkit-portable-release.log`。
- Firefox 在创建页面前失败：`browserContext.newPage: Cannot read properties of undefined (reading '_page')`。日志 `artifacts/loop-joint-firefox-file.log`。这是浏览器运行时故障，未取得该浏览器的产品兼容性结论。

## 模块、协议与单 HTML

AI 协作插件拥有范围、共同验收、历史和执行预算；连接插件拥有路线、标签、预览和高度操作。公开新增 `connection.setLoopLane@2` 和临时预览 `connection.loop.layout.preview@2`，新增独立版本的 route@2 与 loop-state@2。AI 数据 17、连接数据 19、剪贴板 12 使用无损迁移及旧版本读取；旧图、旧运行、成果、未知扩展和未来记录保留。外层书籍、Loop@2/Control@1、技能、记忆与密钥存储边界不变。

`pnpm run build:portable` 从源码生成，未手工编辑成品。构建日志 `artifacts/loop-joint-build-final.log`。

- 成品：`artifacts/Echo-8.html`
- 大小：3,222,715 bytes
- SHA-256：`610e1a33c6cefa60a4157fa1b13156d4d66ad847f8cdf5de6842eba7680ac6f4`，与 `artifacts/SHA256SUMS.txt` 一致。
