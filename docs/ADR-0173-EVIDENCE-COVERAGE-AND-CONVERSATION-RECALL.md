# ADR-0173: Original-backed recall, version chains and honest coverage

## Problem and ownership

The assistant could rank an old confirmed fact above a later direct correction, miss the opening of a stored conversation, and interpret the first successful index batch as sufficient coverage. A selected saved memory could also hide subsequent live conversation changes in the new chronology path. The read-only model tool returned one lexical anchor, and UI wording overstated completeness. These are retrieval and original acquisition problems, not reasons to replace the existing memory architecture.

The `ai-assistant` owner retains transcripts, indexes, context preparation, read-only tools and version handling. `local-semantic-provider` retains model inference and derived vector caches. Canvas mutations still use the existing control owner and kernel transactions.

## Decisions

- Preserve source text. Query-time directories are revision-tagged, bounded, incremental caches, not new document stores.
- First/earliest conversation questions compare original opening timestamps, bypass lexical relevance, and quote the located exchange with citations. Quote prefixes prevent embedded transcript headers from becoming extra displayed chat turns. Undated, unavailable and over-limit originals are disclosed.
- Object/topic history accepts arbitrary topics. Initial parsing accelerates common wording, while a versioned optional `search_memory.history` envelope lets the selected model request `topic`, `timeline` or `opening` reads without a fixed attribute vocabulary.
- The existing conversation directory supplies every matching exchange and short successive corrections, including confirmations, replacements, deprecations, branches, suggestions and stored drafts. Live conversation remains available alongside the explicitly selected saved-memory scope; disabled and unselected archives stay excluded.
- Duplicate timestamped original messages in live/saved snapshots count as one piece of evidence. A repeated value is not a state transition. Assistant suggestions do not become accepted changes; ambiguous paragraph references cannot merge unrelated drafts.
- Index matching scans the bounded metadata candidate pool instead of stopping after the first covered batch. Chinese terms touching digits/Latin text remain searchable. The default lexical/vector pipeline remains available for discovery and semantic paraphrases.
- Reuse the indexer's user-only directive semantics during chronology reads. A direct natural correction can replace a uniquely identified active user-confirmed subject/value/scope. Questions, hypothetical text, quoted text, code examples, unresolved antecedents and assistant output cannot promote corrections.
- The four explicit single-line directives follow the existing local reviewed-record path without a model request. Already explicit user directives are recorded once, preserving their punctuation instead of appending a duplicate canonical line.
- Memory execution protocol becomes **1.4.0**. `AIMemoryIndexRecord.indexerVersion?: 2` is an additive rebuild marker. Legacy records remain readable; the existing background task/rebuild commit upgrades their derived indexes and readable directories from unchanged originals. No book-format migration or transcript rewrite is introduced.
- `AIPreparedContext.memoryTopicRecall` is an optional **version 1** runtime coverage report. It records originals considered/read, relevant/evidence entries and completeness. A complete matching pass is not a claim of universal semantic recall. Unavailable, stale, over-limit and omitted evidence make coverage incomplete.
- Model-side补查 uses the same original reader. Up to three sequential tool rounds share the provider context budget; the final round removes tools. Tool evidence joins the source/citation mapping. Private/unselected data and arbitrary source IDs cannot be requested through the tool.
- Before sending/returning a recall result, validate source revisions. The assistant's own admitted user-message append advances live evidence revisions after prior validation; unrelated changes still invalidate results.
- UI and request rules separate selected evidence from all historical material. Partial coverage cannot support an exact total, an absence claim, or a claim that no conflict exists.
- Answer metadata optionally retains the version-1 recall coverage report so it remains inspectable after saving/reopening. Missing originals, unstructured imports and matching archives beyond the candidate limit remain visible as incomplete or omitted coverage. The model may request more originals even if lexical branches appeared covered.

## Bounded work and limits

The existing directory scans at most 2 Mi characters per original and 16,384 entries, with 16 Ki range reads, cancellation, yielding and a four-source runtime cache. Topic recall considers at most 50 originals and 4 Mi scanned characters per pass. Oversized messages and exhausted context budgets are reported as incomplete, never silently treated as absent history. Semantic discovery, user-selected scopes and model补查 remain available; the application does not promise lossless answers to arbitrary natural-language questions or recovery of versions never stored.

## Local semantic models

The existing registry and governed asset policy add pinned BGE Large Chinese v1.5 and BGE Small English v1.5 alongside Chinese Small/Base. Each has separate vector dimensions, cache identity and size limits. They use the existing CLS pooling/normalization. The new embedding spaces do not reuse Small/Base's trained intent-classifier weights; the panel makes that distinction visible. Explicit canvas rules stay local. Official ONNX sources:

- https://huggingface.co/Xenova/bge-large-zh-v1.5/tree/a48549b3259a6165364f226599cd91f39923d5d5
- https://huggingface.co/Xenova/bge-small-en-v1.5/tree/ea104dacec62c0de699686887e3f920caeb4f3e3

Real Chromium WASM smoke verification loaded both pinned models, checked dimensions and unit normalization, ranked the relevant original above distractors, and disposed each session. This is a runtime smoke check, not a comparative quality benchmark.

## Verification

`tests/ai-history-chain.test.ts` covers old/new ages after 300 unrelated turns, arbitrary weapon/power histories, draft versions, duplicate snapshots, the four directives, correction ambiguity, coverage budgets, scopes and shared model lookup. Browser scenarios exercise the actual prepare → user append → generate → transcript/citation path, including zero-call opening answers and a correction retrieved alongside an older selected archive. Existing kernel/version/permission/history tests remain required.
