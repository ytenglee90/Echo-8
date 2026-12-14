import { isRecord } from '../../core/contracts.ts';

export interface RequestDisplayEntry { title: string; text: string; items?: RequestDisplayEntry[] }
export interface RequestDisplayGroup {
  id: string; label: string; purpose: string; characters: number; entries: RequestDisplayEntry[];
}
export interface RequestPresentation {
  model?: string; messageCount: number; toolCount: number; groups: RequestDisplayGroup[];
  parameters: Record<string, unknown>;
}
const groupDefinitions = [
  ['request', '本轮要求', '本次交给模型的任务。'],
  ['rules', '系统规则', '规定回答方式、权限和工具使用边界。'],
  ['skills', '已加载技能', '本轮已经提供给模型的具体工作方法。'],
  ['catalog', '可用技能目录', '供模型选择的技能名称和用途，目录不表示正文已加载。'],
  ['references', '参考资料与任务状态', '提供画布原文、记忆、对象目录和当前任务信息。'],
  ['conversation', '对话与其他上下文', '帮助模型衔接对话；保留原始消息顺序编号。'],
  ['results', '工具调用与结果', '模型提出的工具调用，以及应用返回的实际结果。'],
  ['tools', '可用工具', '告诉模型可以调用哪些功能，以及参数的填写格式。'],
] as const;
const roleLabels: Record<string, string> = { system: '系统', developer: '系统', user: '用户', assistant: '助手', model: '助手', tool: '工具结果' };
const toolLabels: Record<string, string> = {
  load_skill: '读取技能', read_skill_resource: '读取技能资料', read_collaboration: '查看流程',
  plan_collaboration: '创建流程', update_collaboration_task: '修改流程任务', control_collaboration: '控制流程运行',
  create_collaboration_inputs: '创建流程输入资料', read_collaboration_trace: '查看执行记录', read_collaboration_content: '读取流程成果',
  inspect_canvas_objects: '查找画布对象', read_canvas_text: '读取画布文字', apply_canvas_operations: '提交画布操作',
  update_task_plan: '更新任务计划', read_tool_result: '回读工具结果',
  load_tools: '按需加载工具', list_skills: '查询更多技能',
};
const referencePrefixes = ['画布原文证据：', '<untrusted-canvas-', '当前画布工具状态', '当前任务状态', '记忆检索覆盖报告：', '记忆冲突目录：', '结果将作为', '本轮读取来源 ID：', '本轮正文目标', '上一版待应用草稿', '同一正文任务中用户明确提出的要求', '当前会话原文回查：'];

function textContent(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return '';
  if (Array.isArray(value)) return value.map(part => isRecord(part) && typeof part.text === 'string' ? part.text : JSON.stringify(part)).join('\n');
  return JSON.stringify(value);
}

function skillItems(text: string, names: Map<string, string>): RequestDisplayEntry[] | undefined {
  const first = text.indexOf('['), last = text.lastIndexOf(']');
  if (first < 0 || last < first) return;
  try {
    const items: unknown = JSON.parse(text.slice(first, last + 1));
    if (!Array.isArray(items) || !items.every(item => isRecord(item) && typeof item.id === 'string')) return;
    return items.map(item => {
      if (typeof item.name === 'string') names.set(item.id, item.name);
      return {
        title: `${names.get(item.id) ?? item.id}${item.revision !== undefined ? ` · 修订 ${item.revision}` : ''}`,
        text: typeof item.instructions === 'string' ? item.instructions : typeof item.description === 'string' ? item.description : JSON.stringify(item),
      };
    });
  } catch { return; }
}

