# Echo-8 本地工作区动作逐项目录

日期：2026-11-19。由当前源码 `src/plugins/workspace-actions/actions.ts` 导出的 `localActions` 整理，共 **186 项适配**。未激活插件、未执行动作或请求模型。

这份目录不等于运行时全部可用动作：运行时还会投影所有者注册动作、展示手动入口，并按插件、命令与能力状态判断可用性。适配存在不代表自然语言识别或执行验收通过。完整功能和流程见 [盘点正文](FEATURE-INVENTORY-2026-11-19.zh-CN.md)，协议与权限细节见 [JSON 快照](FEATURE-INVENTORY-2026-11-19.json)。

| 作用类型 | 项数 |
| --- | ---: |
| 界面/个人状态 | 90 |
| 只读查询 | 54 |
| 文档变更/提案 | 37 |
| 文件/恢复操作 | 5 |

## 视口（7）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `viewport.set` | 设置画布中心、缩放或平移 | `canvas` | 界面/个人状态 |
| `viewport.read` | 读取实际视口 | `canvas` | 只读查询 |
| `viewport.tool` | 切换画布工具 | `canvas` | 界面/个人状态 |
| `viewport.size` | 读取画布可视区域 | `canvas` | 只读查询 |
| `viewport.restore` | 返回保存的视口位置与倍率 | `canvas` | 界面/个人状态 |
| `viewport.scale` | 按当前倍率进行相对缩放 | `canvas` | 界面/个人状态 |
| `viewport.focusEntity` | 聚焦任意公开画布对象 | `canvas` | 界面/个人状态 |

## 面板（12）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `minimap.open` | 打开小地图 | `minimap` | 界面/个人状态 |
| `minimap.close` | 关闭小地图 | `minimap` | 界面/个人状态 |
| `minimap.read` | 读取小地图状态 | `minimap` | 只读查询 |
| `minimap.toggle` | 切换小地图 | `minimap` | 界面/个人状态 |
| `search.open` | 打开查找面板 | `search-replace` | 界面/个人状态 |
| `search.close` | 关闭查找面板 | `search-replace` | 界面/个人状态 |
| `palette.open` | 打开外观面板 | `palette` | 界面/个人状态 |
| `palette.close` | 关闭外观面板 | `palette` | 界面/个人状态 |
| `commands.open` | 打开命令面板 | `command-palette` | 界面/个人状态 |
| `commands.close` | 关闭命令面板 | `command-palette` | 界面/个人状态 |
| `canvasControl.open` | 打开画布控制面板 | `canvas-control` | 界面/个人状态 |
| `canvasControl.close` | 关闭画布控制面板 | `canvas-control` | 界面/个人状态 |

## 选择（6）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `selection.read` | 读取选区 | `selection` | 只读查询 |
| `selection.set` | 设置选中对象 | `selection` | 界面/个人状态 |
| `selection.clear` | 清空选区 | `selection` | 界面/个人状态 |
| `selection.box` | 框选区域 | `selection` | 界面/个人状态 |
| `selection.all` | 全选当前画布范围 | `selection` | 界面/个人状态 |
| `selection.resolve` | 查询指定选区及群组包含的对象 | `selection` | 只读查询 |

## 查询（5）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `content.find` | 查找同名文字节点 | `text-node` | 只读查询 |
| `node.inspect` | 读取节点位置、尺寸和修订 | `text-node` | 只读查询 |
| `document.revision` | 读取书籍修订 | `workspace-actions` | 只读查询 |
| `entities.list` | 查询卡片、群组、连线和中转点 | `selection` | 只读查询 |
| `content.filter` | 按名称、群组和连线状态筛选 | `text-node` | 只读查询 |

## 正文（4）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `content.read` | 读取正文范围 | `text-node` | 只读查询 |
| `content.edit` | 替换指定修订的正文范围 | `text-node` | 文档变更/提案 |
| `content.diff` | 比较两个原文范围 | `text-node` | 只读查询 |
| `content.extract.preview` | 将原文片段复制到新卡预览 | `canvas-control` | 文档变更/提案 |

## 查找替换（5）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `content.search` | 查找标题与正文 | `search-replace` | 只读查询 |
| `search.run` | 执行界面中的查找 | `search-replace` | 界面/个人状态 |
| `search.next` | 定位下一个匹配 | `search-replace` | 界面/个人状态 |
| `search.previous` | 定位上一个匹配 | `search-replace` | 界面/个人状态 |
| `search.read` | 读取搜索结果状态 | `search-replace` | 只读查询 |

