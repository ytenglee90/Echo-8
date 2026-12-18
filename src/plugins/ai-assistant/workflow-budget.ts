import type { AIGenerateResult } from '../../protocols/ai.ts';
import { AssistantFault } from '../../protocols/assistant-fault.ts';

/** Request-local bounds shared by planning, observations, recovery and verification. */
export class AIWorkflowBudget {
  private requests = 0;
  private tokens = 0;
  private readonly startedAt = Date.now();
  private readonly tokenLimit: number;
  private readonly requestLimit: number;
  private readonly contextWindow?: number;
  private readonly deadline:number;

  constructor(contextWindow?: number, requestLimit = 12, durationMs = 180_000,
    tokens: { multiplier: number; ceiling: number; reserved?: number } = { multiplier: 6, ceiling: 120_000 },deadline?:number) {
    this.tokenLimit = Math.max(24_000, Math.min(tokens.ceiling, (contextWindow ?? 20_000) * tokens.multiplier)) + (tokens.reserved ?? 0);
    this.requestLimit = requestLimit;
    this.contextWindow = contextWindow;
    this.deadline=Math.min(this.startedAt+durationMs,deadline??Infinity);
  }

  admit(inputTokens: number, outputTokens: number, signal: AbortSignal): void {
    this.assertActive(signal);
    if (this.contextWindow && inputTokens + outputTokens > this.contextWindow) throw new AssistantFault('context-budget-exhausted','本次继续请求超过模型上下文预算，已保留实际执行回执。','budget');
    if (this.requests >= this.requestLimit ||
      this.tokens + inputTokens + outputTokens > this.tokenLimit) {
      throw new AssistantFault('turn-budget-exhausted','本轮任务已达到请求、时间或总用量预算，已保留实际执行回执；尚未执行的步骤不会自动补跑。','budget');
    }
    this.requests++;
  }

  assertActive(signal: AbortSignal): void {
    signal.throwIfAborted();
    if (Date.now() >= this.deadline || this.tokens > this.tokenLimit) {
      throw new AssistantFault('attempt-deadline-exhausted','本轮任务已达到时间或总用量预算，已保留实际执行回执。','budget');
    }
  }

  account(usage: AIGenerateResult['usage']): void {
    this.tokens += Math.max(0, usage?.inputTokens ?? 0) + Math.max(0, usage?.outputTokens ?? 0);
  }

  /** Decomposition already has its own bounded correction; charge those requests to this same turn. */
  include(requests: number, usages: AIGenerateResult['usage'][]): void {
    this.requests += requests;
    usages.forEach(usage => this.account(usage));
  }
}
