/** Recompute exact outcomes from saved synthetic observations, outside the model. */
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GOAL_HOLDOUTS, gradeGoalHoldout, type GoalObservation } from '../tests/fixtures/agent-goal-holdout.ts';
import type { AIConversationTask } from '../src/protocols/ai-conversation.ts';

const paths=process.argv.slice(2).filter(p=>!p.startsWith('--'));
if(!paths.length)throw new Error('Pass the original full report and any separate regression reports');
const rubricHash=createHash('sha256').update(JSON.stringify(GOAL_HOLDOUTS)).digest('hex');
type Entry={id:string;prompt:string;observation?:GoalObservation;task?:AIConversationTask;undoRedo?:boolean;error?:string};
const latest=new Map<string,{file:string;pass:boolean}>();
const runs=[];
for(const file of paths){
  const report=JSON.parse(await readFile(file,'utf8')) as {rubricHash:string;cases:Entry[];requests:unknown[];errors:string[]};
  if(report.rubricHash!==rubricHash)throw new Error('Frozen rubric changed: '+file);
  const ids=new Set<string>(),sessions=new Set<string>();
  const checked=report.cases.map(entry=>{
    const goal=GOAL_HOLDOUTS.find(g=>g.id===entry.id);
    if(!goal||ids.has(entry.id)||goal.prompt!==entry.prompt)throw new Error('Case identity mismatch: '+file);
    ids.add(entry.id);if(entry.task){if(sessions.has(entry.task.sessionId)||entry.task.prompt!==goal.prompt)throw new Error('Tasks are not isolated: '+file);sessions.add(entry.task.sessionId);}
    const checks=entry.observation?gradeGoalHoldout(goal,entry.observation):[];
    const goalPass=checks.length===goal.checks.length&&checks.every(c=>c.pass);
    const acceptancePass=entry.task?.status==='completed'&&(!goal.changed||!entry.task.modelAssisted||entry.task.goalAudit?.version===1&&entry.task.goalAudit.status==='complete');
    const historyPass=!goal.changed||entry.undoRedo===true;
    const pass=Boolean(goalPass&&acceptancePass&&historyPass&&!entry.error&&!report.errors.length);
    latest.set(goal.id,{file,pass});
    return {id:goal.id,goalPass,acceptancePass,historyPass,pass,repairRounds:entry.task?.goalAudit?.round??0};
  });
  runs.push({file,cases:checked.length,goalPass:checked.filter(c=>c.goalPass).length,acceptancePass:checked.filter(c=>c.acceptancePass).length,
    strictPass:checked.filter(c=>c.pass).length,requests:report.requests.length,pageErrors:report.errors,checked});
}
const audit={version:1,rubricHash,runs,regressionCoverage:{cases:latest.size,passed:[...latest.values()].filter(c=>c.pass).length,
  caveat:'Latest per-case development regression coverage; this is not a new 30-case independent run score.'}};
const output=process.argv.find(p=>p.startsWith('--output='))?.slice(9)??'local-data/goal-evaluation-audit.json';
await writeFile(output,JSON.stringify(audit,null,2));
console.log(JSON.stringify(audit));
if(runs.some(r=>r.pageErrors.length)||latest.size!==30||[...latest.values()].some(c=>!c.pass))process.exitCode=1;
