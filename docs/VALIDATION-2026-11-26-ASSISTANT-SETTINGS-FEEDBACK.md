# 助手设置反馈调整与验证

日期：2026-11-26。模块：AI 助手、共享 FloatingPanel 的可选可访问名称。架构决策：ADR-0209；在已经实现的多文件技能 v2 上调整。

## 本次行为

- 记忆库整合进助手设置，复用已有记忆选择、保存、导入、继续和原文管理。
- 书本设置图标移至窗口右上角，删除输入区旧入口；主标题显示所选技能名称，相邻会话名称独立保留。
- 无模型时默认“本地指令（无需模型）”，明确本地命令在开启主动画布工具后仍走原生本地路径，可以执行并撤销；文本生成要求选择已配置连接。
- 40% 缩放的紧凑卡片提高状态字号并允许两行；会话只展示一处当前执行状态。
- 新建原生连线最多一个主输入，其余资料为虚线引用，允许多个成果目标；旧多主输入关系保留并显示整理提示。
- 普通设置宽度 560px，技能编辑 640px，按视口缩小。“模板与素材”改为可按中文名称创建的“参考文件（选填）”，文件路径收进高级设置。

书籍、记忆格式、AI dataVersion 8、个人技能载荷 6 不变。增加临时 `ai.composer.prefill@1` 信号和连接查询的可选计数字段；旧记忆视图入口保持兼容。旧公开计划协议仍可表达既有多主输入配置，不自动转线。

## 验证结果

| 检查 | 结果与证据 |
| --- | --- |
| TypeScript / ESLint | 最终检查通过，`feedback-typecheck-final.log`、`feedback-lint-final.log` |
| 完整单元测试 | 1018 通过，0 失败、取消或跳过，`feedback-unit-complete.log` |
| Chromium 托管全量 | 349 项全部通过，`feedback-hosted-final.log`，退出码 0 |
| Chromium 单 HTML 全量 | 138 项全部通过，`feedback-portable-final.log` |
| Firefox / WebKit 托管全量 | 覆盖 698 项；693 首轮通过，5 项经下述复核通过，`feedback-cross-hosted-full.log` |
| Firefox / WebKit 单 HTML 全量 | 覆盖 276 项；275 首轮通过，1 项窗口遮挡用例修正后双浏览器补跑通过，`feedback-cross-portable-full.log`、`feedback-cross-portable-edge-final.log` |
| 三浏览器设置与协作专项 | Firefox/WebKit 40 项全部通过，`feedback-cross-hosted.log`；新增 Chromium 界面与本地指令 2 项通过，`feedback-ui-final.log` |
| 极限画布 | 2000 节点、1600 连线、2000 万字正文通过，打开 5265ms、全选 182ms、编辑器 249ms，`feedback-performance.log` 及同名输出目录 |

上述日志和截图均位于 `artifacts/validation/`。跨浏览器执行使用正式配置的两条等效命令，分别指定 `playwright.cross-browser.config.ts` 与 `playwright.portable.cross-browser.config.ts` 并限制 worker 数量；file:// 检查直接打开最终 HTML。模型响应由测试替身提供，原生对象、连接、读取、写入、修订、撤销、恢复和用量路径使用实际应用。

新增用例覆盖右上唯一设置入口、记忆页、技能主标题、560/640px 面板、中文参考文件保存、40% 状态字、无模型本地执行与撤销，以及本地模式拒绝直接生成正文。单元检查额外验证第二个主输入被原子拒绝，不增加历史或图修订，虚线引用和多个输出仍可连接。默认引导节点的隐私标志保持有效；本地删除测试只删除实际准入的普通节点。

## 首轮问题及复核

旧测试仍使用底部设置/独立记忆入口、固定发送按钮名称与多主输入夹具，已按新交互更新，保留原生行为断言。旧视觉基线包含已删除的图标与“模型未配置”，三浏览器基线经实际截图核对后更新；Firefox/WebKit 两项重建记录在 `feedback-cross-visual-final.log`，随后关闭更新模式的两项普通截图比较也通过，见 `feedback-cross-visual-verified.log`。

端点查询测试在模型设置关闭后仍让助手窗口挡住连线。最初移动窗口的测试方式在 WebKit 不稳定，最终改为通过真实按钮收起助手、点击原线、重新打开原助手再询问。没有强制点击或绕过选择操作；Chromium file:// 与 Firefox/WebKit hosted/file:// 均补跑通过，见 `feedback-chromium-edge-final.log`、`feedback-webkit-recheck.log`、`feedback-cross-portable-edge-final.log`。

WebKit 首轮另有两个既有连线用例失败：一次预览/提交几何未及时一致，一次首页浮层挡住命令按钮。未修改相关产品代码或放宽断言，单 worker 原样复核两项均通过，记录于 `feedback-webkit-recheck.log`。这些结果是首轮加定向复核的覆盖，不写成“698/276 项一次全绿”。

Firefox 采用标准系统进程运行，沿用既有环境诊断，未修改浏览器安全配置。Chromium 托管测试全部用例结束后，受限 runner 等待其开发服务器退出；核对服务器进程及命令后清理本轮测试服务器，runner 正常退出。显示的总时长含这段等待。

开发服务器共享日志还记录到 React 的跨组件渲染更新警告及一次 `Should not already be working`。功能检查与独立复测均通过，但尚未把这条开发态日志定位为具体产品回归，也不据此宣称开发控制台完全无异常；原日志完整保留在 `feedback-hosted-final.log`。单 HTML 使用生产构建，继续通过其实际 file:// 检查。

## 交付文件

`artifacts/Echo-8.html` 由正式 `pnpm run build:portable` 生成，最后的产品源文件改动已包括在内，之后只修改测试与文档。构建日志 `feedback-build.log`。大小 3,160,389 字节。

SHA-256：`82ff4f7308fee994136a8bf1389a7f5c19eda861c10366162bf26f47675567e5`，与 `artifacts/SHA256SUMS.txt` 一致。未手改 HTML，未接触用户的实际画布或本地记忆文件。
