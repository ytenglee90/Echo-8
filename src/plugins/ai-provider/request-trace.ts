import { createId } from '../../core/contracts.ts';
import type { AIRequestIdentity, AIRequestSnapshot, AIWorkflowTraceRequest, AIWorkflowTracePage } from '../../protocols/ai-request-inspection.ts';

/** Bounded current-open-session cache. Never enters document or preference storage. */
export class AIRequestTraceBuffer {
  private snapshots: AIRequestSnapshot[] = [];
  private characters = 0;
  clear(): void { this.snapshots = []; this.characters = 0; }
  read(identity: AIRequestIdentity): AIRequestSnapshot[] {
    return this.snapshots.filter(item => item.sessionId === identity.sessionId && item.userTurn === identity.userTurn)
      .map(item => ({ ...item, headers: { ...item.headers } }));
  }
  readWorkflow(input:AIWorkflowTraceRequest):AIWorkflowTracePage{
    const entries=this.snapshots.filter(item=>item.sessionId===input.sessionId&&item.workflow?.version===1&&['runId','cardId','attempt'].every(key=>item.workflow![key as 'runId']===input.workflow[key as 'runId'])&&(input.workflow.requestId===undefined||item.workflow.requestId===input.workflow.requestId));
    const cursor=input.cursor??0,selected=input.requestId?entries.find(item=>item.id===input.requestId):undefined,start=input.start??0;
    return {requests:entries.slice(cursor,cursor+10).map(item=>({id:item.id,sessionId:item.sessionId,userTurn:item.userTurn,workflow:item.workflow&&structuredClone(item.workflow),timestamp:item.timestamp,endpoint:item.endpoint,method:item.method,bodyLength:item.bodyLength,omitted:item.omitted})),...cursor+10<entries.length?{nextCursor:cursor+10}:{},...selected?{requestId:selected.id,start,body:selected.body?.slice(start,start+(input.length??8192)),totalCharacters:selected.body?.length??0}:{}};
  }
  capture(identity: AIRequestIdentity | undefined, endpoint: string, init: RequestInit, apiKey: string): void {
    if (!identity) return;
    const hide = (value: string) => apiKey ? value.replaceAll(apiKey, '[密钥已隐藏]') : value;
    const url = new URL(endpoint);
    url.hash = '';
    if (url.username) url.username = 'REDACTED';
    if (url.password) url.password = 'REDACTED';
    for (const key of [...url.searchParams.keys()]) if (/key|token|secret|auth|signature|credential|password/iu.test(key)) url.searchParams.set(key, 'REDACTED');
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((value, key) => { headers[key] = /authorization|key|cookie|token|secret/iu.test(key) ? '[密钥已隐藏]' : hide(value); });
    const rawBody = typeof init.body === 'string' ? init.body : '';
    let inspectedBody = rawBody;
    if (rawBody.length <= 1_000_000 && rawBody.includes('reasoning_content')) {
      try {
        const parsed = JSON.parse(rawBody) as { messages?: Array<Record<string, unknown>> };
        for (const message of parsed.messages ?? []) if ('reasoning_content' in message) message.reasoning_content = '[平台续轮状态已隐藏]';
        inspectedBody = JSON.stringify(parsed);
      } catch { inspectedBody = '[平台续轮状态未导出]'; }
    }
    const body = rawBody.length <= 1_000_000 ? hide(inspectedBody) : undefined;
    this.snapshots.push({ ...structuredClone(identity), id: createId('ai-request'), timestamp: Date.now(), endpoint: hide(url.toString()), method: init.method ?? 'GET', headers,
      ...(body !== undefined ? { body } : { omitted: true }), bodyLength: rawBody.length });
    this.characters += body?.length ?? 0;
    while (this.snapshots.length > 128 || this.characters > 20_000_000) this.characters -= this.snapshots.shift()?.body?.length ?? 0;
  }
}
