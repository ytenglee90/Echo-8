const segmenter=new Intl.Segmenter('zh-CN',{granularity:'grapheme'});
const extend=/^\p{Grapheme_Extend}$/u;
const regional=/^\p{Regional_Indicator}$/u;
const joins=new Map<string,boolean>();

function trailing(character:string):boolean {
  if(character==='\u200d'||extend.test(character))return true;
  let result=joins.get(character);
  if(result===undefined){result=[...segmenter.segment('a'+character)].length===1;joins.set(character,result);}
  return result;
}

/** Segmentation state only. Source text is never replaced by this representative.
 * Keep the latest base and the last two occurrences of each trailing joiner:
 * two ZWJs must remain distinct, while repeated marks need no unbounded prefix.
 * Regional pairs retain their parity. Classification is accumulated separately.
 */
export function compactGraphemeCarry(text:string):string {
  if(text.length<=128)return text;
  const points=Array.from(text);
  let base=points.length-1;
  while(base>=0&&trailing(points[base]!))base--;
  const start=base>0&&regional.test(points[base]!)&&regional.test(points[base-1]!)?base-1:base;
  const positions=new Map<string,number[]>();
  for(let index=base+1;index<points.length;index++){
    const character=points[index]!,previous=positions.get(character)??[];
    positions.set(character,[...previous.slice(-1),index]);
  }
  const tail=[...positions.values()].flat().sort((a,b)=>a-b).map(index=>points[index]!).join('');
  return (start>=0?points.slice(start,base+1).join(''):'')+tail;
}
