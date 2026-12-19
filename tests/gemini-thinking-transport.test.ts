import assert from 'node:assert/strict';
import test from 'node:test';
import { applyAIProviderPreset } from '../src/plugins/ai-provider/presets.ts';
import { buildProviderRequest } from '../src/plugins/ai-provider/provider-transport.ts';
import type { AIProviderProfile } from '../src/protocols/ai-provider-requests.ts';

const wire=(model:string,reasoningMode:AIProviderProfile['reasoningMode'],tools=true)=>JSON.parse(String(buildProviderRequest({...applyAIProviderPreset('gemini')!,id:'fixture',model,reasoningMode},'fake-key',{messages:[{role:'user',content:'生成完整工具参数'}],maxOutputTokens:2048,temperature:0.2,...tools?{agentToolTransport:'json' as const}:{}},false).init.body));
test('Gemini auto JSON tool rounds reserve output by using supported low thinking, while ordinary auto and explicit enabled keep their choices',()=>{
  assert.deepEqual(wire('gemini-3.5-flash-lite','auto').generationConfig.thinkingConfig,{thinkingLevel:'MINIMAL'});
  assert.deepEqual(wire('gemini-3.6-flash','auto').generationConfig.thinkingConfig,{thinkingLevel:'MINIMAL'});
  assert.deepEqual(wire('gemini-3.5-flash','auto').generationConfig.thinkingConfig,{thinkingLevel:'LOW'});
  assert.equal(wire('gemini-3.6-flash','auto',false).generationConfig.thinkingConfig,undefined);
  assert.deepEqual(wire('gemini-3.6-flash','enabled').generationConfig.thinkingConfig,{thinkingLevel:'HIGH'});
  assert.deepEqual(wire('gemini-3.6-flash','disabled',false).generationConfig.thinkingConfig,{thinkingLevel:'MINIMAL'});
  assert.deepEqual(wire('gemini-2.5-flash','auto').generationConfig.thinkingConfig,{thinkingBudget:0});
  assert.deepEqual(wire('gemini-2.5-pro','disabled').generationConfig.thinkingConfig,{thinkingBudget:128});
  assert.equal(wire('gemini-1.5-flash','disabled').generationConfig.thinkingConfig,undefined);
  assert.equal(wire('unknown-user-model','auto').generationConfig.thinkingConfig,undefined);
  assert.equal(wire('gemini-3.6-flash','auto').generationConfig.maxOutputTokens,2048);
});
