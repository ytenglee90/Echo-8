# 章节补写与播放图标验证

日期：2026-12-11。对应 ADR-0266、0267。

## 改动

AI助手内置“长篇章节篇幅”修订2声明既有v5 edit-text脚本，欠字时按最近完整候选的唯一原句局部补写差额加余量，投影实测修订全文。最低1100汉字仍由原成果契约严格验证；没有填充字串、放宽阈值、增加重试次数或新增执行器工具。协作经理修订4计算总字数与章节数，一万字示例为10×1100；若采用8章，正文和检查要求至少1250。

助手卡左侧状态符号隐藏，文字保留；运行/收尾显示两竖，等待/待执行/暂停显示三角，完成为对勾。IconButton支持显式busyIcon，其他忙碌按钮不变。原单卡操作范围和公开指令保持不变。

无公开协议、权限或书籍格式修改。已保存章节、旧流程的冻结配置和个人技能覆盖不自动改写。新默认规则随HTML提供，技能包可分别审阅或导入。

## 真实 Gemini

模型为本机Google原生gemini-3.5-flash-lite，未替换任何模型响应。样本为早前真实章节截取至1084汉字后的独立待修稿，并非用户原书或完整小说重跑。

- 第一轮3次HTTP200：模型工具JSON漏结束括号，格式纠正后退回普通正文。流程完成，但没有真实脚本投影，验收明确失败；原报告保留在artifacts/debug/chapter-repair-live-01/。
- 技能增加“格式错误只纠正信封、继续局部修订”指引后，第二轮2次HTTP200：模型实际调用本技能edit-text，宿主回执为queried；保存正文与程序按模型字面修订生成的结果逐字相同，实测1362汉字，下游自动发布。未人工重试、未增加默认预算。报告、正文和现场书位于artifacts/debug/chapter-repair-live-02/。

## 检查结果

- typecheck、lint通过；完整单元1543通过，0失败，操作注册检查通过。第一次单元检查发现仍断言经理修订3，已更新为4并重跑完整套件通过。
- 定向章节测试4通过，包括1084+16恰好达标、模型把minimum降为1仍无法发布欠字稿、不存在原句整批拒绝、多个章节按顺序交接和保存恢复。
- Chromium单HTML自动流程8通过；Firefox/WebKit同组16通过。真实等待截图已查看：当前卡两竖、下游三角，两个状态行都无左侧符号。
- 完整单HTML回归220通过、1失败、1跳过。唯一失败仍查找另一项工作已退役的editor.clearFormat快捷键；测试更新为当前editor.markdown.bold@1，并保留旧行不存在断言，快捷键中心3项独立复查全部通过。跳过项需要ECHO8_ACCEPTANCE_BOOK指定专用交付书，不是本次两卡样本。
- 托管test:e2e在webServer等待120秒后超时，没有进入产品用例。未结束或替换其他服务；单文件入口的测试结果单列，不冒充托管通过。
- 初次类型检查碰到并行编辑器工作尚未补齐的markdownPreview属性；未修改该实现，后续完整类型检查通过。
- 导出的两份ZIP均经正式导入器回读，脚本可解析；HTML、ZIP、真实报告和解压后的现场书均不含本机密钥。

## 交付

- artifacts/Echo-8.html：3686687字节，SHA256 `3580301b6cf5f7b2ed1a52b77005c75a92fbfdd26e14bc6b13bda3a61a89e25b`，由源码重建。
- artifacts/collaboration-manager-revision-4.zip
- artifacts/novel-chapter-length-revision-2.zip
- artifacts/debug/card-player-running.png
- artifacts/debug/chapter-repair-artifacts.json：导入、散列与密钥排除证据。

检查日志以test-results/chapter-repair-*及player-icons-targeted命名，使用独立输出目录；保留首次失败日志，不以修订后的结果覆盖历史证据。
