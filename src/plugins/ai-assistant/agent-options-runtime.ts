import { isRecord, type CommandOutcome, type PluginContext } from '../../core/contracts.ts';
import { isAIAgentOptions, type AIAgentOptions, type AIAgentOptionsView, type AIAssistantSettingsUpdate } from '../../protocols/ai-agent.ts';
import {isCollaborationCard,type CollaborationState} from '../../protocols/ai-collaboration.ts';
import { readAISkillCatalog } from './skills-runtime.ts';
import {readAssistantConnections} from './assistant-connections.ts';

export function registerAIAgentOptions(context: PluginContext, component: unknown, options: {
  read(assistantId: string): AIAgentOptions;
  name?(assistantId:string): string|undefined;
  update(assistantId: string, next: AIAgentOptions): CommandOutcome;
  session(assistantId:string):{sessionId:string;sessionRevision:number};
  collaboration():CollaborationState;
  updateSettings(input:AIAssistantSettingsUpdate):Promise<CommandOutcome>;
}): void {
  let view: AIAgentOptionsView | undefined;
  const close = () => { context.signals.emit('ai.workflow.highlight.clear@1');view = undefined; context.ui.deactivateSurface('overlay.modal', 'ai.agent-options'); context.signals.emit('ai.agent.options.changed@1'); };
  const assistantId = (value: unknown): value is Record<string,unknown> & { assistantId: string } => isRecord(value) && typeof value.assistantId === 'string' && value.assistantId.length > 0 && value.assistantId.length <= 200;
  context.commands.register({ type: 'ai.agent.options.open@1', validate: assistantId, handle: async input => {
    view = { ...options.read(input.assistantId),...options.session(input.assistantId), collaboration:options.collaboration(),name:options.name?.(input.assistantId), assistantId: input.assistantId,section:input.section==='process'?'process':input.section==='memory'?'memory':'skills', skills: await readAISkillCatalog(context) };
    context.ui.activateSurface('overlay.modal', 'ai.agent-options', 'ai.agent.options.close@1'); context.signals.emit('ai.agent.options.changed@1');
    return {};
  } });
  context.commands.register({ type: 'ai.agent.options.close@1', handle: () => { close(); return {}; } });
  context.commands.register({ type: 'ai.agent.options.update@1', validate: (value): value is AIAgentOptions & { assistantId: string } => assistantId(value) && isAIAgentOptions(value),
    handle: async input => {
      const catalog = await readAISkillCatalog(context);
      if (input.skillIds.some(id => !catalog.some(skill => skill.id === id))) throw new Error('所选技能已不可用，请重新选择');
      const outcome = options.update(input.assistantId, { version: 1, mode: input.mode, skillIds: [...input.skillIds] });
      close(); return outcome;
    } });
  context.commands.register({type:'ai.agent.options.update@2',validate:(value):value is AIAssistantSettingsUpdate=>assistantId(value)&&isRecord(value)&&value.version===2&&isAIAgentOptions({...value,version:1})&&typeof value.name==='string'&&!!value.name.trim()&&value.name.length<=80&&Number.isSafeInteger(value.expectedSessionRevision)&&Number.isSafeInteger(value.expectedGraphRevision)&&Number.isInteger(value.concurrency)&&Number(value.concurrency)>=1&&Number(value.concurrency)<=8&&Array.isArray(value.downstreamIds)&&value.downstreamIds.length<=32&&new Set(value.downstreamIds).size===value.downstreamIds.length&&value.downstreamIds.every(id=>typeof id==='string'&&id.length<=200)&&(value.task===undefined||isRecord(value.task)&&isCollaborationCard({...value.task,id:'validation',sessionId:'validation',name:value.name,x:0,y:0,agentOptions:{version:1,mode:value.mode,skillIds:value.skillIds},memorySourceIds:[]})),handle:async input=>{
    const catalog=await readAISkillCatalog(context);if(input.skillIds.some(id=>!catalog.some(skill=>skill.id===id)))throw new Error('所选技能已不可用，请重新选择');
    const result=await options.updateSettings(input);close();return result;
  }});
  context.queries.register({ type: 'ai.agent.options@1', handle: async () => view && structuredClone({...options.read(view.assistantId),...options.session(view.assistantId),collaboration:options.collaboration(),name:options.name?.(view.assistantId),assistantId:view.assistantId,section:view.section,skills:await readAISkillCatalog(context)}) });
  context.queries.register({type:'ai.agent.connections@1',validate:(input):input is {assistantId:string;inputOffset?:number;outputOffset?:number}=>assistantId(input)&&Object.keys(input).every(key=>['assistantId','inputOffset','outputOffset'].includes(key))&&['inputOffset','outputOffset'].every(key=>input[key]===undefined||Number.isSafeInteger(input[key])&&Number(input[key])>=0&&Number(input[key])<=1000000),handle:input=>{const state=options.collaboration();return readAssistantConnections(context,state.graph,options.session(input.assistantId).sessionId,input.inputOffset,input.outputOffset,state.run);}});
  for(const type of ['node.renamed','connection.created','connection.changed','connections.deleted','group.appearance.changed','group.members.changed','history.changed'] as const)context.events.subscribe(type,()=>{if(view)context.signals.emit('ai.agent.options.changed@1');});
  context.events.subscribe('ai.skills.changed@1',()=>context.signals.emit('ai.agent.options.changed@1'));
  context.events.subscribe('ai.toolsAccess.changed@1',()=>{context.signals.emit('ai.agent.options.changed@1');context.signals.emit('ai.state.invalidated');});
  context.events.subscribe('document.replaced', close);
  context.events.subscribe('ai.collaboration.changed@1',()=>context.signals.emit('ai.agent.options.changed@1'));
  context.events.subscribe('ai.assistant.settings.saved@1',event=>context.commands.defer('ai.agent.options.applyWorkspace@1',event.payload as {assistantId:string;sessionId:string;expectedSessionRevision:number;mode:import('../../protocols/ai-agent.ts').AIAgentMode;skillIds:string[]}));
  context.commands.register({type:'ai.agent.options.applyWorkspace@1',validate:(value):value is {assistantId:string;sessionId:string;expectedSessionRevision:number;mode:import('../../protocols/ai-agent.ts').AIAgentMode;skillIds:string[]}=>assistantId(value)&&typeof value.sessionId==='string'&&Number.isSafeInteger(value.expectedSessionRevision)&&isAIAgentOptions({...value,version:1}),handle:input=>{
    let session:ReturnType<typeof options.session>;try{session=options.session(input.assistantId);}catch{return {};}
    if(session.sessionId!==input.sessionId||session.sessionRevision!==input.expectedSessionRevision)return {};
    const card=options.collaboration().graph.cards.find(card=>card.sessionId===input.sessionId),next:AIAgentOptions={version:1,mode:input.mode,skillIds:input.skillIds};
    if(card&&JSON.stringify(card.agentOptions)!==JSON.stringify(next))return {};return options.update(input.assistantId,next);
  }});
  context.queries.register({type:'ai.agent.objects@1',validate:(input):input is {query:string;offset?:number;ids:string[]}=>isRecord(input)&&typeof input.query==='string'&&input.query.length<=200&&Array.isArray(input.ids)&&input.ids.length<=160&&input.ids.every(id=>typeof id==='string'&&id.length<=200)&&Number.isSafeInteger(input.offset??0)&&Number(input.offset??0)>=0,handle:async(input)=>{
    if(!input||typeof input.query!=='string'||input.query.length>200||!Array.isArray(input.ids)||input.ids.length>160||!Number.isSafeInteger(input.offset??0)||Number(input.offset??0)<0)throw new Error('画布对象查询无效');
    const [nodes,groups]=await Promise.all([context.capabilities.request<import('../../protocols/content.ts').ContentSummary[]>('content.summaries@1'),context.capabilities.request<import('../../protocols/groups.ts').GroupRecord[]>('groups.list@1').catch(()=>[])]);
    const objects:import('../../protocols/ai-agent.ts').AIAssistantCanvasObject[]=[...nodes.map(node=>({id:node.id,title:node.title,kind:node.presentation==='text-box'?'text-box' as const:'text' as const})),...groups.map(group=>({id:group.id,title:group.title,kind:'group' as const})),...options.collaboration().graph.cards.map(card=>({id:card.id,title:card.name,kind:'assistant' as const}))];
    const query=input.query.trim().toLocaleLowerCase(),matches=objects.filter(object=>!query||object.title.toLocaleLowerCase().includes(query)),offset=input.offset??0;
    return {objects:matches.slice(offset,offset+50),selected:objects.filter(object=>input.ids.includes(object.id)),total:matches.length,...offset+50<matches.length?{nextOffset:offset+50}:{}};
  }});
  context.ui.contribute({ id: 'ai.agent-options', slot: 'overlay.modal', kind: 'view', label: '助手设置', component });
}
