import assert from 'node:assert/strict';
import test from 'node:test';
import { cardResultTool,serializeCardResult } from '../src/plugins/ai-assistant/engine/result-submission.ts';
import type { CollaborationCard } from '../src/protocols/ai-collaboration.ts';
const card={outputTitles:['report'],loop:{version:2,entryId:'draft',criteriaSource:'skills',maxRounds:3}} as CollaborationCard;
const verdict={version:1,passed:false,feedback:'修复明确冲突。'};
test('submission v2 normalizes an explicit unanimous nested verdict without changing its decision; v1 stays strict',()=>{
 const nested={version:2,outputs:[{body:'报告',loopVerdict:verdict}]};
 assert.deepEqual(JSON.parse(serializeCardResult(nested,card)),{outputs:[{body:'报告'}],loopVerdict:verdict});
 assert.equal(nested.outputs[0]!.loopVerdict.passed,false);assert(!Object.hasOwn(nested,'loopVerdict'));
 assert.throws(()=>serializeCardResult({...nested,version:1},card),/根对象/u);
 assert.throws(()=>serializeCardResult({...nested,version:3},card));
 assert.throws(()=>serializeCardResult({...nested,loopVerdict:{...verdict,passed:true}},card));
 const pair={...card,outputTitles:['a','b']};assert.throws(()=>serializeCardResult({version:2,outputs:[{body:'a',loopVerdict:verdict},{body:'b',loopVerdict:{...verdict,feedback:'不同意见'}}]},pair));
 assert.throws(()=>serializeCardResult({version:2,outputs:[{body:'a'}]},card));
 assert.deepEqual((cardResultTool(card)!.function.parameters as {properties:{version:{enum:number[]}}}).properties.version.enum,[2]);
});
