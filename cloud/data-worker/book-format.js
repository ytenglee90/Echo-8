import { MAX_BOOK_BYTES, MAX_BOOK_BLOCKS, decodeBlock, validHash, entryKey } from './book-block.js';
import { planPackedBook, PACKED_RECORD_BYTES, packedBucket, PACKED_BUCKETS } from './book-packing.js';
export { BLOCK_BYTES, MAX_BOOK_BYTES, MAX_BOOK_BLOCKS, encodeBlock, decodeBlock, validHash, entryKey, hashBytes } from './book-block.js';
export const BOOK_FORMAT = 3;
const decoder = new TextDecoder('utf-8', { fatal: true });

export async function planBook(source, previous, patches, getBlock) {
  return planPackedBook(source, previous, patches, getBlock);
}

/** Every manifest reference must be present, and every supplied reference reachable. */
export async function inspectBook(rootHash, getBlock, expectedHashes, prefetch) {
  const root = JSON.parse(decoder.decode(await decodeBlock(await getBlock(rootHash))));
  if (root.formatVersion !== BOOK_FORMAT || !Array.isArray(root.pages) || !Array.isArray(root.plugins) ||
    !Number.isSafeInteger(root.documentRevision) || root.documentRevision < 0 || root.pages.length > 2_000) throw new Error('书籍清单格式无效');
  if ((!Array.isArray(root.pageBuckets) || root.pageBuckets.length !== root.pages.length ||
    root.pageBuckets.some(bucket => !Number.isSafeInteger(bucket) || bucket < 0 || bucket >= PACKED_BUCKETS) ||
    !Array.isArray(root.pageSizes) || root.pageSizes.length !== root.pages.length)) throw new Error('共享块目录无效');
  const hashes = new Set([rootHash]);
  const entries = new Map();
  let totalBytes = 0;
  let pageBytes = 0, packedBytes = 0, lastPackedHash, lastPackedBytes;
  const packedEntries = [];
  const packedHashes = new Set();
  for (const [pageIndex, hash] of root.pages.entries()) {
    if (!validHash(hash) || hashes.has(hash)) throw new Error('书籍清单含有重复或无效分块');
    hashes.add(hash);
    const bytes = await decodeBlock(await getBlock(hash));
    pageBytes += bytes.length;
    if (pageBytes > 8 * 1024 * 1024 || root.pageSizes[pageIndex] !== bytes.length) throw new Error('书籍目录大小无效');
    const page = JSON.parse(decoder.decode(bytes));
    if (!Array.isArray(page.entries) || page.entries.length > 2_000) throw new Error('书籍目录页无效');
    for (const entry of page.entries) {
      if (typeof entry.namespace !== 'string' || !entry.namespace || entry.namespace.length > 240 ||
        typeof entry.key !== 'string' || !entry.key || entry.key.length > 512 ||
        !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || !Array.isArray(entry.segments) || !entry.segments.length ||
        entry.segments.some(hash => !validHash(hash))) throw new Error('书籍记录引用无效');
      const id = entryKey(entry.namespace, entry.key);
      if (packedBucket(id) !== root.pageBuckets[pageIndex]) throw new Error('共享块目录分组无效');
      if (entry.offset !== undefined) {
        if (!Number.isSafeInteger(entry.offset) || entry.offset < 0 || entry.bytes > PACKED_RECORD_BYTES || entry.segments.length !== 1) throw new Error('共享块记录范围无效');
        packedEntries.push(entry); packedHashes.add(entry.segments[0]);
      }
      if (entries.has(id)) throw new Error('书籍记录重复');
      entries.set(id, entry);
      totalBytes += entry.bytes;
      for (const hash of entry.segments) hashes.add(hash);
    }
  }
  if (packedEntries.length) {
    if (prefetch) await prefetch([...packedHashes]);
    const counted = new Set();
    for (const entry of packedEntries) {
      const hash = entry.segments[0];
      if (lastPackedHash !== hash) {
        lastPackedBytes = await decodeBlock(await getBlock(hash)); lastPackedHash = hash;
        if (!counted.has(hash)) { packedBytes += lastPackedBytes.length; counted.add(hash); }
        if (packedBytes > 8 * 1024 * 1024) throw new Error('共享小记录超过内存限制');
      }
      if (entry.offset + entry.bytes > lastPackedBytes.length) throw new Error('共享块记录越界');
      JSON.parse(decoder.decode(lastPackedBytes.subarray(entry.offset, entry.offset + entry.bytes)));
    }
  }
  if (entries.size !== root.records || totalBytes !== root.totalBytes || totalBytes > MAX_BOOK_BYTES || hashes.size > MAX_BOOK_BLOCKS) throw new Error('书籍清单大小校验失败');
  if (expectedHashes && (hashes.size !== expectedHashes.size || [...hashes].some(hash => !expectedHashes.has(hash)))) throw new Error('上传分块与书籍清单不一致');
  return { rootHash, root, entries, hashes: [...hashes] };
}

export async function restoreBook(plan, getBlock) {
  const namespaces = Object.create(null);
  let lastPackedHash, lastPackedBytes;
  for (const entry of plan.entries.values()) {
    const parts = [];
    let size = 0;
    for (const hash of entry.segments) {
      if (entry.offset !== undefined) {
        if (lastPackedHash !== hash) { lastPackedBytes = await decodeBlock(await getBlock(hash)); lastPackedHash = hash; }
        const end = entry.offset + entry.bytes;
        if (end > lastPackedBytes.length) throw new Error('共享块记录越界');
        const bytes = lastPackedBytes.subarray(entry.offset, end);
        size += bytes.length; parts.push(decoder.decode(bytes)); continue;
      }
      const bytes = await decodeBlock(await getBlock(hash));
      size += bytes.length;
      if (size > entry.bytes) throw new Error('书籍记录长度不一致');
      parts.push(decoder.decode(bytes));
    }
    if (size !== entry.bytes) throw new Error('书籍记录缺少分块');
    if (!Object.hasOwn(namespaces, entry.namespace)) namespaces[entry.namespace] = Object.create(null);
    namespaces[entry.namespace][entry.key] = JSON.parse(parts.join(''));
  }
  return { document: { revision: plan.root.documentRevision, namespaces }, plugins: plan.root.plugins };
}
