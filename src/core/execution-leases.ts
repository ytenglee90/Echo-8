/** Same-origin Web Locks fence live execution owners. Headless hosts use a process-local lease. */
const localOwners=new Set<string>();
export class ExecutionLeases {
  private leases=new Map<string,{key:string;release:()=>void|Promise<void>}>();
  async acquire(key:string,signal?:AbortSignal):Promise<{version:1;id:string;scope:'origin'|'process';release:()=>Promise<void>}>{
    signal?.throwIfAborted();const id=crypto.randomUUID();
    const locks=globalThis.navigator?.locks;
    if(!locks){
      if(typeof document!=='undefined')throw new Error('当前环境不支持独占执行锁，未启动工作流');
      if(localOwners.has(key))throw new Error('另一实例正在执行此工作流');
      localOwners.add(key);this.leases.set(id,{key,release:()=>{localOwners.delete(key);}});return {version:1,id,scope:'process',release:()=>this.release(id)};
    }
    let acquired!:(ok:boolean)=>void,relinquish!:()=>void;
    const ready=new Promise<boolean>(resolve=>{acquired=resolve;});
    const held=new Promise<void>(resolve=>{relinquish=resolve;});
    const finished=locks.request('echo8-execution:'+key,{mode:'exclusive',ifAvailable:true},async lock=>{
      if(!lock){acquired(false);return;}
      this.leases.set(id,{key,release:async()=>{relinquish();await finished;}});acquired(true);await held;
    });
    void finished.catch(()=>acquired(false));
    if(!await ready)throw new Error('另一窗口正在执行此书籍，请先停止或关闭那里的工作流');
    if(signal?.aborted){await this.release(id);signal.throwIfAborted();}
    return {version:1,id,scope:typeof document==='undefined'?'process':'origin',release:()=>this.release(id)};
  }
  check(id:string,key:string):boolean{return this.leases.get(id)?.key===key;}
  async release(id:string):Promise<void>{const lease=this.leases.get(id);this.leases.delete(id);await lease?.release();}
}