## 编辑器（19）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `editor.open` | 打开或并排显示文字节点 | `editor` | 界面/个人状态 |
| `editor.close` | 关闭指定编辑窗格 | `editor` | 界面/个人状态 |
| `editor.width` | 设置编辑区宽度 | `editor` | 界面/个人状态 |
| `editor.read` | 读取已打开编辑窗格 | `editor` | 只读查询 |
| `editor.immersive.exit` | 退出沉浸编辑 | `editor` | 界面/个人状态 |
| `editor.immersive.current` | 进入当前编辑器的沉浸写作模式 | `editor` | 界面/个人状态 |
| `editor.immersive.toggle` | 切换当前编辑器沉浸写作模式 | `editor` | 界面/个人状态 |
| `editor.formatBrush.toggle` | 切换格式刷 | `editor` | 界面/个人状态 |
| `editor.immersive.enter` | 进入沉浸编辑 | `editor` | 界面/个人状态 |
| `editor.activate` | 聚焦已有编辑窗格 | `editor` | 界面/个人状态 |
| `editor.closeActive` | 关闭当前编辑器 | `editor` | 界面/个人状态 |
| `editor.closeAll` | 关闭全部编辑窗格 | `editor` | 界面/个人状态 |
| `editor.next` | 切换到下一个编辑窗格 | `editor` | 界面/个人状态 |
| `editor.previous` | 切换到上一个编辑窗格 | `editor` | 界面/个人状态 |
| `editor.reveal` | 定位当前编辑窗格的文字范围 | `editor` | 界面/个人状态 |
| `editor.ratios` | 设置窗格宽度比例 | `editor` | 界面/个人状态 |
| `editor.state` | 查看编辑器宽度、窗格比例与当前范围 | `editor` | 只读查询 |
| `editor.layout` | 同时设置编辑区宽度与窗格比例 | `editor` | 界面/个人状态 |
| `editor.window` | 切换已打开长正文的显示起点 | `editor` | 界面/个人状态 |

## 外观（6）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `appearance.theme` | 切换浅色或深色主题 | `palette` | 界面/个人状态 |
| `appearance.preferences` | 设置工作区默认颜色 | `palette` | 界面/个人状态 |
| `appearance.preset` | 应用内置配色 | `palette` | 界面/个人状态 |
| `appearance.preset.apply` | 切换完整主题配色 | `palette` | 文档变更/提案 |
| `appearance.read` | 读取配色设置 | `palette` | 只读查询 |
| `node.color` | 预览节点标题颜色 | `canvas-control` | 文档变更/提案 |

## 布局（10）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `layout.guides.toggle` | 切换智能参考线 | `smart-layout` | 界面/个人状态 |
| `layout.snap.toggle` | 切换吸附 | `smart-layout` | 界面/个人状态 |
| `layout.arrange` | 网格排列选中对象 | `smart-layout` | 文档变更/提案 |
| `layout.horizontal` | 横排选中对象 | `smart-layout` | 文档变更/提案 |
| `layout.vertical` | 竖排选中对象 | `smart-layout` | 文档变更/提案 |
| `node.move` | 移动一个文字节点 | `text-node` | 文档变更/提案 |
| `node.resize` | 设置节点尺寸 | `text-node` | 文档变更/提案 |
| `node.resetSize` | 恢复节点默认尺寸 | `text-node` | 文档变更/提案 |
| `layout.plan` | 准备精确分列与着色方案 | `text-node` | 只读查询 |
| `layout.inspect` | 读取重叠与位置证据 | `text-node` | 只读查询 |

## 节点（4）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `node.rename` | 修改节点标题 | `text-node` | 文档变更/提案 |
| `node.create` | 新建文字节点 | `text-node` | 文档变更/提案 |
| `node.presentation` | 设置卡片或文本框形态 | `text-node` | 文档变更/提案 |
| `selection.delete` | 删除选中对象及所属关系 | `selection` | 文档变更/提案 |

## 文档方案（1）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `canvas.batch.preview` | 预览可一次撤销的画布修改 | `canvas-control` | 文档变更/提案 |

