import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {PROFESSIONAL_SKILLS} from '../src/plugins/ai-assistant/skill-library/index.ts';
import {PROFESSIONAL_LIBRARY_VERSION} from '../src/plugins/ai-assistant/skill-library/library-bundle.ts';
import {skillBundleFromRecord} from '../src/plugins/ai-assistant/skill-bundle-layout.ts';
import {skillExportArtifact} from '../src/plugins/ai-assistant/skill-file-import.ts';
import {createZip,type ZipEntry} from '../src/services/zip-archive.ts';
import {ApplicationKernel} from '../src/core/kernel.ts';
import {createTextNodePlugin} from '../src/plugins/text-node/plugin.ts';
import {createSelectionPlugin} from '../src/plugins/selection/model.ts';
import {createConnectionsPlugin} from '../src/plugins/connections/model.ts';
import {createGroupsPlugin} from '../src/plugins/groups/model.ts';
import {createCanvasControlPlugin} from '../src/plugins/canvas-control/model.ts';
import {createAIAssistantPlugin} from '../src/plugins/ai-assistant/model.ts';
import {serializeProject} from '../src/plugins/import-export/codec.ts';
import type {CollaborationPlan} from '../src/protocols/ai-collaboration.ts';
import type {ProjectSource} from '../src/protocols/files.ts';

