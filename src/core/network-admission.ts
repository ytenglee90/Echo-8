/** Core-owned FIFO admission. Waiting never emits a request or reserves a rate slot. */
export interface NetworkAdmissionPolicy {maxConcurrent:number;maxRequestsPerMinute:number;timeoutMs:number}
interface Waiter {signal:AbortSignal;validate:()=>void;resolve:(release:()=>void)=>void;reject:(error:unknown)=>void;abort:()=>void;deadline:ReturnType<typeof setTimeout>}
interface Lane {active:number;recent:number[];waiting:Waiter[];timer?:ReturnType<typeof setTimeout>}
export class NetworkAdmissionQueue {
  private readonly lanes=new Map<string,Lane>();
  private readonly now:()=>number;
  constructor(now:()=>number){this.now=now;}
  snapshot(key:string,policy:NetworkAdmissionPolicy):import('../protocols/network.ts').NetworkAdmissionSnapshot {
    const lane=this.lanes.get(key),recent=lane?.recent.filter(t=>t>this.now()-60000)??[],rate=recent.length>=policy.maxRequestsPerMinute;
    return {version:1,active:lane?.active??0,queued:lane?.waiting.length??0,reason:!lane?.waiting.length?'idle':rate?'rate-limit':'capacity',...lane?.waiting.length&&rate?{retryAt:recent[0]!+60000}:{}};
  }
  acquire(key:string,policy:NetworkAdmissionPolicy,signal:AbortSignal,validate:()=>void):Promise<()=>void>{
    if(signal.aborted)return Promise.reject(signal.reason);
    const lane=this.lanes.get(key)??{active:0,recent:[],waiting:[]};this.lanes.set(key,lane);
    if(lane.waiting.length>=64)return Promise.reject(new Error('网络等待队列已满，请稍后重试'));
    return new Promise((resolve,reject)=>{
      const finish=(error:unknown)=>{const index=lane.waiting.indexOf(waiter);if(index<0)return;lane.waiting.splice(index,1);clearTimeout(waiter.deadline);signal.removeEventListener('abort',waiter.abort);reject(error);this.pump(key,lane,policy);};
      const waiter:Waiter={signal,validate,resolve,reject,abort:()=>finish(signal.reason??new DOMException('Aborted','AbortError')),deadline:setTimeout(()=>finish(new DOMException('AI network admission timed out','TimeoutError')),policy.timeoutMs)};
      lane.waiting.push(waiter);signal.addEventListener('abort',waiter.abort,{once:true});this.pump(key,lane,policy);
    });
  }
  clearOwner(owner:string):void{
    for(const [key,lane]of this.lanes)if(key.startsWith(owner+':')){this.lanes.delete(key);if(lane.timer)clearTimeout(lane.timer);for(const w of lane.waiting.splice(0)){clearTimeout(w.deadline);w.signal.removeEventListener('abort',w.abort);w.reject(new DOMException('Plugin stopped','AbortError'));}}
  }
  refresh(key:string,policy:NetworkAdmissionPolicy):void{const lane=this.lanes.get(key);if(lane)this.pump(key,lane,policy);}
  private pump(key:string,lane:Lane,policy:NetworkAdmissionPolicy):void{
    if(this.lanes.get(key)!==lane)return;
    if(lane.timer)clearTimeout(lane.timer);lane.timer=undefined;
    for(const w of [...lane.waiting])try{w.signal.throwIfAborted();w.validate();}catch(error){lane.waiting.splice(lane.waiting.indexOf(w),1);clearTimeout(w.deadline);w.signal.removeEventListener('abort',w.abort);w.reject(error);}
    while(lane.waiting.length&&lane.active<policy.maxConcurrent){
      const now=this.now();lane.recent=lane.recent.filter(t=>t>now-60000);
      if(lane.recent.length>=policy.maxRequestsPerMinute){lane.timer=setTimeout(()=>{lane.timer=undefined;this.pump(key,lane,policy);},Math.max(1,lane.recent[0]!+60000-now));return;}
      const w=lane.waiting.shift()!;clearTimeout(w.deadline);w.signal.removeEventListener('abort',w.abort);lane.active++;lane.recent.push(now);let released=false;
      w.resolve(()=>{if(released)return;released=true;lane.active--;this.pump(key,lane,policy);});
    }
  }
}
