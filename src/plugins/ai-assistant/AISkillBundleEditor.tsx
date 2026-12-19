'use client';
import { useState,type ReactNode } from 'react';
import { readSkillHeaderFields,renameSkillResource,updateSkillBody,updateSkillHeader,type SkillBundleDraft } from './skill-bundle-layout.ts';
import { protectedSkillFiles,skillFileTree,type SkillFileTreeNode } from './skill-file-tree.ts';
import { parseStandardSkill } from './skill-package-format.ts';

export function AISkillBundleEditor({draft,onChange,disabled,status}:{draft:SkillBundleDraft;onChange:(draft:SkillBundleDraft)=>void;disabled:boolean;status:string}) {
  const [selected,setSelected]=useState('SKILL.md'),[source,setSource]=useState(false),[rename,setRename]=useState(''),[error,setError]=useState('');
  const [closedDirectories,setClosedDirectories]=useState<Set<string>>(()=>new Set());
  const blocked=disabled,fields=readSkillHeaderFields(draft.markdown);
  const path=selected==='SKILL.md'||draft.files.some(file=>file.path===selected)?selected:'SKILL.md';
  const file=draft.files.find(item=>item.path===path),entry=path==='SKILL.md',protectedPaths=protectedSkillFiles(draft),tree=skillFileTree(draft.files);
  let parsed:ReturnType<typeof parseStandardSkill>|undefined;try{parsed=parseStandardSkill(draft.markdown);}catch{/* Preserve invalid source until the author repairs it. */}
  const fail=(reason:unknown)=>setError(reason instanceof Error?reason.message:String(reason));
  const change=(next:SkillBundleDraft)=>{onChange(next);setError('');};
  const select=(next:string)=>{setSelected(next);setRename(next);setError('');setClosedDirectories(previous=>new Set([...previous].filter(directory=>!next.startsWith(directory+'/'))));};
  const header=(values:{id?:string;name?:string;description?:string})=>{try{change({...draft,markdown:updateSkillHeader(draft.markdown,values)});}catch(reason){fail(reason);}};
  const renderNodes=(nodes:SkillFileTreeNode[]):ReactNode=>nodes.map(node=><li key={(node.file?'file:':'directory:')+node.path}>{node.file?<button type="button" aria-label={node.path} aria-current={path===node.path?'page':undefined} onClick={()=>select(node.path)}><span>{node.name}</span>{node.file.encoding&&<small>附件</small>}</button>:<details open={!closedDirectories.has(node.path)}><summary aria-label={node.path+'/'} onClick={event=>{event.preventDefault();setClosedDirectories(previous=>{const next=new Set(previous);if(next.has(node.path))next.delete(node.path);else next.add(node.path);return next;});}}><span>{node.name}/</span>{!node.children.length&&<small className="ai-skill-directory-empty">暂无文件</small>}</summary><ul>{renderNodes(node.children)}</ul></details>}</li>);
  return <div className="ai-skill-bundle-editor ai-skill-tree-editor" aria-label="Skill 文件编辑器">
    <nav className="ai-skill-tree" aria-label="技能文件目录">
      <div className="ai-skill-root">{fields?.id??'skill-name'}/</div>
      <ul><li><button type="button" aria-label="SKILL.md" aria-current={entry?'page':undefined} onClick={()=>select('SKILL.md')}>SKILL.md</button></li>{renderNodes(tree)}</ul>
    </nav>
    <div className="ai-skill-bundle-content">
      <div className="ai-skill-file-heading"><h3>{path}</h3>{entry&&<button type="button" aria-pressed={source||!fields} onClick={()=>setSource(!source)} disabled={blocked||!fields}>{source?'表单编辑':'源文件'}</button>}</div>
      {entry&&!source&&fields?<>
        <label className="ai-field"><span>技能标识（name）</span><input aria-label="技能标识（name）" value={fields.id} maxLength={64} readOnly={!!draft.id} disabled={blocked} onChange={e=>header({id:e.target.value})}/></label>
        <label className="ai-field"><span>技能名称</span><input aria-label="技能名称" value={fields.name} maxLength={80} disabled={blocked} onChange={e=>header({name:e.target.value})}/></label>
        <label className="ai-field"><span>职责与用途（description）</span><textarea aria-label="职责与用途" rows={3} maxLength={1024} disabled={blocked} value={fields.description} onChange={e=>header({description:e.target.value})}/></label>
        <label className="ai-field"><span>技能规则</span><textarea className="ai-skill-file-source" aria-label="技能规则" rows={14} maxLength={12000} disabled={blocked} value={fields.body} onChange={e=>{try{change({...draft,markdown:updateSkillBody(draft.markdown,e.target.value)});}catch(reason){fail(reason);}}}/></label>
      </>:entry?<label className="ai-field"><span>SKILL.md 源文件</span><textarea className="ai-skill-file-source" aria-label="SKILL.md 源文件" rows={20} maxLength={16000} disabled={blocked} value={draft.markdown} onChange={e=>change({...draft,markdown:e.target.value})}/></label>:file&&!file.encoding?<>
        {path.startsWith('scripts/')&&<p className="ai-field-help">脚本文件随技能保存和导出；当前环境仅执行已登记的应用数据脚本，外部 JS、Python 和 Shell 脚本不会执行。</p>}
        <label className="ai-field"><span>文件内容</span><textarea className="ai-skill-file-source" aria-label="文件内容" rows={20} maxLength={64000} disabled={blocked} value={file.text} onChange={e=>change({...draft,files:draft.files.map(item=>item.path===path?{...item,text:e.target.value}:item)})}/></label>
      </>:file?<p className="ai-field-help">二进制附件已保留，导出时还原原始文件；此处不作为文本编辑。</p>:null}
      {!entry&&file&&<details className="ai-skill-file-actions"><summary>文件操作</summary><label className="ai-field"><span>包内文件路径</span><input aria-label="包内文件路径" value={rename} maxLength={240} disabled={blocked||protectedPaths.has(path)} onChange={e=>setRename(e.target.value)}/></label><div><button type="button" disabled={blocked||protectedPaths.has(path)||!rename.trim()||rename===path} onClick={()=>{try{change(renameSkillResource(draft,path,rename.trim()));select(rename.trim());}catch(reason){fail(reason);}}}>重命名文件</button><button type="button" disabled={blocked||protectedPaths.has(path)} onClick={()=>{change({...draft,files:draft.files.filter(item=>item.path!==path)});select('SKILL.md');}}>删除文件</button></div>{protectedPaths.has(path)&&<p className="ai-field-help">此文件属于既有技能的必读规则、原件或已登记配置，保留路径以维持兼容。</p>}</details>}
      {!parsed&&<p role="alert" className="ai-error">SKILL.md 暂未通过校验，原文和草稿均保留；可在源文件中继续修正。</p>}
      {error&&<p role="alert" className="ai-error">{error}</p>}
      <div className="ai-skill-draft-status"><small>{entry?'技能入口':'包内文件'}</small><small role="status">{status}</small></div>
    </div>
  </div>;
}