## 群组（11）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `group.create` | 为选中节点创建群组 | `groups` | 文档变更/提案 |
| `group.ungroup` | 解组并保留成员 | `groups` | 文档变更/提案 |
| `group.list` | 读取群组与成员 | `groups` | 只读查询 |
| `group.add` | 加入指定群组 | `groups` | 文档变更/提案 |
| `group.remove` | 从指定群组移出 | `groups` | 文档变更/提案 |
| `group.inspect` | 查看指定群组名称、成员与修订 | `groups` | 只读查询 |
| `group.rename` | 修改指定群组名称 | `groups` | 文档变更/提案 |
| `group.management.open` | 打开群组管理 | `groups` | 界面/个人状态 |
| `group.management.close` | 关闭群组管理 | `groups` | 界面/个人状态 |
| `group.management.read` | 查看群组管理是否打开 | `groups` | 只读查询 |
| `group.createExplicit` | 用明确对象创建群组预览 | `canvas-control` | 文档变更/提案 |

## 连线（7）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `connection.graph` | 读取连线关系 | `connections` | 只读查询 |
| `connection.create` | 预览两个节点之间的关系线 | `canvas-control` | 文档变更/提案 |
| `connection.label` | 设置连线标签 | `connections` | 文档变更/提案 |
| `connection.inspect` | 查看指定连线端点、样式与修订 | `connections` | 只读查询 |
| `connection.appearance` | 预览连线颜色或实虚线 | `canvas-control` | 文档变更/提案 |
| `connection.labelSize` | 设置连线标签尺寸 | `connections` | 文档变更/提案 |
| `connection.path` | 查询两点之间最短连线路径 | `connections` | 只读查询 |

## 标注（7）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `annotation.add` | 给文字节点或正文位置添加标注 | `annotations` | 文档变更/提案 |
| `annotation.list` | 读取标注 | `annotations` | 只读查询 |
| `annotation.update` | 修改标注正文 | `annotations` | 文档变更/提案 |
| `annotation.delete` | 删除指定标注 | `annotations` | 文档变更/提案 |
| `annotation.open` | 打开指定标注 | `annotations` | 界面/个人状态 |
| `annotation.focus` | 聚焦标注所在位置 | `annotations` | 界面/个人状态 |
| `annotation.close` | 关闭标注窗口 | `annotations` | 界面/个人状态 |

## 剪贴板（5）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `clipboard.copy` | 复制当前或明确绑定的选区 | `clipboard` | 界面/个人状态 |
| `clipboard.paste` | 粘贴画布选区 | `clipboard` | 文档变更/提案 |
| `clipboard.duplicate` | 复制明确对象及内部关系到指定位置 | `clipboard` | 文档变更/提案 |
| `clipboard.cut` | 剪切当前或发送时选区 | `clipboard` | 文档变更/提案 |
| `clipboard.read` | 读取内部剪贴板状态 | `clipboard` | 只读查询 |

## 统计（3）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `statistics.read` | 读取统计快照 | `statistics` | 只读查询 |
| `statistics.selection` | 读取选区统计 | `statistics` | 只读查询 |
| `content.statistics` | 统计指定节点的正文 | `text-node` | 只读查询 |

## 书库（5）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `library.show` | 打开书库 | `book-library` | 界面/个人状态 |
| `library.canvas` | 返回当前画布 | `book-library` | 界面/个人状态 |
| `library.state` | 读取书库打开状态 | `book-library` | 只读查询 |
| `library.cachedProjects` | 读取已有授权书籍缓存 | `cloud-sync` | 只读查询 |
| `cloud.state` | 读取已缓存的同步和授权状态 | `cloud-sync` | 只读查询 |

## 文件（9）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `file.panel` | 打开文件与恢复面板 | `import-export` | 界面/个人状态 |
| `file.state` | 读取本地文件状态 | `import-export` | 只读查询 |
| `file.choose` | 打开项目文件选择器 | `import-export` | 文件/恢复操作 |
| `file.panel.close` | 关闭文件与恢复面板 | `import-export` | 界面/个人状态 |
| `file.copy` | 导出当前书的本地副本 | `import-export` | 文件/恢复操作 |
| `file.exportText` | 导出指定节点为文本 | `import-export` | 文件/恢复操作 |
| `file.exportWord` | 导出指定节点为 Word | `import-export` | 文件/恢复操作 |
| `file.result` | 读取本地文件任务结果 | `import-export` | 只读查询 |
| `file.importText` | 导入已提供的本地文本 | `import-export` | 文档变更/提案 |

