import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serializeCardResult } from '../src/plugins/ai-assistant/engine/result-submission.ts';
import type { CollaborationCard } from '../src/protocols/ai-collaboration.ts';
test('only an identical redundant verdict can be normalized; conflicting, missing and unknown versions stay rejected',()=>{
 const card={outputTitles:['报告'],loop:{version:2,entryId:'w',criteriaSource:'skills',maxRounds:3}} as CollaborationCard;
 for(const passed of [true,false]){const verdict={version:1,passed,feedback:passed?'':'须返工'},value={version:1,outputs:[{body:'报告',loopVerdict:{...verdict}}],loopVerdict:verdict};assert.deepEqual(JSON.parse(serializeCardResult(value,card)),{outputs:[{body:'报告'}],loopVerdict:verdict});
  assert.throws(()=>serializeCardResult({...value,outputs:[{body:'报告',loopVerdict:{...verdict,passed:!passed,feedback:'矛盾'}}]},card),/提交参数无效/u);
  assert.throws(()=>serializeCardResult({version:1,outputs:value.outputs},card),/提交参数无效/u);
  assert.throws(()=>serializeCardResult({...value,version:99},card),/提交参数无效/u);
 }
});
