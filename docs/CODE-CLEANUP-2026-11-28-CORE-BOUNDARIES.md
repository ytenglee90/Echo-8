# 核心、插件与共享服务深入清理（2026-11-28）

本轮接续同日的界面与依赖清理，重点审查核心消息路由、插件注册和生命周期、操作日志、任务调度与共享取消服务。已有未提交功能改动保留。

## 修复与职责归属

1. **核心不再按业务名称选择日志策略。** 移除消息路由的 AI、画布、选择和调色命令名单，以及日志服务按插件 ID、阶段前缀判定归属的分支。十个内置命令自行声明原有运行或完成观察策略，AI 助手和画布控制自行声明已有阶段。
2. **协议维护日志数据形状，核心维护通用生命周期。** 已有封闭枚举、字段白名单及数值限额集中到 `protocols/operation-log-validation.ts`；阶段所有权以可释放租约登记，重复声明整批拒绝，暂停、停用及启动失败均释放。懒加载实现不能改变预声明的阶段所有权。原日志内容过滤和容量上限保留。
3. **指令队列只有一份入队实现。** `dispatch` 与 `defer` 共用串行排队、待处理计数和因果记录清理；同步 `invoke`、嵌套 dispatch 拒绝、队列上限、权限和延后失败诊断继续保留。
4. **任务调度不再复制取消竞争机制。** 调度器复用共享 `waitForPromise`，成功、失败、重试和超时后释放取消监听。共享服务只取消当前等待，不取消其他消费者共用的工作；已经取消时也处理底层 Promise 的拒绝，避免未处理异步异常。
5. **命名空间注册先完整预检。** 修复多命名空间注册后半段冲突时，前面归属残留的问题。文档域和工作区域均覆盖“冲突后由其他插件正常登记”的回归。

## 兼容边界

新增 `CommandRegistration.operationLog` 与 `PluginManifest.operationLog` 两项可选运行时元数据，均有独立 `version: 1`。这是 SDK 注册契约的显式扩展，依据见 [ADR-0221](ADR-0221-DECLARATIVE-OPERATION-LOG-OWNERSHIP.md)。没有阶段声明的插件仍可启动和执行指令，但不能提交未声明阶段。

原日志查询和信号 v1/v2、消息载荷、书籍格式、插件文档数据版本、历史、恢复及同步格式均不变，无持久数据迁移。新元数据不进入保存文件或恢复日志。

## 验证与证据

| 检查 | 结果 | 日志 |
| --- | --- | --- |
| `pnpm run typecheck` | 通过 | `typecheck-final.log` |
| `pnpm run lint` | 通过 | `lint-final.log` |
| `pnpm run test` | 1,095/1,095 通过，较上一轮新增 10 项回归 | `unit-last.log` |
| 生命周期、日志、队列与取消定向检查 | 21/21 通过 | `targeted-final.log` |
| 托管 Chromium | 358/358 通过 | `hosted-existing-server.log` |
| `pnpm run build:portable` | 通过 | `build-portable-final.log` |
| 最终成品真实 `file://` Chromium | 147/147 通过 | `portable-final.log` |
| WebKit 托管 | 完整执行：356 通过、2 失败；失败项原标准隔离复查均通过 | `webkit-hosted-final.log` |
| 最终成品真实 `file://` WebKit | 147/147 通过 | `webkit-portable-parallel.log` |
| WebKit 托管失败项原标准隔离复查 | 2/2 通过 | `webkit-failure-recheck.log` |
| Firefox | 加载应用前的运行时故障阻塞 | `cross-page-probe.log` |

定向检查包括任意命令名观察、阶段冒领和冲突、声明副本、重复注销、暂停重启、启动失败清理、懒加载漂移、错误版本、隐私过滤、任务监听释放、已取消等待与共享工作独立性，以及两类命名空间冲突原子性。

修改前副本、独立 diff、最初失败日志与最终检查日志保存在忽略目录 `local-data/deep-cleanup-2026-11-28/`。首次独立端口托管启动被现有 vinext 进程锁阻止，后续使用现有开发服务，无服务终止或部署。

Firefox 的缓存运行时能够启动，但 `browserContext.newPage` 在加载应用之前即报 `Cannot read properties of undefined (reading '_page')`。最小复现只创建空白 `data:` 页面，不加载 Echo-8；证据见 `cross-page-probe.log`。批量 Firefox 检查因此中止，不能计作产品测试通过。WebKit 的同一空白页探针通过，单独继续托管和文件回归。

WebKit 初轮共同循环交互用例超过原有 60 秒时限；原标准单独复测为 14.5 秒通过，全量重跑中该项为 20.2 秒通过。最终托管整套另有两项失败：复杂连线用例超过 30 秒，剪贴板用例的撤销后输入值断言不符。两项在原标准、单 worker 下分别以 5.8 秒和 4.3 秒通过；不能用复查覆盖整套失败。初轮与中断的低并发日志均保留。

最终 WebKit 兼容检查使用 8 个 worker，文件套件另开启 `--fully-parallel`，每例仍使用独立页面和浏览器上下文；测试时限、断言和用例均未修改。Firefox 环境故障及 WebKit 整套失败意味着完整兼容门仍非全绿，本轮不作发布验收通过声明。

最终 `artifacts/Echo-8.html` 为 3,224,174 字节，SHA-256 为 `ce3f5306ccc669b2123e59f869edf4a6d0ae111fd60683485d9ec7d14de6682f`，与 `SHA256SUMS.txt` 一致。成品由源码构建；本轮未部署。
