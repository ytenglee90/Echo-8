import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
fs.mkdirSync('test-results',{recursive:true});
const output=fs.openSync('test-results/startup-server.log','w');
const server=spawn(process.execPath,['node_modules/vinext/dist/cli.js','dev','--port','3000'],{env:{...process.env,PLAYWRIGHT_TEST:'true'},stdio:['ignore',output,output]});
let browser;
const failed=new Set();
try{
 for(let attempt=0;attempt<60;attempt++){
  try{if((await fetch('http://localhost:3000',{signal:AbortSignal.timeout(2000)})).ok)break;}catch{}
  if(attempt===59)throw Error('Diagnostic server did not start');
  await new Promise(resolve=>setTimeout(resolve,500));
 }
 browser=await chromium.launch();const page=await browser.newPage();
 page.on('pageerror',error=>console.log('PAGE ERROR',error.message));
 page.on('requestfailed',request=>{failed.add(request.url());console.log('FAILED REQUEST',request.url(),request.failure());});
 page.on('response',response=>{if(response.status()>=400){failed.add(response.url());console.log('HTTP ERROR',response.status(),response.url());}});
 page.on('console',message=>{if(message.type()==='error')console.log('BROWSER ERROR',message.text());});
 await page.goto('http://localhost:3000');
 await page.getByRole('region',{name:'Echo-8 书库'}).waitFor({timeout:15000});
 console.log('HOSTED STARTUP READY');
}catch(error){
 console.log(String(error));process.exitCode=1;
 for(const url of failed){try{const response=await fetch(url,{signal:AbortSignal.timeout(5000)});console.log('DIRECT HTTP',url,response.status,(await response.text()).slice(0,25000));}catch(e){console.log('DIRECT FETCH ERROR',String(e));}}
}finally{
 await browser?.close();server.kill('SIGTERM');fs.closeSync(output);
 console.log(fs.readFileSync('test-results/startup-server.log','utf8').slice(-25000));
}
