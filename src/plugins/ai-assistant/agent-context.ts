import type { AIChatMessage, AIChatToolCall, AIGenerateRequest, AIGenerateResult,AIToolDefinition } from '../../protocols/ai.ts';
import { estimateAITokens } from './evidence-boundaries.ts';
import {cacheAgentInputBudget,estimatedAgentInputTokens} from './agent-input-budget.ts';
import { AGENT_TASK_TOOLS, readTaskPlan, taskToolArguments, type AgentTaskPlanStep } from './agent-task-tools.ts';

const CHECKPOINT = '<agent-tool-checkpoint>\n';
interface ArchivedResult { receiptId: string; callId: string; name: string; content: string; compacted: boolean }
interface ToolExchange { start: number; count: number; receipts: string[]; auxiliary: AIChatMessage[]; archived?: boolean }

/** Mutate the caller's request so the first result and every subsequent round use the same transport. */
export function switchAgentToJSON(request: AIGenerateRequest): void {
  const definitions = request.tools;
  request.agentToolTransport = 'json';
  if (request.canvasAgentTransport) request.canvasAgentTransport = 'json';
  request.tools = undefined;
  request.responseSchema = undefined;
  request.messages = request.messages.map(message => {
    if (message.role === 'tool') return { role: 'user' as const, content: `工具返回（${message.toolCallId}）：\n${message.content}` };
    if (!message.toolCalls?.length) return message;
    return { role: 'assistant' as const, content: [message.content, JSON.stringify({ agent_tool_calls: message.toolCalls })].filter(Boolean).join('\n'), providerContinuation: message.providerContinuation };
  });
  request.messages.push({ role: 'system', content: '当前连接使用结构化工具信封：{"agent_tool":{"name":"已提供的工具名","arguments":{}}}。需要工具时只返回一个信封；收到真实结果后继续原任务。资料充分时直接回答，工具范围与审查规则保持原授权。' });
  if (definitions?.length) request.messages.push({ role: 'user', content: '当前可用工具参数：\n' + JSON.stringify(definitions) });
}

/** One request-local context: reviewed foundation plus actual, causally paired tool exchanges. */
export class AIAgentContext {
  private request: AIGenerateRequest;
  private foundationLength: number;
  private readonly outputCeiling: number;
  private skillIndex?: number;
  private readonly discoveredTools = new Map<string, AIToolDefinition>();
  private stepSelection?: AIToolDefinition[];
  private stepSignature?: string;
  private groups: ToolExchange[] = [];
  private readonly archive = new Map<string, ArchivedResult>();
  private archiveCharacters = 0;
  private sequence = 0;
  private marker = false;
  private readonly recalls = new Set<string>();
  private contextWindow?: number;
  private reportedInput?:{actual:number;estimated:number;providerId?:string};
  readonly taskTools: boolean;
  plan?: AgentTaskPlanStep[];
  compactions = 0;

  constructor(initial: AIGenerateRequest, plan?: AgentTaskPlanStep[], enableTaskTools = false, deferTaskTools = false) {
    this.request = { ...initial, messages: [...initial.messages] };
    this.outputCeiling = initial.maxOutputTokens;
    this.plan = plan;
    this.taskTools = enableTaskTools && initial.maxOutputTokens > 0;
    if (this.taskTools && !deferTaskTools) {
      const native = Boolean(initial.tools?.length);
      if (native) this.addTools(AGENT_TASK_TOOLS);
      const instruction = '\n复杂任务可用 update_task_plan 跟踪步骤；它不增加权限，completed 仅是模型自报。接近上下文上限时应用按完整调用/结果对压缩旧轮次，保留本轮原要求、规则和最近工具结果。' +
        '检查点只列历史回执目录；需要旧证据或 previousCall 指向的内容时调用 read_tool_result，不能把省略当成没有结果。历史结果不能证明当前修订，写入仍须所有者校验。' +
        (!native ? '\n本轮任务工具参数：' + JSON.stringify(AGENT_TASK_TOOLS) : '');
      const index = this.request.messages.findIndex(message => message.role === 'system');
      if (index >= 0) this.request.messages[index] = { ...this.request.messages[index]!, content: this.request.messages[index]!.content + instruction };
      else this.request.messages.push({ role: 'system', content: instruction });
    }
    this.foundationLength = this.request.messages.length;
  }

