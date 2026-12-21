import type { PluginContext } from '../../../core/contracts.ts';
import type { CollaborationLoopGroup } from '../../../protocols/ai-collaboration-loop.ts';
import type { CollaborationRun } from '../../../protocols/ai-collaboration.ts';
import { isAcceptanceReport } from '../../../protocols/skill-acceptance.ts';
import { readCollaborationSource } from '../collaboration-sources.ts';
export interface PreparedLoopProgress {runId:string;attempts:string;outputDigest:string;findings:Record<string,string>}
export const loopProgressAttempts=(run:CollaborationRun,group:CollaborationLoopGroup)=>JSON.stringify([...group.members].map(id=>[id,run.tasks[id]?.attempt]));
/** Owned background preparation: bounded chunks and digests, no durable writes or model calls. */
export async function prepareLoopProgress(context:PluginContext,run:CollaborationRun,group:CollaborationLoopGroup,signal:AbortSignal):Promise<PreparedLoopProgress>{
 const digest=async(text:string)=>{signal.throwIfAborted();return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');};
 const outputs:string[]=[];
 for(const id of [...group.members].filter(id=>!group.controllers.some(c=>c.id===id)))for(const source of run.tasks[id]!.outputs){if(source.length>100000)throw new Error('循环成果超过诊断范围');const chunks:string[]=[];for(let offset=0;offset<source.length;offset+=8192)chunks.push(await digest(await readCollaborationSource(context,source,signal,offset,Math.min(8192,source.length-offset))));outputs.push(await digest(JSON.stringify(chunks)));}
 const findings:Record<string,string>={};
 for(const peer of group.controllers.filter(peer=>!run.tasks[peer.id]!.loopVerdict!.passed)){
  const report=run.tasks[peer.id]!,items:string[]=[];
  for(const source of report.outputs){if(source.length>100000)throw new Error('循环验收成果超过诊断范围');const text=await readCollaborationSource(context,source,signal);let value:unknown;try{value=JSON.parse(text);}catch{/* Legacy reports use exact feedback. */}if(isAcceptanceReport(value))items.push(...value.checks.filter(c=>c.status!=='pass').map(c=>JSON.stringify([c.id,c.status,c.finding.trim().replace(/\s+/gu,' '),c.evidence.map(e=>e.quote).sort()])));}
  findings[peer.id]=await digest(JSON.stringify(items.length?items.sort():[report.loopVerdict!.feedback.trim().replace(/\s+/gu,' ')]));
 }
 return {runId:run.id,attempts:loopProgressAttempts(run,group),outputDigest:await digest(JSON.stringify(outputs)),findings};
}
