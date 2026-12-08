import { nativeConversation } from '../src/plugins/ai-assistant/request-evidence.ts';
import { estimateAITokens } from '../src/plugins/ai-assistant/evidence-boundaries.ts';
import { AI_CONTINUITY_SCENARIOS } from '../tests/fixtures/ai-continuity-scenarios.ts';

const cases = AI_CONTINUITY_SCENARIOS.map(scenario => {
  const run = (budget?: number) => {
    const started = performance.now();
    const history = nativeConversation(scenario.transcript, scenario.prompt, false, false, false, budget);
    return { retained: history.some(message => message.content.includes(scenario.required)), messages: history.length,
      estimatedTokens: history.reduce((sum, message) => sum + estimateAITokens(message.content) + 8, 0), elapsedMs: performance.now() - started };
  };
  return { id: scenario.id, budget: scenario.budget, legacy: run(), current: run(scenario.budget) };
});
console.log(JSON.stringify({ protocol: 'echo8.ai-context-evaluation', version: 1, mode: 'local-request-replay',
  disclaimer: '固定原文保留评测，不代表真实模型质量、账单或网络延迟。', cases }, null, 2));
