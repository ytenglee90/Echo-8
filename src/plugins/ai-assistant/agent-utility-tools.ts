import type { PluginContext } from '../../core/contracts.ts';
import { scopeAssistantContext } from './assistant-access.ts';
import type { AIChatMessage, AIChatToolCall, AIGenerateRequest, AIGenerateResult, AIPreparedContext } from '../../protocols/ai.ts';
import type { MemoryToolExecution } from './memory-search-tool.ts';
import { executeLoadSkill, executeReadSkillResource } from './agent-skills.ts';
import { runAIAgent } from './agent-runtime.ts';
import { turnAssembly } from './turn-route.ts';
import { estimateAITokens } from './evidence-boundaries.ts';
import { isAbortError } from './runtime-errors.ts';
import { isStandaloneConversation } from './context-intent.ts';
import { agentToolFailure } from './agent-failures.ts';
import { COLLABORATION_TOOLS, executeCollaborationTool } from './collaboration-tools.ts';
import {ROLE_CANVAS_TOOLS,executeRoleCanvasTool} from './role-canvas-tools.ts';
import {executeSkillScript} from './skill-scripts.ts';
import {workflowReceiptRequirements} from './collaboration-manager.ts';
import type {CollaborationState} from '../../protocols/ai-collaboration.ts';
import { compactToolDefinition, executeListSkills, executeLoadTools } from './agent-discovery.ts';

export interface AgentOperationGuard {before(call:AIChatToolCall):Promise<string>;after(id:string,completed:boolean,messages?:AIChatMessage[]):Promise<void>}
export type AgentReceipt = (name: string, status: 'queried' | 'pending' | 'applied' | 'failed', message: string) => Promise<void>;
export type AgentMemoryLookup = (calls: AIChatToolCall[], budget?: { characters: number; tokens: number }) => Promise<MemoryToolExecution>;

