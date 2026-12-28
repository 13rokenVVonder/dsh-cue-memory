Hi DSH team,

I read the public `dsh-superagent-prototype` docs (000–007) and wrote a short design note about the memory layer it does **not** define: [docs/SUPERAGENT_MEMORY.md](https://github.com/13rokenVVonder/dsh-cue-memory/blob/main/docs/SUPERAGENT_MEMORY.md). The repo also has a small runnable prototype, `RoleMemory`, in `src/superagent.js` (17 tests, no npm dependencies). This is an independent community research prototype; it does not modify `dsh-superagent`.

The human-memory framing (cue-based recall, forgetting as a feature, memory as a scheduled resource) is inspired by **刘胜与** (a DeepSeek engineer) in his personal essays 《记忆》/《调度》/《遗憾吗？》.

Update: v0.4 adds a **role-specific OKR** layer for leader, worker and side; see [Role OKR discussion #16816](https://github.com/deepseek-ai/deepseek-harness/discussions/16816) and [docs/ROLE_OKR.md](https://github.com/13rokenVVonder/dsh-cue-memory/blob/main/docs/ROLE_OKR.md).

What I think the prototype already does well: authority is separated from context (`Mandate/Ticket` vs `Thread/Subscription`); workers have isolated sessions/directories; "take as little human attention as possible" is a real design rule.

The memory-layer gaps I see from the public docs:

- The router's memory is a stream of notices/reports, not a durable decision/constraint ledger. When many tickets are active, the main session's context can be filled with operating state while "why did we choose A over B three months ago" is hard to answer.
- Worker tacit knowledge ends with the Assignment. Handoffs via reports/PRs are lossy; another worker rediscovers the same thing.
- No first-class meeting record: cross-worker tradeoffs, dissent, and action items live in asynchronous messages rather than an agenda -> decision -> actions -> dissent artifact.
- The archive is external (GitHub/Feishu) plus the store; provenance exists, but semantic retrieval by task/decision/source is weak.
- Role views are implicit: router sees reports/notices; worker sees its thread context; there is no explicit need-to-know boundary or role-level attention budget.
- No explicit retention/forgetting policy for scratch, reports, or stale decisions; memory may also be a prompt-injection surface.

Proposal: **one ledger, four views; memory is not authority.**

- `leader/router`: briefs, structured reports, decisions, meeting actions, risks; not worker scratchpads.
- `worker:<id>`: its task brief, relevant decisions, its own scratch/report; not other workers' private state or the whole archive.
- `meeting:<id>`: agenda + one-page briefs + decisions + actions + dissent/open questions; not a full transcript.
- `archive`: immutable artifacts/reports/decisions with provenance and retention; not working memory.

The prototype adds record types `brief`, `report`, `meeting`, `decision`, `archive`, and worker-private `scratch`; task contracts; structured reports; meeting packs; superseding decisions; and scope-based views. The mapping to SuperAgent would be: `leader` -> router main session, `worker:<ticket>` -> worker session, `meeting:<id>` -> meeting, `archive` -> long-term archive. The existing "authority vs context" separation is preserved: reading a memory does not grant permission to act.

Four questions I'd love the team's view on:

1. Should the router's default view be global or partitioned per Thread/Ticket?
2. Should worker scratch be fully invisible to the router, with only a "blocked reason" signal when needed?
3. Is the right primitive an asynchronous "meeting pack" rather than a live multi-agent meeting?
4. What are the archive retention/deletion boundaries (what must be kept, what should expire)?

Plugin discussion: https://github.com/deepseek-ai/deepseek-harness/discussions/16811
Repo: https://github.com/13rokenVVonder/dsh-cue-memory
Prototype: `src/superagent.js`, `test/superagent.test.js`, `docs/SUPERAGENT_MEMORY.md`
License: MITNC (MIT + NoClaude); not an OSI license. Not an official DeepSeek project.

Thanks!
13rokenVVonder
