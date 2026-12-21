import { isRecord,type PluginContext } from '../../core/contracts.ts';
import type { ConnectionRecord } from '../../protocols/connections.ts';

export function registerConnectionControlEditor(context:PluginContext,component:unknown,read:()=>Record<string,ConnectionRecord>){
  let id:string|undefined;
  const close=()=>{id=undefined;context.ui.deactivateSurface('overlay.modal','connections.control-dialog');context.signals.emit('connections.controlEditor.changed@1');};
  context.commands.register({type:'connection.properties.open@1',validate:(value):value is {id:string}=>isRecord(value)&&typeof value.id==='string'&&value.id.length>0&&value.id.length<=200,handle:input=>{
    if(!read()[input.id])throw new Error('连线已不存在');id=input.id;context.ui.activateSurface('overlay.modal','connections.control-dialog','connection.properties.close@1');context.signals.emit('connections.controlEditor.changed@1');return {};
  }});
  context.commands.register({type:'connection.properties.close@1',handle:()=>{close();return {};}});
  context.queries.register({type:'connection.properties@1',handle:()=>id?read()[id]:undefined});
  context.events.subscribe('document.replaced',close);
  context.events.subscribe('connections.deleted',()=>{if(id&&!read()[id])close();});
  context.resources.track('other',close);
  context.ui.contribute({id:'connections.control-dialog',slot:'overlay.modal',kind:'view',label:'连线属性',component});
}
