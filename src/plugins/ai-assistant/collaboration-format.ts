/** Accept one complete JSON document, optionally in a single Markdown JSON fence. */
export function parseCollaborationJSON(text:string):unknown {
  const trimmed=text.trim(),fenced=/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/iu.exec(trimmed);
  const candidate=fenced?.[1]??trimmed;
  try{return JSON.parse(candidate);}catch{
    // Remove only a structural trailing comma; quoted novel text stays byte-exact.
    let quoted=false,escaped=false,normalized='';
    for(let index=0;index<candidate.length;index++){
      const char=candidate[index]!;
      if(quoted){normalized+=char;if(escaped)escaped=false;else if(char==='\\')escaped=true;else if(char==='"')quoted=false;continue;}
      if(char==='"')quoted=true;
      if(char===','&&/^\s*[}\]]/u.test(candidate.slice(index+1)))continue;
      normalized+=char;
    }
    return JSON.parse(normalized);
  }
}
