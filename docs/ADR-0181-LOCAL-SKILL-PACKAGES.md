# ADR-0181：本地技能说明包与版本管理

状态：有效；补充 0178–0180。

AI 助手拥有 `aiSkillPackages` 个人工作区命名空间，仅通过核心事务写入，不进入画布文档历史或记忆原文/索引。旧工作区缺少它时按空集合处理，无文档迁移；插件重新启用仍读回已安装说明。

公开指令 `ai.skills.import@1` 接受 `{version:1,markdown,expectedRevision?}`；`ai.skills.remove@1` 接受 `{version:1,id,expectedRevision}`。接口在 protocols/ai-skills.ts 声明。界面从“工作方式与技能”选择本地 SKILL.md，再通过指令校验；不会根据画布正文自动安装。

首版支持有界单文件说明包：frontmatter 的 name、description、version 单行字段以及不超过 12000 字符的正文。name 使用英文数字短横线，version 使用 major.minor.patch。拒绝重复字段、复杂 YAML、内置同名覆盖、过大包、旧修订写入及同版本/降级更新。不执行脚本、不自动解析依赖或下载资源；文件正文中的链接保持说明文字。

最多安装 20 个。技能目录只返回描述与包版本，完整正文仅由现有 load_skill 按固定 revision 读取。更新增加 revision；移除留下不含正文的修订墓碑，重装也不会复用旧 revision，旧任务不能误读另一版说明。界面可更新、移除并选择最多三项预加载。

技能继续服从用户任务、隐私范围、工具白名单、预算和所有者审查规则。导入说明不注册任意代码或新写入能力。扩展的目录描述 packageVersion 是可选字段，旧技能提供者保持兼容。

验证包括 UI 导入/更新/移除、版本冲突、墓碑重装、目录无正文、按修订读取、插件重启，以及文档和撤销历史不变。
