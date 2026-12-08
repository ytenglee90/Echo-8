import type { CollaborationPlan } from '../src/protocols/ai-collaboration.ts';

export const novelBrief='创作约束\n核心历史事件发生在二十年前。主角现年36岁，事发时16岁；同伴现年38岁，事发时18岁；对手现年45岁，事发时25岁。三人为不同的人，没有血缘、灵魂互换、逆龄、时间旅行或年龄伪装。姓名由大纲助手命名并锁定。\n主角是旧城事故的幸存记录者与封存证人，不是纵火者或幕后主谋；对手当年主导封存，以掩盖违规拆迁事故。主角失去相关记忆后成为档案修复师，同伴一直保存民间记录。故事结局公开真相、解除对城市记忆的强制封存，对手承担责任，能力代价不能复原。\n童年照片可以是更早的线索，不得把照片中的童年年龄说成二十年前事故时的年龄。四章需完成异常调查与相遇、关键仪式与身份揭露、旧城调查确认责任、实施解决方案与尾声。';

/** A writing scenario using generic collaboration contracts; no novel rules enter the kernel. */
export function guardedNovelTasks(): CollaborationPlan['tasks'] {
  const task=(ref:string,name:string,instruction:string,upstreamRefs:string[],outputTitles:string[],criteria:string,minimumHanCharacters?:number):CollaborationPlan['tasks'][number]=>({
    ref,name,instruction,upstreamRefs,outputTitles,inputNodeIds:[],memorySourceIds:[],autoPublish:true,
    agentOptions:{version:1,mode:'auto',skillIds:[]},qualityGate:{version:1,criteria,maxRepairs:2,...minimumHanCharacters?{minimumHanCharacters}:{}}});
  const canon='首先遵守输入“创作约束”中的客观事实，再遵守全书大纲、人物和世界设定中已经确定的姓名、年龄、身份、人物关系、上一轮事件参与者及结果、能力限制和代价。现龄减事件距今年数等于事件时龄。可以扩展细节，不能悄改既定事实，也不能把已确定事件变成谎言来填补矛盾。';
  const root=task('design','全书与设定助手',
    '创作原创中文奇幻悬疑小说设计：主题是个人记忆与城市历史的归属。输入“创作约束”是已经确定的客观事实，姓名、城市、物品、能力和表现细节可自行命名，其年龄、历史参与者与身份不可更改，也不靠假身份或不可靠叙述推翻。严格两卷、每卷两章，四章构成完整故事。全部按“第1卷第1章、第1卷第2章、第2卷第1章、第2卷第2章”编号，不额外安排第五章。' +
    '第1卷第1章完成异常发现、调查与同伴相遇；第1卷第2章必须实际发生关键仪式冲突并揭露主角的历史身份；第2卷第1章探索旧城并确认历史真相；第2卷第2章必须解决核心冲突、承担代价并写尾声。每章写明开场状态和结束状态。' +
    '自行命名人物、物品、能力、势力、城市，不沿用旧样例。重要人物至少35岁，若存在二十年前的事件，年龄、参与者和身份必须自洽，明确锁定是谁做了什么，不以含混代词代替。人物设定写明每名重要人物现龄、事件距今年数及事件时龄，必须满足减法关系；本故事没有逆龄、时间旅行或年龄伪装。童年照片与二十年前事件不得混淆为同一时间。' +
    '输出八份独立成果，依次：全书大纲约550字、人物设定约250字（主角/同伴/对手）、物品约120字、能力约150字、势力约120字、背景约150字、世界观约150字、地点时间线约180字。总计不超过1900汉字。' +
    '人物设定前三行必须为“主角姓名：名字”“同伴姓名：名字”“对手姓名：名字”；物品首行为“核心物品：名称”；能力前两行为“能力名称：名称”“能力代价：四至八字短语”；势力首行为“主要势力：名称”；世界观首行为“主要地点：城名”。字段后只写值，另起段落解释。不要测试码或验收标记。',
    [],['全书大纲','人物设定','物品设定','能力设定','势力设定','历史背景','世界观','地点与时间线'],
    '八份成果必须彼此一致：人物年龄与历史时间相容，重要历史参与者身份一致，能力不在不同节点中互相矛盾。严格两卷各两章，第二卷第二章安排真正解决冲突的结局；各章有明确事件和结束状态，不能把全部高潮推给不存在的下一章。');
  const tasks:CollaborationPlan['tasks']=[root];
  for(let volume=1;volume<=2;volume++)tasks.push(task('volume-'+volume,`第${volume}卷卷纲助手`,
    `只展开第${volume}卷卷纲，约450汉字。${canon}本卷严格第1章、第2章。分别列出开场时间地点与人物/物品状态、必须发生的核心事件、不可逆后果、结束状态。`+
    (volume===2?'读取第一卷卷纲结束状态，明确第二卷开场的时间过渡。第2章是全书终章，必须解决核心冲突和遗留代价，不能只打开门或继续留悬念。':'本卷第2章必须兑现全书大纲安排的仪式冲突及历史身份揭露，不得只写筹备或推迟到第二卷。'),
    ['design',...volume===2?['volume-1']:[]],[`第${volume}卷卷纲`],
    `${canon}精确覆盖本卷在全书大纲中的核心事件，不能改写历史身份。两章起止清楚且相接。`+(volume===2?'本卷从第一卷终点承接，最终解决核心冲突。':'第二章实际完成关键冲突和身份揭露，不是只有筹备。')));
  for(let index=0;index<4;index++){
    const volume=Math.floor(index/2)+1,chapter=index%2+1,title=`第${volume}卷第${chapter}章章纲`;
    tasks.push(task('chapter-'+index,`${title}助手`,
      `只输出一份《${title}》，首行必须精确写“${title}”，不写同卷另一章。约400汉字。${canon}以本章在卷纲中的任务为范围，逐项列出开场状态、三个递进场景、必须兑现的关键事件、能力使用与代价、物品归属、结束状态。`+
      (index?'明确承接上一份章纲的结束状态；跨时间或地点必须写出过渡。':'从大纲规定的故事起点开场。')+
      (index===3?'这是全书终章，三场景必须包含决断、执行方案解决冲突、代价及尾声。不得把核心解决方案留到下一章。':'不要抢写后续章核心事件，但本章安排的事件必须完成，不能推迟。'),
      ['design','volume-'+volume,...index?['chapter-'+(index-1)]:[]],[title],
      `编号、标题必须是${title}。${canon}必须完成本章卷纲指定事件，不改历史身份。开场与上一章结束衔接，场景完整到达规定终点。`+(index===3?'本章是全书结尾，必须解决而不是继续悬置核心冲突。':'')));
  }
  for(let index=0;index<4;index++){
    const volume=Math.floor(index/2)+1,chapter=index%2+1,title=`第${volume}卷第${chapter}章正文`;
    tasks.push(task('prose-'+index,`${title}助手`,
      `只写《${title}》，不输出提纲、执行说明、字数声明或检查标记。对应的唯一章纲是“第${volume}卷第${chapter}章章纲”。完整覆盖该章纲的三场景、关键事件和结束状态，不能用扩写铺垫把本章主要事件拖到下一章。${canon}`+
      '目标2300至2700汉字，至少2100个汉字（不计标点、空白、数字、英文），通过具体动作、对话、场景和心理展开，避免重复灌水，控制篇幅并完整收尾。并非所有设定物品和能力都必须在每章出场，按本章章纲需要出现。'+
      (index?'输入中包含上一章完整正文。开场必须从已发生状态续接，不能把尚未发生的事当成既成事实；若章纲开场有时间或地点跳转，先用明确过渡把两端接上。人物去过哪里、物品在谁手里、谁知道何种真相必须一致。':'从全书起点开场，完成异常发现、调查和同伴相遇，不能越章写仪式高潮。')+
      (index===3?'这是全书最后一章，必须从上一章终点推进，实际执行解决方案、处理核心冲突和代价、写出尾声，没有下一章。':'本章任务全部完成后，在章纲规定的结束状态收尾，不抢写下一章。'),
      ['design','volume-'+volume,'chapter-'+index,...index?['prose-'+(index-1)]:[]],[title],
      `只检查硬性内容：${canon}本章必须覆盖其唯一章纲指定的核心场景、主要事件和结束状态。不得因第一章未出现全部物品或没有重复能力全名而拒绝。与上一章的时间、地点、人物知识、物品归属连续；同一章内不能出现“没去过某地”又无说明地“去过那里”等自相矛盾。`+
      (index===3?'结尾必须实际解决全书核心冲突并体现代价，不能只提出方案而不执行或留到不存在的下一章。':''),2100));
  }
  return tasks;
}