## 恢复（3）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `recovery.list` | 读取本地恢复点 | `import-export` | 只读查询 |
| `recovery.create` | 创建本地恢复点 | `import-export` | 文件/恢复操作 |
| `recovery.preview` | 预览恢复点差异 | `import-export` | 只读查询 |

## 历史（3）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `history.read` | 读取撤销与重做状态 | `history-controls` | 只读查询 |
| `history.undo` | 撤销文档改动 | `history-controls` | 文档变更/提案 |
| `history.redo` | 重做文档改动 | `history-controls` | 文档变更/提案 |

## 设置（19）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `settings.open` | 打开工作区设置 | `shortcut-center` | 界面/个人状态 |
| `settings.close` | 关闭设置中心 | `shortcut-center` | 界面/个人状态 |
| `settings.personal.open` | 打开指令与偏好 | `ai-assistant` | 界面/个人状态 |
| `settings.personal.close` | 关闭指令与偏好 | `ai-assistant` | 界面/个人状态 |
| `settings.plugins.open` | 打开插件中心 | `plugin-center` | 界面/个人状态 |
| `settings.plugins.close` | 关闭插件中心 | `plugin-center` | 界面/个人状态 |
| `settings.retrieval.open` | 打开检索设置 | `retrieval-settings` | 界面/个人状态 |
| `settings.retrieval.close` | 关闭检索设置 | `retrieval-settings` | 界面/个人状态 |
| `settings.models.open` | 打开 AI 模型连接 | `ai-provider` | 界面/个人状态 |
| `settings.models.close` | 关闭 AI 模型连接 | `ai-provider` | 界面/个人状态 |
| `settings.cloud.open` | 打开云同步设置 | `cloud-sync` | 界面/个人状态 |
| `settings.cloud.close` | 关闭云同步设置 | `cloud-sync` | 界面/个人状态 |
| `settings.keys.close` | 关闭快捷键面板 | `shortcut-center` | 界面/个人状态 |
| `settings.shortcuts` | 查看快捷键 | `shortcut-center` | 只读查询 |
| `settings.keys.open` | 打开快捷键面板 | `shortcut-center` | 界面/个人状态 |
| `plugins.read` | 查询插件实际状态 | `plugin-center` | 只读查询 |
| `shortcuts.read` | 读取快捷键设置 | `shortcut-center` | 只读查询 |
| `shortcuts.set` | 修改已有快捷键 | `shortcut-center` | 界面/个人状态 |
| `shortcuts.reset` | 恢复指定快捷键 | `shortcut-center` | 界面/个人状态 |

## 诊断（5）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `diagnostics.close` | 关闭诊断面板 | `diagnostic-center` | 界面/个人状态 |
| `diagnostics.open` | 打开诊断面板 | `diagnostic-center` | 界面/个人状态 |
| `diagnostics.log` | 打开操作记录 | `diagnostic-center` | 界面/个人状态 |
| `diagnostics.read` | 读取本地诊断 | `diagnostic-center` | 只读查询 |
| `diagnostics.operations` | 读取操作回执记录 | `diagnostic-center` | 只读查询 |

## 助手（16）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `assistant.open` | 打开助手窗口 | `ai-assistant` | 界面/个人状态 |
| `assistant.close` | 关闭全部助手窗口 | `ai-assistant` | 界面/个人状态 |
| `assistant.closeCurrent` | 关闭当前助手窗口 | `ai-assistant` | 界面/个人状态 |
| `assistant.view` | 切换助手对话、记忆或模板页面 | `ai-assistant` | 界面/个人状态 |
| `assistant.state` | 读取助手和会话状态 | `ai-assistant` | 只读查询 |
| `assistant.templates` | 读取已配置模板 | `ai-assistant` | 只读查询 |
| `assistant.transcript` | 读取本地会话原文尾部 | `ai-assistant` | 只读查询 |
| `assistant.usage` | 读取会话用量记录 | `ai-assistant` | 只读查询 |
| `assistant.cancel` | 停止指定会话生成 | `ai-assistant` | 界面/个人状态 |
| `assistant.context` | 设置本轮资料模式 | `ai-assistant` | 界面/个人状态 |
| `assistant.provider` | 切换当前助手的模型连接 | `ai-assistant` | 界面/个人状态 |
| `assistant.web` | 切换当前助手联网 | `ai-assistant` | 界面/个人状态 |
| `assistant.autoMemory` | 切换当前助手自动记忆候选 | `ai-assistant` | 界面/个人状态 |
| `assistant.memories` | 读取本地记忆目录 | `ai-assistant` | 只读查询 |
| `assistant.openSession` | 继续已有会话 | `ai-assistant` | 界面/个人状态 |
| `assistant.template` | 选择已有模板 | `ai-assistant` | 界面/个人状态 |

