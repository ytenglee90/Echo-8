import {isRecord,type PluginDocumentData} from '../../../core/contracts.ts';
import type {CollaborationQualityGate} from '../../../protocols/ai-collaboration.ts';
import {createSkillBundle} from '../skill-bundle-layout.ts';

/** Original user rules remain editable prose; importing never selects or runs this draft. */
export function legacyCheckSkill(check:CollaborationQualityGate,name='交接检查',id='content-check'){
  const bundle=createSkillBundle(id,name.slice(0,80),'按明确检查要求核对输入成果，给出依据和修改意见。',
    '# 执行步骤\n\n读取当前任务、所选资料和被检查成果，按下列原有规则检查。规则冲突或缺少依据时说明缺项，不猜测通过。\n\n## 原有检查规则\n\n'+check.criteria+
    (check.minimumHanCharacters?`\n\n每份成果至少 ${check.minimumHanCharacters} 个汉字；需要精确统计时使用实际可用的指标工具，未统计时不能声称已经达标。`:'')+
    '\n\n引用实际输入，区分确定问题和待核实项。按任务输出检查成果；循环任务由应用要求的结构返回判断。');
  bundle.files.push({path:'legacy-check.json',text:JSON.stringify(check,null,2)});
  return bundle;
}
export function migrateAssistantEngine(data:PluginDocumentData):PluginDocumentData{
  const before=data.aiCollaboration??{},next={...before};
  const graph=(value:unknown)=>{
    if(!isRecord(value)||value.version!==1||!Array.isArray(value.cards))return value;
    return {...value,cards:value.cards.map(card=>{
      if(!isRecord(card)||card.qualityGate===undefined)return card;
      const result:Record<string,unknown>={...card,legacyCheck:card.qualityGate};delete result.qualityGate;return result;
    })};
  };
  if(before.graph)next.graph=graph(before.graph);
  for(const [key,value]of Object.entries(before))if(key.startsWith('run:')&&isRecord(value)&&value.version===1){
    next[key]={...value,graph:graph(value.graph),...value.state==='running'?{paused:true,tasks:isRecord(value.tasks)?Object.fromEntries(Object.entries(value.tasks).map(([id,task])=>[id,isRecord(task)?{...task,...task.status==='running'?{status:'failed'}:{},error:'执行底座已升级，请保留成果并重新启动技能驱动流程',...isRecord(task.delivery)?{delivery:{...task.delivery,held:true}}:{}}:task])):value.tasks}:{}};
  }
  return {...data,aiCollaboration:next};
}
