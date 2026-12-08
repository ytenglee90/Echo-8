import type { Route } from '@playwright/test';
import { semanticModelFixture } from '../../tests/helpers/semantic-model-fixture.ts';

/** The verifier is a separate read-only request, outside action-mapping request counts. */
export async function fulfillGoalVerification(route: Route): Promise<boolean> {
  if (route.request().method() === 'OPTIONS') return false;
  const request = route.request().postDataJSON();
  if (!request.messages?.[0]?.content?.startsWith('你只核对原任务是否有遗漏。')) return false;
  const allowed = new Set(['query_canvas','read_canvas','report_goal_acceptance','propose_goal_repair']);
  if (request.tools?.some((tool:{function:{name:string}}) => !allowed.has(tool.function.name)) || request.messages[1].content.includes('private-body')) throw new Error('核验不得请求非验收工具或未授权正文');
  await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
    choices: [{ message: { role: 'assistant', content: JSON.stringify({ status: 'unknown', findings: ['仅核对提供的实际执行回执'], nextSteps: ['正文质量仍需核对'] }) }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 10 },
  } });
  return true;
}

/** Existing action-mapping scenarios count their mapping requests; the dedicated semantic scenarios count all network stages. */
export async function fulfillSemanticDecomposition(route: Route): Promise<boolean> {
  if (route.request().method() === 'OPTIONS') return false;
  if (await fulfillGoalVerification(route)) return true;
  const request = route.request().postDataJSON();
  // Mapping scenarios explicitly delegate the original task through the main Agent's optional workflow tool.
  // Live model evaluation is separate; these fixtures exercise the real downstream observation/owner paths.
  if(await fulfillMainAgentDelegation(route))return true;
  const output = semanticModelFixture(request);
  if (!output) return false;
  await route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: {
    choices: [{ message: { role: 'assistant', content: JSON.stringify(output) }, finish_reason: 'stop' }],
    usage: { prompt_tokens: 10, completion_tokens: 10 },
  } });
  return true;
}

export async function fulfillMainAgentDelegation(route:Route):Promise<boolean>{
  if(route.request().method()==='OPTIONS')return false;
  const request=route.request().postDataJSON();if(!request.messages?.[0]?.content?.includes('你是主 Agent。'))return false;
  await route.fulfill({headers:{'access-control-allow-origin':'*'},json:{choices:[{message:{role:'assistant',content:JSON.stringify({agent_tool:{name:'run_workspace',arguments:{}}})},finish_reason:'stop'}],usage:{prompt_tokens:10,completion_tokens:10}}});return true;
}
