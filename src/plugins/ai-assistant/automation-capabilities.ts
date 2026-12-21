import type { AIAutomationCapability } from '../../protocols/ai-skills.ts';
export const AUTOMATION_CHOICES:ReadonlyArray<{id:AIAutomationCapability;group:string;name:string;description:string}>=[
  {
    "id": "read",
    "group": "搭建流程",
    "name": "读取流程与成果",
    "description": "查看协作助手、执行状态和已经绑定的成果。"
  },
  {
    "id": "inputs",
    "group": "搭建流程",
    "name": "创建任务输入",
    "description": "把用户明确的要求创建为输入文字节点。"
  },
  {
    "id": "plan",
    "group": "搭建流程",
    "name": "配置助手与依赖",
    "description": "建立或修改助手、任务分工、输入输出和依赖连线。"
  },
  {
    "id": "run-start",
    "group": "运行协调",
    "name": "启动协作",
    "description": "启动当前配置的协作流程。"
  },
  {
    "id": "run-pause",
    "group": "运行协调",
    "name": "暂停与继续",
    "description": "暂停后续任务或继续已暂停的流程。"
  },
  {
    "id": "run-retry",
    "group": "运行协调",
    "name": "重试失败任务",
    "description": "保留已完成成果，只重试失败项。"
  },
  {
    "id": "run-publish",
    "group": "运行协调",
    "name": "发布成果",
    "description": "将待发布的成果交给下游。"
  },
  {
    "id": "run-cancel",
    "group": "运行协调",
    "name": "停止协作",
    "description": "取消当前流程，保留已完成文字。"
  },
  {
    "id": "canvas-query",
    "group": "读取资料",
    "name": "检索画布对象",
    "description": "按名称或正文搜索，查看选区、群组和连线；目录分页读取。"
  },
  {
    "id": "text-read",
    "group": "读取资料",
    "name": "读取资料文字",
    "description": "分段读取文字节点正文和文本框中可见的文字。"
  },
  {"id":"node-create","group":"编写成果","name":"创建文字节点","description":"用画布指令创建承接资料或成果的文字节点。"},
  {"id":"textbox-create","group":"编写成果","name":"创建文本框","description":"创建标题、简短资料或说明用的文本框。"},
  {"id":"node-rename","group":"编写成果","name":"修改名称与文本框文字","description":"修改文字节点名称，或更新文本框的可见文字。"},
  {"id":"text-write","group":"编写成果","name":"写入或覆写正文","description":"把内容写入已有文字节点，按当前修订替换正文。"},
  {"id":"text-append","group":"编写成果","name":"追加正文","description":"在已有文字节点末尾继续写入。"},
  {"id":"text-replace","group":"编写成果","name":"局部修改正文","description":"按范围和修订修改文字节点中的指定内容。"},
  {"id":"connection-create","group":"组织流程","name":"创建连线","description":"连接助手、文字和群组；实线传递成果，虚线插入资料。"},
  {"id":"connection-edit","group":"组织流程","name":"修改连线","description":"调整连线端点、输入输出关系、实虚线和标签。"},
  {"id":"group-create","group":"组织流程","name":"创建群组","description":"将已有文字节点与文本框整理成群组。"},
  {"id":"group-edit","group":"组织流程","name":"修改群组","description":"修改群组名称，添加、移出或调整成员。"}
];
export const AUTOMATION_ALIASES:Partial<Record<AIAutomationCapability,readonly AIAutomationCapability[]>>={
  "run": [
    "run-start",
    "run-pause",
    "run-retry",
    "run-publish",
    "run-cancel"
  ],
  "canvas-read": [
    "canvas-query",
    "text-read"
  ],
  "text-edit": [
    "node-create",
    "textbox-create",
    "node-rename",
    "text-write",
    "text-append",
    "text-replace",
    "node-presentation"
  ],
  "connections": [
    "connection-create",
    "connection-edit"
  ],
  "groups": [
    "group-create",
    "group-edit"
  ],
  "appearance": [
    "node-move",
    "node-resize",
    "node-color",
    "connection-color",
    "group-color",
    "canvas-background",
    "theme"
  ],
  "delete": [
    "node-delete",
    "connection-delete",
    "group-remove"
  ]
};
export function visibleAutomationCapabilities(values:readonly AIAutomationCapability[]):AIAutomationCapability[]{return [...new Set(values.flatMap(value=>AUTOMATION_ALIASES[value]??[value]))];}
export function hasAutomationCapability(values:readonly AIAutomationCapability[],capability:AIAutomationCapability):boolean{return values.includes(capability)||values.some(value=>AUTOMATION_ALIASES[value]?.includes(capability));}
export const isCanvasAutomation=(capability:AIAutomationCapability)=>!['read','inputs','plan','run',...AUTOMATION_ALIASES.run!].includes(capability);


/** Workflow roles admit content and flow organization; appearance and global history remain outside this scope. */
export const workflowAutomationCapabilities=(values:readonly AIAutomationCapability[]):AIAutomationCapability[]=>visibleAutomationCapabilities(values).filter(value=>AUTOMATION_CHOICES.some(choice=>choice.id===value));
