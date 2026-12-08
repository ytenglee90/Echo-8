# 助手卡引擎六类问题修复验收

日期：2026-12-01。范围：[边界审计](assistant-card-engine-audit-2026-12-01.md) 的 F01–F06。设计与版本说明：[ADR-0226](../ADR-0226-ASSISTANT-ENGINE-HARDENING.md)；使用说明：[助手卡引擎指南](../ASSISTANT-ENGINE-GUIDE.zh-CN.md)。

## 实现与回归对应

| 问题 | 修复 | 关键证据 |
| --- | --- | --- |
| F01 人工发布绕过契约 | 读取当前成果并复用冻结契约检查，读取后复核修订；合法人工修改仍能发布 | 相邻编辑与发布覆盖正文、文本框、群组多成果、逐份群组；不合规内容不放行下游，有效修改不再调用模型 |
| F03 同为 JSON 的结构冲突 | 有界结构交集预检，指出技能与字段；冻结计划也校验，旧冲突计划归档 | 类型、必需与额外字段、枚举、数值范围、可省略字段、空数组；冲突在生成调用数为 0 时拒绝 |
| F04 数组边界不一致 | 声明与执行统一最多 2000 项 | 2000 项执行成功，最低要求 2001 项声明拒绝；迁移保留旧不支持计划 |
| F02 外部技能缺少适配 | 短入口、完整必读规则和精确原件附件；保留嵌套元数据；兼容报告显示依赖 | 长技能 ZIP 与个人库往返；真实导入界面、窄屏长缺项列表和完整请求规则；缺项执行前拒绝 |
| F05 慢准备阻塞队列 | 启动准备交给可取消任务，正式提交重新验证冻结输入；核心路由复核注册身份 | 慢日志期间创建节点、取消无生成；来源或技能变化拒绝；提交排队期间替换注册拒绝；提交期间排队的取消终止对应运行 |
| F06 unknown 无依据对账 | 执行器结算 v2 绑定完整操作身份与结果摘要 | 错误租约拒绝；旧 v1 布尔声明不能升级 unknown；v2 迟到结算可完成、重复幂等、冲突拒绝，不保存原始工具结果 |

新增 18 项定向单元测试，集中在 tests/assistant-engine-hardening.test.ts；新增 4 项共享浏览器场景，由 hosted 与 file:// 两个入口及 WebKit 复用。工作流响应使用隔离模型夹具，验证真实调度、工具状态、事务与调用次数；没有调用收费模型，也没有以这些测试判断文章质量。

## 外部技能实件检查

公开来源、长度、SHA-256 和逐项报告保存在 artifacts/assistant-engine-hardening-external-skills.json。

| 输入 | 检查结果 |
| --- | --- |
| Humanizer，33589 字符 | 原件逐字符相同，完整规则保留，状态 adapted；没有截断为 16000 字符。实际装配仍受所选模型预算限制 |
| Oh Story long-write，5177 字符 | 原件与规则保留、嵌套 metadata 保留；缺少参考文件和本地脚本能力，明确列为 missing |
| Oh Story deslop，4516 字符 | 原件与规则保留；缺少 4 份参考文件和本地脚本能力，明确列为 missing |

这里只读取、解析和适配公开文件，没有安装或执行外部脚本、hooks、子代理或宿主工作流。兼容报告识别可解析的依赖，不承诺模拟任意外部宿主；工具权限继续由应用授权决定。

## 所有权与兼容

业务要求、工作步骤与验收标准继续来自所选技能。流程依赖、汇合与返工关系继续来自真实画布连接。没有新增小说专用执行判断或隐藏审校。旧规则转换器只将用户已有要求保留成可编辑技能资料，不参与自动业务裁决。

AI 助手拥有适配、编译、成果校验和执行器回执；核心只增加通用、带版本的准备钩子。AI 数据 21，个人技能 payload 7；旧候选、原规则、未知字段保留，旧运行暂停；不支持的旧计划归档并要求重新启动。外层书籍容器及连接格式未更改。

## 验证与交付

| 检查 | 结果 | 证据（artifacts/） |
| --- | --- | --- |
| Typecheck / Lint | 通过 | assistant-engine-hardening-typecheck.log；assistant-engine-hardening-lint.log |
| 单元测试全量 | 1138/1138 通过，无跳过 | assistant-engine-hardening-unit.log |
| 六类问题定向单元测试 | 18/18 通过 | assistant-engine-hardening-targeted-final.log |
| Chromium 最终托管全量 | 368/368 通过 | assistant-engine-hardening-hosted-final.log |
| Chromium 最终 file:// 全量 | 157/157 通过 | assistant-engine-hardening-portable-delivery.log |
| WebKit 引擎 hosted / file:// 定向 | 7/7、7/7 通过 | assistant-engine-hardening-webkit-final.log；assistant-engine-hardening-webkit-file-final.log |
| 大画布压力测试 | 1/1 通过；2000 节点、1600 连线、2000 万字符 | assistant-engine-hardening-performance.log；assistant-engine-hardening-performance-results/ |
| 最终单 HTML 构建 | 成功，3258260 字节 | assistant-engine-hardening-build.log；SHA256SUMS.txt |

压力场景本机打开约 5.74 秒，小地图 199 毫秒，全选 180 毫秒，打开巨型编辑区 284 毫秒，输入并验证 559 毫秒，均通过既定预算。测量在其他浏览器回归结束后单独进行；原始数据位于压力测试结果目录的 performance-metrics.json。

完整跨浏览器门禁未记为通过。已运行 test:cross-browser，Firefox 在 newPage 初始化时反复报 Cannot read properties of undefined (reading '_page')，随后中止重复环境失败；独立 Firefox about:blank 检查在应用加载前也报同错。安装 Firefox/WebKit 的两次尝试无输出停滞后中止；现有 WebKit 运行时可完成上述定向检查。证据：assistant-engine-hardening-cross-browser-attempt.log、assistant-engine-hardening-firefox-blank.log 及 browser-install 两份日志。此限制与产品断言失败明确区分，没有将 Firefox 静默跳过并计为通过。

最终单 HTML：artifacts/Echo-8.html。SHA-256：df7b4986b20a15883066b0c38de6bffbdf1ad3e192422c2567bbab33697c1aa0，与构建生成的 SHA256SUMS.txt 核对一致。该文件只通过正式构建生成，没有手工修改。

[机器可读验证摘要](../../artifacts/assistant-engine-hardening-verification.json) 已逐项核对日志通过数量、文件大小及交付哈希。测试使用的本地服务已停止。
