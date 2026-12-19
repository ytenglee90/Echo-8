import assert from 'node:assert/strict';
import test from 'node:test';
import { planLiveMarkdown,planMarkdownSnapshot } from '../src/plugins/editor/markdown-plan.ts';

test('incremental Markdown plans equal fresh parsing across fence, newline and Unicode changes',()=>{
  let text='# 标题\n正文 **加粗** 👩‍🚀\n```ts\nconst x = 1\n```\n- [ ] 任务\n尾行';
  let previous=planMarkdownSnapshot(text),seed=17;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed;};
  const inserts=['字','\n','```','~~~','**','👩‍🚀','\u0301','- [x] ','> ',''];
  for(let iteration=0;iteration<1000;iteration++){
    const at=random()%(text.length+1),remove=random()%Math.min(9,text.length-at+1);
    text=text.slice(0,at)+inserts[random()%inserts.length]+text.slice(at+remove);
    previous=planMarkdownSnapshot(text,previous);
    assert.deepEqual(previous.lines.map(line=>line.plan),planLiveMarkdown(text),'edit '+iteration);
  }
});

test('unchanged Markdown lines preserve syntax plans and mounted work stays bounded for extreme text',()=>{
  const source=Array.from({length:8000},(_,n)=>`段落 **${n}**`).join('\n');
  const before=planMarkdownSnapshot(source),after=planMarkdownSnapshot(source+'末尾',before);
  assert.equal(after.lines.length,before.lines.length);
  assert.ok(after.lines.slice(0,-1).every((line,index)=>line.plan===before.lines[index].plan));
  const pathological='a'+'\u0301'.repeat(262143);
  assert.equal(planLiveMarkdown(pathological)[0].end,pathological.length);
});
