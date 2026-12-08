import type { EventDeclaration, PatchOperation } from './state.ts';
import type { ContentSummary } from './content.ts';
import type { ConnectionNodeGeometry, ConnectionRecord } from './connections.ts';
import type { GroupRecord } from './groups.ts';

export interface ControlNodeFields {
  /** Plan v2 only; offsets are UTF-16 indices into the expected content revision. */
  edit?: { start: number; deleteCount: number; insert: string; expectedRevision: number };
  title?: string;
  text?: string;
  append?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  color?: string;
  presentation?: 'card' | 'text-box';
}
export type ControlNodeAction =
  | (ControlNodeFields & { type: 'create-node'; ref: string; title: string })
  | (ControlNodeFields & { type: 'update-node'; id: string });
export type ControlGroupAction =
  | { type: 'create-group'; ref: string; title: string; members: string[]; color?: string }
  | { type: 'update-group'; id: string; title?: string; members?: string[]; color?: string };
export type ControlConnectionAction =
  | { type: 'create-connection'; ref: string; from: string; to: string; line: 'solid' | 'dashed'; label?: string; color?: string }
  | { type: 'update-connection'; id: string; from?: string; to?: string; line?: 'solid' | 'dashed'; label?: string; color?: string };
export type CanvasControlAction = ControlNodeAction | ControlGroupAction | ControlConnectionAction | { type: 'delete'; ids: string[] };
export interface CanvasControlPlan { version: 1 | 2 | 3; actions: CanvasControlAction[]; answer?: string }

/** Bounded metadata captured only for an explicitly requested canvas-control turn. */
export interface CanvasControlAdmission {
  preparationId: string;
  sessionId: string;
  prompt: string;
  sourceIds?: string[];
}
export interface CanvasControlOffer extends CanvasControlAdmission { text: string; complete: boolean }
export interface WorkspaceCanvasPreview {
  plan: CanvasControlPlan;
  expectedRevision: number;
  /** Read dependencies, including text copied into a newly created node. */
  sourceIds?: string[];
}

export interface CanvasReviewReceipt {
  status: CanvasControlTaskState['plans'][number]['status'];
  createdIds: string[];
  created: Record<string, string>;
  verification?: import('./canvas-agent.ts').CanvasControlVerification;
  error?: string;
}
export interface CanvasControlNativeRequest extends CanvasControlAdmission { selectedIds?: string[] }
export type CanvasCompoundStep = { instruction: string } | { target: string; replace: boolean };
export interface CanvasCompoundRequest extends CanvasControlAdmission { steps: CanvasCompoundStep[]; selectedIds?: string[] }
export interface CanvasCompoundTarget { title: string; sourceId?: string; sourceLength?: number; replace: boolean }
export interface CanvasCompoundPreparation { targets?: CanvasCompoundTarget[]; clarification?: string }
export const CANVAS_CONTROL_RESUME = 'canvasControl.resume@1';
export const CANVAS_CONTROL_RESULT = 'canvasControl.result@1';
export interface CanvasControlResume extends CanvasControlAdmission { sourceIds: string[] }
export interface CanvasControlResult extends CanvasControlAdmission { status: 'applied' | 'failed' | 'dismissed'; count: number; verification?: import('./canvas-agent.ts').CanvasControlVerification['status']; message?: string }
export type CanvasControlPurpose = 'appearance' | 'move' | 'creation' | 'structure' | 'content' | 'general';
export interface CanvasControlContextV2 { instruction: string; objectDirectory: string; targetIds?: string[]; responseSchema?: Record<string, unknown> }
export interface CanvasControlTaskState {
  version: 1;
  plans: Array<{ id: string; goal: string; status: 'pending' | 'applied' | 'undone' | 'changed' | 'failed' | 'dismissed' | 'expired';
    verification?: import('./canvas-agent.ts').CanvasControlVerification;
    actions: unknown[]; actionCount: number; omittedActions: number; targets: Array<{ id: string; title: string; revision: number }>; error?: string }>;
}
export interface CanvasControlReceipt {
  preparationId: string;
  status: CanvasControlTaskState['plans'][number]['status'];
  message: string;
  directPlanId?: string;
  repeatableCreation?: string;
}
export interface CanvasControlPatchPlan {
  patches: PatchOperation[];
  events?: EventDeclaration[];
  created: Record<string, string>;
  nodes?:ContentSummary[];
}

