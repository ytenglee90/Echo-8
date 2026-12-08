# 手动循环连接与高度调整验证

日期：2026-11-27。归属：AI 助手插件的循环许可与执行绑定、连接插件的交互与几何。决定：[ADR-0216](ADR-0216-MANUAL-LOOP-CONNECTIONS-AND-HEIGHT.md)。

## 交付行为

- 删除循环线只解除起点绑定，保留“循环执行”开启状态；保存、刷新或重新打开设置不会补连。关闭开关才同时移除循环关系。
- 开启后不选择起点、不生成随机连线。使用助手既有输出端口拖到目标助手输入端口决定起点；反向拖动同样按输出到输入解释。无回线时明确阻止运行，避免误执行为单轮任务。
- 选中直接循环线后，拖动底边下方的小横条调整高度；上下方向键可微调。宽度跟随两端助手，不受中间任务横向移动影响。带中转点的线继续拖动中转点调整。
- 高度拖动只提交一次历史，支持 Escape 取消、撤销重做、保存重开。改轮数和重连保留高度，复制按位移调整高度。
- 删除带中转点循环线的任一线段也解除绑定；删除中转点本身仍保留关系。已完成流程删线重连后可以再次执行，旧成果连线不再导致绑定校验失败。
- 原有技能判断、反馈重跑、全部上游等待、统一高亮和 40% 总览规则继续使用。

## 协议与兼容

新增版本化 `connections.creationControl@1`、`connection.setLoopBottom@1` 及临时预览信号；循环线保存 `route@1.bottomY`，助手保存独立 `loopEnabled`。几何不进入执行定义和依赖校验。

AI 数据 13→14、连接数据 17→18、剪贴板 10→11，包含兼容迁移测试。旧文件保留已连接起点和原有未知字段；未来版本拒绝使用并保留数据。书籍外层、技能和记忆格式不变。

## 检查结果

- `pnpm run typecheck`、`pnpm run lint`：通过。
- `pnpm run test`：1058/1058 通过。覆盖开关独立、明确选点、两种拖线方向、线段删除、完成后重连再运行、单次历史、迁移与保存恢复。日志：`artifacts/manual-loop-unit-final.log`。
- Chromium 托管全量执行 353 项：首次 344 通过，9 项失败；其中 6 项固定访问 3000 端口，而首次服务器位于 3018，另外 3 项在并发启动阶段等待书库超时。迁至 3000 并用 2 个工作线程复测全部 9 项，9/9 通过。没有将首次运行记为全通过。日志：`artifacts/manual-loop-full-hosted.log`、`artifacts/manual-loop-hosted-retry.log`。
- `pnpm run build:portable` 后，`pnpm run test:portable` 真实 file:// 全量 142/142 通过。日志：`artifacts/manual-loop-full-portable.log`。
- 最终成品 WebKit file:// 循环完整场景通过，包含手动拖线、删除后开关、重连、高度拖动与取消、撤销、多轮验收及下游等待。Firefox 在打开产品页面前发生 `browserContext.newPage: Cannot read properties of undefined (reading '_page')`，属于浏览器运行时故障，未获得其产品兼容结论。日志：`artifacts/manual-loop-cross-final.log`。
- 实际查看高度调整截图，确认回线保留直边及局部大圆角，小横条位于标签下方，没有新增助手端口。

## 单 HTML

成品由源码构建生成，没有手工编辑：`artifacts/Echo-8.html`，3,208,865 bytes。

SHA-256：`c5a05b71aa415e405426d95d935c43d3cdb7e99b6a1c7978a3d3fa4d1c2d12fb`，与 `artifacts/SHA256SUMS.txt` 一致。
