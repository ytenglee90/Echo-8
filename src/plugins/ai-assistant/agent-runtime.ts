import { isRecord, type PluginContext } from '../../core/contracts.ts';
import type { AIChatMessage, AIChatToolCall, AIGenerateRequest, AIGenerateResult, AIPreparedContext } from '../../protocols/ai.ts';
import { withTokenUsageEstimates } from '../../services/ai-token-usage.ts';
import { estimateAITokens } from './evidence-boundaries.ts';
import { AIAgentContext, switchAgentToJSON } from './agent-context.ts';
import type { AIWorkflowBudget } from './workflow-budget.ts';
import { agentBudget } from './agent-mode.ts';
import { agentRunState, beginAgentTool } from './agent-run-state.ts';
import { turnAssembly } from './turn-route.ts';
import { agentRecoveryContext } from './agent-checkpoint.ts';
import {RUN_SKILL_SCRIPT_TOOL} from './skill-scripts.ts';

export interface AIAgentDecision<T> {
  calls?: AIChatToolCall[];
  retry?: AIChatMessage[];
  terminal?: T;
}
export interface AIAgentExecution<T> {
  messages: AIChatMessage[];
  progress: boolean;
  /** A rejected, unexecuted plan may need one bounded parameter-only correction. */
  argumentCorrection?: boolean;
  terminal?: T;
}

