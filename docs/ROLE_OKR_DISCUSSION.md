Hi DSH team,

I have been thinking about DSH's **side** sessions (`origin: 'side'`) and the leader/router vs worker split in `dsh-superagent-prototype`. The sidechat mechanism is a read-only fork for a side question; it clears inherited goal/todo/plan. That is the right safety default. But it currently has no **own** goal/OKR: it either drifts or quietly becomes a shadow worker.

I adapted the human OKR discipline we discussed in a personal OKR (O is a direction; KR = "what fact changed + evidence"; guardrails are not KRs; no weekly KPI; five-step review) to the three roles:

- **leader/router**
  - O: 用最少的人类注意力，让正确的工作被授权、推进、验收。
  - KRs: every open Ticket has Mandate/acceptance/owner; every cross-worker decision has a decision record; every report has conclusion/evidence/next; no worker scratch pulled into leader's default view.
  - Done evidence: decision recorded + owner/next, blocker removed, Ticket accepted/closed, open question has owner.
- **worker:<id>**
  - O: 把领到的 Ticket 做到验收标准，并留下可复用证据。
  - KRs: every acceptance criterion has evidence; report has summary/evidence/next; no writing leader decision/archive; handoff is reusable.
  - Done evidence: acceptance evidence + report + reviewable PR/artifact.
- **side:<id>**
  - O: 只回答这个 side 问题，不改变 parent 的工作。
  - KRs: give a clear answer or say "cannot answer"; write only side scope, never parent goal/todo/plan/decision/archive; if parent must change, produce an escalation/question instead of doing it.
  - Done evidence: answer/finding/escalation in side scope; parent unchanged.
  - Guardrails: read-only default; no side-of-side; no parent goal inheritance; no parent writes.

**Different roles need different done lists.** A shared "done" conflates three different facts: leader's decision, worker's acceptance evidence, and side's answer. In the prototype, `RoleOKR.check()` writes an `evidence` record tagged `role:<role>`; `RoleOKR.done(role)` only returns that role's `status:done` evidence. Leader can read worker evidence for acceptance, but it does not count as leader's done. This mirrors personal OKRs: evidence belongs to a specific KR, not to "the team did something".

**Side is not a worker.** It should not inherit the parent's O/goal; it should get a bounded side objective and a `side:<id>` scope. If it finds something that requires the parent to change, it escalates (a message/question to the parent), rather than mutating parent decisions. This keeps sidechat's current read-only/fork semantics and gives side a reason to exist without becoming a shadow worker.

Runnable prototype: `src/role-okr.js` (RoleOKR.define/check/review/view/done), `okr` and `evidence` record types; 17 tests pass; demo at `examples/role_okr_demo.js`. It is an independent research prototype, not a change to DSH or `dsh-superagent-prototype`.

Design note: https://github.com/13rokenVVonder/dsh-cue-memory/blob/main/docs/ROLE_OKR.md
Repo: https://github.com/13rokenVVonder/dsh-cue-memory
Related: SuperAgent memory discussion https://github.com/deepseek-ai/deepseek-harness/discussions/16814

Questions:

1. Should `side` have its own OKR, or should it only carry a one-line "side question" with the parent leader recording the result?
2. Does a worker's `done` require leader acceptance, or is "worker submits evidence" enough and leader review is a separate fact? This changes how W-KRs are written.
3. Should leader's "attention budget" be a KR (e.g., zero unnecessary notifications) or a guardrail? I lean guardrail.
4. Should side findings be visible to the leader by default, or only via explicit escalation?

Human OKR framing inspired by 刘胜与's personal essays (《记忆》《调度》); this is an independent project, not official DeepSeek.

Thanks!
13rokenVVonder

Update: v0.5 adds the `human` OKR template and the attention queue (one question at a time, quiet hours, daily budget, catch-up digest): https://github.com/deepseek-ai/deepseek-harness/discussions/16820
