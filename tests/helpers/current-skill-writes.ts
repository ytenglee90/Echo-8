import type { ApplicationKernel } from '../../src/core/kernel.ts';
import type { AISkillDescriptor } from '../../src/protocols/ai-skills.ts';
interface Harness { kernel: ApplicationKernel; dispatch(type:string,payload?:unknown):Promise<unknown> }
export async function updateCurrentSkill(h:Harness,input:{id:string;expectedRevision:number;name:string;description:string;instructions:string}):Promise<AISkillDescriptor>{
 const rows=await h.kernel.capabilities.request<{skills:AISkillDescriptor[]}>('ai.skills.catalog@2');
 const skill=rows.skills.find(skill=>skill.id===input.id);
 return await h.dispatch('ai.skills.update@2',{...input,version:2,automation:skill?.automation??{version:3,capabilities:[]}}) as AISkillDescriptor;
}
export async function createCurrentSkill(h:Harness,input:{name:string;instructions:string}):Promise<AISkillDescriptor>{
 return await h.dispatch('ai.skills.create@3',{version:3,...input,description:'自定义角色工作方式',automation:{version:3,capabilities:[]}}) as AISkillDescriptor;
}