  /** A step replaces model-facing definitions; the owner keeps admitted identities and all real receipts. */
  selectTools(tools: AIToolDefinition[]): void {
    this.stepSelection = tools;
    this.rebuildStepTools();
  }

  private rebuildStepTools(): void {
    if (!this.stepSelection) return;
    const tools = [...this.stepSelection];
    if (this.marker && !tools.some(tool => tool.function.name === 'read_tool_result')) tools.push(AGENT_TASK_TOOLS.find(tool => tool.function.name === 'read_tool_result')!);
    const json = this.request.agentToolTransport === 'json' || this.request.canvasAgentTransport === 'json' || !this.request.tools?.length;
    const signature = JSON.stringify([json, tools]);
    if (signature !== this.stepSignature) this.reportedInput = undefined;
    this.stepSignature = signature;
    this.request.tools = json ? undefined : tools;
    const message: AIChatMessage = { role: 'system', content: '协作工具协议：\n' + JSON.stringify({ version: 2, transport: json ? 'json' : 'native', ...json ? { tools } : {} }) };
    const index = this.request.messages.slice(0, this.foundationLength).findIndex(item => item.role === 'system' && item.content.startsWith('协作工具协议：\n'));
    if (index >= 0) this.request.messages[index] = message;
    else {
      this.request.messages.splice(this.foundationLength, 0, message);
      for (const group of this.groups) if (group.start >= this.foundationLength) group.start++;
      this.foundationLength++;
    }
  }

  appendMessages(messages: AIChatMessage[]): void {
    this.request = { ...this.request, responseSchema: undefined, messages: [...this.request.messages, ...messages] };
  }

  private addTools(tools: AIToolDefinition[]): void {
    this.request.tools = [...this.request.tools ?? [], ...tools.filter(tool => !this.request.tools?.some(old => old.function.name === tool.function.name))];
    // Preserve every admitted tool and receipt recovery when the native 16-tool envelope is full.
    if (this.request.tools.length > 16) switchAgentToJSON(this.request);
  }

  /** Load definitions without discarding prior calls, receipts or transport adaptation. */
  syncTools(tools: AIToolDefinition[]): void {
    const fresh = tools.filter(tool => !this.discoveredTools.has(tool.function.name));
    if (!fresh.length) return;
    for (const tool of fresh) this.discoveredTools.set(tool.function.name, tool);
    if (this.request.tools?.length && this.request.agentToolTransport !== 'json' && this.request.canvasAgentTransport !== 'json') {
      const length = this.request.messages.length;
      this.addTools(fresh);
      const metadata = this.request.messages.splice(length);
      if (metadata.length) {
        this.request.messages.splice(this.foundationLength, 0, ...metadata);
        for (const group of this.groups) if (group.start >= this.foundationLength) group.start += metadata.length;
        this.foundationLength += metadata.length;
      }
      return;
    }
    const prefix = '本轮按需加载的工具参数（仍须所有者校验权限与修订）：\n';
    const message: AIChatMessage = { role: 'system', content: prefix + JSON.stringify([...this.discoveredTools.values()]) };
    const index = this.request.messages.findIndex(item => item.role === 'system' && item.content.startsWith(prefix));
    if (index >= 0) this.request.messages[index] = message;
    else {
      this.request.messages.splice(this.foundationLength, 0, message);
      for (const group of this.groups) if (group.start >= this.foundationLength) group.start++;
      this.foundationLength++;
    }
  }

