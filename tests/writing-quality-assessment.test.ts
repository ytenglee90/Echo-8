import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assessEditorialResult } from '../scripts/lib/writing-quality-assessment.ts';
test('editorial evaluation separates a supported conclusion from a broken delivery format',()=>{
  const body='检查如下：\n```json\n{"verdict":"fail","evidence":["20:20加15分钟是20:35"]}\n```';
  const score=assessEditorialResult(body,'fail');assert.equal(score.correct,false);assert.equal(score.formatValid,false);assert.equal(score.semanticCorrect,true);
});
test('editorial evaluation accepts all three verdicts and counts a wrong conclusion',()=>{
  for(const verdict of ['pass','fail','undetermined'])assert.equal(assessEditorialResult(JSON.stringify({verdict,evidence:['原文依据']}),verdict).correct,true);
  const score=assessEditorialResult('{"verdict":"pass","evidence":["错误依据"]}','fail');assert.equal(score.formatValid,true);assert.equal(score.semanticCorrect,false);
});
test('editorial evaluation refuses multiple candidates, missing evidence, and invented verdicts',()=>{
  const block='```json\n{"verdict":"pass","evidence":["原文"]}\n```';
  for(const body of [block+'\n'+block,'{"verdict":"pass"}','{"verdict":"pass","evidence":[]}','{"verdict":"pass","evidence":[" "]}','{"verdict":"maybe","evidence":[]}','{}'])assert.equal(assessEditorialResult(body,'pass').semanticEvidenceAvailable,false);
});
