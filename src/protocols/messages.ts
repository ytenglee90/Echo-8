export interface MessageContract<TInput, TResult> {
  input: TInput;
  result: TResult;
}


/** Closed built-in query-name registry. Runtime handlers still validate every input. */
export interface ApplicationQueryMap {
  'ai.catalog': MessageContract<undefined, import('./ai-assistant-requests.ts').AICatalogSnapshot>;
  'ai.memory.deleteConfirmation': MessageContract<undefined, { sourceId: string; title: string; } | undefined>;
  'ai.memoryCatalog': MessageContract<undefined, import('./ai.ts').AIMemoryCatalogSnapshot>;
  'ai.pendingPreparation': MessageContract<{ sessionId: string; }, import('./ai.ts').AIPreparedContext | undefined>;
  'ai.promptTemplates': MessageContract<undefined, import('./ai.ts').AIPromptTemplateCatalog>;
  'ai.state': MessageContract<undefined, import('./ai-assistant-requests.ts').AIAssistantState>;
  'ai.transcript': MessageContract<{ sessionId: string; }, import('./ai-assistant-requests.ts').AITranscriptSnapshot>;
  'aiProvider.state': MessageContract<undefined, import('./ai-provider-requests.ts').AIProviderPanelState>;
  'cloudSync.deleteConfirmation': MessageContract<undefined, import('../cloud/contracts.ts').CloudProjectDeleteConfirmation | undefined>;
  'cloudSync.projects': MessageContract<undefined, import('../cloud/contracts.ts').CloudProjectSummary[]>;
  'cloudSync.state': MessageContract<undefined, import('../cloud/contracts.ts').CloudSyncState>;
  'commandPalette.state': MessageContract<undefined, { open: boolean; }>;
  'diagnostics.state': MessageContract<undefined, { open: boolean; operationLog: boolean; }>;
  'editor.openPanes': MessageContract<undefined, string[]>;
  'editor.state': MessageContract<undefined, import('./editor.ts').EditorPaneState>;
  'history.state': MessageContract<undefined, { undoCount: number; redoCount: number; nextUndo?: string; nextRedo?: string }>;
  'localSemanticProvider.state': MessageContract<undefined, import('./local-semantic.ts').LocalSemanticProviderPanelState>;
  'palette.colorPicker.state': MessageContract<undefined, import('./appearance.ts').ColorPickerState | undefined>;
  'pluginCenter.state': MessageContract<undefined, { open: boolean; }>;
  'shortcuts.state': MessageContract<undefined, import('./shortcut-center-requests.ts').ShortcutCenterState>;
  'semanticProvider.personalConnections': MessageContract<undefined, import('./semantic.ts').SemanticProviderPersonalConnections>;
  'semanticProvider.state': MessageContract<undefined, import('./semantic.ts').SemanticProviderPanelState>;
  'system.actions': MessageContract<undefined, import('../core/contracts.ts').RegisteredAction[]>;
  'system.diagnostics': MessageContract<undefined, { records: { detail: unknown; id: number; timestamp: number; level: "info" | "warn" | "error"; source: string; message: string; }[]; plugins: { [k: string]: { status: import('../core/contracts.ts').PluginStatus; error: string | undefined; }; }; counters: { [k: string]: number; }; }>;
  'system.document.revision': MessageContract<undefined, import('./files.ts').DocumentRevisionSnapshot>;
  'system.persistence': MessageContract<undefined, import('./files.ts').PersistenceSnapshot>;
  'system.storage.usage': MessageContract<undefined, import('./local-storage.ts').LocalStorageUsage>;
  'system.personalAssets.get': MessageContract<import('./personal-assets.ts').PersonalTextAssetReadRequest, import('./personal-assets.ts').PersonalTextAssetRecord | undefined>;
  'system.plugins': MessageContract<undefined, import('../core/contracts.ts').PluginSnapshot[]>;
  'system.preferences.read@1': MessageContract<import('./preferences.ts').PersonalPreferenceReadRequest, import('./preferences.ts').PersonalPreferenceReadReceipt>;
  'system.project.source': MessageContract<undefined, import('./files.ts').ProjectSource>;
  'system.project.catalog': MessageContract<undefined, import('./files.ts').ProjectPluginDescriptor[]>;
  'system.recovery.list': MessageContract<undefined, import('./files.ts').RecoveryPointSummary[]>;
  'system.recovery.preview': MessageContract<{ id: string; }, import('./files.ts').RecoveryPreview>;
  'system.runtime': MessageContract<undefined, import('./runtime.ts').RuntimeSnapshot>;
  'system.shortcuts': MessageContract<undefined, import('../core/contracts.ts').RegisteredShortcut[]>;
}

