import { createId } from '../../core/contracts.ts';
import type { CollaborationCard, CollaborationTask, CollaborationSource } from '../../protocols/ai-collaboration.ts';
import { aggregateLoopVerdicts, isLoopVerdict } from '../../protocols/ai-collaboration-loop.ts';

export function collaborationParentSources(card: CollaborationCard, task: CollaborationTask, parentId: string, sources: CollaborationSource[]): CollaborationSource[] {
  const indexes = card.sequence?.inputs?.find(input => input.upstreamId === parentId)?.outputIndexes[task.sequence?.completed.length ?? 0];
  return indexes ? indexes.map(index => { const source = sources[index]; if (!source) throw new Error('上游成果数量已变化'); return source; }) : sources;
}

/** A role keeps its identity; only the current work item changes. */
export function collaborationWorkCard(card: CollaborationCard, task: CollaborationTask): CollaborationCard {
  if(card.objectBindings?.outputGroupId){
    if(!task.outputTargets)throw new Error('群组输出目标尚未绑定，请重新领取或重跑任务');
    card={...card,outputNodeIds:task.outputTargets.nodeIds,outputTitles:task.outputTargets.titles};
  }
  if (!card.sequence) return card;
  const index = task.sequence?.completed.length ?? 0, title = card.outputTitles[index];
  if (!title) throw new Error('逐项任务的成果序号无效');
  return { ...card, outputTitles: [title], outputNodeIds: card.outputNodeIds?.slice(index, index + 1), instruction: card.instruction +
    `\n本次只处理第 ${index + 1}/${card.outputTitles.length} 项，唯一成果标题：${title}。其他成果属于不同批次，不能合并或代写。` +
    '\n输入中包含本角色上一项已经生成的文字成果时，用它承接已发生状态；按当前成果标题选择对应的上游资料，不能把相邻条目的任务当成本次任务。' +
    `\n完整成果顺序（仅用于定位当前项）：${JSON.stringify(card.outputTitles)}。` +
    (card.loop ? `\n本份验收不通过时，feedback 修改意见最多 ${Math.floor(3600 / card.outputTitles.length)} 字符，供整轮合并反馈。` : '') };
}

/** Called only inside the owning publication transaction. Partial work never releases dependents. */
export function publishCollaborationWork(card: CollaborationCard, task: CollaborationTask): void {
  task.status = 'published';
  if (!card.sequence) {delete task.previousOutputs;return;}
  const completed = task.sequence?.completed ?? [], index = completed.length;
  const verdicts = card.loop ? [...completed.map(item => item.loopVerdict!), task.loopVerdict!] : undefined;
  if (verdicts?.some(verdict => !isLoopVerdict(verdict))) throw new Error('逐份循环验收结果缺失，不能发布当前成果');
  const combined = verdicts ? aggregateLoopVerdicts(verdicts) : undefined;
  task.sequence = { version: 1, completed: [...completed, { index, attempt: task.attempt, inputs: task.inputs,
    outputs: task.outputs.slice(index), ...(task.quality ? { quality: task.quality } : {}),
    ...(card.loop ? { loopVerdict: task.loopVerdict } : {}) }] };
  if (combined) task.loopVerdict = combined;
  if (index + 1 < (task.outputTargets?.titles.length??card.outputTitles.length)) {
    task.attempt = createId('collaboration-task'); task.status = 'waiting'; task.inputs = []; task.destinations = [];
    delete task.quality; delete task.retryContext; delete task.lease;
    delete task.execution;
    if (card.loop) delete task.loopVerdict;
  } else delete task.previousOutputs;
}
