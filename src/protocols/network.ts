/** Public, version-pinned model assets that a local AI runtime may retrieve. */
export type LocalModelAsset =
  | 'bge-small-zh-v1.5.model'
  | 'bge-small-zh-v1.5.tokenizer'
  | 'bge-small-zh-v1.5.tokenizer-config'
  | 'bge-base-zh-v1.5.model'
  | 'bge-base-zh-v1.5.tokenizer'
  | 'bge-base-zh-v1.5.tokenizer-config'
  | 'bge-large-zh-v1.5.model'
  | 'bge-large-zh-v1.5.tokenizer'
  | 'bge-large-zh-v1.5.tokenizer-config'
  | 'bge-small-en-v1.5.model'
  | 'bge-small-en-v1.5.tokenizer'
  | 'bge-small-en-v1.5.tokenizer-config'
  | 'onnxruntime-web.wasm-runtime'
  | 'onnxruntime-web.wasm-backend'
  | 'onnxruntime-web.wasm-binary';

export interface LocalModelAssetData {
  asset: LocalModelAsset;
  data: ArrayBuffer;
}

export interface ExecutionCapacity {version:1;taskSlots:number;generationSlots:number;generationRequestsPerMinute:number;generationQueueLimit:number}
export interface NetworkAdmissionSnapshot {version:1;active:number;queued:number;reason:'idle'|'capacity'|'rate-limit';retryAt?:number}
declare module './messages.ts'{interface ApplicationCapabilityMap{'ai.provider.admission@1':MessageContract<undefined,NetworkAdmissionSnapshot>}}
/** In-memory host guard. Never serialized or exposed as a model tool argument. */
export interface NetworkDispatchGuard {version:1;beforeSend:()=>Promise<void>}
declare module './messages.ts'{interface ApplicationCapabilityMap{'execution.capacity@1':MessageContract<undefined,ExecutionCapacity>}}