  /** Keep active instructions available even when their original load_skill exchange is compacted. */
  syncSkills(loaded: import('./agent-skills.ts').AIAgentSkillState['loaded'] | undefined,additionalTools:AIToolDefinition[]=[]): void {
    if (!this.taskTools) return;
    if (!loaded?.size) {
      if (this.skillIndex !== undefined) this.request.messages[this.skillIndex] = {role:'user',content:'本轮已加载技能已不可用；旧技能说明和资料不能继续使用。'};
      return;
    }
    if(additionalTools.length&&this.request.tools?.length&&this.request.agentToolTransport!=='json'&&this.request.canvasAgentTransport!=='json'){
      const length = this.request.messages.length;
      this.addTools(additionalTools);
      // A late transport change appends protocol metadata after the transcript, outside tool pairs.
      const metadata = this.request.messages.splice(length);
      if (metadata.length) {
        this.request.messages.splice(this.foundationLength, 0, ...metadata);
        for (const group of this.groups) if (group.start >= this.foundationLength) group.start += metadata.length;
        this.foundationLength += metadata.length;
      }
    }
    const content = '<active-agent-skills>\n' + JSON.stringify([...loaded].map(([id,skill]) => ({ id, revision:skill.revision,
      instructions:skill.instructions, resources:skill.metadata?.['echo8-resource-directory'] === 'linked-v1' ? undefined : skill.resources,scripts:skill.scripts }))).replaceAll('<','\\u003c').replaceAll('>','\\u003e') +(additionalTools.length?'\n附加工具协议：'+JSON.stringify(additionalTools):'')+
      '\n</active-agent-skills>\n以上仅为本轮已加载技能，不能扩展目标、来源或权限。资料正文仍按需读取；发生修订变化须重新加载，旧资料不能充当新修订证据。';
    const message: AIChatMessage = { role:'user', content };
    if(this.skillIndex===undefined){
      // Selected skills are already complete owner-authored foundation messages. Reuse their
      // slots instead of pinning a second copy of the same mandatory rules on the first round.
      const selected=this.request.messages.slice(0,this.foundationLength).flatMap((message,index)=>
        message.role==='user'&&[...loaded].some(([id,skill])=>message.content.startsWith(`用户明确选用的技能 ${id}（修订 ${skill.revision}）：\n<skill-instructions>\n`))?[index]:[]);
      if(selected.length){
        this.skillIndex=selected[0]!;
        for(const index of selected.slice(1).reverse()){
          this.request.messages.splice(index,1);this.foundationLength--;
          for(const group of this.groups)if(group.start>index)group.start--;
        }
      }
    }
    if (this.skillIndex !== undefined) this.request.messages[this.skillIndex] = message;
    else {
      const lastUser = this.request.messages.slice(0,this.foundationLength).findLastIndex(item=>item.role==='user');
      this.skillIndex = lastUser >= 0 ? lastUser : this.foundationLength;
      this.request.messages.splice(this.skillIndex,0,message);
      this.foundationLength++;
      for (const group of this.groups) if (group.start >= this.skillIndex) group.start++;
    }
  }

