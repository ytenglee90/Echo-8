import type { CollaborationSource } from './ai-collaboration.ts';
export interface WorkflowPreviewRevision {version:1;epoch:number;revision:number}
export interface WorkflowImpact {
  version:1;runId:string;revision:WorkflowPreviewRevision;
  cards:Array<{id:string;name:string;action:'keep'|'adopt'|'rerun';reason:string;sourceIds:string[];sourceNames?:string[];acceptanceInvalidated:boolean}>;
}
export interface WorkflowRoute {
  version:1;graphRevision:number;stages:string[][];joins:string[];
  loops:Array<{controllerId:string;entryId:string;members:string[];round:number;maxRounds:number;status:string;blockedOutside:string[]}>;
}
export interface WorkflowVersionComparison {
  outputs:Array<{id:string;title:string}>;
  version:1;current?:{source:CollaborationSource;text:string};previous?:{sequence:number;text:string;total:number};
  inputs:Array<{source:CollaborationSource;currentRevision?:number;status:'current'|'changed'|'missing'}>;
  input?:{source:CollaborationSource;text?:string;total:number;reason?:string;retained?:boolean;range?:{start:number;length:number}};
}
export interface WorkflowHighlight {version:1;ownerId:string;cards:Array<{id:string;kind:'keep'|'adopt'|'rerun'|'loop'|'blocked'|'entry'}>}
export interface WorkflowContinueInput {runId:string;cardId:string;adopt?:boolean;preview?:WorkflowPreviewRevision}
declare module './commands.ts'{interface ApplicationCommandMap {
 'ai.workflow.continue@2':CommandContract<WorkflowContinueInput&{preview:WorkflowPreviewRevision}>;
}}
declare module './messages.ts'{interface ApplicationQueryMap {
 'ai.workflow.impact@1':MessageContract<{cardId:string},WorkflowImpact|undefined>;
 'ai.workflow.route@1':MessageContract<undefined,WorkflowRoute>;
 'ai.workflow.compare@1':MessageContract<{runId:string;cardId:string;outputId?:string;inputId?:string;start?:number;length?:number},WorkflowVersionComparison>;
}}
