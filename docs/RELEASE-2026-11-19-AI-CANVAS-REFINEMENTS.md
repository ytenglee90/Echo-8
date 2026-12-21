# 2026-11-19 · AI 画布理解、布局预览与群组修复发布

[正式站](https://echo8.ytenglee90.workers.dev) 于 2026-11-19 17:05（北京时间）发布版本 `ec13700f-8067-4e11-8a3b-c052b5e87f6b`。Cloudflare 部署查询确认该版本承载 100% 流量，部署 ID 为 `e7c1a102-6021-4d8e-aa74-fb0cfee6c7f5`。回退版本为 `768b4f62-7111-4eec-8f52-f38ff44db32f`。

## 行为与边界

本次发布包含 ADR-0171、ADR-0172 的源码改动：复合指令的完整性和显式参数校验、同句对象指代、尺寸感知和避让的自动布局、固定坐标与前后元数据预览、真实执行／撤销反馈；并修复截图中的聚焦、分组、解组、移出成员、本地零模型执行、群组真实标题、解组残留旧框及报错后生成气泡残留。

沿用现有 AI 助手、canvas-control、对象所有者和核心原子事务。新增只读 `canvasControl.state@2`，保留 v1；没有书籍格式或数据库迁移，没有部署个人数据 Worker。发布前仅记录 D1 恢复书签 `00000236-00000000-00005128-66e3fe633efec071e43fea8c0566f7b1`，没有导出或改写用户数据。

原 Cloudflare OAuth 登录已过期；用户在官方浏览器流程中完成重新授权后发布。生产包从同一已验证源码重新构建，部署前 dry-run 检查绑定，部署时使用现有构建，不在发布命令中重复构建。未提交 Git，保留工作区中原有未跟踪设计及清单文档。

## 验证


正式站检查首页、匿名云状态和 17 个生产脚本／样式，共 19 项，全部为 200；17 项资源 SHA-256 与本地生产构建完全一致。检查结果为 `local-data/ai-canvas-release-online-assets.json`。

正式站 Chromium 七项重点场景全部通过：截图分组／移出／解组／聚焦原句及实际标签、401 后清理生成气泡、预览差异与应用撤销重做、前者／后者实际编辑器、群组管理改名及成员数量、成员调整前并发正文的保留。使用隔离浏览器上下文、测试书籍与模拟模型接口，不使用真实个人 API Key，不操作用户书籍。


没有修改正式站 TLS 设置，也没有将这一轮计为通过。

## 交付物与恢复

便携成品 `artifacts/Echo-8.html` 为 2,662,137 字节；SHA-256：

```text
8fc739d584a3b68f992d14ff852d831528ef18acace2481e7921b7f9649bbe70
```

发布、版本与恢复书签证据分别保存在 `local-data/ai-canvas-release-deploy.log`、`ai-canvas-release-deployments-before-final.json`、`ai-canvas-release-deployments-after.json`、`ai-canvas-release-db-bookmark.json`。没有执行恢复或回退。
