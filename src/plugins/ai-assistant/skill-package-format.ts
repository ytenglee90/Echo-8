import { parseDocument, isAlias, visit, stringify } from 'yaml';
import { isRecord } from '../../core/contracts.ts';
import type { AISkillFile } from '../../protocols/ai-skills.ts';

export function skillResourcePath(path: string): string {
  if (!path || path.length > 240 || /[\\\u0000-\u001f\u007f:%?#]/u.test(path) || path.startsWith('/') ||
    path.split('/').some(part => !part || part === '.' || part === '..')) throw new Error('技能资料须使用包内相对路径，不能越出目录');
  return path;
}

/** Metadata only: no YAML tags, aliases or code evaluation. Legacy v1 parsing stays separate. */
export function parseStandardSkill(markdown: string, external=false) {
  if (markdown.length > (external?64000:16000)) throw new Error(external?'外部技能入口最多 64000 字符':'技能说明文件最多 16000 字符');
  const match = /^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/u.exec(markdown.replace(/^\uFEFF/u,'').replace(/\r\n?/gu,'\n'));
  if (!match || match[1]!.length > 8_000) throw new Error('需要含 name 和 description 的 SKILL.md YAML 文件头');
  const document = parseDocument(match[1]!, { schema: 'core', uniqueKeys: true, stringKeys: true, prettyErrors: false });
  if (document.errors.length || document.warnings.length) throw new Error('技能 YAML 元数据无效或包含不支持的标签');
  visit(document, (_key, node) => { if (isAlias(node) || node && typeof node === 'object' && 'tag' in node && node.tag) throw new Error('技能元数据不支持 YAML 别名或标签'); });
  const data: unknown = document.toJS({ maxAliasCount: 0 });
  if (!isRecord(data)) throw new Error('技能元数据须为键值对象');
  // Vendor extension fields are inert data and survive import/edit/export. They grant no tools.
  const validate=(value:unknown,depth=0):boolean=>depth<=8&&(value===null||['string','boolean'].includes(typeof value)||typeof value==='number'&&Number.isFinite(value)||Array.isArray(value)&&value.length<=100&&value.every(item=>validate(item,depth+1))||isRecord(value)&&Object.keys(value).length<=100&&Object.entries(value).every(([key,item])=>!['__proto__','constructor','prototype'].includes(key)&&validate(item,depth+1)));
  if(!validate(data))throw new Error('技能文件头层级或字段数量超过上限');
  if (typeof data.name !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(data.name) || data.name.length > 64) throw new Error('技能名称须为 1–64 个小写英文、数字和单个短横线');
  if (typeof data.description !== 'string' || !data.description.trim() || data.description.length > 1024) throw new Error('技能 description 须为 1–1024 字符');
  for (const key of ['license','compatibility']) if (data[key] !== undefined && (typeof data[key] !== 'string' || String(data[key]).length > (key === 'compatibility' ? 500 : 1024))) throw new Error('技能可选元数据须为有界文本');
  if(data.version!==undefined&&(!['string','number'].includes(typeof data.version)||String(data.version).length>100))throw new Error('技能版本标签无效');
  if(data['allowed-tools']!==undefined&&!(typeof data['allowed-tools']==='string'&&data['allowed-tools'].length<=1024)&&!(Array.isArray(data['allowed-tools'])&&data['allowed-tools'].length<=32&&data['allowed-tools'].every(tool=>typeof tool==='string'&&tool.length<=100)))throw new Error('技能工具声明须为有界文本或文本列表');
  if (data.metadata !== undefined && (!isRecord(data.metadata) || Object.keys(data.metadata).length > 32 ||
    Object.entries(data.metadata).some(([key,value]) => key.length > 100 || key.startsWith('echo8-')&&typeof value!=='string'||typeof value==='string'&&value.length>1024))) throw new Error('metadata 须为有界惰性数据，echo8 字段须为字符串');
  const instructions = match[2]!.trim();
  if (!instructions || instructions.length > (external?64000:12000)) throw new Error('技能正文超过允许范围');
  const metadata = isRecord(data.metadata) ? Object.fromEntries(Object.entries(data.metadata).filter((entry):entry is [string,string]=>typeof entry[1]==='string')) : undefined;
  const packageVersion = data.version!==undefined?String(data.version):metadata?.version;
  if (packageVersion && packageVersion.length > 100) throw new Error('技能版本标签过长');
  return { id: data.name, description: data.description.trim(), instructions, packageVersion,
    metadata, license: data.license as string | undefined, compatibility: data.compatibility as string | undefined,
    declaredTools: Array.isArray(data['allowed-tools'])?data['allowed-tools'].join(' '):data['allowed-tools'] as string | undefined,frontmatter:data };
}

export function serializeStandardSkill(skill:{id:string;name:string;description:string;instructions:string;frontmatter?:Record<string,unknown>;metadata?:Record<string,string>;packageVersion?:string;license?:string;compatibility?:string;declaredTools?:string}):string {
  const id=skill.id.replace(/^builtin\//u,'').replace(/[^a-z0-9-]/gu,'-').replace(/-+/gu,'-').replace(/^-|-$/gu,'').slice(0,64)||'custom-skill';
  const data={...skill.frontmatter,name:id,description:skill.description,...skill.metadata?{metadata:{...isRecord(skill.frontmatter?.metadata)?skill.frontmatter.metadata:{},...skill.metadata}}:{},...skill.packageVersion&&!skill.frontmatter?{version:skill.packageVersion}:{},...skill.license?{license:skill.license}:{},...skill.compatibility?{compatibility:skill.compatibility}:{},...skill.declaredTools&&skill.frontmatter?.['allowed-tools']===undefined?{'allowed-tools':skill.declaredTools}:{}};
  return '---\n'+stringify(data,{lineWidth:0})+'---\n\n'+skill.instructions+'\n';
}

export function validateSkillFiles(files: AISkillFile[]): AISkillFile[] {
  if (files.length > 24) throw new Error('一个技能最多附带 24 份文本资料');
  let total = 0; const paths = new Set<string>();
  return files.map(file => {
    const path = skillResourcePath(file.path);
    if (path.toLowerCase() === 'skill.md' || paths.has(path.toLowerCase())) throw new Error('技能资料路径重复或覆盖 SKILL.md');
    if([...paths].some(other=>path.toLowerCase().startsWith(other+'/')||other.startsWith(path.toLowerCase()+'/')))throw new Error('技能路径不能同时作为文件和目录');
    if (typeof file.text !== 'string' || file.text.includes('\u0000') || file.text.length > 64_000 || file.encoding!==undefined&&file.encoding!=='base64'||file.encoding==='base64'&&(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/u.test(file.text))) throw new Error('技能资料格式或大小无效');
    total += file.text.length; if (total > 256_000) throw new Error('技能附属资料合计最多 256000 字符');
    paths.add(path.toLowerCase()); return { path, text: file.text,...file.encoding?{encoding:file.encoding}:{} };
  });
}
