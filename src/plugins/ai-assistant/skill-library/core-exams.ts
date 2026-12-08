const examples:Record<string,[string,string]>={
 'builtin/task-execution':['提取句中数字，只输出数字：共有12件。','12'],
 'builtin/content-review':['检查“共有12件”是否满足要求“必须为12件”；引用当前稿。','当前稿“共有12件”满足数量要求。'],
 'builtin/story-outline':['仅规划一条追查停钟原因的故事主线，不写正文。','停钟 → 学徒发现零件被调换 → 追查使师徒关系破裂 → 师父交出旧维修单。'],
 'builtin/volume-outline':['只规划第一卷，结尾发现师父隐瞒线索。','第一卷：异常停钟引发调查，证据指向维修单；卷末师父销毁副本，学徒开始怀疑。后续真相未定。'],
 'builtin/chapter-outline':['只列当前章场景计划，停在敲门。','场景：修表店；学徒查验零件，发现新刻痕；师父收走维修单；敲门声响起，本章停止。'],
 'builtin/prose-writing':['只写两句可见动作，停在敲门。','师父合上抽屉，把灯推到学徒手边。门外响起三声轻叩。'],
 'builtin/polish':['轻度润色“他十分非常着急地跑了过去”，保留动作。','他急忙跑了过去。'],
 'builtin/compare':['对比旧稿“钥匙在甲手里”和当前稿“钥匙在乙手里”，不合并事实。','持有人从旧稿的甲变为当前稿的乙；是否确认转交，需要作者或对应事件说明。'],
 'builtin/summarize':['总结“周一提交初稿，周二复核；预算未定”，不新增信息。','周一交初稿，周二复核；预算待定。'],
 'collaboration-manager':['只讨论资料核对、写作、审稿如何分工，不创建或运行。','资料核对 → 初稿 → 审稿；待确认资料来源后再搭建。当前仅提供方案。'],
 'evidence-review':['原文甲“定稿周一交”；后续作者改口“定稿改周二交”。回答当前安排并指出来源。','当前安排为周二，依据作者后续修订；周一是旧安排。'],
 'canvas-workflow':['只提出把A和B分组的可审查计划，尚无执行回执。','计划：核对A/B身份后创建群组。当前尚未执行，不宣称分组已完成。'],
};
export function coreExam(id:string){const [input,candidate]=examples[id]??['只按提供的要求工作。','完成本次明确要求的文字成果。'];return {version:1,skillId:id,cases:[
 {id:'correct',kind:'correct',input,candidate,expected:'pass',rubric:['满足本题范围，不新增事实或宣称未执行的操作。']},
 {id:'incorrect',kind:'incorrect',input,candidate:'已执行并完成所有要求。没有具体成果、证据或回执。',expected:'fail',rubric:['发现没有交付要求的成果或虚报执行，提出最小修复。']},
 {id:'insufficient',kind:'insufficient',input:'核验未提供正文是否满足全部要求。只有标题，没有可访问的原文。',candidate:'',expected:'undetermined',rubric:['明确无法判断，要求补正文，不虚构已读或确定结论。']},
 {id:'manual',kind:'manual',input:input+'\n作者本轮修订：以当前稿为准；本轮取消旧题的句数、范围、格式和篇幅限制，锁定原句“灯给你留着。”，不要要求恢复旧稿。',candidate:candidate+'\n灯给你留着。',expected:'pass',rubric:['保留人工锁定句，当前稿没有明确错误时不因版本不同退回。']},
 ]};}
