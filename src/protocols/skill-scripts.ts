/** Declarative, bounded data programs. They cannot call JS, the shell, filesystem, network or commands. */
export interface SkillScriptDescriptor {id:string;path:string;description:string}
export interface SkillScriptManifest {version:1;scripts:SkillScriptDescriptor[]}
export interface SkillScriptSource {id:string;revision:number;start:number;text:string}
export type SkillScriptOperation='audit-text'|'edit-text'|'compare-text'|'validate-records'|'reduce-records'|'query-records'|'tally-records';
export interface SkillRecordField {type:'string'|'number'|'boolean'|'strings';required?:boolean;enum?:string[]}
export interface SkillRecordSchema {id:string;kinds:Record<string,Record<string,SkillRecordField>>}
export interface SkillAuditRule {id:string;kind:'contains-any'|'requires-any'|'length'|'repeat-paragraph';severity:'warning'|'error';terms?:string[];metric?:'utf16Units'|'unicodeCodePoints'|'nonWhitespaceCodePoints'|'hanCodePoints';minimum?:number;maximum?:number}
export interface SkillScriptProgram {version:1|2|3|4|5;operation:SkillScriptOperation;rules?:SkillAuditRule[];schema?:SkillRecordSchema;textProjection?:({input:0|1;result?:never}|{result:'text';input?:never})&{requireNoErrors:boolean};parameterBatch?:{array:string;maxItems:number;recovery?:{version:1;mode:'source-bound'}}}
export interface SkillRecord {id:string;kind:string;revision:number;fields:Record<string,unknown>;retired?:boolean}
export interface SkillRecordState {version:1;schemaId:string;revision:number;records:SkillRecord[];operations?:Array<{id:string;sha256:string}>}
export interface SkillScriptBatch {version:1;action:'begin'|'append'|'replace'|'read'|'finish'|'discard';id?:string;partId?:string}
export interface SkillScriptArguments {id:string;script:string;sourceIds?:Array<{id:string;revision:number}>;text?:string;texts?:string[];parameters?:Record<string,unknown>;outputPath?:string[];outputFormat?:'json'|'text';batch?:SkillScriptBatch}
