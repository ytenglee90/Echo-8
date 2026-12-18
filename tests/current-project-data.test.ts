import assert from 'node:assert/strict';
import test from 'node:test';
import { validateExternalizedApplication } from '../src/core/checkpoint-preparation.ts';
import type { PluginDefinition } from '../src/core/contracts.ts';
import { ApplicationKernel } from '../src/core/kernel.ts';
import { prepareProjectData } from '../src/core/project-data.ts';
import { parseProject,serializeProject } from '../src/plugins/import-export/codec.ts';
import { defineManifest } from '../src/plugins/manifest.ts';
import type { ProjectOpenPayload } from '../src/protocols/files.ts';

const definition:PluginDefinition={manifest:defineManifest('fixture-current','当前协议',{dataVersion:3,namespaces:['fixtureCurrent'],namespaceDomains:{fixtureCurrent:'document'}}),start(){}};
const project=():ProjectOpenPayload=>({manifest:{type:'manifest',kind:'echo-8-project',formatVersion:2,coreVersion:'0.1.0',historyMode:'none',savedAt:1,documentRevision:2,plugins:[{id:'fixture-current',version:'1.0.0',dataVersion:3,namespaces:['fixtureCurrent'],available:true}]},document:{revision:2,namespaces:{fixtureCurrent:{value:{text:'当前数据'}}}},history:{undo:[],redo:[]}});

test('current project admission rejects every other known-owner version without changing the open document or history',async()=>{
  const kernel=new ApplicationKernel([definition]);await kernel.start();
  try {
    await kernel.router.dispatch('system.document.replace',project(),'core.test');
    const before=kernel.store.snapshot(),history=kernel.history.export();
    for(const version of [1,2,4,99]) {
      const input=project();input.manifest.plugins[0].dataVersion=version;const original=structuredClone(input);
      await assert.rejects(kernel.router.dispatch('system.document.replace',input,'core.test'),/只支持当前数据版本/u);
      assert.deepEqual(input,original);assert.deepEqual(kernel.store.snapshot(),before);assert.deepEqual(kernel.history.export(),history);
    }
  }finally{await kernel.plugins.stop('fixture-current');}
});

test('current admission preserves opaque unplugged-owner records and rejects duplicate or stolen namespace claims',()=>{
  const definitions=new Map([[definition.manifest.id,definition]]),input=project();
  input.manifest.plugins.push({id:'absent',version:'9.0.0',dataVersion:99,namespaces:['foreign'],available:false});input.document.namespaces.foreign={opaque:{value:'不可丢失'}};
  const before=structuredClone(input);assert.deepEqual(prepareProjectData(input,definitions).document,input.document);assert.deepEqual(input,before);
  assert.throws(()=>prepareProjectData({...input,manifest:{...input.manifest,plugins:[...input.manifest.plugins,input.manifest.plugins[0]]}},definitions),/重复/u);
  const stolen=project();stolen.manifest.plugins[0].namespaces.push('foreign');assert.throws(()=>prepareProjectData(stolen,definitions),/不支持的命名空间/u);
});

test('native books and local checkpoints reject retired formats while the current native writer round-trips',async()=>{
  const input=project();const blob=await serializeProject({document:input.document,plugins:input.manifest.plugins});assert.deepEqual((await parseProject(blob)).document,input.document);
  await assert.rejects(parseProject(new Blob([JSON.stringify({...input.manifest,formatVersion:1})+'\n'])),/不是可识别/u);
  assert.throws(()=>validateExternalizedApplication({persistenceStorageVersion:2,application:{formatVersion:1,savedAt:1,store:{},history:{}},contentChunkIds:[],activeContentChunkIds:[]}),/Unsupported/u);
});
