import assert from 'node:assert/strict';
import test from 'node:test';
import { replayApplication,type PersistedApplication } from '../src/core/persistence.ts';
import type { TransactionCommitRecord } from '../src/protocols/state.ts';

const baseline=():PersistedApplication=>({formatVersion:1,savedAt:1000,journalPosition:{version:1,through:0},
  store:{formatVersion:1,document:{revision:0,namespaces:{}},workspace:{revision:0,namespaces:{}}},history:{undo:[],redo:[]}});
const record=(sequence:number,id:string,timestamp:number):TransactionCommitRecord&{persistenceSequence:number}=>({
  id,timestamp,persistenceSequence:sequence,label:id,sourceMessageId:id,historyAction:'none',
  forward:[{op:'set',domain:'document',namespace:'fixture',key:'last',value:id}],inverse:[],
});
test('local journal sequence wins over reversed clocks and random identifier ordering',()=>{
  const result=replayApplication(baseline(),[record(2,'a',5),record(1,'z',1000)]);
  assert.equal(result.store.document.namespaces.fixture.last,'a');
  const legacy=baseline();delete legacy.journalPosition;
  const first=record(1,'legacy-first',1),second=record(2,'legacy-next',2);
  const {persistenceSequence:_first,...oldFirst}=first,{persistenceSequence:_second,...oldSecond}=second;
  assert.equal(_first,1);assert.equal(_second,2);
  assert.equal(replayApplication(legacy,[oldSecond,oldFirst]).store.document.namespaces.fixture.last,'legacy-next');
});
test('unknown journal positions, invalid or duplicate sequences fail before replay',()=>{
  for(const sequence of [-1,0,1.5,NaN])assert.throws(()=>replayApplication(baseline(),[record(sequence,'bad',10)]),/journal sequence/u);
  assert.throws(()=>replayApplication(baseline(),[record(1,'a',10),record(1,'b',20)]),/journal sequence/u);
  const future=baseline();future.journalPosition={version:2,through:0} as unknown as PersistedApplication['journalPosition'];
  assert.throws(()=>replayApplication(future,[]),/journal position/u);
});
