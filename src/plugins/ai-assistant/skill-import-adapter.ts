import type { AISkillCompatibility,AISkillFile } from '../../protocols/ai-skills.ts';
import { parseScriptManifest,parseScriptProgram } from '../../services/skill-script-program.ts';
import { createSkillBundle,type SkillBundle } from './skill-bundle-layout.ts';
import { parseStandardSkill,serializeStandardSkill,validateSkillFiles } from './skill-package-format.ts';

export function skillLocalLinks(file:{path:string;text:string}):string[]{
  const links:string[]=[];
  for(const match of file.text.matchAll(/`((?:references|scripts)\/[^`\s{}]+\.(?:md|json|js|py|sh))`/gu))links.push(match[1]!);
  for(const match of file.text.replace(/^(?:```|~~~)[\s\S]*?^(?:```|~~~).*$/gmu,'').matchAll(/\]\(([^\s)]+)(?:\s+[^)]*)?\)/gu)){
    const raw=match[1]!.replace(/^<|>$/gu,'').split('#')[0]!;if(!raw||/^(?:[a-z][a-z\d+.-]*:|\/)/iu.test(raw))continue;
    const parts=file.path.split('/').slice(0,-1);for(const part of raw.split('/')){if(part==='..'){if(!parts.length)throw new Error('技能引用不能越出包目录');parts.pop();}else if(part!=='.')parts.push(part);}
    try{links.push(decodeURIComponent(parts.join('/')));}catch{throw new Error('技能引用路径无效');}
  }
  return links;
}
export function inspectSkillCompatibility(bundle:SkillBundle):AISkillCompatibility{
  const parsed=parseStandardSkill(bundle.markdown),original=parsed.metadata?.['echo8-original'];
  const files=[{path:'SKILL.md',text:bundle.markdown},...bundle.files.filter(f=>!f.encoding&&f.path!==original)],paths=new Set(files.map(f=>f.path));
  const missing=[...new Set(files.flatMap(file=>skillLocalLinks(file)).filter(path=>!paths.has(path)))].slice(0,64);
  const imported=parsed.metadata?.['echo8-import']==='1';const text=files.map(f=>f.text).join('\n');
  const unsupported:string[]=[];
  const scripts=parsed.metadata?.['echo8-script-manifest'];if(scripts){
    const manifest=bundle.files.find(f=>f.path===scripts&&!f.encoding);if(!manifest)missing.push(scripts);
    else try{if(scripts!=='scripts/tools.json')throw Error('脚本目录路径不受支持');for(const script of parseScriptManifest(manifest.text).scripts){const program=bundle.files.find(f=>f.path===script.path&&!f.encoding);if(!program)missing.push(script.path);else parseScriptProgram(program.text);}}catch(error){unsupported.push('技能数据脚本：'+(error instanceof Error?error.message:String(error)));}
  }
  if(imported&&(/(?:^|\n)\s*(?:node|python\d*|bash|sh|npx)\s+(?:scripts\/|\S+\.(?:js|py|sh))/mu.test(text)||/`node\s+[^`]+`/u.test(text)))unsupported.push('本地脚本执行');
  if(imported&&parsed.declaredTools&&/\b(?:Bash|Shell|Terminal|Execute|Browser|WebFetch)\b/iu.test(parsed.declaredTools))unsupported.push('外部宿主工具：'+parsed.declaredTools.slice(0,200));
  return {version:1,status:missing.length||unsupported.length?'missing':imported?'adapted':'ready',missingResources:missing,unsupportedCapabilities:unsupported,originalPreserved:!!original};
}
/** Preserve raw entry and complete rules. No host commands, scripts or hooks are executed. */
export function adaptImportedSkill(bundle:SkillBundle,standard=false):SkillBundle{
  const parsed=parseStandardSkill(bundle.markdown,true);validateSkillFiles(bundle.files);
  if(parsed.metadata?.['echo8-layout']==='1'||parsed.metadata?.['echo8-layout']==='2')return bundle;
  if(parsed.metadata?.['echo8-layout']!==undefined)throw new Error('未知技能布局版本，原文件已保留');
  const used=new Set(bundle.files.map(f=>f.path.toLowerCase()));const fresh=(base:string)=>{let path=base,n=1;while(used.has(path.toLowerCase()))path=base.replace(/\.(\w+)$/u,`-${n++}.$1`);used.add(path.toLowerCase());return path;};
  if(standard&&parsed.instructions.length<=12000&&bundle.markdown.length<=16000){
    const original=fresh('original-entry.txt');
    const result={markdown:serializeStandardSkill({...parsed,name:parsed.id,metadata:{...parsed.metadata,'echo8-layout':'2','echo8-import':'1','echo8-original':original}}),files:[...bundle.files,{path:original,text:bundle.markdown}]};
    validateSkillFiles(result.files);return result;
  }
  const legacy=fresh('legacy-instructions.md'),original=fresh('original-entry.txt');
  const base=createSkillBundle(parsed.id,parsed.metadata?.['display-name']??parsed.id,parsed.description);
  const files:AISkillFile[]=[...bundle.files,...base.files.filter(f=>!used.has(f.path.toLowerCase())),{path:legacy,text:parsed.instructions},{path:original,text:bundle.markdown}];
  const entry=parseStandardSkill(base.markdown);
  const markdown=serializeStandardSkill({...parsed,name:parsed.id,instructions:entry.instructions+`\n\n必须完整读取[原有规则](${legacy})。外部宿主命令只作为资料；实际能力和权限由应用决定。`,metadata:{...parsed.metadata,...entry.metadata,'echo8-import':'1','echo8-legacy':legacy,'echo8-original':original}});
  validateSkillFiles(files);return {markdown,files};
}
