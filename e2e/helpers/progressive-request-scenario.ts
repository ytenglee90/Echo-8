import { expect, test, type Page } from '@playwright/test';
import { writeFile } from 'node:fs/promises';

type Configure = (page: Page, url: string, preset: 'openai' | 'gemini', model: undefined, execution: 'direct') => Promise<void>;
interface Wire { messages?: Array<{ role: string; content?: string | null }>; contents?: Array<{ parts: Array<{ text?: string }> }>; tools?: Array<{ function: { name: string } }> }
export function progressiveRequestScenarios(url: string, configure: Configure): void {
  for (const native of [true, false]) test(`workflow creation progressively loads ${native ? 'native' : 'JSON'} tools and planning rules, keeps the first request small and does not start the novel`, async ({ page }, info) => {
    test.setTimeout(60000);
    const sent: string[] = [], errors: string[] = [];
    let revision = 0, sourceId = '', planned = false;
    page.on('pageerror', error => errors.push(error.message));
    const receipt = (wire: Wire) => {
      const texts = wire.messages?.map(message => message.content ?? '') ?? wire.contents?.flatMap(message => message.parts.map(part => part.text ?? '')) ?? [];
      return texts.flatMap(text => {
        const start = text.startsWith('工具返回（') || text.startsWith('工具结果 ') ? text.indexOf('\n') + 1 : 0;
        try { return [JSON.parse(text.slice(start))]; } catch { return []; }
      });
    };
    await page.route(native ? 'https://canvas-control.test/**' : 'https://generativelanguage.googleapis.com/**', async route => {
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' } });
      const raw = route.request().postData()!, wire = JSON.parse(raw) as Wire, step = sent.push(raw), values = receipt(wire);
      const snapshot = values.findLast(value => value.result?.graph);
      if (snapshot) revision = snapshot.result.graph.revision;
      const source = values.findLast(value => value.result?.sources)?.result.sources[0]; if (source) sourceId = source.id;
      let name = '', args: unknown = {}, answer = '';
      if (step === 1) {
        expect(raw.length).toBeLessThan(2700);
        expect(raw).not.toContain('# 流程配置指南');expect(raw).not.toContain('可用技能目录');
        expect(raw).not.toContain('# 长成果流程配置'); expect(raw).not.toContain('# 运行与恢复');
        if (native) {
          expect(wire.tools!.map(tool => tool.function.name).sort()).toEqual(['load_tools','read_collaboration']);
        }
        name = 'read_collaboration';args={version:2};
      } else if (step === 2) { name='load_tools';args={version:2,names:['read_skill_resource','list_skills']}; }
      else if (step === 3) { if(native)expect(wire.tools!.some(t=>t.function.name==='plan_collaboration')).toBe(false);name = 'read_skill_resource'; args = { id: 'collaboration-manager', path: 'references/configuration.md', start: 0, length: 8192 }; }
      else if (step === 4) { name = 'read_skill_resource'; args = { id: 'collaboration-manager', path: 'references/longform-planning.md', start: 0, length: 8192 }; }
      else if (step === 5) { expect(raw).toContain('# 长成果流程配置'); expect(raw).not.toContain('# 运行与恢复'); name = 'list_skills'; args = { query: '通用任务' }; }
      else if (step === 6) { expect(values.some(value => value.skills?.some((skill: { id: string }) => skill.id === 'builtin/task-execution'))).toBe(true); name = 'load_tools'; args = { version:2,names: ['create_collaboration_inputs'] }; }
      else if (step === 7) {
        if (native) expect(wire.tools!.some(tool => tool.function.name === 'create_collaboration_inputs')).toBe(true);
        if(native)expect(wire.tools!.some(t=>t.function.name==='read_skill_resource')).toBe(false);
        name = 'create_collaboration_inputs'; args = { nodes: [{ title: '小说题材要求', body: '港口探案。' }] };
      } else if (step === 8) { expect(sourceId).toBeTruthy(); name = 'read_collaboration';args={version:2}; }
      else if (step === 9) {
        const task = (ref: string, title: string, skillIds: string[], upstreamRefs: string[], instruction: string) => ({ ref, name: title, instruction, upstreamRefs, inputNodeIds: [sourceId], memorySourceIds: [], outputTitles: [title + '成果'], autoPublish: true, agentOptions: { version: 1, mode: 'auto', skillIds } });
        const titles = Array.from({ length: 10 }, (_, index) => `第${index + 1}章`);
        name = 'plan_collaboration'; args = { version: 1, expectedRevision: revision, concurrency: 1, tasks: [
          task('characters', '人物设计', ['builtin/character-specialist'], [], '按港口探案题材设计主要人物的动机、关系和当前状态。'),
          task('items', '物品设计', ['builtin/task-execution'], [], '按港口探案题材设计关键物品的用途、归属和线索作用。'),
          task('outline', '大纲', ['builtin/story-outline'], ['characters', 'items'], '规划一万字港口探案小说主线、冲突、转折和结局。'),
          task('volumes', '卷纲', ['builtin/volume-outline'], ['outline'], '将主线组织为前后两卷，明确每卷事件范围和结束状态。'),
          task('chapters', '章纲', ['builtin/chapter-outline'], ['volumes'], '安排10章，每章列场景、冲突、线索和结束状态。'),
          { ...task('draft', '正文', ['builtin/prose-writing', 'builtin/novel-chapter-length'], ['chapters', 'characters', 'items'], '从第1章起每轮新写当前章完整纯正文。大纲和前文仅为依据，不直接复制；每章至少1100汉字，10章合计至少11000汉字。'), outputTitles: titles, sequence: { version: 1 } },
          { ...task('review', '逐章检查', ['builtin/content-review'], ['draft'], '逐章核对当前原文measurements.hanCodePoints，每章至少1100汉字，10章至少11000。不足或上游直接复制必须fail，引用当前章短句并反馈实测和差额；报告不计正文总量。'), outputTitles: titles.map(title => title + '检查'), sequence: { version: 1, inputs: [{ upstreamId: 'draft', outputIndexes: titles.map((_, index) => [index]) }] }, loop: { version: 2, entryId: 'draft', criteriaSource: 'skills', maxRounds: 3 } },
        ] }; planned = true;
      } else if (step === 10) {if(native)expect(wire.tools!.some(t=>t.function.name==='plan_collaboration')).toBe(false);name = 'read_collaboration';args={version:2};}
      else if (snapshot?.result.nextCursor !== undefined) { name = 'read_collaboration'; args = { version:2,cursor: snapshot.result.nextCursor }; }
      else { expect(planned).toBe(true); answer = '已回读核对流程，本轮尚未启动。'; }
      expect(step).toBeLessThanOrEqual(12);
      const text = name ? JSON.stringify({ agent_tool: { name, arguments: args } }) : answer;
      return route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: native
        ? { choices: [{ message: name ? { role: 'assistant', content: '', tool_calls: [{ id: 'progressive-' + step, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } : { role: 'assistant', content: answer }, finish_reason: name ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 20 } }
        : { candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 } } });
    });
    await configure(page, url, native ? 'openai' : 'gemini', undefined, 'direct');
    const ai = page.getByRole('region', { name: 'AI 助手', exact: true });
    await ai.getByRole('button', { name: '助手设置', exact: true }).click();
    const settings = page.getByRole('dialog', { name: '助手设置', exact: true });
    await settings.getByRole('checkbox', { name: '协作经理', exact: true }).check();
    await settings.getByRole('switch', { name: '自动操作与交接' }).click();
    await expect(settings.getByRole('switch', { name: '自动操作与交接' })).toHaveAttribute('aria-checked', 'true');
    await settings.getByRole('button', { name: '保存助手设置', exact: true }).click();
    const prompt = '创建一个1万字的小说流程，大纲，卷纲，章纲，正文，人物设计，物品设计。把题材要求“港口探案”建为输入资料。先别运行。';
    await ai.locator('.ai-composer textarea').fill(prompt); await ai.locator('.ai-composer textarea').press('Enter');
    await expect(ai).toContainText('本轮尚未启动', { timeout: 30000 });
    await expect(page.getByTestId('ai-collaboration-card')).toHaveCount(7);
    await expect(page.getByRole('article', { name: '文本节点：小说题材要求', exact: true })).toContainText('港口探案');
    expect(sent.length).toBe(11); expect(errors).toEqual([]);
    await ai.getByRole('button', { name: '查看发送内容', exact: true }).last().click();
    const dialog = page.getByRole('dialog', { name: '本轮发送内容', exact: true });
    await expect(dialog.getByLabel('发送内容概览').first()).toBeVisible();
    await expect(dialog.getByLabel('本轮要求').first()).toContainText(prompt);
    await dialog.screenshot({ path: info.outputPath('progressive-first-request.png') });
    const sizes = info.outputPath('request-sizes.json');
    await writeFile(sizes, JSON.stringify({ native, firstRequestCharacters: sent[0].length, requests: sent.length, totalRequestCharacters: sent.reduce((sum, body) => sum + body.length, 0), sizes: sent.map(body => body.length) }, null, 2));
    await info.attach('request-sizes.json', { path: sizes, contentType: 'application/json' });
  });
}
