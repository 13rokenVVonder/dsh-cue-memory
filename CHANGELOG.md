# Changelog

## 0.2.0 — 2026-12-28

- License changed to **MITNC (MIT + NoClaude)** (custom, non-OSI). Earlier commits retain their original MIT text; from this release onward the additional NoClaude condition applies.
- Added `memory_update` tool: correct/refine a memory and append version history.
- Added experimental `autoCapture` (default **off**): listens to `session/event` and writes one compact episode per completed turn. Tested with fake events; live DSH validation still pending.
- Added `src/capture.js`, `test/capture.test.js`; test count 9 → 11.
- Added inspiration credit (刘胜与) to README, CREDITS and the official DSH discussion.
- Added CONTRIBUTING, CHANGELOG, CREDITS.

## 0.1.0 — 2026-12-28

- Initial public release: local JSON memory store, multi-cue BM25/entity/time retrieval, heuristic controller, consolidation/forgetting, provenance/version/ACL/tombstone deletion, cue-retrieval evaluation, CLI and demo.
- Six tools: `memory_write`, `memory_search`, `memory_forget`, `memory_consolidate`, `memory_audit`, `memory_stats`.
- 9 tests; 7 hand-written demo eval cases.
- Original MIT license.
