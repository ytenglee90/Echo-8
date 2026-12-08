import {firefox} from '@playwright/test';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {resolve,join} from 'node:path';
import assert from 'node:assert/strict';
import {firefoxTestOptions} from './lib/firefox-test-options.ts';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';

const output=resolve(process.argv.find(v=>v.startsWith('--output='))?.slice(9)??'artifacts/three-gaps-firefox-default');await mkdir(output,{recursive:true});
assert.equal(process.env.ECHO8_TEST_FIREFOX_REQUIRE_DEFAULT,'1','explicit default-sandbox verification gate is required');
const options=firefoxTestOptions();assert.deepEqual(options,{});
const server=await firefox.launchServer({timeout:20000,...options}),browser=await firefox.connect(server.wsEndpoint());
try{
 const page=await browser.newPage();await page.setContent('<title>Default sandbox blank probe</title><p>Default content process started</p>');assert.equal(await page.title(),'Default sandbox blank probe');
 const inspect=()=>JSON.parse(execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-File',resolve('scripts/lib/windows-firefox-token.ps1'),'-RootProcessId',String(server.process()!.pid)],{encoding:'utf8',timeout:20000,windowsHide:true}).trim()) as Array<{processId:number;role:string;integrityRid:number;restricted:boolean;appContainer:boolean}>;
 const verify=(native:ReturnType<typeof inspect>)=>{const content=native.filter(process=>process.role==='tab');assert(content.length>0,'native content-process token evidence is required');assert(content.every(process=>process.integrityRid<=4096&&(process.restricted||process.appContainer)),'content processes must have effective low-integrity restricted or AppContainer tokens');};
 const blank=inspect();verify(blank);const requests:string[]=[];page.on('request',request=>{if(/^https?:/u.test(request.url()))requests.push(request.url());});
 const htmlPath=resolve('artifacts/Echo-8.html');await page.goto(pathToFileURL(htmlPath).href);await page.getByRole('region',{name:'Echo-8 书库'}).waitFor({state:'visible'});const fileApplication=inspect();verify(fileApplication);assert.deepEqual(requests,[]);
 const report={version:1,at:new Date().toISOString(),browser:browser.version(),mode:'default-firefox-sandbox-no-overrides',launchOptions:options,blankPagePassed:true,fileApplicationPassed:true,effectiveSandboxPassed:true,htmlSha256:createHash('sha256').update(await readFile(htmlPath)).digest('hex'),processes:{blank,fileApplication},externalRequests:requests};
 await writeFile(join(output,'probe.json'),JSON.stringify(report,null,2));console.log(JSON.stringify(report));
}finally{await browser.close();await server.close();}
