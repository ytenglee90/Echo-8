# AI 画布控制优化与截图问题验收 · 2026-11-19

本次工作在现有 AI 助手、canvas-control、群组插件及核心事务上完成，对应 ADR-0171、ADR-0172。没有引入第二套执行器或画布源码，没有改动数据库、书籍格式或部署边界。

## 实现范围

- 复合指令共用子句拆分，保留引号和坐标对；模型拆解及映射保留已确定动作、目标、参数和数量。
- 同句单数指代和两个明确对象的前者／后者绑定，真实标题复核后继续使用同一对象；有歧义时停止或澄清。
- 新增无环图按边分层，尺寸感知网格回退，现有空间索引避让；在预览前固定坐标，经原所有者一次提交／撤销。
- 新增只读 `canvasControl.state@2`，保留 v1；原预览面板显示改动计数、前后元数据、正文长度和真实提交／撤销／变化状态。
- 截图原句“聚焦到所有节点中间”“聚焦到节点中间”“群组选中节点”“选中节点群组”“群组所有节点”“解除群组”“解除群组1”“空白2踢出群组1”“空白2踢出群组”进入本地所有者处理。
- 群组标签显示实际名称；群组删除计划补齐提交后失效事件，消除已解组却残留旧框的问题。
- 明确的成员调整保留并发正文，仍检查节点元数据和群组修订；移出后不足两个成员时解散群组但保留节点。
- 模型错误后清理生成气泡，忽略失效任务的迟到增量；保留真实鉴权失败和重试入口。

## 最终验证

| 检查 | 结果 | 本地证据 |
| --- | --- | --- |
| `pnpm run typecheck` | 通过 | 最终源码检查 |
| `pnpm run lint` | 通过 | 最终源码检查 |
| `pnpm run test` | 797 通过 | `local-data/ai-group-fixes-unit-final.log` |
| `pnpm run test:e2e --workers=4` | Chromium 316 通过 | `local-data/ai-group-fixes-hosted.log` |
| `pnpm run build:portable` | 通过，成品已重建 | `local-data/ai-group-fixes-build.log` |
| `pnpm run test:portable --workers=2` | Chromium 实际 file:// 单 HTML 105 通过 | `local-data/ai-group-fixes-portable.log` |
| WebKit 截图相关重点托管回归 | 5 通过 | `local-data/ai-group-fixes-webkit.log` |
| WebKit 相同重点单 HTML 回归 | 5 通过 | `local-data/ai-group-fixes-webkit-file.log` |
| 浏览器压力：2,000 节点／2,000 万字符 | 通过 | `local-data/ai-group-fixes-performance.log` |
| 布局压力：400 新节点避让 2,000 已有节点 | 通过 | `tests/canvas-assistant-refinements.test.ts` |
| `git diff --check` | 通过 | 只有 Git 行尾转换提示，无差异空白错误 |

浏览器模型接口均为模拟，不使用真实个人密钥，不据此宣称任意模型自然语言准确率。截图相关本地操作验证模型请求次数为零。

Firefox 兼容验证尚未完成：本机运行时在创建空白页面时即抛出 `browser.newPage: Cannot read properties of undefined (reading '_page')`。独立启动 Firefox 后访问 data URL 的最小探针可复现同一错误，早于加载应用；属于环境故障，不能记为产品测试通过。WebKit 仅运行上述定向场景，不声称完整跨浏览器回归全通过。

首轮高并发托管检查有三个云端／书库时序失败，以及开发期间的新增断言失败；最终限制四个 worker 的完整运行 316 项通过。中间的参数校验顺序、真实标题别名、测试查询字段和群组删除失效通知问题均已修复；原日志保留。

## 交付

便携成品：`artifacts/Echo-8.html`，2,662,137 字节。SHA-256：

```text
8fc739d584a3b68f992d14ff852d831528ef18acace2481e7921b7f9649bbe70
```

`artifacts/SHA256SUMS.txt` 已由构建更新。书籍与数据库无迁移，旧计划及 state@1 查询继续兼容。现有未跟踪设计／清单文档保留，未提交 Git。用户授权后已发布线上，版本和线上验收见 [发布记录](RELEASE-2026-11-19-AI-CANVAS-REFINEMENTS.md)。
