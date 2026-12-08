# 多成果循环回连验证（2026-11-28）

截图中的差异来自旧代码同时限制循环助手只能有一份成果、不能逐份执行；输出群组展开为多个成员后也会被拒绝。目标助手没有额外的特殊限制。

本次由 AI 插件维护成果生成、逐份发布与循环推进；原生连线、群组、文字所有者和核心事务继续使用既有能力。支持多成果、群组目标和逐份循环，所有成果发布且全部验收通过后才释放循环外下游，先前拒绝不会被最后一份的通过覆盖。缺项或无效 JSON 不覆盖任何目标。

逐份回执增加独立 v1 的验收结论，AI 数据版本 18，17→18 原样迁移，旧图、候选、未知字段及旧执行记录不丢失；降级加载受版本门禁保护。循环定义、公开指令形状和外层书籍容器未改变。决策见 [ADR-0223](ADR-0223-MULTI-OUTPUT-LOOP-ACCEPTANCE.md)。

验证证据目录：`local-data/multi-output-loops-2026-11-28/`。

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 类型检查 | 通过 | `typecheck-final.log` |
| lint | 通过 | `lint.log` |
| 全量单元 | 1,103/1,103 通过 | `unit.log` |
| 新增验收与群组输出定向单元 | 24/24 通过 | `new-targeted.log` |
| Chromium 新增真实回连场景 | 通过 | `browser-targeted.log` |
| WebKit 托管新增场景 | 通过 | `webkit-hosted.log` |
| WebKit file:// 新增场景 | 通过 | `webkit-portable.log` |
| 托管全量 | 360/360 通过 | `hosted-final.log` |
| 单 HTML 全量 | 149/149 通过 | `portable-final.log` |
| 单 HTML 正式构建 | 通过 | `build-portable.log` |
| Firefox | 测试运行时阻塞，未进入应用 | `firefox.log` |

定向单元覆盖原生群组输出回连、单步撤销／重做、保存重开、两轮验收后交付两份最终成果、逐份手动发布、中途失败保留已完成项、恢复后不重复生成、先拒绝后通过的汇总、损坏／未来版本回执、反馈预算、数据迁移及旧版本拒绝加载。既有全量单元同时覆盖技能权限、来源修订、暂存恢复、循环轮数、嵌套与共同屏障、插件停用及重新启用。

初次同时运行托管／文件全量时，两者共用默认 `test-results`，部分测试结束清理追踪文件发生 `ENOENT`；已停止这两次运行，分别使用独立输出目录及 6／4 个 worker 重跑。原日志保留在 `hosted.log`、`portable.log`，不作为成功证据。Firefox 在 `browserContext.newPage` 阶段报 `Cannot read properties of undefined (reading '_page')`，应用未加载，不能据此宣称 Firefox 兼容通过。

本次未部署。用户当前打开的画布未被自动刷新；应先保存，再重新打开构建成品。

成品：`artifacts/Echo-8.html`，3,228,215 字节，SHA-256：`f251a62f5d5cf8a781c7e806bfbd9b906090e04405d8e5dd6c0388e7ffaa5d17`，与 `artifacts/SHA256SUMS.txt` 一致。成品包括先前的助手胶囊／小地图与循环高度把手焦点修复。
