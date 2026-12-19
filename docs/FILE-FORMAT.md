# Echo-8 current file and storage contracts

Only the current contracts below are supported. ADR-0283 retires old-book readers, plugin migration chains and old local checkpoint adapters. Unsupported input is rejected before replacing the current document or history. No personal files or databases are removed by this source cleanup.

## Native book

- Extension: .e8. Kind: echo-8-project. Container formatVersion: 2, coreVersion: 0.1.0, historyMode: none.
- Writer: gzip-compressed UTF-8 NDJSON, media type application/x-echo-8-canvas+gzip. The reader also accepts an uncompressed stream with the same current manifest, which is useful for bounded tooling and fixtures.
- Order: one manifest, sorted document entries (or start/fragments for large entries), one CRC32 footer. History records are rejected. The footer covers every preceding line including newline bytes and checks the logical entry count.
- Values larger than 64 KiB serialized UTF-16 units use consecutive fragments. Input limits remain 256 MiB compressed/expanded, 64 MiB per logical entry, 1024 fragments per entry and 250,000 entries.
- Plugin descriptors require a positive integer dataVersion. Known owners must exactly match their current manifest. No version is inferred and no migration runs. Unknown owners remain opaque so unplugging a plugin does not erase its data.
- Shared books omit undo/redo, local journals, pending input buffers, personal UI, account settings, search caches, keys and file handles. Opening a book starts a fresh history.

Text content storageVersion 2 uses ordered chunkIds/chunkLengths in textContent and independent records in textContentChunk. Inline version-one chunks and content.migrateStorage are retired. Text format storageVersion 2 and ordered textFormatMark records preserve UTF-16 coordinates, paragraph anchors, mark ordering and bias. Card/text-box presentation and remembered geometry belong to textNode dataVersion 2. Connection, group, annotation and AI data versions are declared by their current plugin manifests and the module catalog.

The separate current AI text-book import grammar remains a bounded input format; normal save writes the native book above. It is not an old native-book migration path. See [AI text reader](../src/plugins/import-export/ai-text-book.ts).

## Local persistence and pending input

IndexedDB schema 6 contains snapshots, journal, recovery, meta, contentChunks, personalAssets and buffers. SQLite implements the same PersistenceStoreV1 port. Current checkpoints use persistenceStorageVersion 3, namespace/key compound record references and owner-declared immutable records. Inline and storageVersion 2 checkpoints are rejected. Standard forward/inverse patches remain the sole undo representation.

LocalBufferPortV1 holds bounded, owner-scoped structured inputs separately from books, cloud and history. editor.input@1 stores one mounted-window body, its base text and source revision. Atomic token comparison protects replacement and deletion across windows. Only a completed native storage transaction returns durable:true; memory-only or coalesced-away writes do not.

Restoration validates source revision and base text, then commits one ordinary owner plan. A conflict keeps the input and offers a new text node. A restored node identity is recorded in the same buffer for retry idempotency. Hosted restore-session launches retire protection after their journal barrier. Fresh-session single HTML launches retain it until a successful native book writer closes; file.document.written@1 carries the captured document identity/revision, and the editor verifies the actual body before deleting its token. A download candidate is not a disk-write acknowledgement.

## Current cloud

Data Worker release 11 supports cloud book format 3 only: content-addressed packed records, immutable blocks, bounded uploads, read pins, editing leases, revision checks and atomic head commits. Format 2 writers/readers, v1 checkpoint/journal/chunk endpoints, R2 transport, background conversion and old-table collection are retired. Current /v2 book endpoints retain their existing name; old endpoints return a clear rejection. Personal assistant settings use schemaVersion 2 through /v3/assistant-preferences and account.assistantPreferences@2 only.

Control schema 4 is the sole supported installation schema. Its runtime statements and deployment SQL share [one source](../cloud/control/schema.js); [the generator](../scripts/generate-control-schema.mjs) produces schema.sql, and a test checks equality. Existing non-current control schemas are rejected without ALTER, conversion or record deletion. Cloud deployment was not executed by this task.
