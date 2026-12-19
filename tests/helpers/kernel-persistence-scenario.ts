import { ApplicationKernel } from '../../src/core/kernel.ts';
import type { PersistenceStoreFactory } from '../../src/core/persistence-store.ts';
import { parseProject,serializeProject } from '../../src/plugins/import-export/codec.ts';
import { createTextNodePlugin } from '../../src/plugins/text-node/plugin.ts';
import type { ContentReadResult } from '../../src/protocols/content.ts';
import type { ProjectSource } from '../../src/protocols/files.ts';

function equal(actual: unknown, expected: unknown, message: string) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error(message);
}

/** Actual kernel recovery, run unchanged against both persistent adapters. */
export async function kernelPersistenceScenario(factory: PersistenceStoreFactory): Promise<string> {
  const create = () => new ApplicationKernel([createTextNodePlugin()], {persistenceStoreFactory:factory});
  let kernel=create();
  try {
    await kernel.start();
    equal(kernel.restoredSessionAtStartup,false,'a fresh store must not claim a restored startup session');
    const source=await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');
    source.document.namespaces['unknown-plugin']={opaque:{version:7,values:['未知插件保留',1]}};
    source.plugins.push({id:'unknown-plugin',version:'1.0.0',dataVersion:7,namespaces:['unknown-plugin'],available:false});
    await kernel.router.dispatch('system.document.replace',await parseProject(await serializeProject(source)),'core.test');
    const {id}=await kernel.router.dispatch<{id:string}>('node.create',{body:'恢复原文'},'core.test');
    await kernel.persistence.writePersonalPreference('fixture',{theme:'dark'});
    const wallClock = Date.now;
    const fixedTime = wallClock();
    try {
      Date.now=()=>fixedTime;
      await kernel.persistence.checkpoint();
      await kernel.router.dispatch('content.applyDelta',{nodeId:id,start:4,deleteCount:0,insert:'，日志中的输入',expectedRevision:1,typingSessionId:'clock-1'},'core.test');
      await kernel.persistence.barrier();
      Date.now=()=>fixedTime-1000;
      await kernel.router.dispatch('content.applyDelta',{nodeId:id,start:0,deleteCount:0,insert:'回拨时钟：',expectedRevision:2,typingSessionId:'clock-2'},'core.test');
      await kernel.persistence.barrier();
    } finally { Date.now=wallClock; }
    const expected=await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');
    await kernel.plugins.stop('text-node'); await kernel.persistence.close(); kernel.workers.dispose();
    kernel=create(); await kernel.start();
    equal(kernel.restoredSessionAtStartup,true,'an actual startup snapshot must remain distinguishable from plugin metadata writes');
    const restored=await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');
    equal(restored.document,expected.document,'document and unknown data must recover');
    equal(restored.plugins.find(p=>p.id==='unknown-plugin'),expected.plugins.find(p=>p.id==='unknown-plugin'),'unknown plugin descriptor must recover');
    equal(await kernel.persistence.readPersonalPreference('fixture'),{theme:'dark'},'personal preference must recover');
    const read=()=>kernel.capabilities.request<ContentReadResult>('content.read@1',{nodeId:id,start:0,length:100});
    equal((await read()).text,'回拨时钟：恢复原文，日志中的输入','same-millisecond and reversed clocks must not drop or reorder journal records');
    await kernel.router.dispatch('history.undo',undefined,'core.test'); equal((await read()).text,'恢复原文，日志中的输入','recovered history must undo latest sequence');
    await kernel.router.dispatch('history.undo',undefined,'core.test'); equal((await read()).text,'恢复原文','recovered history must undo previous sequence');
    await kernel.router.dispatch('history.redo',undefined,'core.test');
    await kernel.router.dispatch('history.redo',undefined,'core.test'); equal((await read()).text,'回拨时钟：恢复原文，日志中的输入','recovered history must redo');
    const valid = await kernel.persistence.createRecoveryPoint('有效备份');
    const corrupt = await kernel.persistence.createRecoveryPoint('损坏备份');
    const storage = (await factory())!;
    try {
      const record = (await storage.read<{summary:unknown;snapshot:{recordGroups:Array<{recordIds:string[];activeRecordIds:string[]}>}}>('recovery',corrupt.id))!;
      record.snapshot.recordGroups[0].recordIds.push('missing-synthetic-chunk');
      record.snapshot.recordGroups[0].activeRecordIds.push('missing-synthetic-chunk');
      await storage.write([{store:'recovery',type:'put',key:corrupt.id,value:record}]);
    } finally { await storage.close(); }
    const beforeFailure = await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test');
    const beforeHistory = await kernel.router.ask('history.state',undefined,'core.test');
    let failed = false;
    try { await kernel.router.dispatch('system.recovery.restore',{id:corrupt.id},'core.test'); } catch { failed = true; }
    equal(failed,true,'corrupt backup must reject before document replacement');
    equal((await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test')).document,beforeFailure.document,'failed recovery must preserve current document');
    equal(await kernel.router.ask('history.state',undefined,'core.test'),beforeHistory,'failed recovery must preserve history');
    await kernel.router.dispatch('content.applyDelta',{nodeId:id,start:0,deleteCount:0,insert:'恢复前临时修改',expectedRevision:(await read()).revision},'core.test');
    await kernel.router.dispatch('system.recovery.restore',{id:valid.id},'core.test');
    equal((await read()).text,'回拨时钟：恢复原文，日志中的输入','valid independent recovery remains usable after failed restore');
    return 'document, history, unknown data and preferences recovered';
  } finally { await kernel.plugins.stop('text-node'); await kernel.persistence.close(); kernel.workers.dispose(); }
}