/** Utility tools share context and budgets with canvas tools, but never inherit canvas write authority. */
export function agentUtilityTools(context: PluginContext, prepared: AIPreparedContext, initial: AIGenerateRequest,
  memory: AgentMemoryLookup, signal: AbortSignal, onReceipt?: AgentReceipt) {
  context = scopeAssistantContext(context, { sessionId: prepared.sessionId, scope: prepared.accessScope,
    memorySourceIds: prepared.selectedMemorySourceIds, explicitSourceIds: prepared.sources.filter(source => source.reason === 'explicit-reference').map(source => source.sourceId) });
  const allowed = new Set(turnAssembly(prepared).agentToolNames ?? initial.tools?.map(tool => tool.function.name) ?? []);
  for(const name of turnAssembly(prepared).automationToolNames??[])allowed.add(name);
  const evidence = new Set<string>();
  const collaborationReads=new Set<string>();
  let memoryInRound = false;
  let memoryUsed = false;
  let collaborationChanged = false;
  const workflowReceipts = new Set<string>();
  return {
    beginRound() { memoryInRound = false; },
    memoryUsed: () => memoryUsed,
    collaborationChanged: () => collaborationChanged,
    workflowReceipts,
    async execute(call: AIChatToolCall, request: AIGenerateRequest, pendingReceiptTokens=0): Promise<{ messages: AIChatMessage[]; progress: boolean; submitted?:string;completed?:string;finalText?:string } | undefined> {
      if (turnAssembly(prepared).onDemandTools?.version === 2 && call.name !== 'load_tools') {
        const offered = request.tools?.some(tool => tool.function.name === call.name) ?? request.messages.some(message => {
          if (message.role !== 'system' || !message.content.startsWith('协作工具协议：\n')) return false;
          try { const protocol = JSON.parse(message.content.slice(message.content.indexOf('\n') + 1)); return protocol.tools?.some((tool: { function: { name: string } }) => tool.function.name === call.name) === true; } catch { return false; }
        });
        if (!offered) throw new Error('当前步骤未加载此工具，请先用load_tools(version:2)选择所需定义；本次未执行');
      }
      if (turnAssembly(prepared).onDemandTools?.loaded.has(call.name)) allowed.add(call.name);
      if (call.name === 'load_tools' || call.name === 'list_skills') {
        if (!allowed.has(call.name)) throw new Error('本轮未准入按需发现工具');
        const result = call.name === 'load_tools' ? await executeLoadTools(context, prepared, call, signal) : executeListSkills(prepared, call, signal);
        const progress = !JSON.parse(result.content).unchanged;
        await onReceipt?.(call.name, 'queried', call.name === 'load_tools' ? '已读取已授权工具的参数定义，尚未执行操作' : '已查询本轮技能目录，正文按需读取');
        return { messages: [result], progress };
      }
      if(call.name==='run_skill_script'){
        if(!allowed.has(call.name))throw Error('技能脚本工具未在本轮准入');const message=await executeSkillScript(context,prepared,call,signal),parsedReceipt=JSON.parse(message.content),signature=parsedReceipt.inputSha256??message.content;const progress=!parsedReceipt.unchanged&&!evidence.has(signature);evidence.add(signature);
        const {finalText,...receipt}=message;
        if(!progress&&!parsedReceipt.batch)receipt.content=JSON.stringify({version:2,inputSha256:parsedReceipt.inputSha256,unchanged:true,measurements:parsedReceipt.result?.measurements,note:parsedReceipt.nextAction??'相同输入的计算结果已经返回。请使用先前回执、实际修改输入，或按脚本声明提交最终结果；不要继续重复查询。'});
        await onReceipt?.(call.name,'queried',!progress?'相同输入已有计算回执，请修订或提交最终成果':parsedReceipt.batch?'已暂存完整参数片段，尚未计算或写入画布':'已运行技能数据脚本，结果尚未写入画布');return {messages:[receipt],progress,...finalText!==undefined?{finalText}:{}};
      }
      if(ROLE_CANVAS_TOOLS.some(tool=>tool.function.name===call.name)){
        if(call.name==='control_canvas_history')throw new Error('流程角色不提供全局历史工具，请使用画布撤销或重做');
        if(!allowed.has(call.name))throw new Error('画布角色工具未在本轮准入');
        const message=await executeRoleCanvasTool(context,prepared,call,signal),write=['apply_canvas_operations','control_canvas_history'].includes(call.name),signature=call.name+':'+message.content;
        if(write)turnAssembly(prepared).canvasToolReceipt=true;
        const progress=write||!evidence.has(signature);evidence.add(signature);
        await onReceipt?.(call.name,write?'pending':'queried',write?'画布所有者已接收操作，以实际回执为准':'已读取画布所有者返回的资料');
        return {messages:[message],progress,...write?{completed:(JSON.parse(message.content) as {result:{message:string}}).result.message}:{}};
      }
      if (COLLABORATION_TOOLS.some(t => t.function.name === call.name)) {
        if (!allowed.has(call.name)) throw new Error('协作工具未在本轮准入');
        const message = await executeCollaborationTool(context, prepared, call, signal);
        const readOnly = ['read_collaboration','read_collaboration_content','read_collaboration_trace'].includes(call.name);
        collaborationChanged ||= !readOnly;
        await onReceipt?.(call.name, readOnly ? 'queried' : 'applied', '协作所有者已返回真实执行回执');
        const signature=call.name+':'+message.content,progress=!readOnly||!collaborationReads.has(signature);if(readOnly)collaborationReads.add(signature);
        const action=call.name==='control_collaboration'?(JSON.parse(call.arguments) as {action?:string}).action:undefined;
        workflowReceipts.add(readOnly?'read':call.name==='control_collaboration'?'control:'+action:call.name==='plan_collaboration'||call.name==='update_collaboration_task'?'plan':call.name);
        const receipt=JSON.parse(message.content) as {result?:{runId?:string;run?:{id:string;paused:boolean}}};
        const step = turnAssembly(prepared).onDemandTools;
        if (step?.version === 2) {
          const result = JSON.parse(message.content).result;
          let next: string | undefined;
          if (call.name === 'read_collaboration' && result?.nextCursor === undefined && !step.configured) next = /修改|调整|补全|现有|已有/u.test(prepared.prompt) ? 'update_collaboration_task' : 'plan_collaboration';
          if (call.name === 'plan_collaboration' || call.name === 'update_collaboration_task') {
            step.configured = true;
            next = workflowReceiptRequirements(prepared.prompt).some(item => item.startsWith('control:')) ? 'control_collaboration' : 'read_collaboration';
          }
          if (call.name === 'create_collaboration_inputs') next = 'read_collaboration';
          const definition = next && step.available.find(tool => tool.function.name === next);
          if (definition) {
            step.current = new Set([next!]); step.loaded.set(next!, compactToolDefinition(definition));
            turnAssembly(prepared).automationToolNames = [...new Set([...turnAssembly(prepared).automationToolNames ?? [], next!])];
          }
        }
        const submitted=action==='start'||action==='resume'||action==='retry'&&receipt.result?.run?.paused===false?receipt.result?.runId??receipt.result?.run?.id:undefined;
        return { messages: [message], progress, ...(submitted?{submitted}:{}) };
      }
      if (!['load_skill', 'read_skill_resource', 'search_memory'].includes(call.name)) return undefined;
      if (!allowed.has(call.name)) throw new Error('该工具不在本轮已准入目录中');
      if (call.name === 'load_skill' || call.name === 'read_skill_resource') {
        const window=prepared.contextBudget?.modelContextWindowTokens;
        const remaining=window===undefined?undefined:{tokens:Math.max(0,window-estimateAITokens(JSON.stringify(request.messages))-estimateAITokens(JSON.stringify(request.tools??[]))-Math.min(1024,request.maxOutputTokens)-512-64-pendingReceiptTokens)};
        const result = call.name==='load_skill'?await executeLoadSkill(context,prepared,call,signal):await executeReadSkillResource(context,prepared,call,signal,remaining);
        const progress = !JSON.parse(result.content).unchanged;
        const loaded = JSON.parse(result.content);
        await onReceipt?.(call.name, 'queried', progress ? (call.name==='read_skill_resource'?`已读取技能资料 ${loaded.id}/${loaded.path} · ${loaded.start}–${loaded.start+loaded.text.length}`:`已读取技能 ${loaded.id}，修订 ${loaded.revision}；读取和修改范围保持原授权`) : '本轮技能资料已返回，继续原任务');
        return { messages: [result], progress };
      }
      if (memoryInRound) throw new Error('每轮只执行一次记忆查询；请先使用真实结果再决定下一步');
      memoryInRound = true;
      const usedTokens = estimateAITokens(JSON.stringify(request.messages)) + estimateAITokens(JSON.stringify(request.tools ?? []));
      const availableTokens = Math.min(2_400, Math.max(0,
        (prepared.contextBudget?.modelContextWindowTokens ?? 16_000) - usedTokens - request.maxOutputTokens - 512));
      if (availableTokens < 200) throw new Error('当前模型上下文已不足以继续回读原文，请缩小范围');
      const execution = await memory([call], { characters: availableTokens * 2, tokens: availableTokens });
      signal.throwIfAborted();
      memoryUsed ||= execution.executed > 0;
      const messages = [...execution.messages];
      for (const source of execution.sources ?? []) if (!prepared.sources.some(previous => previous.sourceId === source.sourceId &&
        previous.revision === source.revision && previous.start === source.start && previous.length === source.length)) prepared.sources.push(source);
      if (execution.sources?.length) messages.push({ role: 'user', content: '已核验的原文引用映射：\n' + execution.sources.map(source => {
        const ordinal = prepared.sources.findIndex(previous => previous.sourceId === source.sourceId && previous.revision === source.revision &&
          previous.start === source.start && previous.length === source.length) + 1;
        return `[来源 ${ordinal}] ${source.title}｜修订 ${source.revision}｜位置 ${source.start}`;
      }).join('\n') });
      const signature = execution.messages.map(message => message.content).join('\n');
      const progress = execution.executed > 0 && !evidence.has(signature);
      evidence.add(signature);
      await onReceipt?.('search_memory', execution.executed ? 'queried' : 'failed', `已核验 ${execution.sources?.length ?? 0} 段允许范围内的记忆原文`);
      return { messages, progress };
    },
  };
}

