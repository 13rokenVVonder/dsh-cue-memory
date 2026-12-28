# Changelog

## 0.5.0 — 2026-12-28

- Added **human attention queue** (`src/attention.js`, `AttentionManager`): one question at a time, dedupe by key, quiet hours (critical bypass), daily interrupt budget, catch-up digest (needs/notices/answered), and attention stats.
- Added `human` OKR template (`defaultRoleOKR('human')`): attention is a budget, not a KPI; completed = answered decisions/digest acknowledged, not message count.
- Added `docs/HUMAN_ATTENTION.md`, `examples/attention_demo.js`, `test/attention.test.js`; test count 17 → 22.

## 0.4.2 — 2026-12-28

- Added GitHub Actions workflow (`.github/workflows/test.yml`) to run `node --test` and the demo on Node 20/22/24.

## 0.4.1 — 2026-12-28

- Added `RoleMemory.sideFinding`: side findings live in `side:<id>` and are readable by leader; workers and other side sessions cannot see them.
- `RoleMemory.roleOf` now recognizes `side:<id>` scopes.
- Test count 16 → 17.

## 0.4.0 — 2026-12-28

- Added **role-specific OKR** (`src/role-okr.js`): leader/router, worker:<id>, side:<id> each have a different O, KRs, guardrails, "not doing" list and separate `done` evidence.
- Human-OKR framing: O is direction; KR = "what fact changed + evidence"; guardrails are not KRs; no weekly KPI; review is five-step.
- Added `okr` and `evidence` record types; `RoleOKR.define/check/review/view/done`.
- `side` is modeled after DSH sidechat: fork/read-only, no parent goal inheritance, no side-of-side, writes only to its own scope; findings escalate rather than mutate the parent.
- Added `docs/ROLE_OKR.md` and `examples/role_okr_demo.js`; test count 14 → 17.

## 0.3.0 — 2026-12-28

- Added **SuperAgent-style role memory prototype** (`src/superagent.js`): one ledger, four views (`leader`, `worker:<id>`, `meeting:<id>`, `archive`).
- Added record types `brief`, `report`, `meeting`, `archive`, `decision`; `MemoryStore.searchInScopes` supports multi-scope role views.
- Added `RoleMemory.brief/report/scratch/meeting/decision/archiveItem/view/board`.
- Added `docs/SUPERAGENT_MEMORY.md`: analysis of SuperAgent's memory-layer gaps, meeting protocol, archive rules, conflict/supersession, attention budgets and security boundaries.
- Added `examples/superagent_demo.js`; test count 11 → 14.
- Clarified: this is an independent research prototype, not a modification of `deepseek-ai/dsh-superagent-prototype`.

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