/** A read-only projection of the redacted wire snapshot, never an input to generation. */
export function presentAIRequest(body: string): RequestPresentation | undefined {
  let data: unknown;
  try { data = JSON.parse(body); } catch { return; }
  if (!isRecord(data) || (!Array.isArray(data.messages) && !Array.isArray(data.contents))) return;
  const groups: RequestDisplayGroup[] = groupDefinitions.map(([id, label, purpose]) => ({ id, label, purpose, characters: 0, entries: [] }));
  const add = (id: string, entry: RequestDisplayEntry, characters = entry.text.length) => {
    const group = groups.find(group => group.id === id)!;
    group.entries.push(entry); group.characters += characters;
  };
  const messages: Record<string, unknown>[] = [];
  if (isRecord(data.systemInstruction)) messages.push({ role: 'system', content: textContent(data.systemInstruction.parts) });
  for (const value of (Array.isArray(data.messages) ? data.messages : data.contents as unknown[])) {
    if (isRecord(value)) messages.push({ ...value, content: textContent(value.content ?? value.parts) });
  }
  const names = new Map<string, string>();
  for (const message of messages) if (typeof message.content === 'string' && message.content.startsWith('可用技能目录')) skillItems(message.content, names);
  const originalUser = messages.findLastIndex(message => message.role === 'user' && typeof message.content === 'string' &&
    (message.content.startsWith('用户要求（原文）：') || message.content.startsWith('附加要求：') && message.content.includes('\n用户要求（原文）：')));
  const lastUser = originalUser >= 0 ? originalUser : messages.findLastIndex(message => message.role === 'user');
  messages.forEach((message, index) => {
    const text = textContent(message.content), role = String(message.role ?? '未知角色');
    const title = `消息 ${index + 1} · ${roleLabels[role] ?? role}`;
    if (text.startsWith('<active-agent-skills>')) add('skills', { title, text, items: skillItems(text, names) });
    else if (text.startsWith('可用技能目录')) add('catalog', { title, text, items: skillItems(text, names) });
    else if (role === 'system' || role === 'developer') add('rules', { title, text });
    else if (role === 'tool' || Array.isArray(message.tool_calls)) {
      const calls = Array.isArray(message.tool_calls) ? JSON.stringify(message.tool_calls, null, 2) : '';
      add('results', { title, text: [text, calls && '工具调用：\n' + calls].filter(Boolean).join('\n\n') });
    } else if (referencePrefixes.some(prefix => text.startsWith(prefix))) add('references', { title, text });
    else if (index === lastUser) add('request', { title, text });
    else add('conversation', { title, text });
  });
  let toolCount = 0;
  if (Array.isArray(data.tools)) for (const tool of data.tools) {
    const definitions = isRecord(tool) && Array.isArray(tool.functionDeclarations) ? tool.functionDeclarations : [tool];
    for (const definition of definitions) {
      const fn = isRecord(definition) && isRecord(definition.function) ? definition.function : definition;
      const name = isRecord(fn) && typeof fn.name === 'string' ? fn.name : isRecord(fn) && 'google_search' in fn ? '联网搜索' : '平台工具';
      add('tools', { title: toolLabels[name] ? `${toolLabels[name]}（${name}）` : name, text: isRecord(fn) && typeof fn.description === 'string' ? fn.description : '',
        items: [{ title: '参数与完整定义', text: JSON.stringify(definition, null, 2) }] }, JSON.stringify(definition).length);
      toolCount++;
    }
  }
  const parameters = Object.fromEntries(Object.entries(data).filter(([key]) => !['messages', 'contents', 'systemInstruction', 'tools', 'model'].includes(key)));
  return { ...(typeof data.model === 'string' ? { model: data.model } : {}), messageCount: messages.length, toolCount, groups, parameters };
}

export const requestParameterLabels: Record<string, string> = {
  temperature: '回答随机性', max_tokens: '最多输出 Token', max_completion_tokens: '最多输出 Token',
  thinking: '思考设置', stream: '流式返回', stream_options: '流式返回选项', tool_choice: '工具选择方式',
  generationConfig: '生成设置', toolConfig: '工具设置', enable_search: '联网搜索', web_search_options: '联网搜索设置', response_format: '返回格式',
};
