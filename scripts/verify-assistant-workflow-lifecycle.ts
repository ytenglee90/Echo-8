import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {verifyWorkflowLifecycle,verifyWorkflowCancellation} from './lib/assistant-workflow-lifecycle.ts';
import type {StressFixture} from './lib/assistant-workflow-stress.ts';
const directory='artifacts/assistant-workflow-lifecycle';await mkdir(directory,{recursive:true});
const fixture=JSON.parse(await readFile('artifacts/assistant-engine-repairs/bulk-fixture.json','utf8')) as StressFixture;fixture.book=new Uint8Array(await readFile('artifacts/assistant-engine-repairs/超级复杂流程-批量创建.e8'));
const start=Date.now(),lifecycle=await verifyWorkflowLifecycle(fixture,value=>console.log(JSON.stringify(value)));await writeFile(directory+'/超级复杂流程-暂停重试恢复完成.e8',lifecycle.book);
const cancellation=await verifyWorkflowCancellation(fixture);await writeFile(directory+'/超级复杂流程-取消现场.e8',cancellation.book);
const report={version:1,mode:'production-kernel-deterministic-model',elapsedMs:Date.now()-start,lifecycle:{...lifecycle,book:undefined},cancellation:{...cancellation,book:undefined}};await writeFile(directory+'/kernel-report.json',JSON.stringify(report,null,2));console.log(JSON.stringify({passed:true,cards:lifecycle.report.cards,calls:lifecycle.calls.length,outputs:lifecycle.report.outputs,checkpoints:lifecycle.checkpoints.length,cancelled:cancellation.cancelled}));