/** Closed built-in capability-name registry. Runtime providers remain the schema authority. */
export interface ApplicationCapabilityMap {
  'layout.settings@1': MessageContract<undefined, import('./layout.ts').SmartLayoutSettings>;
  'ai.generate.stream@1': MessageContract<import('./ai.ts').AIGenerateRequest, import('./ai.ts').AIGenerateStream>;
  'ai.generate@1': MessageContract<import('./ai.ts').AIGenerateRequest, import('./ai.ts').AIGenerateResult>;
  'ai.promptPolicy@1': MessageContract<import('./ai.ts').AIPromptPolicyRequest, import('./ai.ts').AIPromptPolicyContribution>;
  'ai.provider.catalog@1': MessageContract<undefined, import('./ai.ts').AIProviderCatalog>;
  'annotations.forTarget@1': MessageContract<{ targetId: string; }, import('./annotations.ts').AnnotationRecord[]>;
  'annotations.list@1': MessageContract<undefined, import('./annotations.ts').AnnotationRecord[]>;
  'annotations.state@1': MessageContract<undefined, { open?: import('./annotations.ts').AnnotationOpenState; records: import('./annotations.ts').AnnotationRecord[]; }>;
  'appearance.colors@1': MessageContract<import('./appearance.ts').AppearanceColorReadRequest | undefined, import('./appearance.ts').AppearanceColorContribution>;
  'appearance.read@1': MessageContract<import('./appearance.ts').AppearanceReadRequest, import('./appearance.ts').AppearanceReadContribution>;
  'appearance.resetPlan@1': MessageContract<undefined, import('./appearance.ts').AppearanceUpdatePlan>;
  'appearance.updatePlan@1': MessageContract<import('./appearance.ts').AppearanceUpdateRequest, import('./appearance.ts').AppearanceUpdatePlan>;
  'assets.readText@1': MessageContract<import('./assets.ts').TextAssetReadRequest, import('./assets.ts').TextAssetReadResult>;
  'canvas.appearance@1': MessageContract<undefined, import('./canvas-requests.ts').CanvasAppearanceRecord>;
  'canvas.camera@1': MessageContract<undefined, import('./canvas.ts').CameraState>;
  'canvas.pointer@1': MessageContract<undefined, import('./canvas.ts').CanvasPointerSnapshot>;
  'canvas.tool@1': MessageContract<undefined, import('./canvas.ts').CanvasToolMode>;
  'canvas.viewport@1': MessageContract<undefined, import('./canvas.ts').CanvasViewportSize>;
  'canvas.viewportCenter@1': MessageContract<undefined, import('./canvas.ts').CanvasViewportCenter>;
  'clipboard.instantiate@1': MessageContract<import('./clipboard.ts').ClipboardInstantiateInput, import('./clipboard.ts').ClipboardInstantiatePlan>;
  'clipboard.serialize@1': MessageContract<{ ids: string[]; }, import('./clipboard.ts').ClipboardFragment>;
  'clipboard.state@1': MessageContract<undefined, { hasContent: boolean; copiedAt: number | undefined; count: number; plainTextPreview: string; }>;
  'connections.appearance@1': MessageContract<undefined, import('./connections.ts').ConnectionAppearanceSnapshot>;
  'connections.list@1': MessageContract<undefined, import('./connections.ts').ConnectionRecord[]>;
  'content.anchorMovePlan@1': MessageContract<import('./annotations.ts').ContentAnchorMoveRequest, import('./annotations.ts').ContentAnchorTransformPlan>;
  'content.anchorTransformPlan@1': MessageContract<import('./annotations.ts').ContentAnchorTransformRequest, import('./annotations.ts').ContentAnchorTransformPlan>;
  'content.annotationClonePlan@1': MessageContract<import('./annotations.ts').ContentAnnotationCloneRequest, import('./annotations.ts').ContentAnchorTransformPlan>;
  'content.appendPlan@1': MessageContract<import('./content.ts').ContentAppendPlanRequest, import('./content.ts').ContentMutationPlan>;
  'content.catalog@2': MessageContract<import('./content.ts').ContentCatalogRequest | undefined, import('./content.ts').ContentCatalogDelta>;
  'content.clonePlan@1': MessageContract<import('./content.ts').ContentClonePlanRequest, import('./content.ts').ContentMutationPlan>;
  'content.createPlan@1': MessageContract<import('./content.ts').ContentCreatePlanRequest, import('./content.ts').ContentCreationPlan>;
  'content.deltaPlan@1': MessageContract<import('./content.ts').ContentDeltaPlanRequest, import('./content.ts').ContentMutationPlan>;
  'content.formatting@2': MessageContract<import('./formatting.ts').TextFormattingRequest, import('./formatting.ts').TextFormattingSnapshot>;
  'content.metrics@2': MessageContract<import('./content.ts').ContentMetricsRequest, import('./content.ts').ContentMetricsSnapshotV2>;
  'content.metrics@3': MessageContract<import('./content.ts').ContentMetricsRequest, import('./content.ts').ContentMetricsSnapshotV3>;
  'content.movePlan@1': MessageContract<import('./content.ts').ContentMovePlanRequest, import('./content.ts').ContentMovePlan>;
  'content.placementPlan@1': MessageContract<import('./content.ts').ContentPlacementPlanRequest, import('./content.ts').ContentMutationPlan>;
  'content.read@1': MessageContract<import('./content.ts').ContentReadRequest, import('./content.ts').ContentReadResult>;
  'content.renamePlan@1': MessageContract<import('./content.ts').ContentRenamePlanRequest, import('./content.ts').ContentRenamePlan>;
  'content.replacePlan@2': MessageContract<import('./search.ts').ContentReplaceRequest, import('./search.ts').ContentReplacePlan>;
  'content.search@2': MessageContract<import('./search.ts').ContentSearchRequest, import('./search.ts').ContentSearchResultV2>;
  'content.summaries@1': MessageContract<undefined, import('./content.ts').ContentSummary[]>;
  'content.summariesById@1': MessageContract<import('./content.ts').ContentSummariesRequest, import('./content.ts').ContentSummary[]>;
  'content.canvasSummariesById@1': MessageContract<import('./content.ts').ContentSummariesRequest, import('./content.ts').ContentSummary[]>;
  'context.catalog@1': MessageContract<undefined, import('./ai.ts').AIContextCatalogContribution>;
  'context.access@1': MessageContract<{ sourceIds: string[] }, import('./ai.ts').AIContextAccessContribution[]>;
  'context.read@1': MessageContract<import('./ai.ts').AIContextReadRequest, import('./ai.ts').AIContextReadContribution>;
  'context.search@1': MessageContract<import('./ai.ts').AIContextSearchRequest, import('./ai.ts').AIContextSearchContribution>;
  'context.search@2': MessageContract<import('./ai.ts').AIContextSearchRequest, import('./ai.ts').AIContextSearchContribution>;
  'context.search@3': MessageContract<import('./ai.ts').AIContextSearchRequest, import('./ai.ts').AIContextSearchContribution>;
  'context.semanticSearch@1': MessageContract<import('./ai.ts').AIContextSearchRequest, import('./ai.ts').AIContextSearchContribution>;
  'editor.activeNode@1': MessageContract<undefined, string | undefined>;
  'editor.context@1': MessageContract<undefined, import('./editor.ts').EditorContextSnapshot>;
  'editor.metrics@1': MessageContract<import('./editor.ts').EditorMetricsRequest, import('./editor.ts').EditorMetricsSnapshot>;
  'editor.selection@1': MessageContract<undefined, import('./editor.ts').EditorSelectionSnapshot | undefined>;
  'entity.deletePlan@1': MessageContract<{ ids: string[]; items?: import('./selection.ts').SelectionItem[] }, import('./selection.ts').EntityDeletePlan>;
  'file.state@1': MessageContract<undefined, import('./files.ts').FileRuntimeState>;
  'file.textExportState@1': MessageContract<{ nodeId: string; }, { exported: boolean; revision: number; format: "txt" | "docx"; renameRequired: boolean; } | { exported: boolean; revision?: undefined; format?: undefined; renameRequired?: undefined; }>;
  'file.chooseDirectoryNearProject@1': MessageContract<undefined, import('./files.ts').FileDirectoryTarget | undefined>;
  'group.dropTarget@1': MessageContract<import('./groups.ts').GroupDropTargetRequest, import('./groups.ts').GroupDropTarget | undefined>;
  'group.membership.state@1': MessageContract<undefined, { open: boolean; }>;
  'groups.list@1': MessageContract<undefined, import('./groups.ts').GroupRecord[]>;
  'layout.gridPlan@1': MessageContract<import('./layout.ts').GridArrangePlanRequest, import('./layout.ts').GridArrangePlan>;
  'layout.resizeSnap@1': MessageContract<import('./layout.ts').SmartResizeSnapRequest, import('./layout.ts').SmartResizeSnapResult>;
  'layout.snap@1': MessageContract<import('./layout.ts').SmartSnapRequest, import('./layout.ts').SmartSnapResult>;
  'palette.state@1': MessageContract<undefined, import('./appearance.ts').PalettePanelState>;
  'palette.targets@1': MessageContract<undefined, import('./appearance.ts').AppearanceTarget[]>;
  'search.index.status@1': MessageContract<undefined, import('./search-index-requests.ts').SearchIndexStatus>;
  'search.state@1': MessageContract<undefined, { query?: string | undefined; matchCount?: number | undefined; truncated?: boolean | undefined; open: boolean; rect: import('./floating.ts').FloatingPanelRect; }>;
  'selection.entities@1': MessageContract<undefined, import('./selection.ts').SelectionCatalogContribution>;
  'selection.read@1': MessageContract<undefined, import('./selection.ts').SelectionSnapshot>;
  'selection.resolve@1': MessageContract<import('./selection.ts').SelectionResolutionRequest, import('./selection.ts').SelectionResolution>;
  'selection.scopeAt@1': MessageContract<import('./selection.ts').SelectionScopeAtRequest, import('./selection.ts').SelectionScopeContribution | undefined>;
  'statistics.contribute@1': MessageContract<undefined, import('./statistics.ts').StatisticsContribution>;
  'statistics.selected@1': MessageContract<undefined, import('./statistics.ts').SelectedTextStatistics>;
  'text.assist.analyze@2': MessageContract<import('./text-assist.ts').TextAssistAnalyzeRequest, import('./text-assist.ts').TextAssistAnalysis>;
  'text.assist.resources@3': MessageContract<undefined, import('./text-assist.ts').TextAssistResourceStatus>;
  'text.assist.settings@1': MessageContract<undefined, import('./text-assist.ts').TextAssistSettings>;
}

