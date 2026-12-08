import assert from 'node:assert/strict';
import test from 'node:test';
import {createConnectionsPlugin} from '../src/plugins/connections/model.ts';
import {isTitleConnection,normalizeAssistantConnectionV2,type ConnectionRecord} from '../src/protocols/connections.ts';
import {migrateCollaborationLinksV2} from '../src/plugins/ai-assistant/collaboration-link-migration.ts';
import {collaborationDependencies,type CollaborationGraph} from '../src/protocols/ai-collaboration.ts';

test('link-rule migration preserves ordinary connections and all assistant labels, colours and identities',async()=>{
  const ordinary:ConnectionRecord={id:'ordinary',from:{nodeId:'n1',side:'right'},to:{nodeId:'n2',side:'left'},titleRoute:false,label:'原线',lineColor:'#123456',labelWidth:220,labelHeight:60,revision:4,createdAt:3};
  const input:ConnectionRecord={...ordinary,id:'input',to:{nodeId:'assistant',kind:'assistant',side:'left'}};
  const task:ConnectionRecord={...ordinary,id:'task',from:{nodeId:'assistant',kind:'assistant',side:'right'},to:{nodeId:'next',kind:'assistant',side:'left'},titleRoute:true};
  // Undo can restore an old standard patch verbatim. Its visible/semantic style must follow current objects.
  assert.equal(isTitleConnection(input),true);assert.equal(isTitleConnection(task),false);assert.equal(input.titleRoute,false);assert.equal(task.titleRoute,true);
  const data={connections:{ordinary,input,task},connectionJunction:{},connectionAppearance:{sentinel:'keep'}};
  const migrated=await createConnectionsPlugin().migrations!.find(m=>m.from===15)!.migrate(data);
  assert.deepEqual(migrated.connections!.ordinary,ordinary);assert.deepEqual(data.connections.input,input);
  for(const id of ['input','task']){const next=migrated.connections![id] as ConnectionRecord,old=data.connections[id as 'input'|'task'];assert.equal(next.id,old.id);assert.equal(next.label,old.label);assert.equal(next.lineColor,old.lineColor);assert.equal(next.labelWidth,old.labelWidth);assert.equal(next.titleRoute,id==='input');}
  assert.deepEqual((await createConnectionsPlugin().migrations!.find(m=>m.from===15)!.migrate(migrated)),migrated);
  assert.equal(normalizeAssistantConnectionV2(ordinary),ordinary);
});

test('AI binding migration keeps old payloads and pauses active work without inventing group task dependencies',()=>{
  const card=(id:string)=>({id,sessionId:id,name:id,x:0,y:0,instruction:'任务',inputNodeIds:[],memorySourceIds:[],upstreamIds:[],outputTitles:['成果'],autoPublish:true,agentOptions:{version:1 as const,mode:'auto' as const,skillIds:[]}});
  const graph:CollaborationGraph={version:1,revision:3,concurrency:2,cards:[{...card('a'),objectBindings:{version:1,inputGroupIds:[],insertionGroupIds:[],outputGroupId:'g'}},{...card('b'),objectBindings:{version:1,inputGroupIds:['g'],insertionGroupIds:[]}}]};
  assert.deepEqual(collaborationDependencies(graph,graph.cards[1]!),[]);
  const source={aiCollaboration:{graph,canvasBindings:{version:1,custom:'keep',values:{input:{id:'i',from:'n',to:'a',line:'solid'},task:{id:'t',from:'a',to:'b',line:'dashed'},output:{id:'o',from:'a',to:'g',line:'solid'}}},'run:r':{version:1,state:'running',paused:false,tasks:{sentinel:'keep'}},unknown:{keep:true}}};
  const migrated=migrateCollaborationLinksV2(source),bindings=migrated.aiCollaboration!.canvasBindings as typeof source.aiCollaboration.canvasBindings;
  assert.equal(bindings.version,2);assert.equal(bindings.values.input.line,'dashed');assert.equal(bindings.values.task.line,'solid');assert.equal(bindings.values.output.line,'dashed');assert.equal(bindings.custom,'keep');
  assert.deepEqual(migrated.aiCollaboration!.graph,graph);assert.deepEqual(migrated.aiCollaboration!.unknown,{keep:true});assert.equal((migrated.aiCollaboration!['run:r'] as {paused:boolean}).paused,true);assert.equal(source.aiCollaboration['run:r'].paused,false);
  assert.deepEqual(migrateCollaborationLinksV2(migrated),migrated);
  const future={...source,aiCollaboration:{...source.aiCollaboration,'run:future':{version:99,state:'running',opaque:'keep raw'}}};assert.deepEqual(migrateCollaborationLinksV2(future).aiCollaboration!['run:future'],future.aiCollaboration['run:future']);
});

test('legacy routed material links migrate together while mixed ordinary networks remain intact',async()=>{
  const edge=(id:string,from:ConnectionRecord['from'],to:ConnectionRecord['to']):ConnectionRecord=>({id,from,to,label:'原标签',labelWidth:200,labelHeight:50,revision:2,createdAt:1,titleRoute:false});
  const a=edge('a',{nodeId:'n',side:'right'},{nodeId:'j',kind:'junction',side:'left'}),b=edge('b',{nodeId:'j',kind:'junction',side:'right'},{nodeId:'assistant',kind:'assistant',side:'left'});
  const migrate=createConnectionsPlugin().migrations!.find(m=>m.from===15)!.migrate;
  const source={connections:{a,b},connectionJunction:{j:{id:'j',x:100,y:200,revision:1}}},converted=await migrate(source);
  assert.equal((converted.connections!.a as ConnectionRecord).titleRoute,true);assert.equal((converted.connections!.b as ConnectionRecord).titleRoute,true);assert.deepEqual(converted.connectionJunction,source.connectionJunction);
  const ordinary=edge('c',{nodeId:'j',kind:'junction',side:'right'},{nodeId:'other-node',side:'left'}),mixed={...source,connections:{a,b,c:ordinary}};
  assert.deepEqual(await migrate(mixed),mixed);
});
