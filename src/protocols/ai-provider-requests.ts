/** Public owner request/state types; runtime validation stays with the owner. */
export type AIProviderPanelState = AIProviderPreferences & {
  open?: boolean;
  activeProfileId?: string;
  profiles: AIProviderProfileState[];
  hasSessionKey: boolean;
  configured: boolean;
  personalBackupName?: string;
};

export type AIProviderProfileState = AIProviderProfile & {
  hasSessionKey: boolean;
  configured: boolean;
};

export interface AIProviderPreferences {
  endpoint: string;
  model: string;
  /** User/provider-declared total context window. It is never guessed from a mutable model name. */
  contextWindowTokens?: number;
  authentication: 'bearer' | 'api-key' | 'none';
  apiStyle: 'openai' | 'gemini';
  /** Personal opt-in: send the bounded local `search_memory` tool to this connection. */
  memoryToolEnabled?: boolean;
  /** Optional reasoning policy for the verified DeepSeek adapter. */
  reasoningMode?: 'auto' | 'enabled' | 'disabled';
  /** Provider API keys may be personal-local or limited to the current page session. */
  secretPersistence?: 'personal-local' | 'session-only';
}

export type AIProviderProfile = AIProviderPreferences & {
  id: string;
  label: string;
  platform: string;
};

export interface AIProviderConfiguration { profiles: AIProviderProfile[]; activeProfileId?: string }
export interface PersonalConnections { configuration: AIProviderConfiguration; apiKeys: Record<string, string> }
