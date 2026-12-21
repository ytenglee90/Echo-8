import fs from 'node:fs';
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import {chromium} from '@playwright/test';

if(process.platform!=='linux')throw Error('This temporary collector is scoped to its Linux CI checkout');
const output='test-results/library-startup-diagnostic';fs.mkdirSync(output,{recursive:true});
const original=fs.readFileSync('vite.config.ts','utf8');
const instruments=new Map([
  ['src/app/HostedInfiniteCanvasApplication.tsx',source=>source+"\nperformance.mark('__echo8_hosted_entry_ready');\n"],
  ['src/app/InfiniteCanvasRuntime.tsx',source=>source.replace('    const launchSafeMode = isSafeStartRequested();',"    performance.mark('__echo8_runtime_effect');\n    const launchSafeMode = isSafeStartRequested();")],
  ['src/core/kernel.ts',source=>source
    .replace('    const persisted = await this.persistence.open(this.persistenceLaunchPolicy);', "    performance.mark('__echo8_storage_start');\n    const persisted = await this.persistence.open(this.persistenceLaunchPolicy);\n    performance.mark('__echo8_storage_ready');")
    .replace('    await this.plugins.startAutoPlugins();', "    performance.mark('__echo8_plugins_start');\n    await this.plugins.startAutoPlugins();\n    performance.mark('__echo8_plugins_ready');")],
  ['src/core/plugin-manager.ts',source=>source.replace('    for (const id of this.planAutoStart()) await this.start(id);', "    for (const id of this.planAutoStart()) { const started=performance.now(); await this.start(id); performance.measure('__echo8_plugin:'+id,{start:started,end:performance.now()}); }")],
  ['src/app/ReadyApplication.tsx',source=>source+"\nperformance.mark('__echo8_ui_module_ready');\n"],
]);
const backups=new Map([...instruments].map(([file])=>[file,fs.readFileSync(file,'utf8')]));
const grouped=original.replace("name: 'echo8-foundation',",String.raw`name: 'echo8-ai-startup', test: /[\\/]src[\\/]plugins[\\/]ai-assistant[\\/].*\.ts$/u, tags: ['$initial' as const],
        }, {
          name: 'echo8-foundation',`);
