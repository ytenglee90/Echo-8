import { assertNotAborted,yieldToMainThread } from './async-control.ts';

/** Preserve a trailing UTF-16 high surrogate until the next chunk arrives. */
export class Utf8ChunkEncoder {
  private carry = '';
  private readonly encoder = new TextEncoder();

  encode(text: string, last = false): Uint8Array<ArrayBuffer> {
    const input = this.carry + text;
    const hold = !last && /[\uD800-\uDBFF]$/u.test(input);
    this.carry = hold ? input.slice(-1) : '';
    return this.encoder.encode(hold ? input.slice(0, -1) : input);
  }
}

/** Decode bounded byte windows without constructing a second whole-file string. */
export async function* readUtf8TextChunks(
  blob: Blob,
  signal: AbortSignal,
  maximumLength: number,
  progress: (bytes: number) => void = () => undefined,
  waitIfPaused: () => Promise<void> = async () => undefined,
): AsyncGenerator<string> {
  const decoder = new TextDecoder();
  let length = 0;
  const check = (text: string) => {
    length += text.length;
    if (length > maximumLength) throw new Error('导入正文超过字符容量上限');
    return text;
  };
  for (let offset = 0; offset < blob.size; offset += 64 * 1024) {
    assertNotAborted(signal);
    await waitIfPaused();
    assertNotAborted(signal);
    const bytes = await blob.slice(offset, offset + 64 * 1024).arrayBuffer();
    assertNotAborted(signal);
    const text = check(decoder.decode(bytes, { stream: true }));
    if (text) yield text;
    progress(Math.min(blob.size, offset + bytes.byteLength));
    await yieldToMainThread();
  }
  assertNotAborted(signal);
  const tail = check(decoder.decode());
  if (tail) yield tail;
}
