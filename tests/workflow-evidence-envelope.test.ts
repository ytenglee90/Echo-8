import assert from 'node:assert/strict';
import test from 'node:test';
import { generated,workflowHarness,workflowTask } from './helpers/workflow-harness.ts';

for(const mode of ['valid','fabricated-quote','outside-prose'] as const)test(`evidence report fence normalization preserves strict ${mode} validation`,async t=>{
  let sourceId='';
  const h=await workflowHarness(()=>{
    const report={version:1,checks:[{id:'builtin/content-review:task-requirements',status:'pass',finding:'核对当前稿中的数量要求。',change:'',evidence:[{sourceId,revision:1,quote:mode==='fabricated-quote'?'原文没有的数字':'共有12件。'}]}]};
    return generated((mode==='outside-prose'?'这是说明。\n':'')+'```json\n'+JSON.stringify(report)+'\n```');
  });t.after(h.stop);
  sourceId=(await h.dispatch<{id:string}>('node.create',{title:'实际原件',body:'共有12件。'})).id;
  await h.plan([{...workflowTask('review',[],['builtin/content-review']),instruction:'检查数量是否为12件。',inputNodeIds:[sourceId]}]);
  await h.dispatch('ai.collaboration.start@2');
  if(mode==='valid'){
    const done=await h.wait(state=>state.run?.state==='completed'),output=Object.values(done.run!.tasks)[0]!.outputs[0]!;
    const body=(await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:output.id,start:0,length:output.length})).text;
    assert.equal(h.requests.length,1);assert.equal(JSON.parse(body).checks[0].status,'pass');assert(!body.includes('```'));
    await h.reopen();assert.equal(h.requests.length,1);
  }else{
    const failed=await h.wait(state=>Object.values(state.run?.tasks??{}).some(task=>task.status==='failed'));
    assert.equal(Object.values(failed.run!.tasks)[0]!.outputs.length,0);
    assert.match(Object.values(failed.run!.tasks)[0]!.error!,mode==='fabricated-quote'?/验收引用不属于/u:/证据验收 JSON/u);
  }
});

test('a normal text skill retains a fenced JSON passage verbatim',async t=>{
  const text='```json\n{"example":"正文中的示例"}\n```',h=await workflowHarness(()=>generated(text));t.after(h.stop);
  await h.plan([workflowTask('text')]);await h.dispatch('ai.collaboration.start@2');
  const done=await h.wait(state=>state.run?.state==='completed'),output=Object.values(done.run!.tasks)[0]!.outputs[0]!;
  assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:output.id,start:0,length:output.length})).text,text);
});