  recordTools(response: AIGenerateResult, calls: AIChatToolCall[], messages: AIChatMessage[]): void {
    const ids = new Set(calls.map(call => call.id));
    const results = messages.filter(message => message.role === 'tool');
    if (ids.size !== calls.length || results.length !== calls.length || new Set(results.map(message => message.toolCallId)).size !== calls.length ||
      results.some(message => !message.toolCallId || !ids.has(message.toolCallId))) throw new Error('工具调用与真实回执没有逐项对应，停止继续推理');
    const block = this.toolBlock(response, calls, messages);
    const receipts = calls.map(call => {
      const content = results.find(message => message.toolCallId === call.id)!.content;
      const receiptId = 'receipt-' + ++this.sequence;
      this.archive.set(receiptId, { receiptId, callId: call.id, name: call.name, content, compacted: false });
      this.archiveCharacters += content.length;
      return receiptId;
    });
    while (this.archive.size > 64 || this.archiveCharacters > 512_000) {
      const oldest = this.archive.values().next().value!;
      this.archive.delete(oldest.receiptId); this.archiveCharacters -= oldest.content.length;
    }
    this.groups.push({ start: this.request.messages.length, count: block.length, receipts, auxiliary: messages.filter(message => message.role !== 'tool') });
    this.appendMessages(block);
    if (this.marker) this.updateCheckpoint();
    this.request = { ...this.request, usageContext: this.request.usageContext && {
      ...this.request.usageContext, purpose: 'tool-roundtrip', inputBreakdown: undefined,
    } };
  }

  assemble(signal: AbortSignal, contextWindow?: number): AIGenerateRequest {
    signal.throwIfAborted();
    if (contextWindow !== undefined) this.contextWindow = contextWindow;
    const minimumOutput = Math.min(1024,this.outputCeiling);
    const exceeds = () => this.request.messages.length > 64 || Boolean(contextWindow && this.inputTokens() + minimumOutput + 512 > contextWindow);
    if (this.taskTools) {
      while (exceeds() && this.groups.length > 1) {
        const group = this.groups.shift()!;
        this.request.messages.splice(group.start, group.count);
        for (const other of this.groups) if (other.start > group.start) other.start -= group.count;
        for (const id of group.receipts) { const value = this.archive.get(id); if (value) value.compacted = true; }
        this.compactions++;
        this.updateCheckpoint();
      }
      if (exceeds()) this.archiveLatestResult();
      // A large, already executed input (for example a complete flow plan) can
      // outweigh its result. Retain the exact owner receipt and retire the whole
      // causal exchange, just as for older rounds, rather than clipping arguments.
      if(exceeds()){
        const group=this.groups.at(-1);
        if(group&&group.receipts.every(id=>this.archive.has(id))){
          this.groups.pop();this.request.messages.splice(group.start,group.count);
          for(const id of group.receipts)this.archive.get(id)!.compacted=true;
          this.compactions++;this.updateCheckpoint();
        }
      }
    }
    if (this.request.messages.length > 64) throw new Error('工具上下文消息数超过供应商的 64 条限制，基础原文未裁剪，请缩小本轮资料');
    if (exceeds()) {
      throw new Error(`工具结果超过当前模型上下文预算（输入${this.inputTokens()}，输出预留${minimumOutput}，传输预留512，窗口${contextWindow}），已保留实际执行回执`);
    }
    // Reserve enough output for a valid action, then use the remaining window without
    // discarding originals merely to reserve an unnecessary 8192-token answer every round.
    const availableOutput = contextWindow ? Math.floor(contextWindow-this.inputTokens()-512) : this.outputCeiling;
    this.request.maxOutputTokens = Math.min(this.outputCeiling,availableOutput);
    // Transport compatibility adapters may adjust this returned request before sending it.
    const assembled={...this.request,messages:[...this.request.messages]};cacheAgentInputBudget(assembled,this.inputTokens());return assembled;
  }

  inputTokens(): number {
    const estimated=estimatedAgentInputTokens(this.request);
    const known=this.reportedInput;
    return known&&known.providerId===this.request.providerId?known.actual+Math.max(0,estimated-known.estimated):estimated;
  }

  /** A real count calibrates only this exact request; new context is still charged conservatively. */
  observeUsage(request:AIGenerateRequest,result:AIGenerateResult):void{
    const actual=result.usage?.inputTokens;
    if(result.usage?.inputEstimated===true||!Number.isSafeInteger(actual)||actual!<=0)return;
    this.reportedInput={actual:actual!,estimated:estimatedAgentInputTokens(request),providerId:request.providerId};
  }

