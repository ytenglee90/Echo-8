import assert from 'node:assert/strict';
import test from 'node:test';
import { presentAIRequest } from '../src/plugins/ai-assistant/request-presentation.ts';

test('request display separates real task, rules, loaded skills, catalog, evidence and tool definitions without rewriting input', () => {
  const task = '用户要求（原文）：\n创建一个1万字的小说流程，大纲，卷纲，章纲，正文，人物设计，物品设计。';
  const rules = '# 协作经理\n\n先读取真实流程。\n<b>保留为文字</b>🧭';
  const data = { model: 'fixture-model', messages: [
    { role: 'system', content: '遵守用户授权。' },
    { role: 'user', content: '可用技能目录（仅名称和用途，尚未加载正文）：\n' + JSON.stringify([{ id: 'manager', name: '协作经理', description: '配置流程', revision: 5 }, { id: 'outline', name: '大纲', description: '组织结构', revision: 1 }]) },
    { role: 'user', content: '<active-agent-skills>\n' + JSON.stringify([{ id: 'manager', revision: 5, instructions: rules }]) + '\n</active-agent-skills>' },
    { role: 'user', content: '画布原文证据：\n[来源 1] 原句。' },
    { role: 'user', content: '先前的用户问题' }, { role: 'assistant', content: '先前的助手回答' },
    { role: 'assistant', content: null, tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'read_collaboration', arguments: '{}' } }] },
    { role: 'tool', tool_call_id: 'call-1', content: '{"revision":3}' }, { role: 'user', content: task },
  ], tools: [{ type: 'function', function: { name: 'plan_collaboration', description: '创建流程', parameters: { type: 'object' } } }], max_tokens: 1024, stream: true };
  const body = JSON.stringify(data), view = presentAIRequest(body)!;
  const group = (id: string) => view.groups.find(item => item.id === id)!;
  assert.equal(view.messageCount, 9); assert.equal(view.toolCount, 1); assert.equal(view.model, data.model);
  assert.equal(group('request').entries[0].text, task);
  assert.equal(group('catalog').entries[0].items?.length, 2);
  assert.equal(group('skills').entries[0].items?.[0].text, rules);
  assert.equal(group('skills').entries[0].items?.[0].title, '协作经理 · 修订 5');
  assert.equal(group('references').entries.length, 1);
  assert.equal(group('conversation').entries.length, 2);
  assert.equal(group('results').entries.length, 2);
  assert.match(group('results').entries[0].text, /read_collaboration/u);
  assert.match(group('tools').entries[0].title, /创建流程/u);
  assert.equal(group('rules').characters, data.messages[0].content!.length);
  assert.deepEqual(view.parameters, { max_tokens: 1024, stream: true });
  assert.equal(body, JSON.stringify(data));
});

test('Gemini inspection reads actual system and content parts while retaining settings and platform tools', () => {
  const view = presentAIRequest(JSON.stringify({ systemInstruction: { parts: [{ text: '系统规则' }] }, contents: [
    { role: 'model', parts: [{ text: '之前的回复' }] }, { role: 'user', parts: [{ text: '任务第一行' }, { text: '任务第二行🧭' }] },
  ], tools: [{ google_search: {} }], generationConfig: { maxOutputTokens: 1024 } }))!;
  assert.equal(view.messageCount, 3); assert.equal(view.toolCount, 1);
  assert.equal(view.groups.find(group => group.id === 'request')!.entries[0].text, '任务第一行\n任务第二行🧭');
  assert.equal(view.groups.find(group => group.id === 'tools')!.entries[0].title, '联网搜索');
  assert.deepEqual(view.parameters, { generationConfig: { maxOutputTokens: 1024 } });
});

test('malformed, unsupported and partially captured requests stay raw instead of inventing a structured summary', () => {
  for (const body of ['plain text', '{"messages":[', '[]', '{"unknown":true}', 'null']) assert.equal(presentAIRequest(body), undefined);
  const view = presentAIRequest(JSON.stringify({ messages: [{ role: 'user', content: '<active-agent-skills>\n[bad json]' }, { role: 'user', content: '实际要求' }] }))!;
  assert.equal(view.groups.find(group => group.id === 'skills')!.entries[0].text, '<active-agent-skills>\n[bad json]');
  assert.equal(view.groups.find(group => group.id === 'skills')!.entries[0].items, undefined);
});

test('a later tool correction does not replace the original user task in the readable overview', () => {
  const view = presentAIRequest(JSON.stringify({ messages: [
    { role: 'user', content: '用户要求（原文）：\n只创建流程' },
    { role: 'assistant', content: '准备读取流程。' }, { role: 'user', content: '请按工具格式继续。' },
  ] }))!;
  assert.equal(view.groups.find(group => group.id === 'request')!.entries[0].text, '用户要求（原文）：\n只创建流程');
});
