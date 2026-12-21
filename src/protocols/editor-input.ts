export interface EditorInputReference { key: string; token: string }
export interface EditorInputRestoreRequest extends EditorInputReference { mode: 'source' | 'copy' }
export interface EditorInputRestoreReceipt { nodeId: string; durable: boolean }
declare module './commands.ts' {
  interface ApplicationCommandMap {
    'editor.inputs.show@1': CommandContract<undefined>;
    'editor.inputs.close@1': CommandContract<undefined>;
    'editor.inputs.discard@1': CommandContract<EditorInputReference>;
    'editor.inputs.restore@1': CommandContract<EditorInputRestoreRequest, EditorInputRestoreReceipt>;
    'editor.inputs.commit@1': CommandContract<EditorInputRestoreRequest, { nodeId: string; bufferToken: string }>;
  }
}
