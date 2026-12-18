import type { ApplicationKernel } from '../../src/core/kernel.ts';
import type { AIToolsAccess } from '../../src/protocols/ai-agent.ts';
/** Tests opt in through the same public local switch as users. */
export async function assistantTools(kernel:ApplicationKernel,sessionId?:string,enabled=true):Promise<string>{
  const dispatch=<T>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
  sessionId??=(await dispatch<{sessionId:string}>('ai.assistant.openNew')).sessionId;
  const access=await kernel.router.ask<AIToolsAccess>('ai.agent.toolsAccess@1',{sessionId},'core.test');
  await dispatch('ai.agent.toolsAccess.update@1',{sessionId,enabled,expectedRevision:access.revision});return sessionId;
}
