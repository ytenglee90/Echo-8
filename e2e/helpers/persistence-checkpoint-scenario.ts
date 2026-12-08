import {expect,test} from '@playwright/test';
import {stressKernel,dispatch,bookBytes,stop} from '../../scripts/lib/assistant-workflow-stress.ts';
import {configureEngineModel,openEngineBook} from './assistant-engine-scenario.ts';

export function persistenceCheckpointScenario(url:string){
  test('a queued automatic recovery checkpoint cannot deadlock four generating assistants and their join',async({page})=>{
    test.setTimeout(60000);const kernel=await stressKernel();let book:Uint8Array;
    try{
      for(let i=0;i<24;i++)await dispatch(kernel,'node.create',{title:'恢复资料'+i,body:'供真实 IndexedDB 检查点使用的普通资料。'});
      await dispatch(kernel,'ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:4,tasks:Array.from({length:5},(_,i)=>({ref:'task'+i,name:'日志任务'+i,instruction:'CHECKPOINT_TASK_'+i+'：按上游完成本次任务。',upstreamRefs:i===4?['task0','task1','task2','task3']:[],inputNodeIds:[],memorySourceIds:[],outputTitles:['日志成果'+i],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:['builtin/task-execution']}}))});
      book=await bookBytes(kernel);
    }finally{await stop(kernel);}
    await page.clock.install();let calls=0,release!:()=>void;const gate=new Promise<void>(r=>{release=r;});
    await page.route('https://assistant-engine.test/**',async route=>{
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'}});
      const index=++calls;if(index<=4)await gate;
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:'日志交接成果 '+index},finish_reason:'stop'}],usage:{prompt_tokens:20,completion_tokens:20}}});
    });
    try{
      await openEngineBook(page,url,Buffer.from(book));await configureEngineModel(page);
      await page.getByRole('button',{name:'运行日志任务0流程',exact:true}).click();await expect.poll(()=>calls).toBe(4);
      await page.clock.fastForward(61000);await new Promise(r=>setTimeout(r,500));release();
      const join=page.getByRole('region',{name:'助手卡：日志任务4',exact:true});await expect(join.getByRole('status')).toContainText('已完成',{timeout:20000});expect(calls).toBe(5);
    }finally{release();}
  });
}
