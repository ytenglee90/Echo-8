import assert from 'node:assert/strict';
import test from 'node:test';
import { readAgentToolCalls } from '../src/plugins/ai-assistant/agent-runtime.ts';
import { generated,workflowHarness,workflowTask } from './helpers/workflow-harness.ts';
const raw='run_skill_script({"id":"inspect-text","script":"script","text":"这是被错误包进调用里的章节正文。"})';
const body='雨终于停了，林砚将旧信封放回抽屉，转身走向门外。';
for(const text of [raw,'functions.'+raw,'```json\n'+raw+'\n```',JSON.stringify({name:'run_skill_script',arguments:{text:body}}),JSON.stringify({functionCall:{name:'run_skill_script',args:{text:body}}}),JSON.stringify({functionCall:{name:'run_skill_script'}})])test('admitted tool syntax is rejected as content and never executed by parsing',()=>{
  assert.throws(()=>readAgentToolCalls(generated(text),0,['run_skill_script']),/未执行的工具调用文本不能作为成果/u);
});
test('ordinary quoted code and examples outside admitted tool scope remain literal content',()=>{
  for(const text of ['他写下了 run_skill_script({}) 这行文字。','示例：\n'+raw,'```js\n'+raw+'\n```',JSON.stringify({result:{name:'run_skill_script',arguments:{}}})])assert.equal(readAgentToolCalls(generated(text),0,['run_skill_script']),undefined);
  assert.equal(readAgentToolCalls(generated(raw),0,[]),undefined);
});
for(const correct of [true,false])test(`a script-shaped chapter ${correct?'corrects into an actual checked text submission':'stops on repeated malformed text without saving or handing off'}`,async t=>{
  let calls=0;const h=await workflowHarness(request=>{
    calls++;if(JSON.stringify(request.messages).includes('CASE=consumer'))return generated('下游已读到真实正文。');
    if(calls===1||!correct)return generated(raw);
    assert.match(request.messages.at(-1)!.content,/未执行的工具调用文本不能作为成果/u);
    return generated(JSON.stringify({agent_tool:{name:'run_skill_script',arguments:{id:'builtin/fiction-longform',script:'inspect-text',text:body,parameters:{minimum:10},outputPath:[],outputFormat:'text'}}}));
  });t.after(h.stop);
  await h.plan([workflowTask('writer',[],['builtin/fiction-longform']),workflowTask('consumer',['writer'])]);await h.dispatch('ai.collaboration.start@2');
  if(correct){
    const done=await h.wait(state=>state.run?.state==='completed'),output=Object.values(done.run!.tasks)[0]!.outputs[0]!;
    assert.equal(calls,3);assert.equal((await h.kernel.capabilities.request<{text:string}>('content.read@1',{nodeId:output.id,start:0,length:output.length})).text,body);
    await h.reopen();assert.equal(calls,3);
  }else{
    const failed=await h.wait(state=>Object.values(state.run?.tasks??{}).some(task=>task.status==='failed'));
    assert.equal(calls,2);assert.equal(Object.values(failed.run!.tasks)[0]!.outputs.length,0);assert.equal(Object.values(failed.run!.tasks)[1]!.status,'waiting');
  }
});