/** A one-shot, owner-authorized operation uses the same canvas application planner as UI plans. */
export interface CanvasOperationRequest { owner:string;token:string }
export interface CanvasOperationPreparation { version?:2; plan:CanvasControlPlan; sourceIds:string[]; targets:import('./connections.ts').ConnectionTargetV2[]; label:string;history:boolean;initialLabelSizes?:Record<string,{width:number;height:number}>;connectionControls?:Record<string,import('./connections.ts').ConnectionLoopControl> }
export interface CanvasOperationReceipt { created:Record<string,string>;nodes:ContentSummary[] }
export type CanvasOperationParticipantRequest=CanvasOperationRequest&({phase:'prepare'}|{phase:'commit';receipt:CanvasOperationReceipt});
export interface CanvasOperationParticipant { handled:boolean;preparation?:CanvasOperationPreparation;patches?:PatchOperation[];events?:EventDeclaration[] }
export interface CanvasControlNodeRequest {
  assistantOrigin?: import('./content.ts').AssistantContentOrigin;
  actions: ControlNodeAction[];
  expected: ContentSummary[];
}
export interface CanvasControlNodePlan extends CanvasControlPatchPlan { nodes: ContentSummary[] }
export interface CanvasControlGroupRequest {
  actions: ControlGroupAction[];
  expected: GroupRecord[];
  nodes: ConnectionNodeGeometry[];
}
export interface CanvasControlGroupPlan extends CanvasControlPatchPlan { targets: ConnectionNodeGeometry[] }
export interface CanvasControlConnectionRequest {
  actions: ControlConnectionAction[];
  expected: ConnectionRecord[];
  nodes: ConnectionNodeGeometry[];
  /** Owner-supplied migration geometry for newly created labelled edges, keyed by action ref. */
  initialLabelSizes?:Record<string,{width:number;height:number}>;
  connectionControls?:Record<string,import('./connections.ts').ConnectionLoopControl>;
}
export interface CanvasControlReview {
  nativeLabel?: string;
  workspaceSteps?: string[];
  verification?: import('./canvas-agent.ts').CanvasControlVerification;
  replacement?: { count: number; nodeCount: number; from: string; to: string; examples: string[] };
  planVersion?: 1 | 2 | 3;
  id: string;
  sessionId: string;
  createdAt: number;
  status: 'pending' | 'applied' | 'dismissed';
  actions: CanvasControlAction[];
  affectedConnections?: string[];
  titles: Record<string, string>;
  error?: string;
}
export interface CanvasControlState {
  open: boolean;
  scope: 'selection' | 'canvas';
  execution: 'direct' | 'review';
  reviews: CanvasControlReview[];
  navigation?: { heading: string; items: Array<{ id: string; label: string }>; choice?: boolean };
  background?: { color: string; previous: string };
}