if(grouped===original)throw Error('Expected optimizer group was not found');
const reports=[];
try{
  for(const [file,transform] of instruments){const next=transform(backups.get(file));if(next===backups.get(file))throw Error('Instrumentation point missing: '+file);fs.writeFileSync(file,next);}
  for(const [label,source] of [['eager-kernel-module',original]]){
    fs.writeFileSync('vite.config.ts',source);
    const log=fs.openSync(`${output}/${label}-server.log`,'w');
    const server=spawn(process.execPath,['node_modules/vinext/dist/cli.js','dev','--port','3098'],{cwd:process.cwd(),env:{...process.env,CI:'true',PLAYWRIGHT_TEST:'true'},stdio:['ignore',log,log],detached:true});
    fs.closeSync(log);let browser;
    try{
      const deadline=Date.now()+90000;let ready=false;
      while(Date.now()<deadline){
        if(server.exitCode!==null)throw Error('Diagnostic server exited before readiness');
        try{const r=await fetch('http://localhost:3098/',{signal:AbortSignal.timeout(3000)});if(r.ok){await r.text();ready=true;break;}}catch{ /* Readiness may precede the listener. */ }
        await delay(250);
      }
      if(!ready)throw Error('Diagnostic server readiness timed out');
      browser=await chromium.launch();
      const warm=await browser.newContext();const warmPage=await warm.newPage();
      await warmPage.goto('http://localhost:3098/');
      await warmPage.getByRole('region',{name:'Echo-8 书库'}).waitFor({timeout:30000});
      await warmPage.getByRole('region',{name:'Echo-8 书库'}).press('Escape');
      await warmPage.getByRole('button',{name:'新建文本',exact:true}).click();
      await warmPage.locator('.text-node-card').getByRole('paragraph').dblclick({position:{x:60,y:60}});
      await warmPage.locator('.editor-writing-area').fill('启动诊断');
      await warmPage.waitForLoadState('networkidle');await warm.close();
      const contexts=await Promise.all(Array.from({length:14},()=>browser.newContext()));
      const pages=await Promise.all(contexts.map(c=>c.newPage()));
      const client=await contexts[0].newCDPSession(pages[0]),requests=new Map(),network=[];
      await client.send('Network.enable');
      client.on('Network.responseReceived',e=>requests.set(e.requestId,e.response.url));
      client.on('Network.loadingFinished',e=>network.push({url:requests.get(e.requestId),bytes:e.encodedDataLength}));
      await client.send('Profiler.enable');await client.send('Profiler.start');
      const errors=[];
      const measurements=await Promise.all(pages.map(async(page,index)=>{
        page.on('pageerror',e=>errors.push({index,message:e.message}));
        const started=performance.now();await page.goto('http://localhost:3098/');const loaded=performance.now();
        try{
          await page.getByRole('region',{name:'Echo-8 书库'}).waitFor({state:'visible',timeout:30000});
          const libraryMs=performance.now()-loaded;
          const stages=await page.evaluate(()=>performance.getEntries().filter(e=>e.name.startsWith('__echo8_')).map(e=>({name:e.name,start:e.startTime,duration:e.duration})));
          const resources=await page.evaluate(()=>performance.getEntriesByType('resource').map(e=>({name:e.name,start:e.startTime,duration:e.duration,bytes:e.transferSize})));
          return {index,loadMs:loaded-started,libraryMs,stages,resources:index===0?resources:undefined,workspaceMounted:await page.locator('.canvas-host').count()};
        }catch(error){return {index,loadMs:loaded-started,error:error.message,body:(await page.locator('body').innerText()).slice(0,600)};}
      }));
      const {profile}=await client.send('Profiler.stop');fs.writeFileSync(`${output}/${label}-cpu.json`,JSON.stringify(profile));
      const nodes=new Map(profile.nodes.map(n=>[n.id,n])),cost=new Map();
      for(let i=0;i<profile.samples.length;i++){const id=profile.samples[i];cost.set(id,(cost.get(id)??0)+profile.timeDeltas[i]);}
      const report={label,git:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),node:process.version,chromium:browser.version(),configSha256:createHash('sha256').update(source).digest('hex'),measurements,errors,
        withinBudget:measurements.every(r=>!r.error&&r.libraryMs<5000&&r.workspaceMounted===0),
        largestResources:network.sort((a,b)=>b.bytes-a.bytes).slice(0,12),
        cpuSelf:[...cost].sort((a,b)=>b[1]-a[1]).slice(0,25).map(([id,micros])=>({ms:micros/1000,...nodes.get(id).callFrame}))};
      reports.push(report);fs.writeFileSync(`${output}/${label}.json`,JSON.stringify(report,null,2));
      console.log(JSON.stringify({diagnosticOnly:true,label,withinBudget:report.withinBudget,libraryMs:measurements.map(r=>r.libraryMs??r.error)}));
    }finally{
      await browser?.close();
      if(server.pid){
        try{process.kill(-server.pid,'SIGTERM');}catch(error){if(error.code!=='ESRCH'){console.error(error);process.exitCode=1;}}
        if(server.exitCode===null)await Promise.race([once(server,'exit'),delay(5000)]);
        try{process.kill(-server.pid,'SIGKILL');}catch(error){if(error.code!=='ESRCH'){console.error(error);process.exitCode=1;}}
      }
    }
  }
}finally{fs.writeFileSync('vite.config.ts',original);for(const [file,source] of backups)fs.writeFileSync(file,source);fs.writeFileSync(`${output}/comparison.json`,JSON.stringify(reports,null,2));}
console.log('Diagnostic collection completed; full canonical verification remains mandatory.');
