'use client';
import { useEffect, useState } from 'react';
import type { ViewClient } from '../../core/contracts.ts';
import type { CollaborationCard } from '../../protocols/ai-collaboration.ts';
import type { AISkillDescriptor } from '../../protocols/ai-skills.ts';
import { readAISkillCatalog } from './skills-runtime.ts';

/** Presentation only: keep the session identity and saved graph names intact. */
export function useAssistantCardTitle(client: ViewClient) {
  const [skills, setSkills] = useState<AISkillDescriptor[]>([]);
  useEffect(() => {
    let request: AbortController | undefined;
    const refresh = () => {
      request?.abort();
      const current = new AbortController();
      request = current;
      void readAISkillCatalog({ capabilities: client }, current.signal).then(
        catalog => { if (!current.signal.aborted) setSkills(catalog); },
        () => { if (!current.signal.aborted) setSkills([]); },
      );
    };
    const stopState = client.subscribeSignal('ai.state.invalidated', refresh);
    const stopCapabilities = client.subscribeCapabilities(refresh);
    refresh();
    return () => { request?.abort(); stopState(); stopCapabilities(); };
  }, [client]);
  const names = new Map(skills.map(skill => [skill.id, skill.name]));
  return (card: CollaborationCard) => card.agentOptions?.skillIds
    .map(id => names.get(id)).filter(Boolean).join(' · ') || card.name;
}
