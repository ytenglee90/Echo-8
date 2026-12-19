import type { CollaborationCard,CollaborationSource } from './ai-collaboration.ts';
import type { AIWorkflowTracePage } from './ai-request-inspection.ts';
export interface WorkflowArtifact {version:1;sequence:number;runId:string;cardId:string;attempt:string;at:number;kind:'generated'|'adopted';outputs:CollaborationSource[];inputs?:CollaborationSource[];bodyRanges?:{version:1;ranges:Array<{id:string;start:number;length:number}>};transcript?:{sessionId:string;start:number;length:number}}
export interface WorkflowArtifactPage {items:Array<WorkflowArtifact&{states:Array<'current'|'superseded'|'missing'>}>;nextCursor?:number}
export interface WorkflowSlot {id:string;title:string;kind:'text'|'group';required:boolean}
export interface WorkflowTemplate {version:1;id:string;name:string;createdAt:number;cards:CollaborationCard[];slots:WorkflowSlot[];skills:Array<{id:string;revision:number}>}
export interface WorkflowTemplateCheck {missing:string[];changedSkills:string[];slots:WorkflowSlot[]}
export interface WorkflowTakeover {runId:string;cardId:string;sessionId:string;mode:'discuss'|'edit';targetId?:string}
export interface WorkflowWorkbenchState {takeover?:WorkflowTakeover;targets:Array<{id:string;title:string}>;affected:number;action:'resume'|'retry'|'rerun'|'adopt';chatBusy:boolean}
export const WORKBENCH_COMMANDS=['ai.workflow.takeover@1','ai.workflow.continue@1','ai.workflow.continue@2','ai.workflow.template.save@1','ai.workflow.template.remove@1','ai.workflow.template.instantiate@1','ai.workflow.template.restore@1'] as const;
declare module './commands.ts' {interface ApplicationCommandMap {
 'ai.workflow.takeover@1':CommandContract<{runId:string;cardId:string;mode:'discuss'|'edit';targetId?:string}>;
 'ai.workflow.continue@1':CommandContract<{runId:string;cardId:string;adopt?:boolean}>;
 'ai.workflow.template.save@1':CommandContract<{name:string},{id:string}>;
 'ai.workflow.template.remove@1':CommandContract<{id:string}>;
 'ai.workflow.template.restore@1':CommandContract<{version:1;templates:WorkflowTemplate[]}>;
 'ai.workflow.template.instantiate@1':CommandContract<{id:string;expectedRevision:number;bindings:Record<string,string>},{cardIds:string[]}>;
}}
declare module './messages.ts' {interface ApplicationQueryMap {
 'ai.workflow.workbench@1':MessageContract<{cardId:string},WorkflowWorkbenchState>;
 'ai.workflow.artifacts@1':MessageContract<{runId:string;cardId?:string;cursor?:number},WorkflowArtifactPage>;
 'ai.workflow.artifactText@1':MessageContract<{runId:string;sequence:number;start:number;length:number},{text:string;total:number}>;
 'ai.workflow.requests@1':MessageContract<{runId:string;cardId:string;attempt:string;cursor?:number;requestId?:string;start?:number;length?:number},AIWorkflowTracePage>;
 'ai.workflow.templates@1':MessageContract<undefined,WorkflowTemplate[]>;
 'ai.workflow.template.check@1':MessageContract<{id:string;bindings:Record<string,string>},WorkflowTemplateCheck>;
}}
