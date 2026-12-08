# 助手胶囊卡与小地图验证（2026-11-28）

修改归属为 AI 助手视图和其只读概览提供者、小地图视图，以及画布的通用对象定位。共享概览服务合并所有活动提供者，不读取其他插件私有状态。架构与兼容决定见 [ADR-0222](ADR-0222-ASSISTANT-CAPSULES-AND-MINIMAP.md)。

画布卡片两端采用半高圆角，悬停及选中框共享该半径；保留 300×96 世界几何、端口和已有交互。小地图加入带原色和自适应描边的助手胶囊，支持鼠标／键盘定位、移动刷新、删除撤销和提供者停用重启，旧节点和群组同时显示。只新增运行时 `canvas.overview@2`，群组 v1 保留，无持久格式或数据迁移。

## 检查结果

| 检查 | 结果 | 日志 |
| --- | --- | --- |
| 类型检查 | 通过 | `typecheck-final.log` |
| lint | 通过 | `lint.log` |
| 全量单元测试 | 1,097/1,097 通过 | `unit.log` |
| 新增小地图契约与兼容检查 | 6/6 通过 | `targeted.log` |
| Chromium 新增端到端用例 | 通过 | `targeted-hosted-final.log` |
| WebKit 助手胶囊及原有小地图定向回归 | 托管 6/6、最终 file:// 1/1 通过 | `webkit-hosted.log`、`webkit-portable.log` |
| 2,000 节点、1,600 连线、两千万字符浏览器压力检查 | 通过 | `performance.log` |
| 单 HTML 构建 | 通过 | `build-portable.log` |
| Chromium 托管全量 | 359/359 通过 | `hosted.log` |
| 最终单 HTML 的 Chromium 全量 | 148/148 通过 | `portable.log` |

浏览器截图已人工检查 100% 与 40% 两种缩放；卡片和地图标记均为胶囊，选中边框贴合曲线，卡片文字与操作未被裁切。截图位于 `targeted-hosted-final-results/`，独立 diff、清理前副本及全部日志位于忽略目录 `local-data/assistant-capsule-2026-11-28/`。

初次新增外观检查将像素对齐后的卡片高度误作严格 96 世界单位，已依据既有像素对齐协议改为最多 2.5 世界单位的渲染误差（40% 下的一个物理像素），半高圆角关系仍严格核对。初轮失败证据保留。

Firefox 最小探针仍在新建空白页面、未加载应用时报告 `Cannot read properties of undefined (reading '_page')`，见 `firefox-probe.log`；本次未宣称 Firefox 通过，也未重跑上轮全部兼容套件。

本轮未部署；`artifacts/Echo-8.html` 只由正式源码构建。

成品大小 3,226,118 字节，SHA-256：`93f5855805f8e53203d2ede47fa17446365b92d18e8f4193b01121ab7a9067a7`，与 `artifacts/SHA256SUMS.txt` 一致。
