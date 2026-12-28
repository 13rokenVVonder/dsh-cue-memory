# Discussion draft for deepseek-ai/deepseek-harness

Category: **Show Your Plugins!**

Title: `dsh-cue-memory: a cue-based memory OS for DSH (episodes, multi-cue index, consolidation/forgetting, provenance, cue eval)`

---

Hi DSH team and community,

I built a small community plugin, **dsh-cue-memory** — a cue-based memory OS for DeepSeek Harness. It is **MITNC (MIT + NoClaude)** licensed, local-first, pure Node ESM with no npm dependencies, and registers seven tools on `ctx.tools`:

- `memory_write`
- `memory_search`
- `memory_update`
- `memory_forget`
- `memory_consolidate`
- `memory_audit`
- `memory_stats`

Repo: https://github.com/13rokenVVonder/dsh-cue-memory

## Inspiration

The human-memory framing — cue-based recall, forgetting as a feature, and memory as something that has to be scheduled — comes from **刘胜与** (a DeepSeek engineer), in his personal essays such as 《记忆》, 《调度》 and 《遗憾吗？》. This is an independent community project: he is not an author, and nothing here represents him or DeepSeek officially.

## Why

Long context (MLA/DSA/CED/CSA2/FP4 KV cache) solves "how much fits in one request". Memory adds the other half: what survives across sessions, how it is found from a fuzzy cue, what should be forgotten, who wrote it, who can read it, and how to verify it was deleted.

## What is in v0.4

- **Cross-session episodic memory**: `memory_write` persists episode/fact/preference/skill/note records in a local JSON file; `scope` isolates namespaces.
- **Experimental auto-capture (default OFF)**: with `autoCapture: true`, the plugin listens to `session/event` and at `turn/end` writes one compact "User: ... / Assistant: ..." episode. Tested with fake events; live DSH validation still pending.
- **Multi-cue index**: BM25 text + entity + topic + keyword + tag + time hints ("上次/昨天/上周/YYYY-MM") + recency + salience + access. Results expose `matchedCues`.
- **Consolidation/forgetting**: duplicate merge, TTL archive, low-salience decay, protected items, episode promotion; `memory_forget` cascades to derived records and leaves content-free tombstones.
- **Memory controller**: determines whether to retrieve, which types, how many; `shouldWrite` heuristic; no retrieval when there is no cue.
- **Provenance/version/ACL/deletion**: source + content hash + version history + ACL scopes + audit. `memory_update` appends version history.
- **Cue-based eval**: expected/forbidden/shouldRetrieve cases; reports recall@k, MRR, leakage, retrieval accuracy. Demo has 7 hand-written cases (all pass) — a smoke test, not a benchmark.
- **SuperAgent-style role memory (v0.3 research prototype)**: one ledger, four views — `leader` (router), `worker:<id>`, `meeting:<id>`, `archive`; record types `brief`, `report`, `meeting`, `decision`, `archive`; worker-private `scratch`; task briefs, structured reports, meeting packs with decisions/actions/dissent, superseding decisions, immutable archive. Design note: [docs/SUPERAGENT_MEMORY.md](https://github.com/13rokenVVonder/dsh-cue-memory/blob/main/docs/SUPERAGENT_MEMORY.md); Ideas discussion: https://github.com/deepseek-ai/deepseek-harness/discussions/16814. This is **not** a modification of `deepseek-ai/dsh-superagent-prototype`; it is an independent memory layer that could sit beside it.
- **Role-specific OKR (v0.4)**: leader/router, worker:<id>, side:<id> each have different O, KRs, guardrails, "not doing" and separate `done` evidence. Side is modeled after DSH sidechat: read-only fork, no parent goal inheritance, no side-of-side, findings escalate rather than mutate parent. Design note: [docs/ROLE_OKR.md](https://github.com/13rokenVVonder/dsh-cue-memory/blob/main/docs/ROLE_OKR.md); Ideas discussion: https://github.com/deepseek-ai/deepseek-harness/discussions/16816.

## What it is not

- Not an official DeepSeek project; not affiliated.
- No embeddings/LLM calls; heuristic controller; JSON store; no encryption; not a multi-tenant security boundary.
- No live DSH profile validation yet: 17 tests pass with fake `ctx.tools`, fake `session/event`, fake role scopes, and fake role OKRs.
- The license is a custom MITNC (MIT + NoClaude); it is not an OSI-approved license.

## Questions for the team

1. Is there a recommended way for community plugins to hook `session/event` for automatic episode capture (turn boundaries, user/assistant message ids) in 0.3.x? The current `autoCapture` follows the pattern used by existing community plugins; is it stable enough?
2. For memory tools, is there a convention for scoping to a session/project (rather than a user-provided `scope` string)?
3. For a SuperAgent-style system, should the router's default memory view be global or partitioned per Thread/Ticket? And should worker scratch be fully invisible to the router, with only a "blocked reason" signal?
4. Any preference on retrieval result format (plain text vs structured `output` with UI cards) for agent-facing memory tools?

Happy to adjust the plugin format to whatever DSH 0.3.x expects. Feedback very welcome.

---

版本：2026-12-28
作者：13rokenVVonder
