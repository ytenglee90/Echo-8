import assert from 'node:assert/strict';
import test from 'node:test';
import { measureText } from '../src/protocols/text-measurements.ts';
import { generated,workflowHarness,workflowTask } from './helpers/workflow-harness.ts';

const anchor='窗外响起敲门声。';
const shortDraft='甲'.repeat(1084-measureText(anchor).hanCodePoints)+anchor;
const addition='林砚收起旧信推门走进深夜的雨里面';

for(const mode of ['valid','below-minimum','missing-anchor'] as const)test(`chapter repair ${mode} keeps the unpublished draft and real length boundary`,async t=>{
  let drafts=0;
  const h=await workflowHarness(request=>{
    if(JSON.stringify(request.messages).includes('CASE=inspect')){
      assert.equal(mode,'valid');assert(JSON.stringify(request.messages).includes(shortDraft+addition));
      assert(!JSON.stringify(request.messages).includes('"replace"'));
      return generated('检查完成');
    }
    if(++drafts===1)return generated(shortDraft);
    assert.match(JSON.stringify(request.messages),/实测 1084/u);
    return generated(JSON.stringify({agent_tool:{name:'run_skill_script',arguments:{id:'builtin/novel-chapter-length',script:'edit-text',text:shortDraft,parameters:{minimum:mode==='below-minimum'?1:1100,edits:[{find:mode==='missing-anchor'?'不在原稿中的句子':anchor,replace:anchor+(mode==='below-minimum'?'乙':addition)}]},outputPath:[],outputFormat:'text'}}}));
  });t.after(h.stop);
  await h.plan([workflowTask('writer',[],['builtin/novel-chapter-length']),workflowTask('inspect',['writer'])]);
  await h.dispatch('ai.collaboration.start@2');
  const final=await h.wait(state=>mode==='valid'?state.run?.state==='completed':Object.values(state.run?.tasks??{}).some(task=>task.status==='failed'));
  const [writer,inspect]=Object.values(final.run!.tasks);
  if(mode==='valid'){
    assert.equal(measureText(addition).hanCodePoints,16);
    const output=writer!.outputs[0]!,text=(await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:output.id,start:0,length:output.length})).text;
    assert.equal(text,shortDraft+addition);assert.equal(measureText(text).hanCodePoints,1100);assert.equal(drafts,2);assert.equal(h.requests.length,3);
    await h.reopen();assert.equal(h.requests.length,3);
  }else{
    assert.equal(writer!.outputs.length,0);assert.equal(inspect!.status,'waiting');assert(drafts<=3);
  }
});

test('the selected chapter policy rejects short candidates before handoff without inventing an upper limit',async t=>{
  let drafts=0;
  const h=await workflowHarness(request=>{
    if(JSON.stringify(request.messages).includes('CASE=inspect')){
      assert(!JSON.stringify(request.messages).includes('甲'.repeat(500)));
      assert(JSON.stringify(request.messages).includes('丙'.repeat(1601)));
      assert(JSON.stringify(request.messages).includes('乙'.repeat(1300)));
      return generated('真实检查报告');
    }
    drafts++;return generated(drafts===1?'甲'.repeat(600):drafts===3?'丙'.repeat(1601):'乙'.repeat(1300));
  });t.after(h.stop);
  await h.plan([{...workflowTask('writer',[],['builtin/novel-chapter-length']),outputTitles:['第一章','第二章'],sequence:{version:1}},workflowTask('inspect',['writer'])]);
  await h.dispatch('ai.collaboration.start@2');const done=await h.wait(state=>state.run?.state==='completed');
  const writer=Object.values(done.run!.tasks).find(task=>task.outputs.length===2)!;
  assert.equal(drafts,3);assert.equal(h.requests.length,4);
  for(const [index,output] of writer.outputs.entries())assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:output.id,start:0,length:output.length})).text,index===0?'乙'.repeat(1300):'丙'.repeat(1601));
  await h.reopen();assert.equal(h.requests.length,4);
});
