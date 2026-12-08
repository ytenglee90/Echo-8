# 验证记录：助手输入输出方向固定

日期：2026-11-25。对应 ADR-0206。

## 修复与范围

原拖线把开始拖动的对象当成逻辑源，助手的左右端口又随相对位置自动选边，导致从成果节点反向拖到助手右侧时被登记为输入。现在原生创建/重连指令按助手左输入、右输出归一；声明式计划继续按明确的源→目标创建。预览、正式连线、箭头和设置查询使用一致的逻辑关系。

助手移到节点另一侧后不交换端口与输入输出。添加中转点仍保留有向流程的真实目标箭头；无关分支和普通画布连线保留原物理端口规则。未新增 AI 自绘连线或私有写入。

新增黑盒界面场景把输入节点放在助手右侧、输出放在左侧，实际从助手输入端口向输入节点拖线，再从输出节点向助手输出端口反向拖线。逐次检查输入、输出列表互不混淆、两条箭头始终指向真实目标；将助手左右移动跨过节点后重复检查。运行后，本地模拟模型请求含输入正文，不含旧输出正文，成果写回原输出节点。

单元覆盖文字/群组反向拖线、固定端口与箭头、插入虚线、中转路径与无关分支、两次跨位置移动后持久连线记录不变、设置分类不变、无效双输出原子拒绝、撤销/重做及书籍往返。普通连线自动换边的原测试继续通过。

原持久关系按已保存的逻辑源→目标保留，不根据当前坐标批量猜测、翻转旧任务或重新生成成果。没有增加持久字段、命令、权限或格式；内部 assistantFlow 是可重建几何标记。连接数据 15、AI 数据 6、记忆和技能资产格式不变。

## 检查结果

| 检查 | 结果 | 日志 |
| --- | --- | --- |
| TypeScript | 通过 | `local-data/assistant-fixed-flow-typecheck.log` |
| ESLint | 通过 | `local-data/assistant-fixed-flow-lint.log` |
| 全量单元 | 994/994 | `local-data/assistant-fixed-flow-unit.log` |
| 最终定向单元，包括强化的无效连接无历史断言 | 29/29 | `local-data/assistant-fixed-flow-final-focused.log` |
| 全量托管 Playwright | 346/346 | `local-data/assistant-fixed-flow-hosted.log` |
| 原生拖线/群组/文本框定向界面 | 3/3 | `local-data/assistant-fixed-flow-focused-e2e.log` |
| 单 HTML 构建 | 通过 | `local-data/assistant-fixed-flow-build.log` |
| 最终单 HTML 全量 file:// | 135/135 | `local-data/assistant-fixed-flow-portable.log` |
| Firefox/WebKit 托管定向 | 6/6 | `local-data/assistant-fixed-flow-cross-hosted.log` |
| Firefox/WebKit 最终 HTML 定向 | 6/6 | `local-data/assistant-fixed-flow-cross-file.log` |
| 2000 节点、1600 连线、2000 万字符正文浏览器压力 | 1/1 | `local-data/assistant-fixed-flow-performance.log` |

所有生成接口使用本地模拟，未调用用户真实模型，未消耗用户模型 Token。Firefox 使用自动审查允许的普通本机权限，未关闭安全设置。

## 交付物

- `artifacts/Echo-8.html`：3,086,853 字节，从源码构建。
- SHA-256：`a6264a20c0fe3f24974db3e7e4de4d3cc5cb70bbf3ea377792254bbb4f0a7ab9`，与 `artifacts/SHA256SUMS.txt` 一致。
