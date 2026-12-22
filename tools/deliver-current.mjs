import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { githubClient } from './lib/github-delivery.mjs';
import { git, readJson, workspaceDigest } from './lib/delivery-evidence.mjs';
import { deliveryFiles, parseDeliveryArgs, submitDeliveryPull, validateGate, validateProtection, waitForVerification } from './lib/delivery-operation.mjs';

const options=parseDeliveryArgs(process.argv.slice(2)), root=path.resolve('test-results/delivery-operations');fs.mkdirSync(root,{recursive:true});
assert.ok(fs.realpathSync(root).startsWith(fs.realpathSync(process.cwd())+path.sep),'Delivery journal leaves workspace');
assert.equal(readJson('package.json').name,'echo-8-infinite-canvas');
const repo=git('remote','get-url','origin').replace(/\.git$/u,'').match(/github\.com[:/]([^/]+\/[^/]+)$/u)?.[1];assert.ok(repo);
const client=githubClient(),base=`/repos/${repo}`,pnpm=process.env.npm_execpath;assert.match(pnpm??'',/pnpm/iu,'Use pnpm run deliver:current');
const lock=path.join(root,'active.lock');
if(fs.existsSync(lock)){
  assert.ok(!fs.lstatSync(lock).isSymbolicLink());
  const previous=readJson(lock);let running=true;
  assert.ok(Number.isSafeInteger(previous.pid)&&previous.pid>0);
  try{process.kill(previous.pid,0);}catch(error){if(error.code==='ESRCH')running=false;else throw error;}
  assert.ok(!running,'Another delivery process owns this workspace');fs.rmSync(lock);
}
fs.writeFileSync(lock,JSON.stringify({pid:process.pid,startedAt:new Date().toISOString()}),{flag:'wx'});
let operation,file;
const save=()=>{const pending=file+'.pending';fs.writeFileSync(pending,JSON.stringify(operation,null,2));fs.renameSync(pending,file);};
const note=(phase,value={})=>{operation.phase=phase;operation.updatedAt=new Date().toISOString();const text=JSON.stringify({phase,...value});operation.metrics.outputBytes=(operation.metrics.outputBytes??0)+Buffer.byteLength(text+'\n');save();console.log(text);};
try{
  validateProtection(await client.api(`${base}/branches/main/protection`));
  if(options.resume){
    file=path.resolve(options.resume);assert.ok(file.startsWith(root+path.sep)&&file.endsWith('.json'),'Resume only a workspace delivery operation');
    assert.ok(!fs.lstatSync(file).isSymbolicLink());
    operation=readJson(file);assert.equal(operation.version,1);assert.equal(operation.repo,repo);
    assert.ok([operation.head,operation.mergeCommit].includes(git('rev-parse','HEAD')),'Frozen source changed; start a new operation');
    assert.equal(git('status','--porcelain'),'','Resume requires its clean frozen checkout');
    if(operation.status==='completed'){console.log(JSON.stringify(operation.result));process.exitCode=0;}
  }else{
    file=path.join(root,new Date().toISOString().replace(/[:.]/gu,'-')+'.json');
    operation={version:1,repo,startedAt:new Date().toISOString(),status:'running',options,metrics:{},phase:'prepare'};
    save();
    if(!options.pr){
      assert.equal(git('diff','--cached','--name-only'),'','Existing staged work must be handled separately');
      const changed=git('ls-files','--modified','--deleted','--others','--exclude-standard','-z').split('\0').filter(Boolean);
      const files=deliveryFiles(options.files,[...new Set(changed)]),frozen=workspaceDigest();
      if(git('branch','--show-current')==='main')git('switch','-c','improve/delivery-'+Date.now());
      assert.ok(git('branch','--show-current')!=='main');
      git('add','--all','--',...files);git('commit','-m',options.message);
      assert.equal(workspaceDigest(),frozen,'Inputs changed during commit');operation.files=files;
      note('committed',{commit:git('rev-parse','HEAD'),files:files.length});
    }else assert.equal(git('status','--porcelain'),'','Existing PR delivery requires a clean checkout');
    operation.head=git('rev-parse','HEAD');operation.branch=git('branch','--show-current');save();
    if(options.pr){operation.pr=Number(options.pr);const pr=await client.api(`${base}/pulls/${operation.pr}`);operation.url=pr.html_url;save();}
  }
  if(operation.status!=='completed'){
    if(!operation.pr){
      assert.equal(git('rev-parse','HEAD'),operation.head);assert.equal(git('branch','--show-current'),operation.branch);
      assert.equal(git('status','--porcelain'),'','Submission requires its frozen clean checkout');
      const request=operation.options,body=request['body-file']?fs.readFileSync(request['body-file'],'utf8'):'Deliver the frozen current changes through the mandatory architecture gate. Reuse requires complete passing input proofs and the original immutable build. Chromium/current version only.';
      const pr=await submitDeliveryPull(client,{repo,branch:operation.branch,head:operation.head,title:request.message,body,push:()=>git('push','-u','origin',operation.branch)});
      operation.pr=pr.number;operation.url=pr.html_url;note('submitted',{head:operation.head,pr:operation.url});
    }
    const request=operation.options,deadline=Date.now()+70*60_000;
    let pr=await client.api(`${base}/pulls/${operation.pr}`);assert.equal(pr.head.sha,operation.head);assert.equal(pr.head.repo.full_name,repo);assert.equal(pr.base.ref,'main');
    if(!pr.merged){
      note('verifying-pr',{pr:operation.url});
      const accepted=await waitForVerification(client,{repo,sha:operation.head,event:'pull_request',deadline,
        onState:value=>note('verifying-pr',value)});operation.metrics.pr=accepted;save();
      pr=await client.api(`${base}/pulls/${operation.pr}`);assert.equal(pr.head.sha,operation.head);
      validateProtection(await client.api(`${base}/branches/main/protection`));
      validateGate((await client.api(`${base}/commits/${operation.head}/check-runs?per_page=100`)).check_runs,accepted.run);
      const merged=await client.api(`${base}/pulls/${operation.pr}/merge`,'PUT',{sha:operation.head,merge_method:'squash',commit_title:pr.title});
      assert.equal(merged.merged,true);operation.mergeCommit=merged.sha;note('merged',{commit:merged.sha});
    }else{operation.mergeCommit=pr.merge_commit_sha;save();}
    assert.equal(git('status','--porcelain'),'','Source changed while waiting');
    git('fetch','origin','main');git('switch','main');git('merge','--ff-only','origin/main');
    assert.equal(git('rev-parse','HEAD'),operation.mergeCommit,'Main advanced; do not deploy an older operation');
    const accepted=await waitForVerification(client,{repo,sha:operation.mergeCommit,event:'push',deadline,onState:value=>note('verifying-main',value)});
    operation.metrics.main=accepted;save();
    if(request.deploy||request.publish){
      const resumeFile=path.join(root,path.basename(file,'.json')+'-release.json');
      const args=['tools/release-current.mjs','--run',String(accepted.run.id),'--operation',resumeFile,
        ...(request.deploy?['--deploy']:[]),...(request.publish?['--publish','--tag',request.tag]:[])];
      note('releasing',{deploy:request.deploy,publish:request.publish});
      const log=file.replace(/\.json$/u,'-release.log');
      const released=spawnSync(process.execPath,args,{stdio:'pipe',encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024,timeout:Math.min(5*60_000,Math.max(1,deadline-Date.now()))});
      const text=(released.stdout??'')+(released.stderr??'');fs.writeFileSync(log,text);operation.metrics.releaseLogBytes=Buffer.byteLength(text);save();
      assert.ok(!released.error&&released.status===0,'Release stopped; inspect only '+path.relative(process.cwd(),log));
      operation.release=readJson(resumeFile);
    }
    operation.status='completed';operation.finishedAt=new Date().toISOString();
    operation.result={completed:true,commit:operation.mergeCommit,pr:operation.url,ci:accepted.run.html_url,
      deployed:Boolean(request.deploy),published:Boolean(request.publish),seconds:(Date.parse(operation.finishedAt)-Date.parse(operation.startedAt))/1000,
      statusRequests:(operation.metrics.pr?.requests??0)+accepted.requests,unchangedResponses:(operation.metrics.pr?.notModified??0)+accepted.notModified,
      fullLogsRead:0,phaseOutputBytes:operation.metrics.outputBytes??0,releaseLogBytes:operation.metrics.releaseLogBytes??0,operation:path.relative(process.cwd(),file)};
    note('completed',operation.result);
  }
}catch(error){if(operation&&file){operation.status='failed';operation.error=error.message;save();console.error(JSON.stringify({failed:true,phase:operation.phase,error:error.message,resume:file}));}throw error;}
finally{if(fs.existsSync(lock)&&readJson(lock).pid===process.pid)fs.rmSync(lock);}
