import { assertNotAborted,yieldToMainThread } from './async-control.ts';

export interface ZipEntry { path: string; data: Uint8Array<ArrayBuffer> }
export interface ZipStreamEntry { path: string; data: Iterable<Uint8Array<ArrayBuffer>> | AsyncIterable<Uint8Array<ArrayBuffer>> }
const encoder = new TextEncoder();
const table = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

export class ZipCrc32 {
  private value = 0xffffffff;
  update(bytes: Uint8Array): void { for (const byte of bytes) this.value = table[(this.value ^ byte) & 255] ^ (this.value >>> 8); }
  finish(): number { return (this.value ^ 0xffffffff) >>> 0; }
}

/** One ZIP layout implementation for small packages and streamed document artifacts. */
class ZipWriter {
  private readonly parts: BlobPart[] = [];
  private readonly central: Uint8Array<ArrayBuffer>[] = [];
  private offset = 0;

  start(path: string) {
    const name = encoder.encode(path);
    if (!name.length || name.length > 65535) throw new Error('Invalid ZIP entry name');
    const offset = this.offset;
    const header = new Uint8Array(30 + name.length);
    const view = new DataView(header.buffer);
    view.setUint32(0, 0x04034b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 0x0808, true); // UTF-8 names, sizes/CRC follow the entry.
    view.setUint16(12, 0x21, true);
    view.setUint16(26, name.length, true);
    header.set(name, 30);
    this.parts.push(header);
    this.offset += header.length;
    return { name, offset, size: 0, crc: new ZipCrc32() };
  }

  append(entry: ReturnType<ZipWriter['start']>, bytes: Uint8Array<ArrayBuffer>) {
    entry.crc.update(bytes);
    entry.size += bytes.length;
    this.offset += bytes.length;
    if (entry.size > 0xffffffff || this.offset > 0xffffffff) throw new Error('ZIP64 artifacts are not supported');
    this.parts.push(new Blob([bytes]));
  }

  end(entry: ReturnType<ZipWriter['start']>) {
    const checksum = entry.crc.finish();
    const descriptor = new Uint8Array(16);
    const end = new DataView(descriptor.buffer);
    end.setUint32(0, 0x08074b50, true);
    end.setUint32(4, checksum, true);
    end.setUint32(8, entry.size, true);
    end.setUint32(12, entry.size, true);
    this.parts.push(descriptor);
    this.offset += descriptor.length;
    const central = new Uint8Array(46 + entry.name.length);
    const view = new DataView(central.buffer);
    view.setUint32(0, 0x02014b50, true);
    view.setUint16(4, 20, true);
    view.setUint16(6, 20, true);
    view.setUint16(8, 0x0808, true);
    view.setUint16(14, 0x21, true);
    view.setUint32(16, checksum, true);
    view.setUint32(20, entry.size, true);
    view.setUint32(24, entry.size, true);
    view.setUint16(28, entry.name.length, true);
    view.setUint32(42, entry.offset, true);
    central.set(entry.name, 46);
    this.central.push(central);
  }

  finish(type: string) {
    if (this.central.length > 65535) throw new Error('ZIP64 artifacts are not supported');
    const end = new Uint8Array(22);
    const view = new DataView(end.buffer);
    view.setUint32(0, 0x06054b50, true);
    view.setUint16(8, this.central.length, true);
    view.setUint16(10, this.central.length, true);
    view.setUint32(12, this.central.reduce((sum, part) => sum + part.length, 0), true);
    view.setUint32(16, this.offset, true);
    return new Blob([...this.parts, ...this.central, end], { type });
  }
}

export function createZip(entries: readonly ZipEntry[], type = 'application/zip'): Blob {
  const writer = new ZipWriter();
  for (const item of entries) {
    const entry = writer.start(item.path);
    writer.append(entry, item.data);
    writer.end(entry);
  }
  return writer.finish(type);
}

/** Bounded CRC/assembly slices yield to input and observe cancellation between slices. */
export async function createZipStream(entries: readonly ZipStreamEntry[], signal?: AbortSignal, type = 'application/zip'): Promise<Blob> {
  const writer = new ZipWriter();
  for (const item of entries) {
    assertNotAborted(signal);
    const entry = writer.start(item.path);
    for await (const bytes of item.data) {
      for (let offset = 0; offset < bytes.length; offset += 64 * 1024) {
        assertNotAborted(signal);
        writer.append(entry, bytes.subarray(offset, offset + 64 * 1024));
        await yieldToMainThread();
      }
    }
    writer.end(entry);
  }
  assertNotAborted(signal);
  return writer.finish(type);
}
