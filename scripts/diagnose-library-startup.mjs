import fs from 'node:fs';
import {spawnSync} from 'node:child_process';
if(process.platform!=='linux')throw Error('Diagnostic is scoped to Linux CI');
const output='test-results/library-startup-diagnostic';fs.mkdirSync(output,{recursive:true});
const summaries=[];
for(const [label,screenshots] of [['continuous-capture',true],['without-continuous-capture',false]]){
 const config='playwright.trace-diagnostic.config.ts';
 fs.writeFileSync(config,`import config from './playwright.performance.config.ts';\nexport default {...config, reporter:[['json',{outputFile:'${output}/${label}.json'}]],use:{...config.use,trace:{mode:'retain-on-failure',snapshots:false,screenshots:${screenshots}}}};\n`);
 const fd=fs.openSync(`${output}/${label}.log`,'w');
 const result=spawnSync('pnpm',['exec','playwright','test','--config',config],{stdio:['ignore',fd,fd],env:{...process.env,DEBUG:'pw:webserver'},timeout:240000});fs.closeSync(fd);
 const report=fs.existsSync(`${output}/${label}.json`)?JSON.parse(fs.readFileSync(`${output}/${label}.json`)):undefined;
 const tests=[];
 function visit(suite){for(const spec of suite.specs??[])for(const test of spec.tests)tests.push({title:spec.title,status:test.status,duration:test.results?.at(-1)?.duration,errors:test.results?.at(-1)?.errors,attachments:test.results?.at(-1)?.attachments?.map(a=>({name:a.name,contentType:a.contentType,body:a.body,path:a.path}))});for(const child of suite.suites??[])visit(child);}
 if(report)for(const suite of report.suites??[])visit(suite);
 const summary={diagnosticOnly:true,label,exit:result.status,error:result.error?.message,tests};summaries.push(summary);console.log(JSON.stringify(summary));
 fs.rmSync(config);
}
fs.writeFileSync(`${output}/comparison.json`,JSON.stringify(summaries,null,2));
console.log('Diagnostic only: full final-source verification remains required.');
