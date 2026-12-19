import type { AISkillFile } from '../../protocols/ai-skills.ts';
import { SKILL_SECTIONS,type SkillBundle } from './skill-bundle-layout.ts';
import { parseStandardSkill } from './skill-package-format.ts';

export interface SkillFileTreeNode {path:string;name:string;children:SkillFileTreeNode[];file?:AISkillFile}
export const STANDARD_SKILL_DIRECTORIES=['references','scripts','assets'] as const;
export function skillFileTree(files:AISkillFile[]):SkillFileTreeNode[]{
  const roots=STANDARD_SKILL_DIRECTORIES.map<SkillFileTreeNode>(path=>({path,name:path,children:[]}));
  for(const file of files){let siblings=roots,path='';const parts=file.path.split('/');
    for(let i=0;i<parts.length;i++){const name=parts[i]!,terminal=i===parts.length-1;path=path?path+'/'+name:name;let node=siblings.find(item=>item.path===path&&Boolean(item.file)===terminal);
      if(!node){node={path,name,children:[]};siblings.push(node);}
      if(i===parts.length-1)node.file=file;else siblings=node.children;
    }
  }
  const order:Record<string,number>={references:0,scripts:1,assets:2};
  const rank=(node:SkillFileTreeNode)=>node.file?10:(Object.hasOwn(order,node.name)?order[node.name]!:3);
  const sort=(nodes:SkillFileTreeNode[])=>{nodes.sort((a,b)=>rank(a)-rank(b)||a.name.localeCompare(b.name));for(const node of nodes)sort(node.children);};
  sort(roots);return roots;
}
export function protectedSkillFiles(bundle:SkillBundle):Set<string>{
  const paths=new Set(['SKILL.md']);let metadata:Record<string,string>|undefined;
  try{metadata=parseStandardSkill(bundle.markdown).metadata;}catch{return paths;}
  if(metadata?.['echo8-layout']==='1')for(const section of SKILL_SECTIONS)paths.add(section.path);
  for(const key of ['echo8-legacy','echo8-original','echo8-context-contract','echo8-output-contract','echo8-script-manifest'])if(metadata?.[key])paths.add(metadata[key]!);
  const manifest=bundle.files.find(file=>file.path===metadata?.['echo8-script-manifest']&&!file.encoding);
  if(manifest)try{const data:unknown=JSON.parse(manifest.text);if(data&&typeof data==='object'&&'scripts'in data&&Array.isArray(data.scripts))for(const script of data.scripts)if(script&&typeof script==='object'&&typeof script.path==='string')paths.add(script.path);}catch{/* An incomplete manifest remains editable. */}
  return paths;
}