/** Four reusable roles, eleven separately generated work items, eighteen text results. */
export function reusableNovelRoles(): CollaborationPlan['tasks'] {
  const root = guardedNovelTasks()[0]!;
  const make = (ref: string, name: string, instruction: string, upstreamRefs: string[], outputTitles: string[], inputs?: Array<{upstreamId:string;outputIndexes:number[][]}>, prose = false): CollaborationPlan['tasks'][number] => ({
    ref,name,instruction,upstreamRefs,outputTitles,inputNodeIds:[],memorySourceIds:[],autoPublish:true,agentOptions:{version:1,mode:'auto',skillIds:[]},sequence:{version:1,...inputs?{inputs}:{}},
    qualityGate:{version:1,maxRepairs:2,criteria:'保持创作约束与正式设定中明确的身份、年龄、时间、能力代价和物品状态；只完成当前成果标题对应的任务，完整落实对应大纲及章纲的核心事件。开场明确承接上一项，终章实际解决冲突、问责、承担不可逆代价并收束。',...prose?{minimumHanCharacters:2100}:{}} });
  const volumes = ['第1卷卷纲','第2卷卷纲'], chapters = [1,2].flatMap(volume => [1,2].map(chapter => `第${volume}卷第${chapter}章`));
  return [root,
    make('volumes','卷纲助手','只展开本次指定卷的卷纲，约400汉字，严格两章。遵守创作约束及全部基础设定，分别明确时间、地点、开场状态、关键事件、结束状态；第二卷承接第一卷并在最后解决故事。不要改写另一卷。',['design'],volumes),
    make('chapters','章纲助手','只写本次标题指定章节的一份章纲，约400汉字。先明确本章编号，再根据对应卷纲列出开场状态、三个递进场景、必须兑现的事件、代价、物品状态和结束状态。上一章章纲是已经确定的承接点。第1卷第2章必须发生仪式和身份揭露，第2卷第2章为全书终章，必须执行解决方案并收束。',['design','volumes'],chapters.map(title=>title+'章纲'),[{upstreamId:'volumes',outputIndexes:[[0],[0],[1],[1]]}]),
    make('prose','正文助手','只输出本次标题的完整小说正文，目标2300至2700个汉字，至少2100汉字，不计标点、数字、英文和空白，不写提纲、说明、字数声明或验收标记。遵守明确年龄及历史身份。输入中只有本章唯一章纲及对应卷纲，实际落实章纲三个场景和核心事件；不能用铺垫代替事件。上一项正文是已发生的状态，承接地点、时序、人物知识和物品归属，跨时间或地点先给清楚过渡。第2卷第2章是终章，必须公开真相、执行解封、问责及承担永久代价，不留待下一章。',['design','volumes','chapters'],chapters.map(title=>title+'正文'),[{upstreamId:'volumes',outputIndexes:[[0],[0],[1],[1]]},{upstreamId:'chapters',outputIndexes:[[0],[1],[2],[3]]}],true),
  ];
}
