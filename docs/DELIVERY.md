# 日常提交与发布

只维护Chromium和当前版本。依据[ADR-0290](ADR-0290-VERIFIED-DELIVERY-REUSE.md)，完整清单仍唯一位于[verification.json](project/verification.json)。

## 开发和提交

先运行`pnpm run architecture:impact`、`pnpm run test:architecture`及相关定向测试。修复定向失败、冻结源码后再发PR，不每改一行就跑完整浏览器套件。Git只提交本轮相关新增、修改、删除与重命名，生成artifacts不回写源码提交。

PR执行完整11阶段；branch push不重复，PR更新取消旧运行。本机完整检查按需用`pnpm run verify:current`，有效结果可复用；`pnpm run verify:current --force`重跑。main保留必需检查，仅在同仓库成功PR的精确Git树、固定环境、24小时内完整证据和原成品均匹配时复用，并重新审计依赖；任一不符执行完整11阶段。

## 等待

`pnpm run ci:status`只读当前提交一次状态；指定run ID可查看既有运行。等待时用`pnpm run ci:status <run-id> --watch`并保留该后台进程，自动退避到每5分钟查询一次，只输出状态变化，最终失败只列步骤。日志定位失败时获取一次；不自动重跑CI，不把取消或运行中记为通过。中断后按同一ID恢复。

## 发布

切到干净的最新main，`pnpm run release:current`读取真实main CI和分支保护、准备原始验收包，核对来源/有效期/摘要并重新审计依赖；计划在test-results/release-plan.json，不重新构建。

- `pnpm run release:current --tag <新标签> --publish`公开已验收HTML、规则、SHA与验收附件，再校验公开下载。
- `pnpm run deploy:cloudflare`使用同一已验收生产dist部署既有echo8主站，保留--skip-build，随后执行全新Chromium线上冒烟。
- `pnpm run release:current --tag <新标签> --publish --deploy`在同一包执行部署和Release发布。

写操作仍须任务授权及现有平台凭据，本流程不增加权限；不操作个人书籍库，不新建或删除数据库。证据或artifact过期时，在GitHub verify的workflow_dispatch为main完整验证一次，再复用新结果。artifact保留14天，复用窗口24小时，正式Release保留发布记录。
