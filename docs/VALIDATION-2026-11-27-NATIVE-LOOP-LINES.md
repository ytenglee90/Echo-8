# 单条原生循环线验证记录

日期：2026-11-27。决定：[ADR-0215](ADR-0215-NATIVE-LOOP-LINE-PROPERTIES.md)。所有产品变更位于 Canvas-App/infinite-canvas。

## 成品与兼容

- 成品：`artifacts/Echo-8.html`，3,202,440 bytes。
- SHA-256：`ec248c86dc1a6e4cf470152c84f107bcfb7a91d475724bffac721f065cfb025c`；与 `artifacts/SHA256SUMS.txt` 一致。
- 连接数据 17、剪贴板 10、AI 数据 13。旧版本有顺序迁移；未知字段和未来协议保留，旧构建拒绝新版文件。书籍外层、记忆和技能包格式不变。
- 成品由 `pnpm run build:portable` 生成，没有手工编辑 HTML。

## 已验证行为

只有一条从验收助手右侧输出到起点左侧输入的循环关系，不增加助手端口。启用开关默认 3 轮；线的属性可修改轮数、选择文字节点正文或文本框可见文字作为轮数来源。判断来自已选技能。轮数文字无效时，在首个模型调用前拒绝启动；启动后冻结真实上限及修订，来源变化使整个循环和下游暂停，明确重跑后读取新值。

循环线复用原生选择、悬停和选中高亮、标签编辑及尺寸、颜色、箭头重连、中转点增删和移动、删除、撤销、重做和保存重开。经过中转点后仍只有一个循环关系。不同控制用途不能共用中转点产生含混分叉。重连保留身份、文字、轮数与数值来源，非法端点、循环路径或过期修订原子拒绝。插件停止后的撤销仍能还原标准补丁。

线条为点划线，普通连线的颜色和高亮不被替换。40% 默认隐藏，选中助手后显示相关任务线和循环线，取消选择后隐藏；普通节点的既有悬停和总览行为保持兼容。属性窗口使用统一 overlay.modal 插槽及关闭命令，修复了 WebKit 下窗口落到画布后面的遮挡。

## 检查结果

- `pnpm run typecheck`、`pnpm run lint`：通过。
- `pnpm run test`：**1053/1053 通过**，包括循环关系编辑、来源失效、迁移、真实执行和原有功能。日志：`artifacts/loop-line-unit-release.log`。
- 最终 Chromium `file://` 全量：**142/142 通过**。日志：`artifacts/loop-line-release-portable.log`。
- Chromium 托管全量已执行；并发运行期间，书库切换、过期登录重连及上传重试三个用例发生等待超时。相应功能没有在本次修改中变更；低并发独立复测通过，不能把全量初次结果记为全部通过。日志：`artifacts/loop-line-release-hosted.log`、`artifacts/loop-line-book-regression-retry.log`。
- 对循环、高亮、40% 总览、标题线宽、连线菜单及书库/云端的 12 项定向复测通过。日志：`artifacts/loop-line-hosted-resolved.log`。
- WebKit 托管和真实 `file://` 的循环、线属性、数值来源入口、高亮和 40% 全流程分别通过。日志：`artifacts/loop-line-webkit-hosted-final.log`、`artifacts/loop-line-webkit-file-verified.log`。文件场景首次在并发负载下触及 30 秒总用时，完整流程用例调整为 60 秒预算后实际约 8 秒通过。
- Firefox 在产品页面加载前失败：`browserContext.newPage: Cannot read properties of undefined (reading '_page')`，属于运行时限制，未获得产品兼容结论。日志：`artifacts/loop-line-firefox.log`。
- 尝试安装固定 Chromium 时，浏览器缓存目录的 `__dirlock` 遇到 EPERM；已有 Chromium 运行时完成了上述托管和 file:// 验证，未请求扩大目录写入权限。

## 几何负载

对 2008 个几何对象、2007 条连线（包含完整助手路径和一条循环）执行五次原生路由投影，结果为 5.11、3.87、2.12、1.60、1.50 ms。循环端口方向、外侧边界和有限坐标均通过检查；这是几何投影测量，不代表浏览器整帧时延。日志：`artifacts/loop-line-geometry-load.log`。
