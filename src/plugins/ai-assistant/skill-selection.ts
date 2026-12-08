import type { AISkillDescriptor } from '../../protocols/ai-skills.ts';

function terms(text: string): Set<string> {
  const normalized = text.toLocaleLowerCase();
  const words: string[] = normalized.match(/[a-z0-9][a-z0-9_-]{1,60}/gu) ?? [];
  for (const part of normalized.match(/[\p{Script=Han}]{2,}/gu) ?? []) for (let i=0;i<part.length-1;i++) words.push(part.slice(i,i+2));
  return new Set(words);
}

/** Rank metadata for a bounded catalog; loading remains an explicit model/user tool choice. */
export function rankSkillCatalog(catalog: AISkillDescriptor[], prompt: string, preferred: string[]): AISkillDescriptor[] {
  const wanted = terms(prompt); const documents = catalog.map(skill=>terms(skill.name+' '+skill.id+' '+skill.description));
  const frequency = new Map<string,number>();
  for (const document of documents) for (const term of document) frequency.set(term,(frequency.get(term)??0)+1);
  const score = (skill: AISkillDescriptor,index:number) => (preferred.includes(skill.id)?1_000_000:0) +
    [...documents[index]!].reduce((sum,term)=>sum+(wanted.has(term)?1/Math.sqrt(frequency.get(term)!):0),0) +
    (prompt.includes(skill.id)||prompt.includes(skill.name)?10:0);
  return catalog.map((skill,index)=>({skill,score:score(skill,index)})).sort((a,b)=>b.score-a.score||a.skill.id.localeCompare(b.skill.id)).map(item=>item.skill);
}
