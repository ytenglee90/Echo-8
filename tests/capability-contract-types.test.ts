import assert from 'node:assert/strict';
import test from 'node:test';
import type { PluginContext,ViewClient } from '../src/core/contracts.ts';
import type { ContentReadResult } from '../src/protocols/content.ts';

// Compiled by the ordinary type gate. The function is intentionally never invoked.
function contentContractNegativeCases(client: ViewClient, context: PluginContext) {
  const state = client.ask('editor.state');
  void state;
  // @ts-expect-error required query payloads cannot be silently omitted
  void client.ask('ai.transcript');
  // @ts-expect-error formerly weak query inputs use the published shape
  void context.queries.ask('ai.pendingPreparation', { sessionId: 123 });
  // @ts-expect-error every registered capability infers its result
  void client.request<string>('canvas.camera@1');
  // @ts-expect-error required capability inputs cannot be omitted
  void context.capabilities.request('content.read@1');
  // @ts-expect-error public preference reads return a receipt, not caller-invented state
  const inventedPreference: Promise<string> = client.ask('system.preferences.read@1', { key: 'theme' });
  void inventedPreference;
  // @ts-expect-error creation payloads share the owner's public type
  void client.dispatch('node.create', { body: 123, x: 'invalid' });
  // @ts-expect-error a known query's result cannot be invented by its caller
  void client.ask<string>('editor.state');
  // @ts-expect-error a known query's result cannot be assigned an unrelated shape
  const falseState: Promise<string> = context.queries.ask('editor.state');
  void falseState;
  const read: Promise<ContentReadResult> = client.request('content.read@1', { nodeId: 'node', start: 0 });
  void read;
  // @ts-expect-error selected versioned protocols cannot fall back to caller-chosen results
  void client.request<ContentReadResult>('content.read@1', { nodeId: 123 });
  // @ts-expect-error nodeId is mandatory
  void client.request('content.read@1', { length: 20 });
  // @ts-expect-error source offsets are numeric
  void context.capabilities.request('content.read@1', { nodeId: 'node', start: '0' });
  // @ts-expect-error result types are inferred from the versioned key
  void client.request<ContentReadResult>('content.read@1', { nodeId: 'node' });
  // @ts-expect-error metrics require a list of node identities
  void client.request('content.metrics@4', { nodeIds: [123] });
  // @ts-expect-error result shape cannot be declared by the caller
  const incorrect: Promise<{ text: number }> = context.capabilities.request('content.read@1', { nodeId: 'node' });
  void incorrect;
  // @ts-expect-error mutation plans require an authoritative revision
  void client.request('content.deltaPlan@1', { nodeId: 'node', start: 0, deleteCount: 0, insert: 'x' });
  // @ts-expect-error summary IDs cannot contain absent optional references
  void client.request('content.summariesById@1', { nodeIds: ['node', undefined] });
  // @ts-expect-error creation titles cannot be omitted or fabricated by result annotations
  void context.capabilities.request('content.createPlan@1', { body: 'x' });
  // @ts-expect-error append plans require a string payload
  void client.request('content.appendPlan@1', { nodeId: 'node', text: 123, expectedRevision: 1 });
}

test('content contract type-negative fixtures remain part of the TypeScript gate', () => {
  assert.equal(typeof contentContractNegativeCases, 'function');
});
