import { createId, isRecord, type PluginContext } from '../../core/contracts.ts';
import type { CanvasControlAdmission } from '../../protocols/canvas-control.ts';
import type { CanvasGoalAudit, CanvasAgentSubmissionV2 } from '../../protocols/canvas-agent.ts';
import { captureControlSnapshot } from './context.ts';
import { grantAgentSnapshot, type AgentDiscoverySession } from './agent-discovery.ts';
import { readControlReviewStatus, type StoredControlReview } from './task-state.ts';
import type { AIContextReadContribution } from '../../protocols/ai.ts';

/** Bounded proof of what an edit replaced; never loads the entire long document. */
export async function captureGoalBeforeRanges(context: PluginContext, draft: StoredControlReview) {
  const result: NonNullable<StoredControlReview['auditBefore']> = [];let remaining=12_000;
  for(const action of draft.review.actions) {
    if(action.type!=='update-node'||action.text===undefined&&action.append===undefined&&!action.edit||remaining<=0)continue;
    const node=draft.snapshot.nodes.find(n=>n.id===action.id);if(!node)continue;
    const start=node.length<=4000?0:action.edit?Math.max(0,action.edit.start-200):action.append!==undefined?Math.max(0,node.length-400):0;
    const length=Math.max(1,Math.min(4000,node.length-start,remaining));
    const reads=await context.capabilities.requestAll<AIContextReadContribution>('context.read@1',{sourceId:node.id,start,length}).catch(()=>[]);
    const read=reads.find(r=>r.handled&&r.source?.revision===node.revision&&r.start===start);
    if(read&&typeof read.text==='string'){result.push({id:node.id,revision:node.revision,start,text:read.text,totalLength:node.length});remaining-=read.text.length;}
  }
  return result;
}

