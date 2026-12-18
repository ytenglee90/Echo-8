import type { PluginContext, TaskHandle } from '../../core/contracts.ts';

import type { CommitMemoryRebuildPayload } from '../../protocols/ai-assistant-requests.ts';

import type { AIMemoryIndexRecord, AIStatusSignal } from '../../protocols/ai.ts';
import { type FileDirectoryTarget } from '../../protocols/files.ts';

import { readContextSource as readSource } from './context-source-reader.ts';

import { AI_MEMORY_FILE_INDEX_SUFFIX, AI_MEMORY_FILE_ORIGINAL_SUFFIX, createMemoryFileStem } from './memory-artifacts.ts';

import { removeMemoryFileIfPresent, writeMemorySourceToDirectory } from './memory-file-io.ts';
import { buildMemoryIndexDraft } from './memory-indexing.ts';

import { isAbortError } from './runtime-errors.ts';

export const MEMORY_AUTO_REINDEX_DELAY_MS = 900;

interface MemoryMaintenanceContext {
  memoryRebuildTasks: Map<string, TaskHandle<CommitMemoryRebuildPayload>>;
  context: PluginContext;
  readMemoryIndexes: () => Record<string, AIMemoryIndexRecord>;
  getDirectory:()=>FileDirectoryTarget|undefined;
  memoryFileTasks: Map<string, TaskHandle<void>>;
  setFileError:(error:string|undefined)=>void;
  previousMemoryFileStems: Map<string, Set<string>>;
  invalidateState: () => void;
}

/** Managed index rebuilds and file output; the assistant owns lifecycle and user commands. */
export function createMemoryMaintenance({memoryRebuildTasks, context, readMemoryIndexes, getDirectory, memoryFileTasks, setFileError, previousMemoryFileStems, invalidateState}:MemoryMaintenanceContext) {
const scheduleMemoryRebuild = (
        memory: AIMemoryIndexRecord,
        options: { automatic: boolean; delayMs?: number },
      ) => {
        memoryRebuildTasks.get(memory.sourceId)?.cancel();
        if (!options.automatic) {
          context.signals.emit('ai.status', {
            state: 'indexing', message: `正在重建“${memory.title}”的索引`,
          } satisfies AIStatusSignal);
        }
        const task = context.tasks.schedule<CommitMemoryRebuildPayload>({
          category: 'ai-memory-index',
          label: `正在重建记忆索引：${memory.title}`,
          delayMs: options.delayMs ?? 0,
          priority: options.automatic ? 1 : 12,
          timeoutMs: 3 * 60_000,
          estimatedCost: 5,
          run: async (signal, report, control) => {
            const result:CommitMemoryRebuildPayload={
            sourceId: memory.sourceId,
            expectedSourceRevision: (await readSource(context, {
              sourceId: memory.sourceId, start: 0, length: 0,
            })).source?.revision ?? -1,
            index: await buildMemoryIndexDraft(
              (request, readSignal) => readSource(context, request, readSignal),
              memory.sourceId,
              memory.title,
              signal,
              report,
              control.waitIfPaused,
            ),
            };
            signal.throwIfAborted();
            if(!control.dispatch)throw new Error('记忆索引后台指令通道不可用');
            await control.dispatch('ai.memory.rebuild.commit',result);
            return result;
          },
        });
        memoryRebuildTasks.set(memory.sourceId, task);
        void task.result.then(
          () => {
            if (!options.automatic) {
              context.signals.emit('ai.status', {
                state: 'complete', message: '记忆索引已经重建',
              } satisfies AIStatusSignal);
            }
          },
          (error) => {
            if (isAbortError(error)) return;
            context.signals.emit('ai.status', {
              state: 'error', message: error instanceof Error ? error.message : String(error),
            } satisfies AIStatusSignal);
          },
        ).finally(() => {
          if (memoryRebuildTasks.get(memory.sourceId) === task) memoryRebuildTasks.delete(memory.sourceId);
        });
        return task;
      };
      const scheduleOutdatedMemoryRebuilds = async () => {
        const sourceIds = Object.values(readMemoryIndexes()).map((memory) => memory.sourceId);
        const summaries = sourceIds.length > 0
          ? await context.capabilities.request('content.summariesById@1', {
              nodeIds: sourceIds,
            })
          : [];
        const byId = new Map(summaries.map((summary) => [summary.id, summary]));
        let order = 0;
        for (const memory of Object.values(readMemoryIndexes())) {
          const source = byId.get(memory.sourceId);
          if (!source || (source.revision === memory.sourceRevision && memory.indexerVersion === 2) || memory.enabled === false) continue;
          scheduleMemoryRebuild(memory, {
            automatic: true,
            delayMs: MEMORY_AUTO_REINDEX_DELAY_MS + Math.min(order, 40) * 120,
          });
          order += 1;
        }
      };
      const scheduleMemoryFileExport = (memory: AIMemoryIndexRecord, previousStemInput?: string) => {
        const directory = getDirectory();
        if (!directory || !memory.indexNodeId) return undefined;
        memoryFileTasks.get(memory.sourceId)?.cancel();
        setFileError(undefined);
        const task = context.tasks.schedule<void>({
          category: 'ai-memory-file-export',
          label: `正在覆盖本地记忆文件：${memory.title}`,
          priority: 2,
          timeoutMs: 5 * 60_000,
          noticeAfterMs: 1_500,
          estimatedCost: Math.max(1, Math.ceil(memory.sourceLength / (1024 * 1024))),
          run: async (signal, report, control) => {
            const stem = memory.localFileStem ?? createMemoryFileStem(memory.title, memory.sourceId);
            await writeMemorySourceToDirectory(
              context,
              directory,
              `${stem}${AI_MEMORY_FILE_ORIGINAL_SUFFIX}`,
              memory.sourceId,
              signal,
              (progress) => report(progress * 0.78),
              control.waitIfPaused,
            );
            await writeMemorySourceToDirectory(
              context,
              directory,
              `${stem}${AI_MEMORY_FILE_INDEX_SUFFIX}`,
              memory.indexNodeId!,
              signal,
              (progress) => report(0.78 + progress * 0.22),
              control.waitIfPaused,
            );
            const previousStems = new Set(previousMemoryFileStems.get(memory.sourceId) ?? []);
            if (previousStemInput) previousStems.add(previousStemInput);
            if (directory.removeEntry) {
              for (const previousStem of previousStems) {
                if (previousStem === stem) continue;
                await removeMemoryFileIfPresent(directory, `${previousStem}${AI_MEMORY_FILE_ORIGINAL_SUFFIX}`);
                await removeMemoryFileIfPresent(directory, `${previousStem}${AI_MEMORY_FILE_INDEX_SUFFIX}`);
              }
            }
          },
        });
        memoryFileTasks.set(memory.sourceId, task);
        invalidateState();
        void task.result.then(
          () => {
            setFileError(undefined);
            previousMemoryFileStems.delete(memory.sourceId);
          },
          (reason) => {
            if (isAbortError(reason)) return;
            setFileError(reason instanceof Error ? reason.message : String(reason));
            context.diagnostics.warn('写入本地 AI 记忆 TXT 失败', reason);
          },
        ).finally(() => {
          if (memoryFileTasks.get(memory.sourceId) === task) memoryFileTasks.delete(memory.sourceId);
          invalidateState();
        });
        return task;
      };
return { scheduleMemoryRebuild, scheduleOutdatedMemoryRebuilds, scheduleMemoryFileExport };
}
