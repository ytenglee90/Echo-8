import { StreamingTextStatistics,type TextStatisticsCounts } from '../../services/streaming-text-statistics.ts';

export const TEXT_METRICS_JOB = 'text-node.measure-chunk@1';
export interface TextMetricsChunkRequest {
  sessionId: string;
  action: 'start' | 'append' | 'release';
  index?: number;
  text?: string;
  markdown?: boolean;
  last?: boolean;
}
const sessions = new Map<string, { counter: StreamingTextStatistics; index: number; touched: number }>();

export function runTextMetricsChunk(value: unknown): TextStatisticsCounts | undefined {
  if (!value || typeof value !== 'object') throw new Error('Invalid text metrics job');
  const input = value as TextMetricsChunkRequest;
  if (typeof input.sessionId !== 'string' || input.sessionId.length > 200) throw new Error('Invalid text metrics session');
  if (input.action === 'release') { sessions.delete(input.sessionId); return; }
  if (!['start', 'append'].includes(input.action) || typeof input.text !== 'string' || input.text.length > 65536 ||
    !Number.isInteger(input.index) || (input.last !== undefined && typeof input.last !== 'boolean') ||
    (input.markdown !== undefined && typeof input.markdown !== 'boolean')) throw new Error('Invalid text metrics chunk');
  const now = Date.now();
  for (const [id, session] of sessions) if (now - session.touched > 60_000) sessions.delete(id);
  if (input.action === 'start') {
    if (input.index !== 0 || sessions.has(input.sessionId) || sessions.size >= 32) throw new Error('Text metrics session unavailable');
    sessions.set(input.sessionId, { counter: new StreamingTextStatistics(input.markdown === true), index: 0, touched: now });
  }
  const session = sessions.get(input.sessionId);
  if (!session || session.index !== input.index) throw new Error('Text metrics source sequence changed');
  try {
    session.counter.push(input.text);
    session.index++; session.touched = now;
    if (input.last) { sessions.delete(input.sessionId); return session.counter.finish(); }
  } catch (error) { sessions.delete(input.sessionId); throw error; }
}