export async function runReadOnlyAgent(context: PluginContext, prepared: AIPreparedContext, request: AIGenerateRequest, first: AIGenerateResult | undefined,
  generate: (request: AIGenerateRequest) => Promise<AIGenerateResult>, memory: AgentMemoryLookup, signal: AbortSignal, onReceipt?: AgentReceipt, managedGeneration = false, finishOnWrite = true, guard?:AgentOperationGuard, submission?:{name:string;serialize(value:unknown):string;legacy(text:string):string},validateFinal?:(text:string)=>void,reportStatus=true) {
  const utilities = agentUtilityTools(context, prepared, request, memory, signal, onReceipt);
  const failures = new Set<string>();
  let legacyCorrections=0;
  let finalCorrections=0;
  const invalidFinals=new Set<string>();
  const required=finishOnWrite&&reportStatus?workflowReceiptRequirements(prepared.prompt):[];
  const available=new Set([...(request.tools?.map(tool=>tool.function.name)??[]),...(turnAssembly(prepared).automationToolNames??[])]);
  if(required.length&&!available.has('read_collaboration'))throw new Error('流程尚未执行：本轮没有可用的流程工具。请开启助手设置中的“自动操作与交接”；若已开启，请减少资料或输出预留后重试。');
  let workflowCorrection=false;
  return runAIAgent<{ result: AIGenerateResult; request: AIGenerateRequest }>(context, prepared, request, generate, signal, {
    first,
    managedGeneration,
    reportStatus,
    taskTools: !isStandaloneConversation(prepared.prompt),
    ...request.agentToolTransport==='json'&&!request.tools?.length?{truncatedToolRetry:()=> '只重做尚未执行的本轮调用，压缩参数中的重复解释，单次只交一个完整工具信封；保留用户原目标、篇幅、份数和已有回执，不合并长批次、不重放已成功操作。'}:{},
    decide: async (result, calls, _round, current) => {
      if(calls?.length)return {calls};
      const missing=required.filter(key=>!utilities.workflowReceipts.has(key));
      if(missing.length){
        if(workflowCorrection)throw new Error('流程操作未完成：没有收到'+missing.map(key=>key==='plan'?'建立或修改流程':key==='read'?'读取流程':'流程'+key.slice(8)).join('、')+'的真实执行回执。模型的“已规划、已启动”文字不代表实际执行，请重试或检查模型工具支持。');
        workflowCorrection=true;
        await onReceipt?.('verify_workflow','failed','尚未收到流程操作回执，正在继续执行实际工具');
        return {retry:[{role:'assistant' as const,content:result.text,providerContinuation:result.providerContinuation},{role:'user' as const,content:'本轮流程操作尚未完成。已收到的真实回执类型：'+JSON.stringify([...utilities.workflowReceipts])+'；仍缺少：'+JSON.stringify(missing)+'。你的文字回复不是执行回执。先用read_collaboration查证真实状态，再按用户原要求调用plan_collaboration/update_collaboration_task或control_collaboration完成缺少的操作；没有实际配置不能声称已规划，没有运行回执不能声称已启动。不得重放已经成功的写入，不改变用户目标；不运行的要求仍有效。'}]};
      }
      if(required.length===1&&required[0]==='plan'&&utilities.workflowReceipts.has('plan')){
        const state=await context.queries.ask<CollaborationState>('ai.collaboration.state@1');signal.throwIfAborted();
        return {terminal:{result:{...result,text:'已配置流程，共 '+state.graph.cards.length+' 位助手：'+state.graph.cards.slice(0,8).map(card=>card.name).join('、')+(state.graph.cards.length>8?'等':'')+'。本轮尚未启动；发送“启动”后自动执行，实际进度显示在下方。'},request:current}};
      }
      if(validateFinal&&result.finishReason!=='length')try{validateFinal(result.text);}catch(error){if(finalCorrections++>=3||invalidFinals.has(result.text))throw error;invalidFinals.add(result.text);await onReceipt?.('validate_result','failed',error instanceof Error?error.message:'成果未通过契约');return {retry:[{role:'assistant' as const,content:result.text},{role:'user' as const,content:'成果尚未发布。'+(error instanceof Error?error.message:'成果未通过技能契约')+'。保留原任务、正确内容与实际判定，只纠正无效字段、引文或字数；遵守本轮成果契约，不增加契约外字段。不要重新读取已完整提供的技能或资料，不以自述代替实测或实际证据。'}]};}
      if(submission&&result.finishReason!=='length')try{return {terminal:{result:{...result,text:submission.legacy(result.text),memorySearchUsed:utilities.memoryUsed()||result.memorySearchUsed},request:current}};}catch(error){if(legacyCorrections++>=1)throw error;return {retry:[{role:'assistant' as const,content:result.text.slice(0,8000)},{role:'user' as const,content:'这份成果结构未被接受，没有保存或放行。'+(error instanceof Error?error.message:'成果结构无效')+'。保留原任务和原判定，改用本轮'+submission.name+'工具提交完整字段，不写前言、围栏或重复对象，不凭空更改通过值。'}]};}
      return {terminal:{result:{...result,memorySearchUsed:utilities.memoryUsed()||result.memorySearchUsed},request:current}};
    },
    execute: async (calls, response, current) => {
      utilities.beginRound();
      const messages: AIChatMessage[] = [];
      let progress = false;
      let argumentCorrection=false;
      for (const [index,call] of calls.entries()) {
        let operationId:string|undefined;
        try {
          if(call.name==='control_collaboration'&&JSON.parse(call.arguments).action==='start'&&required.includes('plan')&&!utilities.workflowReceipts.has('plan'))throw new Error('本轮尚未收到新流程配置回执，不能启动旧方案；请先读取真实修订并完成用户要求的流程配置');
          if(calls.length!==1&&call.name==='run_skill_script'&&JSON.parse(call.arguments).outputPath!==undefined)throw Error('直接提交工具结果须单独调用，本条未执行');
          operationId=await guard?.before(call);
          if(submission&&call.name===submission.name){
            if(calls.length!==1||!request.tools?.some(tool=>tool.function.name===submission.name)||!turnAssembly(prepared).agentToolNames?.includes(submission.name)||call.arguments.length>65536)throw new Error('成果提交参数或本轮准入无效；须单独提交，未接受成果');
            const finalText=submission.serialize(JSON.parse(call.arguments));validateFinal?.(finalText);const receipt={role:'tool' as const,toolCallId:call.id,content:JSON.stringify({version:1,accepted:true,saved:false,scope:'已接收完整结构；技能契约、修订校验与保存仍由原成果所有者执行'})};
            if(operationId)await guard?.after(operationId,true,[receipt]);await onReceipt?.(call.name,'queried','完整成果结构已接收，尚待原执行器校验与保存');return {messages:[receipt],progress:true,terminal:{result:{...response,text:finalText,toolCalls:undefined,reasoning:undefined,finishReason:'stop'},request:current}};
          }
          const toolRequest={...current,messages:[...current.messages,{role:'assistant' as const,content:response.text,toolCalls:response.toolCalls,providerContinuation:response.providerContinuation},...messages]};
          const executed = await utilities.execute(call, toolRequest,(calls.length-index-1)*512);
          if (!executed) throw new Error('本轮为讨论或内容生成，该工具未获授权');
          const finalText=executed.finalText===undefined?undefined:submission?submission.legacy(executed.finalText):executed.finalText;
          if(finalText!==undefined)validateFinal?.(finalText);
          if(operationId)await guard?.after(operationId,true,executed.messages);
          messages.push(...executed.messages); progress ||= executed.progress;
          if(finalText!==undefined)return {messages,progress:true,terminal:{result:{...response,text:finalText,toolCalls:undefined,reasoning:undefined,finishReason:'stop'},request:current}};
          if(executed.completed&&finishOnWrite)return {messages,progress:true,terminal:{result:{...response,text:executed.completed,toolCalls:undefined,reasoning:undefined,finishReason:'stop'},request:current}};
          if(executed.submitted&&finishOnWrite)return {messages,progress:true,terminal:{result:{text:'已提交后台协作执行。角色、输入输出和连线已按当前配置交给调度器；经理窗口会显示真实进度。\n执行记录：'+executed.submitted+'\n提交成功不代表全部完成；若需要处理失败项、暂停或调整，请继续在这里告诉我。',provider:response.provider,model:response.model,finishReason:'stop'},request:current}};
        } catch (error) {
          if(operationId)await guard?.after(operationId,false).catch(()=>undefined);
          if (signal.aborted || isAbortError(error)) throw error;
          const signature = call.name + ':' + call.arguments;
          if (failures.has(signature)) throw error;
          failures.add(signature);
          const failure=agentToolFailure(error,call.name);argumentCorrection||=failure.failure.recovery==='correct-arguments';
          await onReceipt?.(call.name, 'failed', failure.error.slice(0,400));
          messages.push({ role: 'tool', toolCallId: call.id, content: JSON.stringify(failure) });
        }
      }
      if(progress)failures.clear();
      return { messages, progress,argumentCorrection };
    },
  });
}
