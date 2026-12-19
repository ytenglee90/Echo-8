import {
createId,
type EventDeclaration,
type PatchOperation,
type PluginContext,
} from '../../core/contracts.ts';
import type { AIMemoryIndexRecord,AISessionRecord } from '../../protocols/ai.ts';
import { MAX_CONTENT_UTF16_UNITS,type ContentCreatePlanRequest } from '../../protocols/content.ts';
import type { FileDirectoryTarget,FileReadWriteTarget } from '../../protocols/files.ts';
import { assertNotAborted } from '../../services/async-control.ts';
import { Utf8ChunkEncoder,readUtf8TextChunks } from '../../services/text-streams.ts';
import {
readContextSource,
readContextSourceRevision,
} from './context-source-reader.ts';
import {
AI_MEMORY_FILE_INDEX_SUFFIX,
AI_MEMORY_FILE_ORIGINAL_SUFFIX,
formatMemoryIndexText,
memoryIndexTitle,
pairMemoryFiles,
parseImportedMemoryIndex,
parseImportedMemoryTitle,
} from './memory-artifacts.ts';
import { AI_MEMORY_NAMESPACE } from './memory-commit.ts';
import { TranscriptTurnCounter,findMemoryAnchor,readMemoryIndexProjection } from './memory-import-source.ts';
import { AI_SESSION_NAMESPACE } from './transcript-storage.ts';

const AI_MEMORY_IMPORT_FILE_LIMIT = 64 * 1024 * 1024;
const AI_MEMORY_FILE_WRITE_CHUNK = 256 * 1024;

export interface PreparedMemoryFileImport {
  id: string;
  count: number;
  patches: PatchOperation[];
  events: EventDeclaration[];
}

export async function writeMemorySourceToDirectory(
  context: PluginContext,
  directory: FileDirectoryTarget,
  filename: string,
  sourceId: string,
  signal: AbortSignal,
  report: (progress: number) => void,
  waitIfPaused: () => Promise<void>,
): Promise<void> {
  const metadata = await readContextSource(context, { sourceId, start: 0, length: 0 }, signal);
  const length = metadata.source?.length ?? 0;
  const revision = metadata.source?.revision;
  if (revision === undefined) throw new Error('本地记忆来源已经不存在');
  const target = await directory.getFileHandle(filename, { create: true });
  const writable = await target.createWritable();
  const encoder = new Utf8ChunkEncoder();
  let closed = false;
  try {
    if (length === 0) await writable.write(new Blob([''], { type: 'text/plain;charset=utf-8' }));
    for (let start = 0; start < length; start += AI_MEMORY_FILE_WRITE_CHUNK) {
      assertNotAborted(signal);
      await waitIfPaused();
      const part = await readContextSource(context, {
        sourceId,
        start,
        length: Math.min(AI_MEMORY_FILE_WRITE_CHUNK, length - start),
      }, signal);
      if (part.source?.revision !== revision) {
        throw new Error('写入本地记忆时原文发生变化，将在下次保存时重试');
      }
      const text = part.text ?? '';
      const expectedLength = Math.min(AI_MEMORY_FILE_WRITE_CHUNK, length - start);
      if (text.length !== expectedLength) throw new Error('本地记忆范围读取不完整，已停止写入');
      await writable.write(new Blob([encoder.encode(text, start + text.length === length)], { type: 'text/plain;charset=utf-8' }));
      report(Math.min(1, (start + (part.text?.length ?? 0)) / Math.max(1, length)));
    }
    if (await readContextSourceRevision(context, sourceId) !== revision) {
      throw new Error('写入本地记忆时原文发生变化，将在下次保存时重试');
    }
    assertNotAborted(signal);
    await writable.close();
    closed = true;
    report(1);
  } catch (error) {
    if (!closed) await writable.abort?.().catch(() => undefined);
    throw error;
  }
}

