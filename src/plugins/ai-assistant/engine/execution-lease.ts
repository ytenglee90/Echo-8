import type { PluginContext } from '../../../core/contracts.ts';

export function engineExecutionLease(context:PluginContext){
  let stopped=false,current:{id:string;key:string;release:()=>Promise<void>}|undefined,releaseTail:Promise<unknown>=Promise.resolve();
  const release=()=>{const lease=current;current=undefined;if(lease)releaseTail=lease.release().catch(()=>undefined);return releaseTail;};
  const assert=async(key:string)=>{if(!current||current.key!==key||!await context.capabilities.request('execution.lease@1',{action:'check',id:current.id,key:current.key}))throw new Error('执行所有权已失效，请明确继续后重新取得执行锁');};
  context.resources.track('other',async()=>{stopped=true;await release();});
  return {release,assert,acquire:async(key:string)=>{
    if(stopped)throw new Error('执行所有者已停用');
    await releaseTail;if(current?.key===key){await assert(key);return;}
    await release();const lease=await context.capabilities.request('execution.lease@1',{action:'acquire',key});if(typeof lease==='boolean')throw new Error('执行锁未返回有效租约');if(stopped){await lease.release();throw new Error('执行所有者已停用');}current={id:lease.id,key,release:lease.release};
  }};
}
