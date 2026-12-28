Hi DSH team,

SuperAgent's public philosophy is "take as little human attention as possible, and give as much value as possible" — act only when asked or a written rule allows; speak only when a person must act or can use a result; ask one concrete question at a time.

I think the next missing piece is the **human attention queue**. Even a well-behaved agent team can produce: progress messages nobody needs, the same question from three workers, a leader relaying every blocker, a hundred-item log to read after a day away, and a non-urgent ping at 23:30.

I built a small prototype, `AttentionManager` (`src/attention.js` + `docs/HUMAN_ATTENTION.md`):

- **One question at a time**: `next()` returns only the top open item; `answer()` moves to the next.
- **Dedupe**: same `dedupeKey` open item is merged; `seenCount` increments, no extra interruption.
- **Needs vs notices**: `question`/`blocked`/`decision` require a person by default; `notice`/`report` go to a digest.
- **Quiet hours**: non-critical items are held 22:00–08:00; `critical` can pass.
- **Daily interrupt budget**: default 5 delivered items/day; non-critical over budget wait; critical can pass.
- **Catch-up digest**: "needs you / notices (no action) / answered since last digest" — no raw logs.
- **Human OKR**: O = "把注意力留给只有人能做的判断、创造和关系；其余交给系统"; KRs = one open question at a time, every interruption has a reason, digest answers what changed/blocked/needs a decision, answered things are not asked twice; guardrails = quiet hours, health/relationships, no response-speed KPI, can defer/refuse.
- Measured as guardrails, not KPIs: open/needsHuman/notices, deliveredToday vs daily budget, deduped, answered, digests.

Prototype: `src/attention.js`, `test/attention.test.js` (22 tests total), `examples/attention_demo.js`. It is an independent community research prototype; it does not modify DSH, SuperAgent, or a running profile.

Design note: https://github.com/13rokenVVonder/dsh-cue-memory/blob/main/docs/HUMAN_ATTENTION.md
Repo: https://github.com/13rokenVVonder/dsh-cue-memory

Questions:

1. Should the daily budget count messages or estimated reading seconds? I lean toward an explicit cost estimate plus a guardrail, not a KPI.
2. Should `critical` always bypass quiet hours, or should the person configure per-source exceptions?
3. Should the leader be allowed to batch several human questions into one digest, or is "one question at a time" always better?
4. Would this fit better in DSH's notification/approval center, or as a plugin-provided queue/UI?

Related: Role OKR https://github.com/deepseek-ai/deepseek-harness/discussions/16816 and SuperAgent memory https://github.com/deepseek-ai/deepseek-harness/discussions/16814.

Thanks!
13rokenVVonder
