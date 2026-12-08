export interface AIWorkflowRequestIdentity {version:1;runId:string;cardId:string;attempt:string;requestId?:string}
export interface AIRequestIdentity { sessionId: string; userTurn: number; workflow?:AIWorkflowRequestIdentity }
export interface AIWorkflowTraceRequest {sessionId:string;workflow:AIWorkflowRequestIdentity;cursor?:number;requestId?:string;start?:number;length?:number}
export interface AIWorkflowTracePage {requests:Array<Omit<AIRequestSnapshot,'body'|'headers'>>;nextCursor?:number;requestId?:string;start?:number;body?:string;totalCharacters?:number}
export interface AIRequestSnapshot extends AIRequestIdentity {
  id: string; timestamp: number; endpoint: string; method: string;
  headers: Record<string, string>; body?: string; bodyLength: number; omitted?: boolean;
}
export interface AIRequestInspectionState { sessionId: string; turn: number; requests: AIRequestSnapshot[]; error?: string }

declare module './commands.ts' {
  interface ApplicationCommandMap {
    'ai.request.inspect@1': CommandContract<{ sessionId: string; turn: number }>;
    'ai.request.closeInspection@1': CommandContract;
  }
}
declare module './messages.ts' {
  interface ApplicationCapabilityMap {
    'ai.provider.requestTrace@1': MessageContract<AIRequestIdentity, AIRequestSnapshot[]>;
    'ai.provider.requestTrace@2': MessageContract<AIWorkflowTraceRequest,AIWorkflowTracePage>;
  }
  interface ApplicationQueryMap {
    'ai.request.inspection@1': MessageContract<undefined, AIRequestInspectionState | undefined>;
  }
}