export async function prepareMemoryFileImport(
  context: PluginContext,
  sources: FileReadWriteTarget[],
  existingMemories: Record<string, AIMemoryIndexRecord>,
  signal: AbortSignal,
  report: (progress: number) => void,
  waitIfPaused: () => Promise<void>,
): Promise<PreparedMemoryFileImport> {
  const pairs = pairMemoryFiles(sources);
  if (pairs.length === 0) {
    throw new Error(`请选择名称分别以“${AI_MEMORY_FILE_ORIGINAL_SUFFIX}”和“${AI_MEMORY_FILE_INDEX_SUFFIX}”结尾的一对 TXT 文件`);
  }
  const existingStems = new Set(
    Object.values(existingMemories).map((memory) => memory.localFileStem).filter(Boolean),
  );
  const duplicate = pairs.find((pair) => existingStems.has(pair.stem));
  if (duplicate) throw new Error(`记忆“${duplicate.stem}”已经关联，未重复导入`);
  const patches: PatchOperation[] = [];
  const events: EventDeclaration[] = [];
  const reservedTitles: string[] = Object.values(existingMemories).map((memory) => memory.title);
  for (const [pairIndex, pair] of pairs.entries()) {
    assertNotAborted(signal);
    await waitIfPaused();
    const originalFile = await pair.original.getFile();
    const indexFile = await pair.index.getFile();
    if (originalFile.size > AI_MEMORY_IMPORT_FILE_LIMIT || indexFile.size > AI_MEMORY_IMPORT_FILE_LIMIT) {
      throw new Error('单个 AI 记忆 TXT 不能超过 64 MB');
    }
    const bodyChunks: string[] = [];
    const turnCounter = new TranscriptTurnCounter();
    let originalLength = 0, prefix = '';
    for await (const chunk of readUtf8TextChunks(originalFile, signal, MAX_CONTENT_UTF16_UNITS,
      bytes => report((pairIndex + bytes / Math.max(1, originalFile.size) * 0.6) / pairs.length), waitIfPaused)) {
      bodyChunks.push(chunk);
      originalLength += chunk.length;
      prefix += chunk.slice(0, Math.max(0, 600 - prefix.length));
      turnCounter.push(chunk);
    }
    const savedIndexText = await readMemoryIndexProjection(indexFile, signal, waitIfPaused);
    const importedTitle = parseImportedMemoryTitle(savedIndexText, pair.stem);
    const archive = await context.capabilities.request(
      'content.createPlan@1',
      {
        title: importedTitle,
        bodyChunks,
        placement: 'system',
        automaticContext: false,
        reservedTitles,
      } satisfies ContentCreatePlanRequest,
      signal,
    );
    if (archive.resolvedTitle) reservedTitles.push(archive.resolvedTitle);
    const title = archive.resolvedTitle ?? importedTitle;
    const createdAt = Date.now() + pairIndex;
    const draft = parseImportedMemoryIndex(savedIndexText, prefix, archive.revision, createdAt);
    draft.sourceLength = originalLength;
    draft.anchors = [];
    for (const term of draft.keywords) {
      const start = await findMemoryAnchor(bodyChunks, term, signal);
      if (start >= 0) draft.anchors.push({ term, start, length: term.length });
    }
    const indexText = formatMemoryIndexText(draft, {
      archiveNodeId: archive.nodeId,
      archiveTitle: title,
      savedAt: createdAt,
    });
    const indexPlan = await context.capabilities.request(
      'content.createPlan@1',
      {
        title: memoryIndexTitle(title),
        body: indexText,
        placement: 'system',
        automaticContext: false,
        reservedTitles,
      } satisfies ContentCreatePlanRequest,
      signal,
    );
    if (indexPlan.resolvedTitle) reservedTitles.push(indexPlan.resolvedTitle);
    const sessionId = createId('ai-session');
    const transcriptRevision = archive.revision;
    const session: AISessionRecord = {
      id: sessionId,
      title,
      transcriptSourceId: archive.nodeId,
      transcriptRevision,
      transcriptLength: originalLength,
      transcriptEntries: Math.ceil(originalLength / (64 * 1024)),
      revision: 1,
      turns: turnCounter.finish(),
      createdAt,
      updatedAt: createdAt,
      savedAt: createdAt,
      savedTranscriptRevision: transcriptRevision,
    };
    const memory: AIMemoryIndexRecord = {
      ...draft,
      schemaVersion: 2,
      sessionId,
      sourceId: archive.nodeId,
      title,
      indexNodeId: indexPlan.nodeId,
      enabled: true,
      localFileStem: pair.stem,
      sourceRevision: archive.revision,
      sourceLength: archive.length,
      createdAt,
      updatedAt: createdAt,
    };
    patches.push(
      ...archive.patches,
      ...indexPlan.patches,
      { op: 'set', domain: 'document', namespace: AI_SESSION_NAMESPACE, key: session.id, value: session },
      { op: 'set', domain: 'document', namespace: AI_MEMORY_NAMESPACE, key: memory.sourceId, value: memory },
    );
    events.push(
      ...(archive.events ?? []),
      ...(indexPlan.events ?? []),
      { type: 'ai.memory.updated', payload: { sourceId: memory.sourceId, imported: true } },
    );
    report((pairIndex + 1) / pairs.length);
  }
  return {
    id: createId('ai-memory-file-import'),
    count: pairs.length,
    patches,
    events,
  };
}

export async function removeMemoryFileIfPresent(
  directory: FileDirectoryTarget,
  filename: string,
): Promise<void> {
  try {
    await directory.removeEntry?.(filename);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'NotFoundError') return;
    throw error;
  }
}