## 工作区（1）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `workspace.state` | 读取当前工作区运行状态 | `canvas` | 只读查询 |

## 格式（3）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `format.document` | 设置文档排版 | `text-node` | 文档变更/提案 |
| `format.range` | 设置指定文字范围的排版 | `text-node` | 文档变更/提案 |
| `format.read` | 读取指定范围的排版修订 | `text-node` | 只读查询 |

## 校对（4）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `correction.settings` | 读取本地校对设置 | `text-assist` | 只读查询 |
| `correction.toggle` | 切换本地纠错 | `text-assist` | 界面/个人状态 |
| `completion.toggle` | 切换本地补全 | `text-assist` | 界面/个人状态 |
| `correction.rules` | 打开本地校对规则 | `text-assist` | 界面/个人状态 |

## 保存恢复（5）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `storage.read` | 读取本地存储使用量 | `import-export` | 只读查询 |
| `persistence.read` | 读取实际保存状态 | `import-export` | 只读查询 |
| `persistence.preferences` | 读取自动保存偏好 | `import-export` | 只读查询 |
| `persistence.interval` | 设置自动保存间隔 | `import-export` | 界面/个人状态 |
| `persistence.enabled` | 切换自动保存 | `import-export` | 界面/个人状态 |

## 写作（1）

| 动作 ID | 用户含义 | 所有者 | 作用 |
| --- | --- | --- | --- |
| `content.draft.preview` | 预览本地稿件替换正文 | `canvas-control` | 文档变更/提案 |

## 核心服务命令

以下 25 项由 `src/core/kernel.ts` 注册，不计入某个插件自己的命令数。

| 命令 |
| --- |
| `system.ui.escape` |
| `history.undo` |
| `history.redo` |
| `plugin.start` |
| `plugin.stop` |
| `plugin.pause` |
| `plugin.uninstall` |
| `system.ui.openSettings@1` |
| `system.ui.closeSettings@1` |
| `system.action.execute` |
| `system.action.invoke@1` |
| `system.preferences.set` |
| `system.personalAssets.set` |
| `system.persistence.setAutosaveInterval` |
| `system.storage.cleanup` |
| `system.persistence.confirmBackup` |
| `system.recovery.delete@1` |
| `system.recovery.setRetention@1` |
| `system.persistence.applyPreferences@1` |
| `system.document.replace` |
| `system.document.new` |
| `system.persistence.checkpoint` |
| `system.recovery.restore` |
| `interaction.begin` |
| `interaction.end` |

## 核心服务查询

以下 21 项包括源码中的条件注册项；实际运行时目录受环境与启用状态影响。

| 查询 |
| --- |
| `system.plugins` |
| `system.actions` |
| `system.shortcuts` |
| `system.action.validate@1` |
| `system.actionCatalog@1` |
| `history.state` |
| `system.diagnostics` |
| `system.operationLog@1` |
| `system.operationLog@2` |
| `system.runtime` |
| `system.persistence` |
| `system.document.revision` |
| `system.preferences.get` |
| `system.personalAssets.get` |
| `system.project.source` |
| `system.project.catalog` |
| `system.storage.usage` |
| `system.recovery.list` |
| `system.recovery.catalog@1` |
| `system.persistence.preferences@1` |
| `system.recovery.preview` |

## 全量协议索引的读取方法

JSON 快照中的 `plugins` 数组记录全部 30 个插件的命令、查询、能力、权限、命名空间、依赖、UI 动作与快捷键声明；`localWorkspaceActions` 记录上述适配各自消费的命令、查询与能力。

不要把编排动作的所有者名称直接理解为底层文档数据所有者。例如由画布控制提供的预览，最终仍需要文本、群组或连线所有者准备变更，并通过核心事务提交。