export type KnownQueryType = Extract<keyof ApplicationQueryMap, string>;
export const CHECKED_QUERIES = ["account.assistantPreferenceScope@1","ai.agent.connections@1","ai.agent.objects@1","ai.agent.options@1","ai.agent.toolsAccess@1","ai.catalog","ai.collaboration.policy@1","ai.collaboration.state@1","ai.collaboration.trace@1","ai.context.state@1","ai.execution.state@1","ai.instructions@1","ai.memory.deleteConfirmation","ai.memoryCatalog","ai.pendingPreparation","ai.personal.state@1","ai.promptTemplates","ai.request.inspection@1","ai.skills.draft@1","ai.state","ai.task.usage@1","ai.transcript","ai.workflow.artifactText@1","ai.workflow.artifacts@1","ai.workflow.compare@1","ai.workflow.impact@1","ai.workflow.requests@1","ai.workflow.route@1","ai.workflow.template.check@1","ai.workflow.templates@1","ai.workflow.workbench@1","aiProvider.state","annotation.openState@1","bookLibrary.state@1","canvasControl.reviewReceipt@1","canvasControl.state@1","canvasControl.state@2","cloudSync.deleteConfirmation","cloudSync.projects","cloudSync.state","commandPalette.state","connection.properties@1","diagnostics.state","editor.openPanes","editor.openResult@1","editor.state","file.openResult@1","history.state","localSemanticProvider.state","palette.colorPicker.state","pluginCenter.state","retrieval.state@1","search.operationResult@1","semanticProvider.personalConnections","semanticProvider.state","shortcuts.state","system.action.validate@1","system.actionCatalog@1","system.actions","system.command.validate@1","system.diagnostics","system.document.revision","system.operationLog@1","system.operationLog@2","system.persistence","system.persistence.preferences@1","system.personalAssets.get","system.plugins","system.preferences.read@1","system.project.catalog","system.project.source","system.recovery.catalog@1","system.recovery.list","system.recovery.preview","system.runtime","system.shortcuts","system.storage.usage","workspace.actions.state@1","workspace.actions@1","workspace.coverage@1","workspace.plan.latest@1","workspace.plan.receipt@1","workspace.plan.validate@1","workspace.queryTask@1"] as const;
export type CheckedQueryType = typeof CHECKED_QUERIES[number];
type QueryArguments<K extends KnownQueryType> = undefined extends ApplicationQueryMap[K]['input'] ? [input?: ApplicationQueryMap[K]['input']] : [input: ApplicationQueryMap[K]['input']];
export interface QueryRequest {
  <K extends KnownQueryType>(type: K, ...args: QueryArguments<K>): Promise<ApplicationQueryMap[K]['result']>;
}
export type KnownCapabilityType = Extract<keyof ApplicationCapabilityMap, string>;

