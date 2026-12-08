import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createStressFixture,StressOracle,stressKernel,dispatch,state,waitState,stop,bookBytes,openBook,verifyStressCompletion,refOf,type StressFixture} from './lib/assistant-workflow-stress.ts';

const directory=resolve(process.argv.find(arg=>arg.startsWith('--output='))?.slice('--output='.length)??'artifacts/assistant-workflow-stress');
await mkdir(directory,{recursive:true});
const small=process.argv.includes('--small'),start=Date.now();
const fixture=process.argv.includes('--reuse')?{...JSON.parse(await readFile(resolve(directory,'fixture.json'),'utf8')) as StressFixture,book:new Uint8Array(await readFile(resolve(directory,'超级复杂流程-运行前.e8')))}:await createStressFixture({...small?{lanes:1,backgroundNodes:100,ordinaryLinks:100,largeCharacters:10000}:{},log:s=>console.log(s)});
await writeFile(resolve(directory,small?'smoke-before.e8':'超级复杂流程-运行前.e8'),fixture.book);
await writeFile(resolve(directory,small?'smoke-fixture.json':'fixture.json'),JSON.stringify({...fixture,book:undefined},null,2));
console.log(JSON.stringify({stage:'fixture',cards:fixture.specs.length,nodes:fixture.initialNodes,connections:fixture.initialConnections,bytes:fixture.book.length}));
const oracle=new StressOracle(fixture.specs,{delayMs:5});const kernel=await stressKernel(oracle);
const progress=setInterval(()=>{void state(kernel).then(s=>console.log(JSON.stringify({stage:'running',calls:oracle.calls.length,active:oracle.active,state:s.run?.state,paused:s.run?.paused,statuses:Object.values(s.run?.tasks??{}).reduce<Record<string,number>>((a,t)=>({...a,[t.status]:(a[t.status]??0)+1}),{}),last:oracle.calls.slice(-2).map(c=>c.ref)})));},10000);
try{
  await openBook(kernel,fixture.book);await dispatch(kernel,'ai.collaboration.start@1');
  await waitState(kernel,s=>s.run?.state==='completed',1200000);
  const report=await verifyStressCompletion(kernel,fixture,oracle);
  const completed=await bookBytes(kernel);await writeFile(resolve(directory,small?'smoke-after.e8':'超级复杂流程-运行完成.e8'),completed);
  const before=await state(kernel);await openBook(kernel,completed);const after=await state(kernel);assert.deepEqual(after.run,before.run,'Completed run changed on reopen');
  const final={version:1,mode:'deterministic-model-production-engine',elapsedMs:Date.now()-start,bytesBefore:fixture.book.length,bytesAfter:completed.length,reopened:true,...report,calls:oracle.calls};
  await writeFile(resolve(directory,small?'smoke-report.json':'report.json'),JSON.stringify(final,null,2));console.log(JSON.stringify({...final,calls:oracle.calls.length,outputManifest:undefined,ledger:undefined}));
}catch(error){const s=await state(kernel);await writeFile(resolve(directory,small?'smoke-failure.json':'failure.json'),JSON.stringify({error:String(error),calls:oracle.calls,state:s},null,2));await writeFile(resolve(directory,small?'smoke-failure.e8':'超级复杂流程-失败现场.e8'),await bookBytes(kernel));console.error('failed calls',oracle.calls.length,'last',oracle.calls.slice(-6).map(c=>({ref:c.ref,ordinal:c.ordinal})));for(const card of s.graph.cards){const task=s.run?.tasks[card.id];if(task?.status==='failed')console.error(refOf(card),task.error);}throw error;
}finally{clearInterval(progress);await stop(kernel);}
