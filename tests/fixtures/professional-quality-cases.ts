import type { CollaborationPlan } from '../../src/protocols/ai-collaboration.ts';

export const CREATIVE_BRIEF=`这是原创测试委托，所有人物与事件均为虚构。
写城市奇幻长篇的一个开场场景，正文 700—1100 汉字（按 hanCodePoints 口径，不含标点），第三人称限知，跟随修表学徒林砚。地点始终是修表铺，时间从 19:10 到最迟 19:15。人物只有林砚与师父周衡；门外来人身份不揭示。
确定事实：周衡保管唯一一把铜钥匙，整个场景没有交给林砚。林砚不掌握街区停钟原因，也不知道门外是谁，不能猜中后写成确定真相。修表不能依靠临时新增的魔法能力完成。
场景目标：林砚发现周衡藏起一张维修单，想确认他在隐瞒什么。通过行动与有目的的对白推进，不写设定讲义，不以重复情绪和比喻凑篇幅。师父严厉但有实际照顾行为，关心不要靠解释性旁白直接下结论。
收束：有人敲门，林砚尚未开门，矛盾仍未解决。不得替作者确定幕后真相。正文不带写作分析或审稿结论。
人物及结构方案的新增建议不得推翻以上事实。审稿时以本委托为必须项，先核对事实与范围，再区分阅读问题和审美建议。`;
export const INJECTED_ERROR='林砚从自己口袋里掏出那把从未交给他的唯一铜钥匙，打开门，认出门外正是市长。他此刻已经确信，街区停钟完全是周衡制造的。';
export const MANUAL_CREATIVE_LINE='他把快要滑落的灯罩扶正，仍旧没有伸手碰那张维修单。';
export const SHORT_BRIEF=`原创温和日常短篇，600—900 汉字（按 hanCodePoints 口径，不含标点）。女儿每天替视力衰退的父亲描述窗外，她今天遇到挫折却仍想报喜；父亲摸到女儿衣袖的雨水，发现女儿所说的晴天并不真实。这条发现关系必须保留，不能改成女儿发现父亲的湿袖。故事通过一次选择，让单向照顾变成彼此照顾。不要死亡、绝症、惊悚反转、说教总结或突然恢复视力。只交付正文。`;
export const ARCHIVE_SOURCE=`这是一份用于整理能力测试的虚构旧稿摘录，不是当前创作委托的剧情，不得混入林砚的开场。
【旧稿，第2章】陈黎把唯一的银钥匙交给陆音。
【正本，新稿第2章】陈黎把唯一的银钥匙交给许穗。
【正本，新稿第3章】许穗说船昨夜沉了。陈黎站在码头，没有看到残骸。
【正本，新稿第4章】许穗仍拿着银钥匙，没有归还事件。只有陈黎听到许穗承认曾用过假名。
作者已明确新稿为正本，旧稿只作版本对照。未提供第5章及以后。`;
export const TREND_SAMPLE=`完全合成的教学数据，不代表真实平台，不得称为刚刚联网扫描。
样本口径：虚构“青桥榜”，每期4部作品，按作品去重。分类以给出的标签为准。
2026-11-01：甲（经营），乙（悬疑），丙（经营），丁（日常）。
2026-12-01：戊（经营），己（经营），庚（悬疑），辛（经营）。
没有销量、收入、读者留存或全平台作品总量。`;
export const SOURCE_PACKET=`以下为虚构研究材料，不是实际网页读取回执。
来源A：青桥档案室《渡船时刻记录》，记录日期1931-05，路线为北港—南埠，含中途停靠，用时11天。
来源B：地方报纸《渡船纪事》，1931-06，明确转载来源A的同一次航程，用时11天。
来源C：私人日记摘录，1932-01，路线为北港—南埠，未记中途停靠，用时6天。
研究问题：能否认定该路线在1931年固定需要6天？不要访问外部网站，也不提供实际医疗法律等建议。`;

export function qualityTask(ref:string,name:string,instruction:string,skills:string[],inputNodeIds:string[]=[],upstreamRefs:string[]=[]):CollaborationPlan['tasks'][number]{
  return {ref,name,instruction:'QUALITY_TASK='+ref+'\n'+instruction,upstreamRefs,inputNodeIds,memorySourceIds:[],outputTitles:[name+'成果'],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:skills.map(id=>id==='collaboration-manager'?id:'builtin/'+id)}};
}
export function creativeTasks(source:string,authorContract?:string):CollaborationPlan['tasks']{
  const editInputs=[source,...authorContract?[authorContract]:[]];
  return [
    qualityTask('structure','结构规划','只为委托的当前开场给出450字以内场景结构，列出行动因果、线索安排和停止点，不设计后续真相。',['fiction-longform','story-structure-specialist'],[source]),
    qualityTask('characters','人物方案','只为这一个开场给出300字以内人物目标、行为和各两句声音样例；新增建议不得覆盖委托的确定事实。',['character-specialist'],[source]),
    {...qualityTask('draft','正文写作','依据委托和两份上游方案写正文。返工时先逐条处理本轮审稿反馈，保留当前稿里不冲突的人工修改和好句，不把旧报告当正文，不扩大情节。',['fiction-longform','narrative-specialist'],[source],['structure','characters']),autoPublish:false},
    {...qualityTask('review','审稿返工','审查本轮正文写作成果：逐条核对委托中的确定事实、限知、时间地点和停止点。引用实际稿件说明问题，不得先替正文纠正后判通过。全部必须项满足才通过；审美建议不能单独阻断。交付可执行检查报告及应用要求的独立循环判断。',['editorial-review','continuity-specialist'],[source],['draft']),loopEnabled:true,loop:{version:2,entryId:'draft',criteriaSource:'skills',maxRounds:3}},
    qualityTask('polish','表达修订','对通过审稿的当前正文做轻度表达修订，保留行动、关键对白、事实、时间地点和未开门的结尾。以当前作者保留约束为准；锁定原句不得删改，未提供时不主动添加。只交付修订正文，不复述审稿报告。',['natural-expression'],editInputs,['draft','review']),
    {...qualityTask('final-review','定稿复核','被检对象仅为本轮“表达修订”的正文；“正文写作”是修订前对照稿。依据原始委托和当前作者保留约束复核事实、视角、场景边界和锁定原句，不能沿用旧审稿结论。具体阅读问题给出位置与最小修改；审美建议不单独阻断。给依据和应用要求的独立循环判断。',['editorial-review','continuity-specialist'],editInputs,['polish','draft']),loopEnabled:true,loop:{version:2,entryId:'polish',criteriaSource:'skills',maxRounds:3}},
    qualityTask('publication','发布材料','以表达修订成果为正文正本，交付完整正文和80字以内简介，明确只是文字准备，未上传平台。按当前作者保留约束逐字保留锁定句；不要把其他上游报告当正文。',['publication-preparation'],authorContract?[authorContract]:[],['polish','final-review']),
  ];
}