/** JSON compatibility is only a transport; the same executor still validates every real tool call. */
export function readAgentToolCalls(result: AIGenerateResult, round: number): AIChatToolCall[] | undefined {
  if (result.toolCalls?.length) return result.toolCalls;
  let value: unknown;
  try { value = JSON.parse(result.text.trim().replace(/^```(?:json)?\s*([\s\S]*?)\s*```$/iu, '$1')); } catch {
    if(/(?:^|\n)\s*\{\s*"(?:agent_tool|canvas_tool)"\s*:/u.test(result.text))throw new Error('工具信封不能夹杂说明、多个JSON或不完整内容；尚未执行工具，也未接受为成果');
    return undefined;
  }
  if (!isRecord(value))return undefined;
  if(Object.keys(value).length!==1){if(Object.hasOwn(value,'agent_tool')||Object.hasOwn(value,'canvas_tool'))throw new Error('工具信封只能包含一个调用，不能混入成果字段');return undefined;}
  const tool = value.agent_tool ?? value.canvas_tool;
  if (!isRecord(tool)) {if(Object.hasOwn(value,'agent_tool')||Object.hasOwn(value,'canvas_tool'))throw new Error('工具信封中的调用须为包含name和arguments的对象');return undefined;}
  if (typeof tool.name !== 'string' || !isRecord(tool.arguments) || Object.keys(tool).some(key => key !== 'name' && key !== 'arguments')) {
    throw new Error('工具信封格式无效');
  }
  return [{ id: 'agent-json-' + round, name: tool.name, arguments: JSON.stringify(tool.arguments) }];
}

/** Assemble -> infer -> execute -> record actual results -> assemble, shared by all assistant tool families. */
export async function runAIAgent<T>(context: PluginContext, prepared: AIPreparedContext, initial: AIGenerateRequest,
  generate: (request: AIGenerateRequest) => Promise<AIGenerateResult>, signal: AbortSignal, options: {
    first?: AIGenerateResult;
    decide(response: AIGenerateResult, calls: AIChatToolCall[] | undefined, round: number, request: AIGenerateRequest): Promise<AIAgentDecision<T>>;
    execute(calls: AIChatToolCall[], response: AIGenerateResult, request: AIGenerateRequest): Promise<AIAgentExecution<T>>;
    budget?: AIWorkflowBudget;
    managedGeneration?: boolean;
    reportStatus?: boolean;
    taskTools?: boolean;
    /** A stage may request one shorter retry; no truncated call is executed or admitted. */
    truncatedToolRetry?:()=>string|undefined;
    /** Refresh bounded live metadata without discarding the causally paired tool transcript. */
    prepare?(request: AIGenerateRequest): Promise<AIGenerateRequest> | AIGenerateRequest;
  }): Promise<T> {
  const budget = options.budget ?? agentBudget(prepared);
  const run = agentRunState(prepared);
  const assembly = turnAssembly(prepared);
  if (options.taskTools !== false && assembly.restoredAgentCheckpoint) {
    initial = { ...initial, messages: [...initial.messages.slice(0,-1),
      { role: 'user', content: agentRecoveryContext(assembly.restoredAgentCheckpoint) }, ...initial.messages.slice(-1)] };
    run.plan ??= assembly.restoredAgentCheckpoint.modelReportedPlan;
  }
  const transcript = new AIAgentContext(initial, run.plan, options.taskTools !== false && Boolean(initial.tools?.length || initial.canvasAgentTransport || initial.agentToolTransport));
  let response = options.first;
  if (response && !options.managedGeneration) budget.include(1, [withTokenUsageEstimates(response.usage, transcript.inputTokens(), estimateAITokens(response.text + JSON.stringify(response.toolCalls ?? [])))]);
  let stalled = 0;
  let argumentCorrections = 0;
  let envelopeCorrections = 0;
  let truncatedToolCorrections=0;
  const retryTruncated=()=>{const instruction=truncatedToolCorrections++<1?options.truncatedToolRetry?.():undefined;if(!instruction)throw new Error('模型工具调用未完整返回（length），整批未执行；请缩小提交内容或增加输出预算后重试');transcript.appendMessages([{role:'user',content:'上一批工具响应被截断，所有调用均未执行，没有接受任何结果。'+instruction}]);};
  for (let round = 0; ; round++) {
    budget.assertActive(signal);
    transcript.syncSkills(assembly.fixedSkillFoundation?undefined:assembly.skills?.loaded,[...assembly.skills?.loaded.values()??[]].some(s=>s.scripts?.length)?[RUN_SKILL_SCRIPT_TOOL]:[]);
    if (options.prepare) transcript.adoptTransport(await options.prepare(transcript.assemble(signal)));
    const request = transcript.assemble(signal, prepared.contextBudget?.modelContextWindowTokens);
    if(assembly.contextMinimumOutputTokens!==undefined&&request.maxOutputTokens<assembly.contextMinimumOutputTokens)throw new Error('工具续轮无法满足技能要求的最低输出预留，请减少资料或拆分任务');
    run.contextCompactions = transcript.compactions;
    if (!response) {
      if (options.reportStatus !== false) context.signals.emit('ai.status', { state: 'generating', sessionId: prepared.sessionId, preparationId: prepared.id,
        message: round ? `正在根据实际结果继续处理 · 第 ${round + 1} 步` : '正在组装上下文并判断下一步' });
      if (!options.managedGeneration) budget.admit(transcript.inputTokens(), request.maxOutputTokens, signal);
      else budget.assertActive(signal);
      try { response = await generate(request); }
      catch (error) {
        signal.throwIfAborted();
        const rejectedRound = error instanceof Error && /HTTP\s+422\b/u.test(error.message) && request.messages.some(message => message.role === 'tool');
        if (!request.tools?.length || (!rejectedRound && !isAgentToolCompatibilityError(error))) throw error;
        switchAgentToJSON(request);
        transcript.adoptTransport(request);
        continue;
      }
      signal.throwIfAborted();
      transcript.adoptTransport(request);
      if (!options.managedGeneration) budget.account(withTokenUsageEstimates(response.usage, transcript.inputTokens(), estimateAITokens(response.text + JSON.stringify(response.toolCalls ?? []))));
      budget.assertActive(signal);
    }
    if(response.finishReason==='length'&&response.toolCalls?.length){retryTruncated();response=undefined;continue;}
    let callsFromModel: AIChatToolCall[] | undefined;
    try { callsFromModel=readAgentToolCalls(response,round); }
    catch(error){
      signal.throwIfAborted();
      if(response.toolCalls?.length || envelopeCorrections++>=1)throw error;
      transcript.appendMessages([{role:'assistant',content:response.text.slice(0,8000),providerContinuation:response.providerContinuation},{role:'user',content:JSON.stringify({error:error instanceof Error?error.message:'工具信封格式无效',instruction:'没有执行任何调用。保留原任务，修正工具信封后继续；工具名须为已提供的名称，arguments 须为对象。'})}]);
      response=undefined;continue;
    }
    if(response.finishReason==='length'&&callsFromModel?.length){retryTruncated();response=undefined;continue;}
    if(callsFromModel && callsFromModel.length>4) {
      if(callsFromModel.length>16)throw new Error('单步工具记录超过16项，未执行任何调用');
      transcript.recordTools(response,callsFromModel,callsFromModel.map(call=>({role:'tool',toolCallId:call.id,
        content:JSON.stringify({error:'本批超过4个工具调用，整批均未执行。请拆分为每批最多4项；计划或报告必须单独提交。',failure:{version:1,category:'invalid-arguments',recovery:'correct-arguments',writeConfirmed:false}})})));
      if(++stalled>=2)throw new Error('连续两轮超限调用未执行，已停止重复请求');
      response=undefined;continue;
    }
    const taskCalls = callsFromModel?.some(call => transcript.isTaskTool(call.name));
    const decision = taskCalls ? { calls: callsFromModel } : await options.decide(response, callsFromModel, round, request);
    if (decision.terminal !== undefined) return decision.terminal;
    if (decision.retry) {
      transcript.appendMessages(decision.retry.map(message=>message.role==='assistant'
        ? {...message,providerContinuation:message.providerContinuation??response!.providerContinuation}:message));
      response = undefined; continue;
    }
    const calls = decision.calls;
    if (!calls?.length || calls.length > 4) throw new Error('工具调用数量无效，未继续执行');
    const entries = calls.map(call => beginAgentTool(run, call.id, call.name));
    await assembly.persistAgentCheckpoint?.(prepared);
    let execution: AIAgentExecution<T>;
    try {
      if (taskCalls) {
        if (calls.length !== 1 || !calls.every(call => transcript.isTaskTool(call.name))) {
          execution = { messages: calls.map(call => ({ role: 'tool', toolCallId: call.id, content: JSON.stringify({ error: '任务计划或历史回读须单独调用，本批所有工具均未执行。' }) })), progress: false };
        } else {
          const result = transcript.executeTaskTool(calls[0]!);
          run.plan = transcript.plan;
          execution = { messages: [result.message], progress: result.progress };
        }
      } else execution = await options.execute(calls, response, request);
      entries.forEach(entry => {
        const result = execution.messages.find(message => message.role === 'tool' && message.toolCallId === entry.callId);
        let failed = false;
        if (result) { try { failed = Boolean(JSON.parse(result.content).error); } catch { /* Opaque, owner-labelled result. */ } }
        entry.status = failed ? 'failed' : 'accepted';
      });
    } catch (error) {
      entries.forEach(entry => { entry.status = signal.aborted ? 'cancelled' : 'failed'; });
      await assembly.persistAgentCheckpoint?.(prepared);
      throw error;
    }
    await assembly.persistAgentCheckpoint?.(prepared);
    signal.throwIfAborted();
    if (execution.terminal !== undefined) return execution.terminal;
    transcript.recordTools(response, calls, execution.messages);
    if(execution.progress){stalled=0;argumentCorrections=0;}
    else if(execution.argumentCorrection&&argumentCorrections++<1)stalled=0;
    else stalled = execution.progress ? 0 : stalled + 1;
    if (stalled >= 2) throw new Error('工具连续两轮没有提供新证据，已停止重复查询；画布修改以实际回执为准。');
    response = undefined;
  }
}

export function isAgentToolCompatibilityError(error: unknown): boolean {
  return error instanceof Error && /(?:HTTP\s+(?:400|404|422)\b|unsupported|not supported|不支持)/iu.test(error.message) &&
    /tools?|function.call|tool_choice|工具/iu.test(error.message);
}
