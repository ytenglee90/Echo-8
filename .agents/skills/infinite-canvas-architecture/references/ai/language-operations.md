# 从自然语言到实际操作

查 `src/plugins/workspace-actions/actions.ts`、`src/services/workspace-action-index.ts` 和 `src/protocols/workspace-actions.ts`。普通聊天、纯讨论、设备内控制、正文生成和需要语义兜底的组合任务先分流。简单开关本地完成，模型只提出受约束的计划。先拆解整句、绑定引用与结果依赖，再校验所有者、目标、合法参数与修订，不根据标题或“最近”猜测不唯一对象。

system.action.execute 返回 queued 仅表示入队。需要真实结果时沿所有者调用和 system.action.invoke@1 等既有路径核验，不能创建第二个执行器。区分目标选择、用户确认、异步任务和已提交。编辑器第四窗格与文件选择都由原所有者生成操作引用，不用假 taskId 轮询。

继续或取消精确绑定调用者、文档身份、计划和操作。串行确认，不重放已完成前缀。消费异步结果时复核来源，切书或换调用者不续接。覆盖歧义、拒绝、执行后回读、无模型本地路径及后续步骤失败。
