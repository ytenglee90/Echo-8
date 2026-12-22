import assert from 'node:assert/strict';
import test from 'node:test';
import { deliveryFiles, parseDeliveryArgs, submitDeliveryPull, validateGate, validateProtection, waitForVerification } from '../tools/lib/delivery-operation.mjs';

test('delivery request distinguishes explicit task files, frozen PRs and resumable original authorization',()=>{
  const options=parseDeliveryArgs(['--message','Ship current change','--files','src/a.ts','tests/a.test.ts','--deploy']);
  assert.deepEqual(options.files,['src/a.ts','tests/a.test.ts']);assert.equal(options.deploy,true);
  assert.equal(parseDeliveryArgs(['--pr','5','--deploy']).pr,'5');
  assert.ok(parseDeliveryArgs(['--resume','test-results/delivery-operations/operation.json']).resume);
  for(const args of [[],['--message','change'],['--pr','bad'],['--pr','5','--files','a.ts'],['--resume','state','--deploy'],
    ['--publish','--pr','5'],['--message','line\nbreak','--files','a.ts'],['--pr','5','--unknown'],['--pr','5','--pr','6']])assert.throws(()=>parseDeliveryArgs(args));
});
test('delivery only stages exact task changes and rejects generated, private and out-of-workspace paths',()=>{
  assert.deepEqual(deliveryFiles(['src/a.ts','tests/a.test.ts'],['tests/a.test.ts','src/a.ts']),['src/a.ts','tests/a.test.ts']);
  for(const files of [['../outside'],['.git/config'],['dist/server.js'],['test-results/report.json'],['local-data/account'],['artifacts/Echo-8.html'],['src/a.ts','src/a.ts']])
    assert.throws(()=>deliveryFiles(files,files));
  assert.throws(()=>deliveryFiles(['src/a.ts'],['src/a.ts','user-existing-work.ts']));
});
test('submission resumes a frozen commit after push failure and reuses a PR after an uncertain response',async()=>{
  const head='a'.repeat(40),repo='owner/repo',pr={number:2,head:{sha:head,repo:{full_name:repo}},base:{ref:'main'}};
  let pushed=false,created=false,posts=0,reads=0,fail=true;
  const request={repo,branch:'improve/current',head,title:'current',body:'accepted scope',push:()=>{if(fail)throw Error('network offline');pushed=true;}};
  const client={api:async(_path:string,method?:string)=>{
    assert.ok(pushed);if(method==='POST'){posts++;created=true;throw Error('response lost');}reads++;return created?[pr]:[];
  }};
  await assert.rejects(submitDeliveryPull(client,request),/network offline/u);assert.equal(reads,0);
  fail=false;await assert.rejects(submitDeliveryPull(client,request),/response lost/u);
  assert.deepEqual(await submitDeliveryPull(client,request),pr);assert.equal(posts,1);
  await assert.rejects(submitDeliveryPull(client,{...request,head:'b'.repeat(40)}));
  await assert.rejects(submitDeliveryPull(client,{...request,branch:'main'}));
});
const protection=()=>({enforce_admins:{enabled:true},required_status_checks:{strict:true,checks:[{context:'architecture-and-ui',app_id:15368}]},
  required_pull_request_reviews:{required_approving_review_count:0},required_conversation_resolution:{enabled:true},allow_force_pushes:{enabled:false},allow_deletions:{enabled:false}});
test('automated merge and release retain strict admin, PR, conversation and check-app protection',()=>{
  validateProtection(protection());
  for(const mutate of [(p:ReturnType<typeof protection>)=>{p.enforce_admins.enabled=false;},(p:ReturnType<typeof protection>)=>{p.required_status_checks.strict=false;},
    (p:ReturnType<typeof protection>)=>{p.allow_force_pushes.enabled=true;},(p:ReturnType<typeof protection>)=>{p.allow_deletions.enabled=true;},
    (p:ReturnType<typeof protection>)=>{p.required_conversation_resolution.enabled=false;},(p:ReturnType<typeof protection>)=>{p.required_status_checks.checks[0].app_id=1;}]){
    const next=protection();mutate(next);assert.throws(()=>validateProtection(next));
  }
});
test('delivery requires the completed gate from the exact accepted workflow suite and GitHub app',()=>{
  const run={check_suite_id:33},check={id:5,name:'architecture-and-ui',app:{id:15368},check_suite:{id:33},status:'completed',conclusion:'success'};
  validateGate([check],run);
  for(const change of [{app:{id:1}},{check_suite:{id:34}},{status:'in_progress'},{conclusion:'failure'}])assert.throws(()=>validateGate([{...check,...change}],run));
  assert.throws(()=>validateGate([check,{...check,id:6,conclusion:'failure'}],run),'A previous success cannot mask a newer failing gate');
});
function workflow(status:string,conclusion:string|null){return{id:12,head_sha:'a'.repeat(40),event:'pull_request',status,conclusion,name:'verify',path:'.github/workflows/verify.yml',repository:{full_name:'owner/repo'},head_repository:{full_name:'owner/repo'},html_url:'https://github.com/owner/repo/actions/runs/12',check_suite_id:33};}
test('unattended wait uses conditional requests and emits only state changes',async()=>{
  const states=[workflow('in_progress',null),null,workflow('completed','success')];const headers:Record<string,string>[]=[];let tick=0;const seen:string[]=[];
  const client={api:async()=>({workflow_runs:[workflow('queued',null)]}),request:async(_resource:string,options:{headers:Record<string,string>})=>{
    headers.push(options.headers);const value=states.shift();return value===null?new Response(null,{status:304}):new Response(JSON.stringify(value),{status:200,headers:{etag:'"run-state"'}});
  }};
  const accepted=await waitForVerification(client,{repo:'owner/repo',sha:'a'.repeat(40),event:'pull_request',deadline:100000,
    clock:()=>tick,sleep:async(ms:number)=>{tick+=ms;},onState:({status}:{status:string})=>{seen.push(status);}});
  assert.deepEqual(seen,['in_progress','completed']);assert.equal(accepted.notModified,1);assert.equal(accepted.requests,4);
  assert.equal(headers[1]['If-None-Match'],'"run-state"');assert.ok(accepted.payloadBytes>0);
});
test('failed, cancelled or foreign verification cannot authorize merge or publication',async()=>{
  for(const value of [workflow('completed','failure'),workflow('completed','cancelled'),{...workflow('completed','success'),head_sha:'b'.repeat(40)},
    {...workflow('completed','success'),head_repository:{full_name:'foreign/repo'}}]){
    const client={api:async()=>({workflow_runs:[workflow('queued',null)]}),request:async()=>new Response(JSON.stringify(value),{status:200})};
    await assert.rejects(waitForVerification(client,{repo:'owner/repo',sha:'a'.repeat(40),event:'pull_request',deadline:100,clock:()=>0,sleep:async()=>{}}));
  }
});
test('wait expiration leaves incomplete verification unaccepted without retrying CI',async()=>{
  let tick=0,reads=0;
  const client={api:async()=>{reads++;return{workflow_runs:[]};},request:async()=>{throw Error('No run exists');}};
  await assert.rejects(waitForVerification(client,{repo:'owner/repo',sha:'a'.repeat(40),event:'pull_request',deadline:20000,clock:()=>tick,sleep:async(ms:number)=>{tick+=ms;}}),/budget reached/u);
  assert.equal(reads,2);
});
