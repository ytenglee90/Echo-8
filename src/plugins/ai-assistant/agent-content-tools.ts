import { isRecord, type PluginContext } from '../../core/contracts.ts';
import type { AIGenerateRequest, AIGenerateResult, AIPreparedContext } from '../../protocols/ai.ts';
import { runWorkflowTool, workflowTool, jsonWorkflowValue, nativeWorkflowTools } from './agent-workflow-tools.ts';
import { buildBoundCanvasWritePlan } from './bound-canvas-write.ts';
import { readCompoundOutput } from './compound-turn.ts';
import { revalidatePreparedSources } from './context-source-reader.ts';
import { canvasTurnId, turnAssembly } from './turn-route.ts';
import type { AgentReceipt } from './agent-utility-tools.ts';

/** Prose is model supplied; every destination, range and eventual mutation stays owner bound. */
export async function runContentWorkflowTool(context: PluginContext, prepared: AIPreparedContext, request: AIGenerateRequest,
  generate: (request: AIGenerateRequest) => Promise<AIGenerateResult>, signal: AbortSignal, receipt?: AgentReceipt): Promise<AIGenerateResult> {
  const assembly = turnAssembly(prepared);
  const search = Boolean(assembly.route.interpretedSearch);
  const name = search ? 'submit_canvas_search' : assembly.compoundTargets ? 'submit_compound_content' : 'submit_generated_content';
  const single = !search && !assembly.compoundTargets && assembly.boundCanvasWrite?.kind === 'write';
  const parameters = search ? { type: 'object', additionalProperties: false, required: ['terms', 'ungrouped'], properties: {
    terms: { type: 'array', maxItems: 8, items: { type: 'string', maxLength: 48 } }, ungrouped: { type: 'boolean' },
  } } : { type: 'object', additionalProperties: false, required: [single ? 'text' : 'texts'], properties: single
    ? { text: { type: 'string' } } : { texts: { type: 'array', maxItems: 80, items: { type: 'string' } } } };
  const result = await runWorkflowTool(context, prepared, request, generate, signal, {
    tool: workflowTool(name, search ? '提交本轮画布本地搜索条件，不返回猜测对象。' : '提交实际生成的正文；目标、范围和审查由应用绑定，不能加入动作或更改目标。', parameters),
    native: await nativeWorkflowTools(context, prepared, signal), managedGeneration: true, legacy: jsonWorkflowValue, receipt,
    execute: async value => {
      const raw = JSON.stringify(value);
      if (search) {
        if (!isRecord(value) || !Array.isArray(value.terms) || value.terms.length > 8 || value.terms.some(term => typeof term !== 'string' || term.length > 48) ||
          typeof value.ungrouped !== 'boolean' || Object.keys(value).some(key => !['terms', 'ungrouped'].includes(key))) throw new Error('模型没有返回可用的筛选条件，请试着提供一个关键词。');
        return (await context.capabilities.request<{ text: string }>('canvasControl.searchPlan@1', {
          preparationId: canvasTurnId(prepared), sessionId: prepared.sessionId, prompt: prepared.prompt, terms: value.terms, ungrouped: value.ungrouped,
        }, signal)).text;
      }
      // Build and validate all output before re-reading revisions or submitting any owner work.
      const texts = assembly.compoundTargets ? readCompoundOutput(raw, assembly.compoundTargets.length) : undefined;
      const plan = !texts && assembly.boundCanvasWrite ? buildBoundCanvasWritePlan(assembly.boundCanvasWrite, raw) : undefined;
      if (!texts && !plan) throw new Error('本轮没有已绑定的正文目标');
      await revalidatePreparedSources(context, prepared.sources, { signal, allowUnchangedRangeRevisionAdvanceFor: new Set(prepared.sources
        .filter(source => source.kind === 'conversation').map(source => source.sourceId)) });
      signal.throwIfAborted();
      return texts ? (await context.capabilities.request<{ text: string }>('canvasControl.completeCompound@1', {
        preparationId: canvasTurnId(prepared), sessionId: prepared.sessionId, prompt: prepared.prompt, texts,
      }, signal)).text : JSON.stringify(plan);
    },
  });
  return { ...result.response, text: result.value, reasoning: undefined };
}

/** Bounded intermediate notes and checkpoints cannot select destinations or perform writes. */
export async function runTextWorkflowTool(context: PluginContext, prepared: AIPreparedContext, request: AIGenerateRequest,
  generate: (request: AIGenerateRequest) => Promise<AIGenerateResult>, signal: AbortSignal, name: string,
  managedGeneration: boolean): Promise<AIGenerateResult> {
  const completed = await runWorkflowTool(context, prepared, request, generate, signal, {
    tool: workflowTool(name, '提交本阶段实际文本；它只作为待核验的中间结果，不证明写入成功。',
      { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string', maxLength: 100_000 } } }),
    managedGeneration, allowIncompleteText: name === 'submit_answer_continuation', legacy: response => ({ text: response.text }),
    execute: value => {
      if (!isRecord(value) || typeof value.text !== 'string' || !value.text.trim() || value.text.length > 100_000 || Object.keys(value).some(key => key !== 'text')) throw new Error('本阶段文本工具参数无效');
      return value.text;
    },
  });
  return { ...completed.response, text: completed.value };
}
