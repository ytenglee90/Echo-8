# 循环线高度手柄焦点框修复（2026-11-28）

用户截图中的小方框来自通用 `[tabindex]:focus-visible` 样式：高度手柄的 SVG 组在拖动开始时获得焦点，通用外轮廓按整个组的 48×32 透明命中区域绘制，而不是只描绘 24×6 的短横杠。

连接模块的样式现局部移除手柄组的 focus、focus-visible 和 active 外轮廓及阴影；键盘焦点改为在短横杠自身增加 2px 描边。透明热区、焦点能力、上下方向键、指针捕获、预览、单次高度提交、Esc 取消与撤销重做保持原路径。没有全局删除焦点提示，也没有修改公开协议或文件格式。

现有 hosted/file:// 共用循环场景增加实际按下与拖动中的焦点、外轮廓和阴影断言，并核对方向键修改高度及短横杠焦点描边。拖动中截图 `loop-height-drag-no-box.png` 已人工检查，小方框消失。

## 验证

| 检查 | 结果 | 日志 |
| --- | --- | --- |
| 类型检查、lint | 通过 | `typecheck.log`、`lint.log` |
| 新增焦点回归（Chromium） | 通过 | `targeted-final.log` |
| 新增焦点回归（WebKit 托管） | 通过 | `webkit-hosted.log` |
| 全量单元 | 1,097/1,097 通过 | `unit.log` |
| 托管全量 | 359/359 通过 | `hosted.log` |
| 单 HTML 全量 | 148/148 通过 | `portable.log` |
| 新增焦点回归（WebKit file://） | 通过 | `webkit-portable.log` |
| 正式单 HTML 构建 | 通过 | `build-portable.log` |

修改前副本、独立 diff、日志和截图位于 `local-data/loop-height-focus-2026-11-28/`。本次修改仅归属连接样式与相应浏览器回归，未部署。

成品为 3,226,351 字节，SHA-256 为 `52119b2047a03ba93941689b0c48e4a17e18be3773be543de0759eccf4caa7d3`，与 `artifacts/SHA256SUMS.txt` 一致。单 HTML 只通过正式构建生成。
