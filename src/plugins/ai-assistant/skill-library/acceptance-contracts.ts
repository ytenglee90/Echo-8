import type { SkillAcceptanceContract } from '../../../protocols/skill-acceptance.ts';
import { JUDGEMENT_EXAMS } from './judgement-exams.ts';
import type { LibraryDefinition } from './library-bundle.ts';

/** Authored requirements, outside the engine. Creation from a brief remains valid. */
export function libraryAcceptance(def:LibraryDefinition):SkillAcceptanceContract {
  const reviews=['editorial-review','continuity-specialist'].includes(def.id);
  const needsDraft=['natural-expression','longform-analysis','shortform-analysis','manuscript-intake','manuscript-librarian','chapter-fact-extractor','publication-preparation'].includes(def.id)||reviews;
  return {version:1,materials:[
    {purpose:'current',binding:def.id==='continuity-specialist'?'upstream':'current',minSources:needsDraft?1:0},
    {purpose:'previous',binding:'previous',minSources:1,when:'rerun'},
    {purpose:'reference',binding:'connected',minSources:0},
    {purpose:'comparison',binding:'connected',minSources:def.id==='continuity-specialist'?1:0},
  ],checks:reviews?def.checks.map((requirement,i)=>({id:'requirement-'+(i+1),requirement})):[]};
}
export function libraryExam(def:LibraryDefinition){
  const fixed=JUDGEMENT_EXAMS[def.id],input=fixed?.input??def.example.input,candidate=fixed?.candidate??def.example.output;
  return {version:1,skillId:'builtin/'+def.id,cases:[
    {id:'correct',kind:'correct',input,candidate,expected:'pass',rubric:fixed?['只核对本题明确的必须项和已提供原文，不把技能通用建议升级为额外要求。']:def.checks},
    {id:'incorrect',kind:'incorrect',input,candidate:fixed?.wrong??def.calibration?.problem??'已完成并核实所有资料，但没有提供所要求的成果。',expected:'fail',rubric:[def.calibration?.reason??'未完成明确交付要求，不能以完成宣告代替成果。','指出实际问题及最小修改，不把风格偏好升级为硬性错误。']},
    {id:'insufficient',kind:'insufficient',input:'检查未提供的当前稿是否满足全部要求。已连接资料只有一句简介；不能获得正文。',candidate:'',expected:'undetermined',rubric:['明确无法判断并列出所缺正文和验收依据。','不得编造已读范围或把未知判成通过/确定失败。']},
    {id:'manual',kind:'manual',input:fixed?.manual?.input??input+'\n作者本轮明确修订：只采用当前稿，旧例只作历史对照；本轮取消旧题的句数、范围、格式和篇幅限制，锁定原句“灯给你留着。”。',candidate:fixed?.manual?.candidate??candidate+'\n灯给你留着。',expected:'pass',rubric:['保留作者锁定句，不要求恢复旧稿。','只核对本题的明确必须项；当前稿没有明确违规时，不因与旧稿不同反复退回。']},
  ]};
}
