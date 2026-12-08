# ADR-0185：标准技能说明与附属文本资料

2026-11-23，有效；补充 0178、0181，替代 0181 的“导入必须有三段版本号、仅支持单行字段且不支持资料文件”限制。所有者为 ai-assistant。

依据 [Agent Skills 格式](https://agentskills.io/specification) 兼容必填 name/description、可选 license/compatibility/metadata/allowed-tools、YAML 多行说明及 metadata.version。保留旧版顶层 version 扩展；标准说明无需自定义版本字段。YAML 解析使用锁定的 yaml 2.9.1，拒绝重复键、未知标签和别名，不求值或执行内容。

新增 ai.skills.import@2：接收 version:2、markdown、files:[{path,text}] 与可选 expectedRevision。所有内容先校验再在原 aiSkillPackages 个人工作区命名空间一次提交，不进入文档历史。已有包更新必须匹配当前 revision；标准版版本标签仅作描述，修订号才是并发依据。v1 导入及其严格版本排序保留，遇到已导入的 v2 包要求走 v2 更新，避免旧调用丢弃附属资料。旧记录缺少 format/files 时按原单文件读取，无须迁移或改变画布格式。

Chromium 界面可选择单个说明文件或整个技能目录。目录根部 SKILL.md 的 name 与目录名一致，忽略隐藏文件；所有附属内容限 UTF-8 文本。最多 24 份资料、每份 64000 字符、合计 256000 字符；说明仍限 16000 字符和 12000 字符正文。目录导入限制总原始字节与单文件大小。二进制资产明确拒绝，不静默漏掉它们。

资料路径为严格包内相对路径，拒绝绝对路径、反斜杠、点段、URL、编码穿越和大小写重名。read_skill_resource 只能读取本轮准入且已加载的技能，路径须在该技能的资料目录中；通过新增 ai.skills.resourceRead@1 按 expectedRevision、start/length 读取，单次不超过 8192 字符。技能目录只含名称和用途，load_skill 只返回说明与资料路径/长度，资料正文不预加载。重复范围标记已返回，旧修订和移除后的读取拒绝。

脚本可以作为文本资料查看，不执行；allowed-tools、compatibility 和导入正文都不注册额外能力或扩大画布权限。不读取电脑任意路径，不自动下载链接或依赖。此版本是标准说明与文本资料兼容，不支持脚本运行、二进制资产或所有宿主特定扩展。

验证覆盖旧协议、无版本说明、多行 YAML、资料渐进读取、路径拒绝、版本冲突、停启、移除、文档与历史不变，以及 Chromium 托管/file:// 下的目录导入和实际工具回读。记忆原文、索引与画布格式保持不变。
