/** Private immutable history values may share equal subtrees; public exports still deep-copy. */
export function isPlainHistoryValue(value:unknown,seen=new WeakSet<object>()):boolean{
  if(value===null||typeof value!=='object')return typeof value!=='function'&&typeof value!=='symbol';
  if(seen.has(value))return true;seen.add(value);
  const prototype=Object.getPrototypeOf(value);if(!Array.isArray(value)&&prototype!==Object.prototype&&prototype!==null)return false;
  return Object.keys(value).every(key=>isPlainHistoryValue((value as Record<string,unknown>)[key],seen));
}
export function cloneHistoryValue(value:unknown,previous:unknown,memo=new WeakMap<object,unknown>(),plain=false):unknown{
  if(!plain&&!isPlainHistoryValue(value)){const copied=structuredClone(value);if(value&&typeof value==='object')memo.set(value,copied);return copied;}
  return clonePlainHistoryValue(value,previous,memo);
}
function clonePlainHistoryValue(value:unknown,previous:unknown,memo:WeakMap<object,unknown>):unknown{
  if(value===null||typeof value!=='object'){
    if(typeof value==='function'||typeof value==='symbol')return structuredClone(value);
    return value;
  }
  if(memo.has(value))return memo.get(value);
  const prototype=Object.getPrototypeOf(value),array=Array.isArray(value);
  if(!array&&prototype!==Object.prototype&&prototype!==null){const copied=structuredClone(value);memo.set(value,copied);return copied;}
  const prior=previous!==null&&typeof previous==='object'&&Array.isArray(previous)===array&&(array||Object.getPrototypeOf(previous)===Object.prototype)?previous as Record<string,unknown>:undefined;
  const output=array?new Array(value.length):{},keys=Object.keys(value);
  memo.set(value,output);
  const priorKeys=prior?Object.keys(prior):[];
  let same=Boolean(prior)&&keys.length===priorKeys.length&&(!array||(prior as unknown as unknown[]).length===value.length);
  for(const [index,key]of keys.entries()){
    const had=Boolean(prior)&&Object.hasOwn(prior!,key),item=clonePlainHistoryValue((value as Record<string,unknown>)[key],had?prior![key]:undefined,memo);
    Object.defineProperty(output,key,{value:item,writable:true,enumerable:true,configurable:true});
    if(!had||priorKeys[index]!==key||!Object.is(item,prior![key]))same=false;
  }
  if(same){memo.set(value,prior);return prior;}
  return output;
}
