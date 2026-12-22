# 日常提交与发布

只维护Chromium和当前版本。依据[ADR-0290](ADR-0290-VERIFIED-DELIVERY-REUSE.md)，完整清单仍唯一位于[verification.json](project/verification.json)。

## 开发和提交

先运行`pnpm run architecture:impact`、`pnpm run test:architecture`及相关定向测试。修复定向失败、冻结源码后再发PR，不每改一行就跑完整浏览器套件。Git只提交本轮相关新增、修改、删除与重命名，生成artifacts不回写源码提交。

PR按[ADR-0291](ADR-0291-PARALLEL-VERIFICATION.md)并行完成全部11项职责：质量检查、单元2片、一次生产/便携构建、托管4片、便携3个功能分片及1个独占延迟测量分片、独占性能作业，最后汇总完整清单和十项目标。功能分片保留2workers，两个输入延迟场景及性能各单worker，原预算与零重试保持。branch push不重复，PR更新取消旧运行。本机完整检查按需用`pnpm run verify:current`，有效结果可复用；`--force`重跑。main保留必需检查，仅在同仓库成功PR的精确Git树、固定环境、24小时内完整证据和原成品均匹配时复用，并重新审计依赖；任一不符执行完整验收。

增量仅接受docs内Markdown变化且所有执行输入精确相同；治理、类型、lint、审计、所有单元仍新跑，完整构建/浏览器证据从成功main引用的原始全量包复用。原验收时间不延长，增量结果不能链式复用。运行时、测试、依赖、指令、工具、CI或未知变化全量执行。缓存只复用下载，不能替代测试；报告保留分片清单、实际ID和原始成品摘要。

## 等待

GitHub的verify完成事件自动更新同PR的一条完成通知，附结论、提交、attempt和结果链接；正常等待不需轮询。账户邮件是否送达由个人通知设置决定，工作流不更改账户设置。

需要诊断时`pnpm run ci:status`只读一次摘要。无平台通知条件时才用`pnpm run ci:status <run-id> --watch`保留一个无人值守后台进程，自动退避到每5分钟查询一次，只输出变化和最终失败步骤。日志只定位失败时获取一次；不自动重跑CI，不把取消或运行中记为通过。

## 发布

切到干净的最新main，`pnpm run release:current`读取真实main CI和分支保护、准备原始验收包，核对来源/有效期/摘要并重新审计依赖；计划在test-results/release-plan.json，不重新构建。

- `pnpm run release:current --tag <新标签> --publish`公开已验收HTML、规则、SHA与验收附件，再校验公开下载。
- `pnpm run deploy:cloudflare`使用同一已验收生产dist部署既有echo8主站，保留--skip-build，随后执行全新Chromium线上冒烟。
- `pnpm run release:current --tag <新标签> --publish --deploy`在同一包执行部署和Release发布。

写操作仍须任务授权及现有平台凭据，本流程不增加权限；不操作个人书籍库，不新建或删除数据库。证据或artifact过期时，在GitHub verify的workflow_dispatch为main完整验证一次，再复用新结果。artifact保留14天，复用窗口24小时，正式Release保留发布记录。