const folder=resolve('artifacts/professional-skills');await mkdir(folder,{recursive:true});
const collection:ZipEntry[]=[],manifest:Array<{id:string;name:string;filename:string;sha256:string}>=[];
for(const skill of PROFESSIONAL_SKILLS){
  const bundle=skillBundleFromRecord(skill),filename=skill.id.replace(/^builtin\//u,''),artifact=skillExportArtifact([{filename,...bundle}]);
  const data=new Uint8Array(await artifact.blob.arrayBuffer());await writeFile(resolve(folder,artifact.filename),data);
  collection.push({path:artifact.filename,data});manifest.push({id:skill.id,name:skill.name,filename:artifact.filename,sha256:createHash('sha256').update(data).digest('hex')});
}
const guide=`Echo-8 专业文字技能库 ${PROFESSIONAL_LIBRARY_VERSION}

新版 Echo-8.html 已内置这 20 项，无需导入。打开助手设置，搜索并选择角色与技能，最多 3 项。
此集合 ZIP 供备份和分发；请先解压，内部每个 ZIP 才是一份技能包，不能把整份集合直接导入单技能入口。
内置技能使用稳定标识。要把 ZIP 导入为个人独立副本，需要先解压该技能并修改 SKILL.md 的 name 和目录名，避免覆盖内置标识。
所有规则按 Echo-8 的形式独立编写，未打包外部项目的提示词、代码和资料。
发布准备、封面文案方案、资料取证目前只在实际工具范围内完成文字工作，不能代替平台发布、图片生成或 CDP 浏览器操作。

专业创作示例.e8 含结构与人物并行、正文汇合、审稿返工、表达修订、定稿复核与发布准备。7张卡、2条原生验收回线。未运行，不含密钥，需配置自己的模型再启动。
本版每个专业包包含6个可调用的数据脚本：计数与字面检查、版本对照、状态校验、状态候选、分页查询、字段统计。调用方式见包内references/script-operations.md。它们是受限声明式JSON，不能执行任意JS/Python，不直接改画布。状态入账须由成果执行器实际保存。
长篇新增四阶段手册、22类题材方法和创作案例；短篇新增结构/成稿方法、14类题材方法。其他角色有各自的专业手册。
技能决定业务规则，画布连接决定流程；原文、人工改稿、预算、权限和保存恢复仍由通用执行器处理。
`;
await writeFile(resolve(folder,'使用说明.txt'),guide,'utf8');collection.push({path:'使用说明.txt',data:new TextEncoder().encode(guide)});
const kernel=new ApplicationKernel([createTextNodePlugin(),createSelectionPlugin(),createConnectionsPlugin(),createGroupsPlugin(),createCanvasControlPlugin(),createAIAssistantPlugin()],{persistenceLaunchPolicy:'memory-only'});await kernel.start();
try{
  const dispatch=<T=unknown,>(type:string,payload?:unknown)=>kernel.router.dispatch<T>(type,payload,'core.test');
  const source=await dispatch<{id:string}>('node.create',{title:'创作委托与约束',body:'设计一个城市奇幻短章：修表学徒追查街区停钟，师父似乎隐瞒线索。只写当前开场，不揭示最终真相。主人公不能直接知道师父的动机。基调冷静，人物通过行动表达关心；避免依靠突然出现的能力解围。先由结构规划给出开场范围，人物方案只补必要人物动机和声音。正文以两份方案汇合为依据，审稿逐项检查本委托与已定方案。',x:0,y:80});
  const author=await dispatch<{id:string}>('node.create',{title:'作者保留要求',body:'目前没有额外锁定句。以后需要逐字保留的人工改句，请在这里明确写出，再修改正文；本资料已连接到表达修订、定稿复核和发布准备。',x:0,y:400});
  const task=(ref:string,name:string,instruction:string,skillIds:string[],upstreamRefs:string[]=[]):CollaborationPlan['tasks'][number]=>({ref,name,instruction,upstreamRefs,inputNodeIds:[source.id],memorySourceIds:[],outputTitles:[name+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds}});
  const tasks=[
    task('structure','结构规划','按委托规划当前开场的目标、冲突、行动和停止点；只交付可执行场景计划。',['builtin/fiction-longform','builtin/story-structure-specialist']),
    task('character','人物方案','按委托设计学徒与师父的当前目标、语言和关系压力；新增信息均为本次方案，不补完幕后真相。',['builtin/character-specialist']),
    task('draft','场景写作','读取两份上游成果和原始委托，写完整开场正文。保留当前稿中的人工修改，按本轮反馈作最小必要调整。',['builtin/fiction-longform','builtin/narrative-specialist'],['structure','character']),
    {...task('review','审稿检查','检查正文是否满足委托、结构停止点、人物声音与知情范围。全部必须项满足才通过；问题需指明位置和最小修改要求。缺少证据时无法判定。',['builtin/editorial-review','builtin/continuity-specialist'],['draft']),loopEnabled:true,loop:{version:2 as const,entryId:'draft',criteriaSource:'skills' as const,maxRounds:3}},
    {...task('polish','表达修订','以已审稿的正文为正本做轻度表达修订，只交付正文。落实作者保留要求，不改剧情，不复述审稿报告。',['builtin/natural-expression'],['draft','review']),inputNodeIds:[source.id,author.id]},
    {...task('final-review','定稿复核','检查本轮表达修订稿，正文写作只作改前对照；复验委托、实际长度和作者保留要求。所有必须项满足才通过，不沿用旧审稿结论。',['builtin/editorial-review','builtin/continuity-specialist'],['polish','draft']),inputNodeIds:[source.id,author.id],loopEnabled:true,loop:{version:2 as const,entryId:'polish',criteriaSource:'skills' as const,maxRounds:3}},
    {...task('publish','发布准备','以表达修订稿交付完整正文及简短简介，保留作者锁定句；只做发布文字材料，不上传。',['builtin/publication-preparation'],['polish','final-review']),inputNodeIds:[author.id]},
  ];
  await dispatch('ai.collaboration.plan@1',{version:1,expectedRevision:0,concurrency:2,tasks});
  const bytes=new Uint8Array(await(await serializeProject(await kernel.router.ask<ProjectSource>('system.project.source',undefined,'core.test'))).arrayBuffer());
  await writeFile(resolve(folder,'专业创作示例.e8'),bytes);collection.push({path:'专业创作示例.e8',data:bytes});
}finally{for(const p of kernel.plugins.list().reverse())if(p.status==='active')await kernel.plugins.stop(p.id);}
const manual=new Uint8Array(await readFile(resolve('docs/AI-PROFESSIONAL-SKILLS.zh-CN.md')));collection.push({path:'技能库说明.md',data:manual});
const catalog=JSON.stringify({version:1,libraryVersion:PROFESSIONAL_LIBRARY_VERSION,skills:manifest},null,2);await writeFile(resolve(folder,'catalog.json'),catalog,'utf8');collection.push({path:'catalog.json',data:new TextEncoder().encode(catalog)});
const archive=new Uint8Array(await createZip(collection).arrayBuffer());await writeFile(resolve(folder,'Echo-8-专业文字技能包.zip'),archive);
process.stdout.write(JSON.stringify({directory:folder,skills:manifest.length,archiveBytes:archive.length})+'\n');
