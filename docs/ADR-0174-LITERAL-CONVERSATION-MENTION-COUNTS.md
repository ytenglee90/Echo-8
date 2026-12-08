# ADR-0174: Literal conversation mention counts use original records

## Failure and owner

The question `我们一共说过几次聚焦` did not enter history recall. Its bounded lexical terms contained the interrogative prefix but omitted the actual topic at the end. The model then saw only selected recent fragments and incorrectly stated that the term had never appeared, despite preserved canvas-operation messages containing it. The previous regression suite tested versioned facts and drafts, but missed this utterance-count intent.

This remains an `ai-assistant` behavior. It does not execute canvas operations, add a memory store, or rewrite transcript originals.

## Decision

- Recognize general utterance-count grammar (said/mentioned/discussed how many times, or literal occurrence questions) with an arbitrary literal topic. Quoted command text remains data. Explicit translate/polish modes and no-history restrictions retain their priority.
- Route those questions as read-only history queries before workspace intent parsing. Query term extraction uses the topic, not an eight-term slice of the interrogative scaffolding.
- Reuse the existing revision-tagged conversation directory. The local counter range-reads complete original messages in aligned 16 Ki windows with a two-window cache, independently of lexical term boundaries; for long messages it uses the next directory entry/source end, not the directory's clipped preview length. Occurrence matching and fingerprints are incremental across read boundaries.
- Count user messages, assistant messages, literal occurrences and matching dialogue turns separately. Present the counting convention explicitly: literal mentions are not successful canvas executions or distinct semantic discussions. The current query is excluded by counting before its admitted append.
- Identity uses the owning conversation, role, original header, trimmed-body fingerprint, and occurrence ordinal within an original. This removes corresponding snapshot copies while preserving repeated identical messages in the same second and messages in independent conversations.
- Retain bounded original samples with citations, quoting every line to preserve transcript role boundaries. Metadata-only revision guards cover all allowed originals, including those not sampled. A concurrent original edit invalidates the answer through the existing generation checks.
- The deterministic answer uses the existing local-result and transcript transaction path and reports zero model Token usage. A positive partial scan reports a lower bound; a zero partial scan cannot claim absence.

## Bounds and compatibility

The existing per-original directory limit remains 2 Mi characters/16,384 entries. A count request considers at most 50 originals, reserves at most 16 Mi characters of directory/range work, and retains at most 32,768 matching identities. It yields and respects cancellation. At most eight source samples and 4,000 sample characters enter the answer; no complete large original is assembled or sent to a model.

There is no new public protocol, stored namespace, book format, index version or migration. Existing v1.4.0 memory version semantics remain unchanged. Count results and source revisions use the existing optional source/citation records.

## Verification

Regression cases use the reported question, two original focus requests/replies labelled `画布操作`, 300 intervening exchanges, and a duplicate saved snapshot. Additional cases cover unrelated command terms without execution, within-second repeats, independent conversations, message-versus-occurrence counts, chunk boundaries, messages beyond the normal evidence window, unavailable/oversized originals, and revision invalidation. The browser flow checks real local operations followed by this exact question, original quotes, and zero provider requests.
