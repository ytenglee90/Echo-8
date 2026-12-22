import assert from 'node:assert/strict';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

export async function submitDeliveryPull(client,{repo,branch,head,title,body,push}) {
  assert.ok(branch && branch!=='main');assert.match(head,/^[a-f0-9]{40}$/u);
  push(); // A failed push leaves the frozen commit resumable; never create an unpushed PR.
  const base=`/repos/${repo}`;
  const open=await client.api(`${base}/pulls?head=${encodeURIComponent(repo.split('/')[0]+':'+branch)}&state=open`);
  assert.ok(open.length<=1,'Ambiguous open pull requests');
  const pr=open[0]??await client.api(`${base}/pulls`,'POST',{head:branch,base:'main',title,body});
  assert.equal(pr.head.sha,head);assert.equal(pr.head.repo.full_name,repo);assert.equal(pr.base.ref,'main');
  return pr;
}

export function validateProtection(protection) {
  assert.ok(protection.enforce_admins.enabled && protection.required_status_checks.strict && protection.required_pull_request_reviews &&
    protection.required_conversation_resolution.enabled && !protection.allow_force_pushes.enabled && !protection.allow_deletions.enabled, 'Required branch protection changed');
  assert.ok(protection.required_status_checks.checks.some(check=>check.context==='architecture-and-ui'&&check.app_id===15368),'Required gate missing');
}
export function parseDeliveryArgs(args) {
  /** @type {{files:string[],deploy:boolean,publish:boolean,message?:string,pr?:string,resume?:string,tag?:string,'body-file'?:string}} */
  const options={files:[],deploy:false,publish:false};
  const values=new Set(['--message','--pr','--resume','--tag','--body-file']);
  for(let index=0;index<args.length;index++){
    const flag=args[index];
    if(flag==='--deploy'||flag==='--publish'){options[flag.slice(2)]=true;continue;}
    if(flag==='--files'){
      while(args[index+1]&&!args[index+1].startsWith('--'))options.files.push(args[++index]);continue;
    }
    assert.ok(values.has(flag)&&args[index+1]&&!args[index+1].startsWith('--'),'Unknown or incomplete delivery argument');
    const name=flag.slice(2);assert.ok(!Object.hasOwn(options,name),'Duplicate delivery argument');options[name]=args[++index];
  }
  assert.ok(options.resume || options.pr || options.message&&options.files.length,'Use --message TEXT --files PATHS, --pr NUMBER or --resume FILE');
  assert.ok(!(options.resume&&(options.pr||options.message||options.files.length)),'Resume uses its original frozen request');
  assert.ok(!(options.resume&&(options.deploy||options.publish||options.tag||options['body-file'])),'Resume cannot change publication flags');
  assert.ok(!(options.pr&&(options.message||options.files.length)),'Existing PR delivery must use its frozen head');
  if(options.pr)assert.match(options.pr,/^[1-9]\d*$/u);
  if(options.message)assert.ok(options.message.length<=200&&!/[\r\n]/u.test(options.message),'Commit title must be one short line');
  if(options.publish)assert.match(options.tag??'',/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/u,'Publishing requires a new valid tag');
  return options;
}
export function deliveryFiles(requested, changed, root=process.cwd()) {
  const files=requested.map(file=>{
    assert.ok(typeof file==='string'&&file&&!file.includes('\0')&&!path.isAbsolute(file));
    const relative=path.relative(root,path.resolve(root,file)).replaceAll('\\','/');
    assert.ok(relative&&!relative.startsWith('../')&&relative!=='.git'&&!relative.startsWith('.git/'),'Delivery path leaves source workspace');
    assert.ok(!/(?:^|\/)(?:\.env|\.dev\.vars|\.aws|\.codex)(?:[./]|$)/u.test(relative),'Private configuration cannot be submitted');
    assert.ok(!/^(?:artifacts|dist|test-results|local-data)\//u.test(relative),'Generated or private files cannot be submitted');return relative;
  });
  assert.equal(new Set(files).size,files.length,'Duplicate delivery file');
  assert.deepEqual([...files].sort(),[...changed].sort(),'Requested files must exactly identify the current task changes');return files;
}
/** One unattended process; conditional GET suppresses unchanged payloads, not failed states. */
/** @param {{repo:string,sha:string,event:string,deadline?:number,onState?:(state:{run:number,sha:string,status:string,conclusion:string|null,url:string})=>void|Promise<void>,sleep?:(ms:number)=>Promise<void>,clock?:()=>number}} options */
export async function waitForVerification(client, options) {
  const {repo,sha,event,deadline=Date.now()+60*60_000,onState=state=>{void state;},sleep=ms=>delay(ms),clock=Date.now}=options;
  const base=`/repos/${repo}`;let runId,etag,cached,previous,interval=0,requests=0,payloadBytes=0,notModified=0;
  while(clock()<deadline){
    if(!runId){
      const response=await client.api(`${base}/actions/workflows/verify.yml/runs?head_sha=${sha}&event=${event}&per_page=10`);requests++;
      const latest=response.workflow_runs[0];
      if(latest){assert.equal(latest.head_sha,sha);assert.equal(latest.event,event);runId=latest.id;}
    }
    if(runId){
      const response=await client.request(`${base}/actions/runs/${runId}`,{headers:etag?{'If-None-Match':etag}:{}});requests++;
      if(response.status===304){assert.ok(cached,'304 without previous state');notModified++;}
      else{
        assert.equal(response.status,200);const body=await response.text();payloadBytes+=Buffer.byteLength(body);cached=JSON.parse(body);etag=response.headers.get('etag');
      }
      assert.equal(cached.head_sha,sha);assert.equal(cached.repository.full_name,repo);assert.equal(cached.head_repository.full_name,repo);
      assert.equal(cached.name,'verify');assert.equal(cached.path,'.github/workflows/verify.yml');assert.equal(cached.event,event);
      const state=`${cached.status}:${cached.conclusion}`;
      if(state!==previous){await onState({run:runId,sha,status:cached.status,conclusion:cached.conclusion,url:cached.html_url});previous=state;}
      if(cached.status==='completed'){
        assert.equal(cached.conclusion,'success',`Verification ${runId} did not pass (${cached.conclusion}); no merge, publication or CI retry was performed`);
        return {run:cached,requests,payloadBytes,notModified};
      }
    }
    interval=Math.min(interval?interval*2:15000,60000);await sleep(Math.min(interval,Math.max(1,deadline-clock())));
  }
  throw new Error('Delivery wait budget reached; retain this operation and resume, never mark incomplete CI passed');
}
export function validateGate(checks, run) {
  const matching=checks.filter(check=>check.name==='architecture-and-ui'&&check.app.id===15368&&check.check_suite.id===run.check_suite_id);
  assert.ok(matching.length>0,'Required gate does not belong to this workflow');
  const latest=matching.sort((a,b)=>b.id-a.id)[0];assert.equal(latest.status,'completed');assert.equal(latest.conclusion,'success');
}
