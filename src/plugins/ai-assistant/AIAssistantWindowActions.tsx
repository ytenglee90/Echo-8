'use client';

import type { ViewClient } from '../../core/contracts.ts';
import type {
  CommandArguments,
  KnownCommandType,
} from '../../protocols/commands.ts';
import { IconButton } from '../../ui/Icon.tsx';
import type { AIAssistantView } from './types.ts';
import {AIAssistantSettingsButton} from './AIAssistantSettingsButton.tsx';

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
  const dispatch = async <TType extends KnownCommandType,>(
    type: TType,
    ...args: CommandArguments<TType>
  ) => {
    onError('');
    try {
      await client.dispatch(type, ...args);
    } catch (reason) {
      onError(errorMessage(reason));
    }
  };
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

function errorMessage(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}
