import type { CollaborationTask } from '../../protocols/ai-collaboration.ts';
import type { AIExecutionKind } from '../../protocols/ai-execution.ts';

/** Called only by owner command handlers; no UI or model completion claims are accepted. */
export function recordExecutionStep(task:CollaborationTask,kind:AIExecutionKind,status:'running'|'completed',message?:string,resources?:string[]):void {
  const before=task.execution??{version:1 as const,sequence:0,steps:[]};
  const steps=[...before.steps],current=steps.findLastIndex(step=>step.kind===kind&&step.status==='running');
  const step={id:before.sequence+1,kind,status,...message?{message}:{},...resources?{resources}:{}};
  if(status==='completed'&&current>=0)steps[current]={...step,id:steps[current]!.id};else steps.push(step);
  task.execution={version:1,sequence:before.sequence+1,steps:steps.slice(-128)};
}
