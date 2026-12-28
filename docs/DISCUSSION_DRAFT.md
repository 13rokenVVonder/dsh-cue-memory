# Discussion draft for deepseek-ai/deepseek-harness

Category: **Show Your Plugins!**

Title: `dsh-cue-memory: a cue-based memory OS for DSH (episodes, multi-cue index, consolidation/forgetting, provenance, cue eval)`

---

Hi DSH team and community,

I built a small community plugin, **dsh-cue-memory** — a cue-based memory OS for DeepSeek Harness. It is MIT-licensed, local-first, pure Node ESM with no npm dependencies, and registers six tools on `ctx.tools`:

- `memory_write`
- `memory_search`
- `memory_forget`
- `memory_consolidate`
- `memory_audit`
- `memory_stats`

Repo: https://github.com/13rokenVVonder/dsh-cue-memory

## Why

Long context (MLA/DSA/CED/CSA2/FP4 KV cache) solves "how much fits in one request". Memory adds the other half: what survives across sessions, how it is found from a fuzzy cue, what should be forgotten, who wrote it, who can read it, and how to verify it was deleted.

The design was inspired by a human-memory analogy: recall is cue-based and reconstructive; forgetting is a feature; and memory should be auditable.

## What is in v0.1

- **Cross-session episodic memory**: `memory_write` persists episode/fact/preference/skill/note records in a local JSON file; `scope` isolates namespaces.
- **Multi-cue index**: BM25 text + entity + topic + keyword + tag + time hints ("上次/昨天/上周/YYYY-MM") + recency + salience + access. Results expose `matchedCues`.
- **Consolidation/forgetting**: duplicate merge, TTL archive, low-salience decay, protected items, episode promotion; `memory_forget` cascades to derived records and leaves content-free tombstones.
- **Memory controller**: determines whether to retrieve, which types, how many; `shouldWrite` heuristic; no retrieval when there is no cue.
- **Provenance/version/ACL/deletion**: source + content hash + version history + ACL scopes + audit.
- **Cue-based eval**: expected/forbidden/shouldRetrieve cases; reports recall@k, MRR, leakage, retrieval accuracy. Demo has 7 hand-written cases (all pass) — a smoke test, not a benchmark.

## What it is not

- Not an official DeepSeek project; not affiliated.
- No automatic session capture yet; no embeddings/LLM calls; heuristic controller; JSON store; no encryption; not a multi-tenant security boundary.
- Tested with `node --test` (9 tests, fake `ctx.tools`); live profile loading still needs validation in your DSH version.

## Questions for the team

1. Is there a recommended way for community plugins to hook `session/event` for automatic episode capture (turn boundaries, user/assistant message ids) in 0.3.x?
2. For memory tools, is there a convention for scoping to a session/project (rather than a user-provided `scope` string)?
3. Would a `memory` example or settings surface be useful in the official docs, or should this stay community-only?
4. Any preference on retrieval result format (plain text vs structured `output` with UI cards) for agent-facing memory tools?

Happy to adjust the plugin format to whatever DSH 0.3.x expects. Feedback very welcome.

---

版本：2026-12-28
作者：13rokenVVonder
