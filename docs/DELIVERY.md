# 日常提交与发布

只维护Chromium和当前版本。依据[ADR-0290](ADR-0290-VERIFIED-DELIVERY-REUSE.md)，完整清单仍唯一位于[verification.json](project/verification.json)。

## 开发和提交

当前按[ADR-0292](ADR-0292-SCOPED-DELIVERY.md)使用v2验收包和执行输入证明。单元按文件依赖复用；不明IO继续跑。浏览器结果只有输入相同才复用，便携还要求HTML原字节相同；共享应用变化仍验完整受影响场景。接受时间始终来自原结果，不靠连续提交续期；旧包直接重验。

日常从修改完成到发布可用单个进程：`pnpm run deliver:current --message "本次改动" --files 路径1 路径2 --deploy`。它只提交指定任务文件、创建PR、后台等待必需检查、按严格保护合并、核对main并用同一验收包部署与冒烟。省略--deploy只交付源码；GitHub Release另显式给--publish及--tag。已创建PR可用`pnpm run deliver:current --pr 编号 --deploy`，要求当前干净HEAD就是该PR头。

操作文件位于test-results/delivery-operations；`pnpm run deliver:current --resume 操作文件`续接原请求，不重复扩大权限。失败不自动重跑CI；成功部署有检查点，续接补冒烟。遇到新main、源变动、失败或过期证据，停止相关写入并处理真实原因。常规等待只保留该进程，不由模型反复打开整个CI或日志。

先运行`pnpm run architecture:impact`、`pnpm run test:architecture`及相关定向测试。修复定向失败、冻结源码后再发PR，不每改一行就跑完整浏览器套件。Git只提交本轮相关新增、修改、删除与重命名，生成artifacts不回写源码提交。

PR按[ADR-0291](ADR-0291-PARALLEL-VERIFICATION.md)并行完成全部11项职责：质量检查、单元2片、一次生产/便携构建、托管4片、便携3个功能分片及1个独占延迟测量分片、独占性能作业，最后汇总完整清单和十项目标。功能分片保留2workers，两个输入延迟场景及性能各单worker，原预算与零重试保持。branch push不重复，PR更新取消旧运行。本机完整检查按需用`pnpm run verify:current`，有效结果可复用；`--force`重跑。main保留必需检查，仅在同仓库成功PR的精确Git树、固定环境、24小时内完整证据和原成品均匹配时复用，并重新审计依赖；任一不符执行完整验收。

按0292以执行输入证明复用：治理、类型、lint和审计新跑；单元按文件依赖闭包，构建按完整构建输入，浏览器按完整应用/测试输入判断。便携还要核对实际HTML摘要。无法证明的部分执行；原结果时效和来源不变。缓存不能代替缺失的验收，汇总须保留全部文件、实际用例ID和原成品摘要。

## 等待

GitHub的verify完成事件自动更新同PR的一条完成通知，附结论、提交、attempt和结果链接；正常等待不需轮询。账户邮件是否送达由个人通知设置决定，工作流不更改账户设置。

需要诊断时`pnpm run ci:status`只读一次摘要。无平台通知条件时才用`pnpm run ci:status <run-id> --watch`保留一个无人值守后台进程，自动退避到每5分钟查询一次，只输出变化和最终失败步骤。日志只定位失败时获取一次；不自动重跑CI，不把取消或运行中记为通过。

## 发布

切到干净的最新main，`pnpm run release:current`读取真实main CI和分支保护、准备原始验收包，核对来源/有效期/摘要并重新审计依赖；计划在test-results/release-plan.json，不重新构建。

- `pnpm run release:current --tag <新标签> --publish`公开已验收HTML、规则、SHA与验收附件，再校验公开下载。
- `pnpm run deploy:cloudflare`使用同一已验收生产dist部署既有echo8主站，保留--skip-build，随后执行全新Chromium线上冒烟。
- `pnpm run release:current --tag <新标签> --publish --deploy`在同一包执行部署和Release发布。

写操作仍须任务授权及现有平台凭据，本流程不增加权限；不操作个人书籍库，不新建或删除数据库。证据或artifact过期时，在GitHub verify的workflow_dispatch为main完整验证一次，再复用新结果。artifact保留14天，复用窗口24小时，正式Release保留发布记录。
