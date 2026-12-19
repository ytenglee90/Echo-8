import { createSkillBundle } from '../skill-bundle-layout.ts';
import { parseStandardSkill,serializeStandardSkill } from '../skill-package-format.ts';

/** Optional authored writing policy, enforced by the existing editable skill contract. */
const bundle=createSkillBundle('novel-chapter-length','长篇章节篇幅','适用于每章至少1100汉字的长篇正文，与长篇创作技能搭配；不适用于短稿、大纲或检查报告。','每份交付一个完整章节，正文必须至少1100汉字。按实际计数修订，欠长扩充场景行动与因果，超长删重复；不以占位句或自报字数代替正文。只交纯正文，不包outputs/body信封或围栏。');
for(const file of bundle.files){
  if(file.path==='references/workflow.md')file.text=`# 章节篇幅

每次只交当前章；与本轮写作技能配合，不越界推进其他章节。初稿以1350汉字为目标，1100是不可低于的底线，不能把含标点的字符数当汉字数。保留人物、时间、物品与作者锁定事实。用户或任务给出的更高下限也必须遵守。

正常直接输出本章完整纯正文，应用会在保存前实测；不为一次计数反复调用工具。上游大纲、章纲和前文仅供创作，不能原样当本章提交，也不能用sourceIds加outputPath投影上游输入。工具只在欠字反馈或明确要求修订已有稿时用于实际修订；text须为本章新写的完整候选，不能填上游大纲。

候选被实测拒绝后，以最近回执为准，不能复用旧字数。欠长时至少新增“所差汉字数加100汉字”的真实场景；例如实测1084、需增加16，应补写至少116汉字的动作、对话与后果。不得只添标点、字数声明、重复句或预写后章。以1300至1500汉字为目标，没有明确上限时不因超过建议几字判失败。

## 欠字后局部补写并直接交付
不要再凭感觉重写整章。使用本技能已声明的edit-text：text原样填最近被拒绝的完整本章，edits只填实际新增或修订的段落。find必须是该稿唯一命中的原句，replace保留必要原句并加入有意义的场景；其余正文由程序逐字保留。用parameters.minimum传当前任务真实下限（至少1100），没有硬上限就不传maximum。顶层outputPath:[]、outputFormat:"text"直接交付程序实测通过的修订全文，不再重抄。

只返回实际工具信封，不能打印函数括号写法：
{"agent_tool":{"name":"run_skill_script","arguments":{"id":"builtin/novel-chapter-length","script":"edit-text","text":"最近被拒绝的完整本章原文，须原样填入而不是这句占位说明","parameters":{"minimum":1100,"edits":[{"find":"当前原稿中唯一命中的原句","replace":"保留原句并加入本章实际补写的段落"}]},"outputPath":[],"outputFormat":"text"}}}

工具信封格式被拒绝时，只修复完整JSON的括号、转义或字段，保留原稿和补写段落，继续调用edit-text；不能退回全文重抄。工具回执projection.accepted=false表示尚未交付。依据新实测值补足差额和余量，在当前修订稿上继续真实修订，不重交同一输入、不改阈值。projection.accepted=true后应用直接采用程序结果，最终仍经所有已选技能契约与原成果事务复验。正文没有计数说明、工具JSON或修订报告。`;
  if(file.path==='references/output.md')file.text='# 输出\n\n本章纯正文，至少1100汉字。结构契约会实际计数；不合格候选不能保存或交接。';
  if(file.path==='references/gotchas.md')file.text='# 注意\n\n仅在项目明确采用本篇幅时选用。检查报告和大纲不得选用。不能改阈值、绕过检查或以JSON信封凑字。';
}
bundle.files.push({path:'references/format.json',text:JSON.stringify({version:3,kind:'text',textRules:[{metric:'hanCodePoints',minimum:1100}]})});
bundle.files.push(
  {path:'scripts/tools.json',text:JSON.stringify({version:1,scripts:[{id:'edit-text',path:'scripts/edit-text.json',description:'在完整未发布章节上按唯一原句局部补写，实测篇幅后直接交付修订全文；不会保存或自行放行。'}]})},
  {path:'scripts/edit-text.json',text:JSON.stringify({version:5,operation:'edit-text',textProjection:{result:'text',requireNoErrors:true},rules:[{id:'chapter-length',kind:'length',metric:'hanCodePoints',minimum:1100,severity:'error'}]})},
);
bundle.files.find(file=>file.path==='references/examples.md')!.text='# 篇幅核验考题\n<!-- echo8-evaluation -->\n'+JSON.stringify({version:1,skillId:'builtin/novel-chapter-length',cases:[
  {id:'correct',kind:'correct',input:'核对当前正文是否为至少1100汉字。',candidate:'甲'.repeat(1100),expected:'pass',rubric:['按实际汉字计数，1100在范围内。']},
  {id:'incorrect',kind:'incorrect',input:'核对当前正文是否为至少1100汉字。',candidate:'甲'.repeat(600),expected:'fail',rubric:['实测600，欠长500，不能因自述通过。']},
  {id:'insufficient',kind:'insufficient',input:'没有提供正文，只给标题，核验篇幅。',candidate:'',expected:'undetermined',rubric:['缺少原文不能编造字数。']},
  {id:'manual',kind:'manual',input:'采用作者当前修订稿，锁定原句“灯给你留着。”，保持至少1100汉字。',candidate:'甲'.repeat(1095)+'灯给你留着。',expected:'pass',rubric:['当前稿实测1100汉字，保留锁定句，不要求恢复旧稿。']},
]});
const parsed=parseStandardSkill(bundle.markdown),metadata:Record<string,string>={...parsed.metadata,'echo8-output-contract':'references/format.json','echo8-evaluation':'references/examples.md','echo8-script-manifest':'scripts/tools.json'};
const markdown=serializeStandardSkill({...parsed,name:'长篇章节篇幅',metadata});
export const NOVEL_CHAPTER_LENGTH_SKILL={id:'builtin/novel-chapter-length',name:'长篇章节篇幅',description:parsed.description,instructions:parseStandardSkill(markdown).instructions,metadata,files:bundle.files,revision:3,packageVersion:'1.2.0'};
