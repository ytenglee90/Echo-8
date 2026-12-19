



import type { AIProviderPreferences } from '../../protocols/ai-provider-requests.ts';












export interface AIProviderProfileDraft extends AIProviderPreferences {
  id?: string;
  label: string;
  platform: string;
}

declare module '../../protocols/commands.ts' {
  interface ApplicationCommandMap {
    'aiProvider.open@1': CommandContract<undefined, { open: true }>;
    'aiProvider.close@1': CommandContract<undefined, { open: false }>;
    'aiProvider.profile.save': CommandContract<AIProviderProfileDraft, { id: string }>;
  }
}