/** Runtime-only review projection. V1 state and the document/plan formats are unchanged. */
export interface CanvasControlReviewV2 extends CanvasControlReview {
  executionStatus: CanvasControlTaskState['plans'][number]['status'] | 'applying' | 'unavailable';
  expiresAt: number;
  createdIds: string[];
  before: Record<string, Omit<ControlNodeFields, 'edit' | 'text' | 'append'> & { textLength: number }>;
}
export interface CanvasControlStateV2 extends Omit<CanvasControlState, 'reviews'> { reviews: CanvasControlReviewV2[] }
declare module './commands.ts' {
  interface ApplicationCommandMap {
    'canvasControl.navigate@1': CommandContract<{ id: string }>;
    'canvasControl.background.apply@1': CommandContract;
    'canvasControl.background.dismiss@1': CommandContract;
    'canvasControl.open@1': CommandContract;
    'canvasControl.close@1': CommandContract;
    'canvasControl.scope@1': CommandContract<{ scope: 'selection' | 'canvas' }>;
    'canvasControl.execution@1': CommandContract<{ execution: 'direct' | 'review' }>;
    'canvasControl.offer@1': CommandContract<CanvasControlOffer, { message: string; directPlanId?: string }>;
    'canvasControl.offerWorkspace@1': CommandContract<CanvasControlAdmission & { plan: import('./workspace-actions.ts').WorkspacePlan; selectedIds: string[]; descriptions: string[] }, { message: string }>;
    'canvasControl.workspacePreview@1': CommandContract<WorkspaceCanvasPreview, { reviewId: string; message: string }>;
    'canvasControl.native@1': CommandContract<CanvasControlNativeRequest, { message: string }>;
    'canvasControl.execute@1': CommandContract<CanvasOperationRequest,CanvasOperationReceipt>;
    'canvasControl.execute@2': CommandContract<CanvasOperationRequest,CanvasOperationReceipt>;
    'canvasControl.generate@1': CommandContract<{ id: string }, { message: string }>;
    'canvasControl.apply@1': CommandContract<{ id: string }, { createdIds: string[] }>;
    'canvasControl.applyItems@1': CommandContract<{ id: string; items: number[] } | { sessionId: string; items: number[] }, { createdIds: string[] }>;
    'canvasControl.applyItems@2': CommandContract<{ id: string; items: number[] } | { sessionId: string; items: number[] }, { createdIds: string[] }>;
    'canvasControl.updateTitle@1': CommandContract<{ id: string; item: number; title: string }>;
    'canvasControl.resolveTitles@1': CommandContract<{ id: string }>;
    'canvasControl.commit@1': CommandContract<{ id: string; token: string }, { createdIds: string[]; created?: Record<string, string> }>;
    'canvasControl.dismiss@1': CommandContract<{ id: string }>;
    'canvasControl.revisePending@1': CommandContract<{ sessionId: string; change: 'cancel' | 'keep-nodes' }, { message: string }>;
  }
}
declare module './messages.ts' {
  interface ApplicationCapabilityMap {
    'canvasControl.prepareCompound@1': MessageContract<CanvasCompoundRequest, CanvasCompoundPreparation>;
    'canvasControl.operationParticipant@1': MessageContract<CanvasOperationParticipantRequest,CanvasOperationParticipant>;
    'canvasControl.completeCompound@1': MessageContract<CanvasControlAdmission & { texts: string[] }, { text: string }>;
    'canvasControl.bindContent@1': MessageContract<CanvasControlAdmission, { ids: string[]; needsChoice: boolean }>;
    'canvasControl.searchPlan@1': MessageContract<CanvasControlAdmission & { terms: string[]; ungrouped: boolean }, { text: string }>;
    'canvasControl.context@2': MessageContract<CanvasControlAdmission & { purpose?: CanvasControlPurpose }, CanvasControlContextV2>;
    'canvasControl.context@3': MessageContract<CanvasControlAdmission & { purpose?: CanvasControlPurpose }, CanvasControlContextV2>;
    'canvasControl.localPlan@1': MessageContract<CanvasControlAdmission, { handled: boolean; text?: string; unresolvedTarget?: boolean }>;
    'canvasControl.localCreationPlan@1': MessageContract<CanvasControlAdmission & { instructions: string[] }, { handled: boolean; text?: string; unresolvedTarget?: boolean }>;
    'canvasControl.localPlan@2': MessageContract<CanvasControlAdmission & { instructions: string[]; expectedSelectionCount?: number }, { handled: boolean; text?: string; unresolvedTarget?: boolean }>;
    'canvasControl.taskState@1': MessageContract<{ sessionId: string; targetIds?: string[] }, CanvasControlTaskState>;
    'canvasControl.receipt@1': MessageContract<{ sessionId: string; preparationId?: string; goal?: string }, CanvasControlReceipt | undefined>;
    'canvasControl.context@1': MessageContract<CanvasControlAdmission, { instruction: string }>;
    'canvasControl.nodesPlan@1': MessageContract<CanvasControlNodeRequest, CanvasControlNodePlan>;
    'canvasControl.nodesPlan@2': MessageContract<CanvasControlNodeRequest, CanvasControlNodePlan>;
    'canvasControl.nodesPlan@4': MessageContract<CanvasControlNodeRequest, CanvasControlNodePlan>;
    'canvasControl.nodesPlan@3': MessageContract<CanvasControlNodeRequest, CanvasControlNodePlan>;
    'canvasControl.groupsPlan@1': MessageContract<CanvasControlGroupRequest, CanvasControlGroupPlan>;
    'canvasControl.groupsPlan@2': MessageContract<CanvasControlGroupRequest, CanvasControlGroupPlan>;
    'canvasControl.connectionsPlan@1': MessageContract<CanvasControlConnectionRequest, CanvasControlPatchPlan>;
    'canvasControl.connectionsPlan@2': MessageContract<CanvasControlConnectionRequest, CanvasControlPatchPlan>;
    'canvasControl.connectionsPlan@3': MessageContract<CanvasControlConnectionRequest, CanvasControlPatchPlan>;
  }
  interface ApplicationQueryMap {
    'canvasControl.state@2': MessageContract<undefined, CanvasControlStateV2>;
    'canvasControl.state@1': MessageContract<undefined, CanvasControlState>;
    'canvasControl.reviewReceipt@1': MessageContract<{ id: string }, CanvasReviewReceipt | undefined>;
  }
}