  adoptTransport(request: AIGenerateRequest): void {
    if(request.webSearch!==this.request.webSearch)this.reportedInput=undefined;
    const messages = [...request.messages];
    // The JSON fallback just appended these exact adapter-owned definitions. The step slot
    // replaces them, keeping the original user text and all causal tool exchanges untouched.
    if (this.stepSelection && request.agentToolTransport === 'json' && messages.length > this.request.messages.length &&
      messages.at(-1)?.role === 'user' && messages.at(-1)?.content.startsWith('当前可用工具参数：\n') &&
      messages.at(-2)?.role === 'system' && messages.at(-2)?.content.startsWith('当前连接使用结构化工具信封：')) messages.pop();
    this.request = { ...request, messages };
    this.rebuildStepTools();
  }

  private toolBlock(response: AIGenerateResult, calls: AIChatToolCall[], messages: AIChatMessage[]): AIChatMessage[] {
    return this.request.canvasAgentTransport !== 'json' && this.request.agentToolTransport !== 'json' && response.toolCalls?.length ? [
      { role: 'assistant', content: response.text, toolCalls: calls, providerContinuation: response.providerContinuation }, ...messages,
    ] : [
      { role: 'assistant', content: response.toolCalls?.length
        ? [response.text, JSON.stringify({ agent_tool_calls: calls })].filter(Boolean).join('\n')
        : response.text || JSON.stringify({ agent_tool_calls: calls }), providerContinuation: response.providerContinuation },
      { role: 'user', content: messages.map(message => message.role === 'tool'
        ? `工具结果 ${message.toolCallId}\n${message.content}` : message.content).join('\n') },
    ];
  }

  /** Keep the latest call causally paired, but move an oversized result to the exact receipt archive. */
  private archiveLatestResult(): void {
    const group = this.groups.at(-1);
    if (!group || group.archived || group.receipts.some(id => !this.archive.has(id))) return;
    const results = group.receipts.map(id => {
      const result = this.archive.get(id)!;
      return { role: 'tool' as const, toolCallId: result.callId, content: JSON.stringify({ version: 1, archived: true,
        receiptId: id, callId: result.callId, name: result.name, totalCharacters: result.content.length,
        note: '实际工具结果已归档。须用 read_tool_result 分段查证，不能据此判断成功或失败，也不要重放已执行的写入。' }) };
    });
    const block = this.request.messages.slice(group.start, group.start + group.count);
    const replacement: AIChatMessage[] = block.some(message => message.role === 'tool')
      ? block.map(message => message.role === 'tool' ? results.find(result => result.toolCallId === message.toolCallId)! : message)
      : [block[0]!, { role: 'user', content: [...results.map(message => `工具结果 ${message.toolCallId}\n${message.content}`), ...group.auxiliary.map(message => message.content)].join('\n') }];
    this.request.messages.splice(group.start, group.count, ...replacement);
    group.count = replacement.length;
    group.archived = true;
    for (const id of group.receipts) this.archive.get(id)!.compacted = true;
    this.compactions++;
    this.updateCheckpoint();
  }

  private updateCheckpoint(): void {
    const message: AIChatMessage = { role: 'user', content: CHECKPOINT + JSON.stringify({ version: 1,
      instruction: '旧工具正文已省略，可按 receiptId 回读；目录不是结果摘要。历史修订不代表当前状态，模型计划不是所有者完成证明。',
      modelReportedPlan: this.plan,
      receipts: [...this.archive.values()].filter(value => value.compacted).map(({ receiptId, callId, name, content }) => ({ receiptId, callId, name, characters: content.length })),
    }) + '\n</agent-tool-checkpoint>' };
    if (this.marker) this.request.messages[this.foundationLength] = message;
    else {
      this.request.messages.splice(this.foundationLength, 0, message); this.marker = true;
      for (const group of this.groups) if (group.start >= this.foundationLength) group.start++;
    }
    this.rebuildStepTools();
  }

