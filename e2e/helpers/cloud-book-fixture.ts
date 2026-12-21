import { expect, type Page } from '@playwright/test';
import { inspectBook, type encodeBlock } from '../../cloud/data-worker/book-format.js';
import type { CloudProjectSummary } from '../../src/cloud/contracts.ts';

/** UI fixture for the current immutable-block transport. Lease/list/rename remain caller-owned. */
export async function mockCurrentCloudBook(
  page: Page,
  project: () => CloudProjectSummary,
  beforeCommit?: () => Promise<void>,
): Promise<void> {
  type Block = Awaited<ReturnType<typeof encodeBlock>>;
  const blocks = new Map<string, Block>();
  const uploads = new Map<string, { rootHash: string; hashes: string[] }>();
  let head: { revision: number; rootHash: string; savedAt: number; documentRevision: number; readerId: string } | null = null;
  await page.route('**/v2/projects/**', async route => {
    const request = route.request();
    const url = new URL(request.url());
    const prefix = `/v2/projects/${project().id}`;
    if (request.method() === 'GET' && url.pathname === `${prefix}/head`) {
      expect(url.searchParams.get('format')).toBe('3');
      await route.fulfill({ json: { project: { ...project(), headRevision: head?.revision ?? 0 }, head } });
      return;
    }
    if (request.method() === 'DELETE' && url.pathname === `${prefix}/reads`) {
      await route.fulfill({ json: { released: true } });
      return;
    }
    if (request.method() === 'POST' && url.pathname === `${prefix}/uploads`) {
      const body = request.postDataJSON() as { saveId: string; rootHash: string; hashes: string[]; baseRevision: number };
      expect(body.baseRevision).toBe(head?.revision ?? 0);
      uploads.set(body.saveId, body);
      await route.fulfill({ json: { missing: body.hashes.filter(hash => !blocks.has(hash)) } });
      return;
    }
    if (request.method() === 'PUT' && url.pathname === `${prefix}/blocks`) {
      const body = request.postDataJSON() as { saveId: string; blocks: Block[] };
      expect(uploads.has(body.saveId)).toBe(true);
      for (const block of body.blocks) blocks.set(block.hash, block);
      await route.fulfill({ json: { stored: body.blocks.length } });
      return;
    }
    if (request.method() === 'POST' && (url.pathname === `${prefix}/blocks` || url.pathname === `${prefix}/baseline-blocks`)) {
      const body = request.postDataJSON() as { hashes: string[] };
      await route.fulfill({ json: { blocks: body.hashes.map(hash => blocks.get(hash)) } });
      return;
    }
    if (request.method() === 'POST' && url.pathname === `${prefix}/commit`) {
      const body = request.postDataJSON() as { saveId: string };
      const upload = uploads.get(body.saveId);
      expect(upload).toBeDefined();
      const book = await inspectBook(upload!.rootHash, async (hash: string) => blocks.get(hash)!);
      expect(book.root.formatVersion).toBe(3);
      await beforeCommit?.();
      head = { revision: (head?.revision ?? 0) + 1, rootHash: upload!.rootHash,
        savedAt: Date.now(), documentRevision: book.root.documentRevision, readerId: 'ui-reader' };
      await route.fulfill({ json: head });
      return;
    }
    await route.fulfill({ status: 404, json: { error: `Unexpected current book request: ${request.method()} ${url.pathname}` } });
  });
}
