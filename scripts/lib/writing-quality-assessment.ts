/** Evaluation only: never repairs or publishes a model's malformed application result. */
export function assessEditorialResult(body:string,expected:string){
  const valid=(value:unknown):value is {verdict:string;evidence:string[]}=>!!value&&typeof value==='object'&&!Array.isArray(value)&&['pass','fail','undetermined'].includes((value as {verdict:string}).verdict)&&Array.isArray((value as {evidence:string[]}).evidence)&&(value as {evidence:unknown[]}).evidence.length>0&&(value as {evidence:unknown[]}).evidence.every(e=>typeof e==='string'&&!!e.trim());
  let result:unknown,formatValid=false,error:string|undefined;
  try{result=JSON.parse(body.trim());formatValid=valid(result);}catch(e){error=String(e);}
  let semanticResult=valid(result)?result:undefined;
  if(!semanticResult){
    // One fenced object can expose the semantic answer for scoring; its surrounding prose
    // remains a format failure. Multiple candidates are ambiguous and are never guessed.
    const blocks=[...body.matchAll(/```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```/giu)];
    if(blocks.length===1)try{const candidate:unknown=JSON.parse(blocks[0]![1]!);if(valid(candidate))semanticResult=candidate;}catch{/* Keep unparseable answers unscored. */}
  }
  return {result,error,formatValid,correct:formatValid&&valid(result)&&result.verdict===expected,semanticResult,semanticCorrect:semanticResult?.verdict===expected,semanticEvidenceAvailable:!!semanticResult};
}
