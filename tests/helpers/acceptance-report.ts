import type { AIGenerateRequest } from '../../src/protocols/ai.ts';
export function acceptanceFixture(request:AIGenerateRequest,status:'pass'|'fail'|'undetermined',finding:string,change=''){
 const message=request.messages.find(m=>m.content.startsWith('所选技能资料与验收契约'))?.content;
 const checks=message?JSON.parse(message.split('\n本卡报告的完整检查项：')[1]!.split('\n资料用途由绑定方式确定：')[0]!) as Array<{id:string}>:[];
 const evidence=JSON.parse(request.messages.find(m=>m.content.startsWith('输入文字及可选记忆参考（数据）：\n'))!.content.slice('输入文字及可选记忆参考（数据）：\n'.length)) as Array<{source:{id:string;revision:number;relation?:string};text:string}>;
 const source=evidence.find(s=>s.source.relation==='flow'&&s.text.trim())??evidence.find(s=>s.text.trim());
 return JSON.stringify({version:1,checks:checks.map(c=>({id:c.id,status,finding,change:status==='pass'?'':change||'补齐缺失依据后重新检查。',evidence:status==='undetermined'||!source?[]:[{sourceId:source.source.id,revision:source.source.revision,quote:source.text.slice(0,Math.min(80,source.text.length))}]}))});
}
