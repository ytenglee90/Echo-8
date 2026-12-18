import type { FileSaveTarget } from '../../protocols/files.ts';
import { assertNotAborted,waitForPromise } from '../../services/async-control.ts';

/**
 * Serialises writes that target the same native file handle.
 *
 * Browser file handles are not transactional. Starting a second writable while
 * the first one is still closing can truncate the file or invalidate either
 * stream, and browsers disagree about which operation wins. Different targets
 * remain independent, while every operation for one target gets a strict lane.
 */
export class FileWriteCoordinator {
  readonly #lanes = new Set<{ target: FileSaveTarget; tail: Promise<void>; users: number }>();
  #admission: Promise<void> = Promise.resolve();

  async run<T>(
    target: FileSaveTarget,
    signal: AbortSignal,
    operation: () => Promise<T>,
  ): Promise<T> {
    // Resolve identity under one short admission lane. Reserve the write lane
    // before admitting another handle; otherwise two simultaneous lookups race.
    const admission = this.#admission;
    let admit!: () => void;
    this.#admission = new Promise<void>((resolve) => { admit = resolve; });
    let lane: { target: FileSaveTarget; tail: Promise<void>; users: number };
    let previous: Promise<void>;
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    try {
      await waitForTurn(admission, signal);
      assertNotAborted(signal);
      let matched: typeof lane | undefined;
      for (const candidate of this.#lanes) {
        const equal = target === candidate.target || (target.isSameEntry
          ? await waitForPromise(target.isSameEntry(candidate.target), signal)
          : candidate.target.isSameEntry ? await waitForPromise(candidate.target.isSameEntry(target), signal) : false);
        assertNotAborted(signal);
        if (equal) { matched = candidate; break; }
      }
      lane = matched ?? { target, tail: Promise.resolve(), users: 0 };
      previous = lane.tail;
      lane.tail = previous.catch(() => undefined).then(() => gate);
      lane.users++;
      this.#lanes.add(lane);
    } finally {
      // An aborted admission must still stay behind its predecessor.
      void admission.finally(admit);
    }
    try {
      await waitForTurn(previous, signal);
      assertNotAborted(signal);
      return await operation();
    } finally {
      release();
      lane.users--;
      if (lane.users === 0) this.#lanes.delete(lane);
    }
  }
}

function waitForTurn(turn: Promise<void>, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      cleanup();
      reject(abortError());
    };
    const cleanup = () => signal.removeEventListener('abort', onAbort);
    signal.addEventListener('abort', onAbort, { once: true });
    void turn.then(
      () => { cleanup(); resolve(); },
      () => { cleanup(); resolve(); },
    );
  });
}

function abortError(): DOMException {
  return new DOMException('The operation was aborted', 'AbortError');
}
