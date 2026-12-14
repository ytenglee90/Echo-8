# 工作流拓扑和控制

从 `src/protocols/assistant-connection-contract.ts` 追到 `src/plugins/ai-assistant/engine/connection-contract.ts`。原生连线是权威关系，外观、名称、坐标和任务镜像不能代替端口身份。

| 语义 | 调度要求 |
| --- | --- |
| insert | 虚线绑定输入材料或成果落点。校验 read/write、群组成员和修订，不增加助手等待依赖 |
| flow | 实线传递已发布的真实成果。多上游齐备后才放行，检查版本、范围、扇入及并行上限 |
| loop | 点划线回到已有上游。由当前验收技能作决定，验证范围闭包、签名回路、互等、轮数及无进展暂停 |

区分 start@2/startFrom@2 的前置依赖与 submitTask@1 由当前卡向后执行的运行范围；后者不改配置图，仍需满足下游汇合与循环验收。固定自动流程的交接不由自主工具授权决定。检查 `src/plugins/ai-assistant/role-access.ts` 的授权与 `src/plugins/ai-assistant/collaboration-runtime.ts` 的发布条件。无 automation 的旧运行仍沿人工交接路径。复用仍有效的成果，避免重复请求。每卡每运行核对原生结果群组，绑定落点优先。

卡片暂停、可安全继续、停止可以控制整个流程。等待卡查状态，失败重试保持单卡范围。核对手动改稿、接管、来源失效和轮数耗尽的专用恢复条件。测试局部启动、嵌套返工、交叉回线、多成果及切书取消，证明既有成果保留、未满足条件的下游不运行。