/** Complete built-in capability registry; all SDK calls infer input and result. */
export const CHECKED_CAPABILITIES = ["account.assistantPreferences@2","ai.generate.stream@1","ai.generate@1","ai.promptPolicy@1","ai.provider.admission@1","ai.provider.catalog@1","ai.provider.requestTrace@1","ai.provider.requestTrace@2","ai.provider.taskUsage@1","ai.skills.automation@2","ai.skills.catalog@2","ai.skills.read@1","ai.skills.resourceRead@1","annotations.forTarget@1","annotations.list@1","annotations.state@1","appearance.colors@1","appearance.read@1","appearance.resetPlan@1","appearance.updatePlan@1","assets.readText@1","canvas.appearance@1","canvas.camera@1","canvas.overview@1","canvas.overview@2","canvas.pointer@1","canvas.tool@1","canvas.viewport@1","canvas.viewportCenter@1","canvasControl.agentPlan@1","canvasControl.agentPlan@2","canvasControl.agentQuery@1","canvasControl.agentQuery@2","canvasControl.agentRead@1","canvasControl.agentRead@2","canvasControl.bindContent@1","canvasControl.completeCompound@1","canvasControl.connectionsPlan@1","canvasControl.connectionsPlan@2","canvasControl.connectionsPlan@3","canvasControl.context@1","canvasControl.context@2","canvasControl.context@3","canvasControl.goalAudit@1","canvasControl.groupsPlan@1","canvasControl.groupsPlan@2","canvasControl.localCreationPlan@1","canvasControl.localPlan@1","canvasControl.localPlan@2","canvasControl.nodesPlan@1","canvasControl.nodesPlan@2","canvasControl.nodesPlan@3","canvasControl.nodesPlan@4","canvasControl.operationParticipant@1","canvasControl.prepareCompound@1","canvasControl.receipt@1","canvasControl.searchPlan@1","canvasControl.taskState@1","clipboard.instantiate@1","clipboard.serialize@1","clipboard.sources@1","clipboard.state@1","connections.appearance@1","connections.bindingChangesPlan@1","connections.creationControl@1","connections.delegatePlan@1","connections.deletePlan@1","connections.detachPlan@1","connections.displayGraph@1","connections.graph@1","connections.labelPlan@1","connections.list@1","connections.logicalGraph@1","connections.path@1","connections.projection@1","connections.resizeLabelPlan@1","connections.targetAt@1","connections.targets@1","connections.targets@2","content.anchorMovePlan@1","content.anchorTransformPlan@1","content.annotationClonePlan@1","content.appendPlan@1","content.canvasSummariesById@1","content.catalog@2","content.clonePlan@1","content.createPlan@1","content.deltaPlan@1","content.formatting@2","content.metrics@2","content.metrics@3","content.metrics@4","content.moveAttachmentsPlan@1","content.movePlan@1","content.placementPlan@1","content.read@1","content.renamePlan@1","content.replacePlan@2","content.search@2","content.statistics@3","content.summaries@1","content.summariesById@1","context.access@1","context.catalog@1","context.localSemanticSearch@1","context.localSemanticSearch@2","context.read@1","context.remoteSemanticSearch@1","context.remoteSemanticSearch@2","context.search@1","context.search@2","context.search@3","context.semanticSearch@1","context.semanticSearch@2","context.semanticSearch@3","document.replaceGuard@1","editor.activeNode@1","editor.context@1","editor.metrics@1","editor.selection@1","entity.deletePlan@1","entity.movePlan@1","execution.capacity@1","execution.lease@1","file.chooseDirectoryNearProject@1","file.operationResult@1","file.state@1","file.textExportState@1","group.dropTarget@1","group.membership.state@1","groups.list@1","language.embed@1","layout.gridPlan@1","layout.resizeSnap@1","layout.settings@1","layout.snap@1","minimap.state@1","palette.state@1","palette.targets@1","persistence.barrier@1","search.index.status@1","search.state@1","selection.entities@1","selection.read@1","selection.resolve@1","selection.scopeAt@1","statistics.contribute@1","statistics.current@2","statistics.selected@1","statistics.selected@2","text.assist.analyze@2","text.assist.resources@3","text.assist.settings@1"] as const;
export type CapabilityInput<K extends KnownCapabilityType> = ApplicationCapabilityMap[K]['input'];
export type CapabilityResult<K extends KnownCapabilityType> = ApplicationCapabilityMap[K]['result'];
type CapabilityArguments<K extends KnownCapabilityType> = undefined extends CapabilityInput<K> ? [input?: CapabilityInput<K>, signal?: AbortSignal] : [input: CapabilityInput<K>, signal?: AbortSignal];
export interface CapabilityRequest { <K extends KnownCapabilityType>(capability: K, ...args: CapabilityArguments<K>): Promise<CapabilityResult<K>> }
export interface CapabilityRequestAll { <K extends KnownCapabilityType>(capability: K, ...args: CapabilityArguments<K>): Promise<Array<CapabilityResult<K>>> }
export interface CapabilityRequestSync { <K extends KnownCapabilityType>(capability: K, ...args: undefined extends CapabilityInput<K> ? [input?: CapabilityInput<K>] : [input: CapabilityInput<K>]): CapabilityResult<K> }
