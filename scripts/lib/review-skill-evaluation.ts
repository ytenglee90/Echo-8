import type {AIGenerateRequest,AIGenerateResult} from '../../src/protocols/ai.ts';
import type {CollaborationCard,CollaborationSource,CollaborationQualityCheck} from '../../src/protocols/ai-collaboration.ts';
import {BUILTIN_SKILLS} from '../../src/plugins/ai-assistant/builtin-skills.ts';
import {parseCollaborationJSON} from '../../src/plugins/ai-assistant/collaboration-format.ts';

/** Offline evaluation adapter only. Production uses selected cards and canvas dependencies. */
export async function reviewCollaborationCandidate(input:{card:CollaborationCard;evidence:Array<{source:CollaborationSource;text:string}>;bodies:string[];taskId:string;window:number;round:number;generate:(request:AIGenerateRequest,signal:AbortSignal)=>Promise<AIGenerateResult>;signal:AbortSignal;focus?:'facts'|'requirements';arithmeticOnly?:boolean;sourceBatch?:boolean}):Promise<CollaborationQualityCheck>{
  const skill=BUILTIN_SKILLS.find(s=>s.id==='builtin/content-review')!;
  const instructions=[skill.instructions,...skill.files.filter(f=>f.path!=='references/examples.md').map(f=>f.text)].join('\n\n');
  const response=await input.generate({temperature:0,maxOutputTokens:2048,messages:[{role:'system',content:instructions+'\n评估输出为JSON {"passed":boolean,"findings":[{"output":number,"reason":string}]}，只按输入明确标准判断。'},{role:'user',content:JSON.stringify({task:input.card.instruction,criteria:input.card.qualityGate,evidence:input.evidence,outputs:input.bodies})}]},input.signal);
  const result=parseCollaborationJSON(response.text) as {passed?:unknown;findings?:unknown};
  if(typeof result?.passed!=='boolean'||!Array.isArray(result.findings))throw new Error('检查技能未返回有效判断');
  return {version:1,passed:result.passed,round:input.round,reviewer:'model',findings:result.findings};
}
