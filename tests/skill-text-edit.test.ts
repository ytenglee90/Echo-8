import assert from 'node:assert/strict';
import test from 'node:test';
import { executeScriptProgram,parseScriptProgram } from '../src/services/skill-script-program.ts';
const program={version:5,operation:'edit-text',textProjection:{result:'text',requireNoErrors:true},parameterBatch:{array:'edits',maxItems:128},rules:[{id:'length',kind:'length',metric:'hanCodePoints',minimum:4,maximum:4,severity:'error'}]};
test('v5 literal edits count the actual candidate without normalization, truncation or partial changes',async()=>{
 const parsed=parseScriptProgram(JSON.stringify(program)),signal=new AbortController().signal;
 const result=await executeScriptProgram(parsed,['甲乙。😀'],{edits:[{find:'乙。',replace:'乙𠮷丙。'}]},signal) as {text:string;measurements:{hanCodePoints:number};errorCount:number};assert.equal(result.text,'甲乙𠮷丙。😀');assert.equal(result.measurements.hanCodePoints,4);assert.equal(result.errorCount,0);
 for(const edits of [[{find:'不存在',replace:'丙'}],[{find:'甲',replace:'乙'},{find:'乙',replace:'丙'}],[{find:'',replace:'丙'}],[{find:'甲',replace:'甲'}]])await assert.rejects(executeScriptProgram(parsed,['甲乙'],{edits},signal));
 for(const version of [1,2,3,4,6])assert.throws(()=>parseScriptProgram(JSON.stringify({...program,version})));
 const abort=new AbortController();abort.abort();await assert.rejects(executeScriptProgram(parsed,['甲乙'],{edits:[]},abort.signal));
});
