/** Offline summary of preserved real-provider runs; never loads a provider or sends requests. */
import assert from 'node:assert/strict';
import {readdir,readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import {ApplicationKernel} from '../src/core/kernel.ts';
import {createTextNodePlugin} from '../src/plugins/text-node/plugin.ts';
import {parseProject} from '../src/plugins/import-export/codec.ts';
import {safeLocalFilename} from '../src/protocols/files.ts';
import type {CollaborationState} from '../src/protocols/ai-collaboration.ts';
import type {CollaborationLedger} from '../src/protocols/ai-collaboration-execution.ts';

interface LiveReport {
  model:{model:string};passed:boolean;error?:string;recovery?:string;
  operatorPolicy?:{maxTokens:number};
  requests:Array<{httpStatus?:number;finishes?:string[]}>;
  state?:CollaborationState;configuration?:CollaborationState['graph'];run?:CollaborationState['run'];
}
const root=resolve(process.argv[2]??'artifacts/debug');
const runs:Array<{directory:string;model:string;passed:boolean;unattendedPassed:boolean;contentReady:boolean;operatorResume:boolean;operatorBudget?:number;budget?:{maxTokens:number;usedTokens:number;reservedTokens:number;requests:number};requests:number;http:Record<string,number>;error?:string;flowCompleted:boolean;configuredTasks:number;emptyInstructions:number;publishedProse:number;wrappedProseOutputs:number;proseHanCharacters:number;outputs:Array<{role:string;title:string;file:string;hanCharacters:number;prose:boolean}>}>=[];
const app=new ApplicationKernel([createTextNodePlugin()],{persistenceLaunchPolicy:'memory-only'});
await app.start();
try{
  for(const directory of (await readdir(root)).filter(name=>/^manager-novel-live-\d+(?:-resume)?$/u.test(name)).sort()){
    const path=join(root,directory),raw=await readFile(join(path,'report.json'),'utf8').catch(()=>undefined);if(!raw)continue;
    const report=JSON.parse(raw) as LiveReport;
    const state=report.state??{graph:report.configuration!,run:report.run};
    const graph=state.graph,run=state.run;
    const http:Record<string,number>={};for(const request of report.requests){const status=String(request.httpStatus??'not-returned');http[status]=(http[status]??0)+1;}
    const summary:typeof runs[number]={directory,model:report.model.model,passed:report.passed,unattendedPassed:false,contentReady:false,operatorResume:!!report.recovery,operatorBudget:report.operatorPolicy?.maxTokens,requests:report.requests.length,http,error:report.error?.slice(0,1000),flowCompleted:run?.state==='completed',configuredTasks:graph?.cards.length??0,emptyInstructions:graph?.cards.filter(card=>!card.instruction.trim()).length??0,publishedProse:0,wrappedProseOutputs:0,proseHanCharacters:0,outputs:[]};
    if(run){
      const book=await readFile(join(path,'真实流程现场.e8'));
      const source=await parseProject(new Blob([book]));
      const ledger=source.document.namespaces.aiCollaboration?.['execution:'+run.id] as CollaborationLedger|undefined;
      if(ledger)summary.budget={maxTokens:ledger.policy.maxTokens,usedTokens:ledger.usedTokens,reservedTokens:ledger.reservedTokens,requests:ledger.requests};
      await app.router.dispatch('system.document.replace',source,'core.test');
      await mkdir(join(path,'published'),{recursive:true});
      for(const card of run.graph.cards){
        const prose=card.agentOptions.skillIds.some(id=>['builtin/fiction-longform','builtin/prose-writing'].includes(id));
        for(const output of run.tasks[card.id]!.outputs){
          let body='';for(let start=0;start<output.length;start+=8192)body+=(await app.capabilities.request<{text:string}>('content.read@1',{nodeId:output.id,start,length:Math.min(8192,output.length-start)})).text;
          assert.equal(body.length,output.length);
          const file='published/'+String(summary.outputs.length+1).padStart(3,'0')+'-'+safeLocalFilename(output.title)+'.txt';
          await writeFile(join(path,file),body);
          const hanCharacters=[...body.matchAll(/\p{Script=Han}/gu)].length;
          if(prose)try{const value=JSON.parse(body.trim().replace(/^```(?:json)?\s*\r?\n([\s\S]*?)\r?\n```$/iu,'$1'));if(Array.isArray(value?.outputs)&&value.outputs.some((item:unknown)=>typeof item==='object'&&item!==null&&'body'in item))summary.wrappedProseOutputs++;}catch{/* Plain chapter prose. */}
          summary.outputs.push({role:card.name,title:output.title,file,hanCharacters,prose});
          if(prose){summary.publishedProse++;summary.proseHanCharacters+=hanCharacters;}
        }
      }
    }
    summary.contentReady=summary.flowCompleted&&summary.proseHanCharacters>=20000&&summary.wrappedProseOutputs===0;
    summary.unattendedPassed=summary.passed&&summary.contentReady&&!summary.operatorResume;
    runs.push(summary);
  }
}finally{for(const plugin of app.plugins.list().reverse())if(plugin.status==='active')await app.plugins.stop(plugin.id);}
const totals={requests:runs.reduce((sum,run)=>sum+run.requests,0),reportedPassed:runs.filter(run=>run.passed).length,flowCompleted:runs.filter(run=>run.flowCompleted).length,unattendedPassed:runs.filter(run=>run.unattendedPassed).length,runs:runs.length};
await writeFile(join(root,'manager-novel-live-summary.json'),JSON.stringify({version:1,source:'Offline inspection of actual HTTP audit reports and preserved books, no model calls.',counting:'Actual saved chapter body Unicode Script=Han; excludes outlines and reviews. Different novels and resumed copies are never summed into a claimed book length.',totals,runs},null,2));
console.log(JSON.stringify({totals,runs:runs.map(run=>({directory:run.directory,requests:run.requests,http:run.http,flowCompleted:run.flowCompleted,proseChapters:run.publishedProse,proseHanCharacters:run.proseHanCharacters}))}));