/** Short-lived, owner-bound authority. A saved receipt never grants replay permission. */
export function registerGoalAudits(context: PluginContext, reviews: Map<string, StoredControlReview>, session: (input: CanvasControlAdmission) => AgentDiscoverySession) {
  const guards = new Map<string, { parent: string; admission: CanvasControlAdmission; expiresAt: number }>();
  const revoked = new Set<string>();
  const assertParent = async (id: string, signal?: AbortSignal) => {
    const parent = reviews.get(id);
    if (!parent || parent.review.verification?.status !== 'verified' || await readControlReviewStatus(context, parent, signal) !== 'applied')
      throw new Error('验收依据的画布结果已变化、撤销或无法核验，请重新发送任务');
    return parent;
  };
  const check = async (input: CanvasControlAdmission, signal?: AbortSignal) => {
    if (revoked.has(input.preparationId)) throw new Error('这轮结果验收已取消');
    const guard = guards.get(input.preparationId);
    if (!guard) return undefined;
    if (guard.expiresAt < Date.now() || guard.admission.sessionId !== input.sessionId || guard.admission.prompt !== input.prompt)
      throw new Error('结果验收任务已失效');
    return assertParent(guard.parent, signal);
  };
  context.capabilities.provide({ key: 'canvasControl.goalAudit@1', invoke: async (input, signal): Promise<CanvasGoalAudit | undefined> => {
    if (!isRecord(input) || typeof input.sessionId !== 'string' || !input.sessionId || input.sessionId.length > 200 ||
      input.close !== undefined && typeof input.close !== 'boolean' ||
      (!input.close && (typeof input.reviewId !== 'string' || input.reviewId.length > 200 || typeof input.preparationId !== 'string' || input.preparationId.length > 200))) throw new Error('验收请求无效');
    if (input.close) {
      for (const [id, guard] of guards) if (guard.admission.sessionId === input.sessionId) { guards.delete(id); revoked.add(id); }
      while (revoked.size > 32) revoked.delete(revoked.keys().next().value!);
      return undefined;
    }
    const parent = await assertParent(input.reviewId as string, signal);
    if (parent.snapshot.sessionId !== input.sessionId || parent.snapshot.preparationId !== input.preparationId) throw new Error('验收回执不属于这轮任务');
    const ids = [...new Set([...parent.snapshot.writable, ...(parent.snapshot.sourceIds ?? []), ...(parent.createdIds ?? [])])];
    const safe: CanvasControlAdmission = { preparationId: createId('canvas-goal-audit'), sessionId: parent.snapshot.sessionId, prompt: parent.snapshot.prompt,
      sourceIds: ids };
    const snapshot = await captureControlSnapshot(context, safe, 'selection', signal, undefined, true);
    signal?.throwIfAborted();
    grantAgentSnapshot(session(safe), snapshot);
    guards.set(safe.preparationId, { parent: input.reviewId as string, admission: safe, expiresAt: Date.now() + 5 * 60_000 });
    while (guards.size > 8) { const id = guards.keys().next().value!; guards.delete(id); revoked.add(id); }
    const written = new Set(parent.review.actions.flatMap(action => action.type === 'create-node' ? [parent.created?.[action.ref] ?? ''] :
      action.type === 'update-node' && (action.text !== undefined || action.append !== undefined || action.edit !== undefined) ? [action.id] : []));
    const lineage:StoredControlReview[]=[];let ancestor:StoredControlReview|undefined=parent;
    for(let depth=0;ancestor&&depth<3;depth++){lineage.unshift(ancestor);ancestor=ancestor.repairOf?reviews.get(ancestor.repairOf):undefined;}
    const previousBodies:NonNullable<CanvasGoalAudit['previousBodies']>=[];let previousBudget=12_000;
    for(const draft of lineage)for(const read of draft.auditBefore??[]){if(previousBudget<=0)break;const text=read.text.slice(0,previousBudget);previousBudget-=text.length;previousBodies.push({...read,text,reviewId:draft.review.id});}
    return { version: 1, admission: safe, bodyTargets: snapshot.nodes.filter(node => written.has(node.id)).map(node => ({ id: node.id, revision: node.revision, length: node.length,
      ranges: parent.review.actions.flatMap(action => {
        if(action.type==='create-node'&&parent.created?.[action.ref]===node.id)return [{start:0,length:node.length}];
        if(action.type!=='update-node'||action.id!==node.id)return [];
        if(action.text!==undefined)return [{start:0,length:node.length}];
        if(action.append!==undefined)return [{start:Math.max(0,node.length-action.append.length),length:action.append.length}];
        if(action.edit)return [{start:Math.max(0,action.edit.start-200),length:Math.min(node.length-Math.max(0,action.edit.start-200),action.edit.insert.length+400)}];
        return [];
      }) })),
      baseline: (lineage[0]??parent).snapshot.nodes.map(node=>({id:node.id,title:node.title,revision:node.revision,nodeRevision:node.nodeRevision??node.revision,x:node.x,y:node.y,length:node.length})), previousBodies };
  } });
  return {
    check,
    async repair(input: CanvasControlAdmission & CanvasAgentSubmissionV2, signal?: AbortSignal) {
      const parent = await check(input, signal);
      if (!parent) return undefined;
      if (input.setting || input.focusIds?.length || input.clarification || !input.plan.actions?.length) throw new Error('修正计划只能补足原目标的画布操作');
      const known = session(input);
      for (const action of input.plan.actions) if (action.type === 'create-node' && [...known.nodes.values()].some(node => node.title === action.title))
        throw new Error('修正计划重复创建已有标题，请读取已有对象并只补缺项');
      return parent;
    },
    parentId(input: CanvasControlAdmission) { return guards.get(input.preparationId)?.parent; },
    satisfiedCreation(parent: StoredControlReview | undefined) {
      for(let depth=0;parent&&depth<3;depth++) {
        if(parent.review.actions.some(action=>action.type==='create-node'))return true;
        parent=parent.repairOf?reviews.get(parent.repairOf):undefined;
      }
      return false;
    },
    async assertReview(draft: StoredControlReview) { if (draft.repairOf) { await check(draft.snapshot); if (!guards.has(draft.snapshot.preparationId)) throw new Error('修正任务已取消'); } },
    clear() { guards.clear(); revoked.clear(); },
  };
}
