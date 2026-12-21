import { chromium } from '@playwright/test';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { measureEditorInput } from '../browser-performance/editor-input.ts';
import { sourceFingerprint } from '../tools/architecture-evidence.mjs';

const paths=process.argv.slice(2);
if(paths.length!==2)throw new Error('Usage: node --experimental-strip-types scripts/measure-editor-input.ts <baseline.html> <candidate.html>');
const browser=await chromium.launch({headless:true});
const results=[];
const fingerprint=sourceFingerprint();
const rounds=Number(process.env.ECHO8_INPUT_BENCHMARK_ROUNDS??1);
if(!Number.isSafeInteger(rounds)||rounds<1||rounds>5)throw new Error('Benchmark rounds must be between 1 and 5');
try {
  for(let round=0;round<rounds;round++)for(const [index,path]of paths.entries())for(const sourceUnits of [20000,262120]){
    const context=await browser.newContext({viewport:{width:1280,height:900},permissions:['clipboard-read','clipboard-write']});
    const page=await context.newPage();const errors:string[]=[];const external:string[]=[];
    page.on('pageerror',error=>errors.push(error.message));
    await context.route(/^https?:\/\//u,route=>{external.push(route.request().url());return route.abort();});
    try {
      await page.goto(pathToFileURL(resolve(path)).href);
      const row={round,build:index===0?'baseline':'candidate',path:resolve(path),...await measureEditorInput(page,sourceUnits)};
      if(errors.length||external.length)throw new Error(JSON.stringify({errors,external}));
      results.push(row);console.log(JSON.stringify(row));
    }finally{await context.close();}
  }
}finally{await browser.close();}
await mkdir('test-results',{recursive:true});
const artifacts=await Promise.all(paths.map(async path=>({path:resolve(path),sha256:createHash('sha256').update(await readFile(path)).digest('hex')})));
const summary=[...Map.groupBy(results,row=>row.build+':'+row.sourceUnits)].map(([key,rows])=>{
  const samples=rows.flatMap(row=>row.measurements),frames=samples.map(s=>s.frameMs).sort((a,b)=>a-b),sync=samples.map(s=>s.syncMs).sort((a,b)=>a-b);
  return {key,samples:samples.length,medianMs:frames[Math.floor(frames.length/2)],p95Ms:frames[Math.ceil(frames.length*.95)-1],medianSyncMs:sync[Math.floor(sync.length/2)],p95SyncMs:sync[Math.ceil(sync.length*.95)-1]};
});
await writeFile(process.env.ECHO8_INPUT_BENCHMARK_OUTPUT??'test-results/goal-completion-editor-input-comparison.json',JSON.stringify({runtime:process.version,fingerprint,unchanged:fingerprint===sourceFingerprint(),rounds,artifacts,summary,
  method:'Single-process sequential Chromium; three warmups and 12 frame-aligned keystrokes per native typing case; synchronous handler and next-frame latency; exact source readback and command barriers. Not native OS IME latency.',results},null,2));
