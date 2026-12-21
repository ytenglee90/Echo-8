'use client';

import type { ViewClient } from '../../core/contracts.ts';
import { IconButton } from '../../ui/Icon.tsx';
import { createViewCommandDispatcher } from '../../ui/runtime-hooks.ts';
import { AIAssistantSettingsButton } from './AIAssistantSettingsButton.tsx';
import type { AIAssistantView } from './types.ts';

export function AIAssistantWindowActions({
  client,
  assistantId,
  view,
  onError,
  hasSkills=false,
}: {
  client: ViewClient;
  assistantId: string;
  view: AIAssistantView;
  onError: (message: string) => void;
  hasSkills?:boolean;
}) {
  const dispatch = createViewCommandDispatcher(client, onError);
  return <>
    <IconButton icon="panel-plus" label="加入协作画布" onClick={() => void dispatch('ai.collaboration.add@1', { assistantId })} />
    <IconButton
      icon="add"
      label="新开独立 AI 助手"
      onClick={() => void dispatch('ai.assistant.openNew')}
    />
    <AIAssistantSettingsButton client={client} assistantId={assistantId} hasSkills={hasSkills}/>
    {view!=='chat'&&<IconButton
      icon="sparkles"
      label="AI 对话"
      className="icon-button"
      onClick={() => void dispatch('ai.setView', { assistantId, view: 'chat' })}
    />}
  </>;
}
