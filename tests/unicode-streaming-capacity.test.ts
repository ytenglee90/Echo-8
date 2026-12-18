import assert from 'node:assert/strict';
import test from 'node:test';
import { StreamingGraphemeCounter, WritingUnitCounter, countGraphemes, countNonWhitespaceGraphemes, countWritingUnits } from '../src/services/text-metrics.ts';
import { StreamingTextStatistics } from '../src/services/streaming-text-statistics.ts';

function expected(text:string){return {graphemes:countGraphemes(text),nonWhitespaceGraphemes:countNonWhitespaceGraphemes(text),writingUnits:countWritingUnits(text),lines:text.length?text.split('\n').length:0};}

test('split astral combining marks never finalize the preceding grapheme or word early',()=>{
  for(const text of ['a\u{1D165}b','🇦🇦','a\u{1D165}\u{1D165}','😀\u200d😀'])for(let split=1;split<text.length;split++){
    const counter=new StreamingTextStatistics(false);counter.push(text.slice(0,split));counter.push(text.slice(split));assert.deepEqual(counter.finish(),expected(text));
  }
});

test('long Unicode clusters use finite segmentation state and preserve whole-text counts across random chunk boundaries',()=>{
  const marks=['\u0301','\u094d','\u093e','\u200d','\u{1D165}','\u{1F3FB}'];
  const values=['a'+marks.join('').repeat(600)+'क',('क\u094d\u200d').repeat(1600)+'क',('😀\u200d').repeat(1600)+'😀',('ᄀᄁ').repeat(1600)+'ᅡᆨ','\u0600'.repeat(1600)+'a','а'.repeat(8000),'é'.repeat(8000),'Ω'.repeat(8000),'a'+'\u0301'.repeat(16000),(' 🇦🇦 \r\n').repeat(40)];
  let seed=17;
  for(const text of values){
    const writing=new WritingUnitCounter(),counter=new StreamingGraphemeCounter(value=>writing.pushFeatures(value)),statistics=new StreamingTextStatistics(false);
    let largest=0;
    for(let offset=0;offset<text.length;){seed=(Math.imul(seed,1664525)+1013904223)>>>0;const chunk=text.slice(offset,offset+1+seed%311);offset+=chunk.length;counter.push(chunk);largest=Math.max(largest,counter.pendingUnits);statistics.push(chunk);}
    const full=expected(text);assert.deepEqual(counter.finish(),{graphemes:full.graphemes,nonWhitespaceGraphemes:full.nonWhitespaceGraphemes});assert.equal(writing.value,full.writingUnits);assert.deepEqual(statistics.finish(),full);
    assert(largest<2048,'segmentation retained a growing Unicode cluster');
  }
});

test('multi-MiB combining input is counted without retaining its full cluster',()=>{
  const counter=new StreamingGraphemeCounter();counter.push('a');const chunk='\u0301'.repeat(4096);let largest=0;
  for(let index=0;index<2048;index++){counter.push(chunk);largest=Math.max(largest,counter.pendingUnits);}
  assert.deepEqual(counter.finish(),{graphemes:1,nonWhitespaceGraphemes:1});assert(largest<=128);
});
