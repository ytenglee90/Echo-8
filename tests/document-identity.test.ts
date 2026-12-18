import assert from 'node:assert/strict';
import test from 'node:test';
import { createId,type MessageEnvelope } from '../src/core/contracts.ts';
import { HistoryService } from '../src/core/history.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { StateStore } from '../src/core/store.ts';
import { TransactionManager } from '../src/core/transaction-manager.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import type { DocumentRevisionSnapshot,ProjectSource } from '../src/protocols/files.ts';

test('document runtime identities advance across replacements even when content revisions repeat',async()=>{
  const kernel=new ApplicationKernel([]);await kernel.start();const source=await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'),saved=await parseProject(await serializeProject(source));
  const identity=()=>kernel.router.ask<DocumentRevisionSnapshot>('system.document.revision',undefined,'core.test'),before=await identity();
  await kernel.router.dispatch('system.document.replace',saved,'core.test');const first=await identity();await kernel.router.dispatch('system.document.replace',saved,'core.test');const second=await identity();
  assert.equal(first.revision,second.revision);assert.equal(first.identity!.version,1);assert.equal(first.identity!.epoch,before.identity!.epoch+1);assert.equal(second.identity!.epoch,first.identity!.epoch+1);
});

test('a rejected document replacement cannot advance the runtime identity or publish a replacement',async()=>{
  const token=Symbol('write'),store=new StateStore(token),transactions=new TransactionManager(store,new HistoryService(),token);let events=0;
  transactions.setEventPublisher(async()=>{events++;});transactions.setPersistenceSink(()=>{throw new Error('journal unavailable');});
  const envelope:MessageEnvelope={id:createId('replace'),type:'system.document.replace',schemaVersion:1,sourcePlugin:'core.test',timestamp:Date.now(),priority:50,correlationId:'identity-test',depth:0,payload:undefined};
  await assert.rejects(transactions.replaceDocument({revision:0,namespaces:{}},{undo:[],redo:[]},envelope),/journal unavailable/u);assert.deepEqual(transactions.getDocumentIdentity(),{version:1,epoch:0});assert.equal(events,0);assert.equal(store.getDomainRevision('document'),0);
});