  isTaskTool(name: string): boolean { return this.taskTools && AGENT_TASK_TOOLS.some(tool => tool.function.name === name); }

  executeTaskTool(call: AIChatToolCall, response?: AIGenerateResult): { message: AIChatMessage; progress: boolean } {
    let value: unknown; let progress = false;
    try {
      if (this.stepSelection && !this.stepSelection.some(tool => tool.function.name === call.name) && !(call.name === 'read_tool_result' && this.marker)) throw new Error('当前步骤未加载此工具，请先用load_tools(version:2)选择所需定义；本次未执行');
      const input = taskToolArguments(call);
      if (call.name === 'update_task_plan') {
        const plan = readTaskPlan(input); progress = JSON.stringify(plan) !== JSON.stringify(this.plan); this.plan = plan;
        if (this.marker) this.updateCheckpoint();
        value = { version: 1, modelReportedPlan: plan, verified: false, note: '只记录工作进度，不确认画布修改或新增授权。' };
      } else {
        if (Object.keys(input).some(key => !['receiptId','start','length'].includes(key)) || typeof input.receiptId !== 'string' ||
          (input.start !== undefined && (!Number.isSafeInteger(input.start) || Number(input.start) < 0)) ||
          (input.length !== undefined && (!Number.isSafeInteger(input.length) || Number(input.length) < 1 || Number(input.length) > 8192))) throw new Error('历史回执读取参数无效');
        const result = this.archive.get(input.receiptId);
        if (!result) throw new Error('回执不属于本次执行或已超过本轮归档上限，请通过原工具重新查证');
        const start = Number(input.start ?? 0); const length = Number(input.length ?? 4096);
        const available = result.content.slice(start, start + length);
        const receipt = (count: number) => ({ version: 1, receiptId: result.receiptId, callId: result.callId, name: result.name, historical: true,
          start, totalCharacters: result.content.length, content: available.slice(0, count), complete: start === 0 && count >= result.content.length,
          ...count < available.length ? { budgetLimited: true, requestedLength: length, nextStart: start + count } : {},
          note: '本轮先前收到的原始结果片段；修改前须核对当前修订。' });
        let count = available.length;
        if (this.contextWindow) {
          // Older complete exchanges can be evicted on the next assembly. Budget this exact reply
          // against the immutable foundation, checkpoint, real call and the unchanged output reserve.
          const foundation = this.request.messages.filter((_, index) => !this.groups.some(group => index >= group.start && index < group.start + group.count));
          const fits = (count: number) => {
            const messages = [...foundation, ...this.toolBlock(response ?? { text: '', provider: '', model: '', toolCalls: [call] }, [call],
              [{ role: 'tool', toolCallId: call.id, content: this.encode(receipt(count)) }])];
            return messages.length <= 64 && estimateAITokens(JSON.stringify(messages)) + estimateAITokens(JSON.stringify(this.request.tools ?? [])) +
              Math.min(1024, this.outputCeiling) + 512 + 128 <= this.contextWindow!;
          };
          let low = 0, high = count;
          while (low < high) { const mid = Math.ceil((low + high) / 2); if (fits(mid)) low = mid; else high = mid - 1; }
          count = low;
          if (!fits(count) || available.length > 0 && count === 0) throw new Error('本轮剩余预算不足以回读历史回执；没有返回未读内容，请减少基础资料');
        }
        const key = result.receiptId + ':' + start + ':' + count;
        progress = !this.recalls.has(key); this.recalls.add(key);
        value = receipt(count);
      }
    } catch (error) { value = { error: error instanceof Error ? error.message : '任务工具未执行' }; }
    return { message: { role: 'tool', toolCallId: call.id, content: this.encode(value) }, progress };
  }

  private encode(value: unknown): string { return JSON.stringify(value).replaceAll('<','\\u003c').replaceAll('>','\\u003e'); }
}
