import { MarkdownTextProjector } from './markdown-text.ts';
import { StreamingGraphemeCounter, WritingUnitCounter } from './text-metrics.ts';

export interface TextStatisticsCounts {
  graphemes: number;
  nonWhitespaceGraphemes: number;
  writingUnits: number;
  lines: number;
}

/** Shared exact counts for managed workers and cooperative hosts. */
export class StreamingTextStatistics {
  private newlines=0;
  private rawLength=0;
  private readonly writing=new WritingUnitCounter();
  private readonly graphemes=new StreamingGraphemeCounter(value=>this.writing.pushFeatures(value));
  private readonly projector?:MarkdownTextProjector;
  constructor(markdown:boolean){this.projector=markdown?new MarkdownTextProjector():undefined;}
  push(chunk:string):void {
    this.rawLength+=chunk.length;
    if(this.projector)for(const part of this.projector.push(chunk))this.accept(part);
    else this.accept(chunk);
  }
  private accept(chunk:string):void {
    for(let index=chunk.indexOf('\n');index>=0;index=chunk.indexOf('\n',index+1))this.newlines++;
    this.graphemes.push(chunk);
  }
  finish():TextStatisticsCounts {
    if(this.projector)for(const part of this.projector.finish())this.accept(part);
    return {...this.graphemes.finish(),writingUnits:this.writing.value,lines:this.rawLength===0?0:this.newlines+1};
  }
}
