import type { AISkillExport,AISkillFile } from '../../protocols/ai-skills.ts';
import { createZip,readZip,type ZipEntry } from '../../services/zip-archive.ts';
import { adaptImportedSkill } from './skill-import-adapter.ts';
import { parseStandardSkill } from './skill-package-format.ts';

const base64=(bytes:Uint8Array)=>{let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(text);};
const attachment=(path:string,bytes:Uint8Array):AISkillFile=>{try{const text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);if(text.includes('\u0000'))throw new Error('binary');return {path,text};}catch{return {path,text:base64(bytes),encoding:'base64'};}};
export function skillExportArtifact(packages:AISkillExport[]):{filename:string;blob:Blob} {
  if(packages.length===1&&!packages[0]!.files.length)return {filename:'SKILL.md',blob:new Blob([packages[0]!.markdown],{type:'text/markdown;charset=utf-8'})};
  const entries:ZipEntry[]=packages.flatMap(skill=>[{path:skill.filename+'/SKILL.md',data:new TextEncoder().encode(skill.markdown)},...skill.files.map(file=>({path:skill.filename+'/'+file.path,data:file.encoding==='base64'?Uint8Array.from(atob(file.text),character=>character.charCodeAt(0)):new TextEncoder().encode(file.text)}))]);
  return {filename:packages.length===1?packages[0]!.filename+'.zip':'skills.zip',blob:createZip(entries)};
}

export async function readSkillImport(files: File[], directory: boolean): Promise<{ markdown: string; files: AISkillFile[] }> {
  if(!directory&&files.length===1&&/\.zip$/iu.test(files[0]!.name)){
    const entries=await readZip(files[0]!),roots=entries.filter(file=>/(?:^|\/)SKILL\.md$/u.test(file.path));if(roots.length!==1)throw new Error('每次导入一个技能，ZIP 中须只有一份 SKILL.md');
    const root=roots[0]!,prefix=root.path.slice(0,-8),markdown=new TextDecoder('utf-8',{fatal:true}).decode(root.data);parseStandardSkill(markdown,true);
    if(entries.some(entry=>!entry.path.startsWith(prefix)))throw new Error('ZIP 附件须在同一技能目录内');
    return adaptImportedSkill({markdown,files:entries.filter(entry=>entry!==root).map(entry=>attachment(entry.path.slice(prefix.length),entry.data))},true);
  }
  const visible=files.filter(file=>!file.webkitRelativePath.split('/').includes('.git'));
  if(!visible.length||visible.length>25)throw new Error('请选择 SKILL.md 和最多 24 份附属文本资料');
  let totalBytes=0;
  for(const file of visible){totalBytes+=file.size;if(file.size>256_000||totalBytes>1_024_000)throw new Error('技能资料包超过大小限制');}
  const entry=directory?visible.find(file=>file.webkitRelativePath.split('/').length===2&&file.name==='SKILL.md'):visible[0];
  if(!entry)throw new Error('技能目录根部须包含 SKILL.md');
  const decode=async(file:File)=>new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  const markdown=await decode(entry);const skill=parseStandardSkill(markdown,true);
  const root=entry.webkitRelativePath.split('/')[0];
  if(directory&&root!==skill.id)throw new Error('技能目录名须与 name 一致');
  const resources:AISkillFile[]=[];
  for(const file of visible){
    if(file===entry)continue;
    const parts=file.webkitRelativePath.split('/');
    if(!directory||parts[0]!==root)throw new Error('技能资料须来自同一目录');
    resources.push(attachment(parts.slice(1).join('/'),new Uint8Array(await file.arrayBuffer())));
  }
  return adaptImportedSkill({markdown,files:resources},true);
}
