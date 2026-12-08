# 多上游汇合验证记录

日期：2026-11-27。决策：[ADR-0211](ADR-0211-MULTI-UPSTREAM-COLLABORATION-FAN-IN.md)。模块：AI 助手协作编排与原生连线绑定。

自动编排工具与内置经理现在明确列出所有必须等待的上游，原生创建和重连解除单上游限制，设置说明全部上游发布后才执行。继续复用原有多上游调度、真实成果 ID/修订传递和内核事务。没有新增公开数据形状、协议版本或文件迁移；旧书籍、旧计划和用户技能覆盖继续保留。

## 检查结果

| 检查 | 结果 |
| --- | --- |
| `pnpm run typecheck` | 通过 |
| `pnpm run lint` | 通过 |
| 协作、执行恢复、技能 v2、连线迁移定向单测 | 80 项通过 |
| `pnpm run test` | 1025 项通过，0 失败 |
| `pnpm run test:e2e --workers=4` | Chromium 托管 352 项通过 |
| `pnpm run build:portable` | 通过，重新生成 `artifacts/Echo-8.html` 与校验清单 |
| `pnpm run test:portable --workers=4` | Chromium 真实 file:// 141 项通过 |
| WebKit 定向汇合场景 | 托管、真实 file:// 各 1 项通过 |
| Firefox 定向汇合场景 | 托管、file:// 均在创建页面阶段发生运行时错误，未进入应用 |

新增经理工具测试提交 `1→2→3`、`1→5→6` 和 `3、6→4` 的完整计划，核对两条真实实线、较慢分支生成中和待发布时的等待，以及最终请求同时包含两边真实正文且只执行一次。原生测试覆盖第二上游、重连、撤销重做、循环原子拒绝、保存重载、从汇合节点启动及仅重试失败分支。浏览器通过真实端口拖线和受控模型响应验证相同行为。

Firefox 单独空白页探针在 `firefox.launch()` 后调用 `browser.newPage()`，未加载任何应用代码，也复现 `Cannot read properties of undefined (reading '_page')`。这属于当前浏览器测试环境故障，不能计为产品场景已通过。没有为通过检查而修改浏览器配置或跳过断言。

## 成品与证据

单 HTML 大小为 3,165,948 字节，SHA-256：`2307976f9e6a102556a04772198ff87f26104b0951d6ee9df39a73be39818111`。构建仅有单文件产物体积提示。

完整输出保留在 `local-data/multi-upstream-unit.log`、`local-data/multi-upstream-full-hosted.log`、`local-data/multi-upstream-full-portable.log`、`local-data/multi-upstream-build.log`、`local-data/multi-upstream-cross-hosted.log`、`local-data/multi-upstream-cross-portable.log` 和 `local-data/multi-upstream-firefox-runtime.log`。跨浏览器失败追踪保留在 `artifacts/multi-upstream-cross-hosted/` 与 `artifacts/multi-upstream-cross-portable/`。
