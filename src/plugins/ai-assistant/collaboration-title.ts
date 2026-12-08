/** Preserve planned destinations; otherwise use the generated content's own title, without another model call. */
export function collaborationOutputTitle(planned:string,body:string,assistantName:string):string {
  if(!/^任务成果(?:\s*\d+)?$/u.test(planned.trim()))return planned;
  const first=body.split(/\r?\n/u).map(line=>line.trim()).find(Boolean)??'';
  const title=first.replace(/^#{1,6}\s*/u,'').replace(/^\*\*(.*?)\*\*$/u,'$1').replace(/^[《「【](.*?)[》」】]$/u,'$1').split(/[。！？]/u)[0]!.trim();
  return (title||assistantName+'成果').slice(0,60);
}
