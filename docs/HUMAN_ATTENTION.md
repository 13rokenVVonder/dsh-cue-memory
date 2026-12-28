# 人的注意力：从“通知流”到“安静队列”

> 独立社区研究，不是 DeepSeek 官方文档。原则来自 SuperAgent 的公开哲学：**“Take as little human attention as possible, and give as much value as possible”**；只在人必须行动或能使用结果时说话；一次只问一个具体问题。
> 官方 DSH Ideas 讨论帖：[deepseek-ai/deepseek-harness#16820](https://github.com/deepseek-ai/deepseek-harness/discussions/16820)。

## 1. 要解放的不是“信息”，是“被打断”

agent 越能干，越容易制造新的注意力成本：

- worker 每完成一步就报一次“进度”；
- 同一个问题被不同的 worker 问三遍；
- 每次卡住都弹给 leader，leader 再弹给人；
- 回来时面对几百条记录，不知道“什么变了、什么需要我”；
- 深夜被一条“不紧急”的消息叫醒。

所以本模块把注意力当成一种**预算**，不是无限带宽。它和 RoleMemory 的分工是：

- RoleMemory 管“事实/决策/档案”；
- AttentionManager 管“**谁可以现在打断人**”。

## 2. 队列的六条规则

代码：`src/attention.js` 的 `AttentionManager`。

1. **一次只问一个问题**：`next()` 永远只返回最靠前的一个待回答项；人回答后（`answer()`）才轮到下一个。不会同时把 5 个问题推给人。
2. **去重**：同一个 `dedupeKey` 的 open 项只保留一条；重复出现只增加 `seenCount`、必要时提高 urgency，不再多占一次注意力。
3. **知会 ≠ 需要人**：`notice`/`report` 默认 `requiresHuman=false`，只进摘要；`question`/`blocked`/`decision` 默认需要人。
4. **安静时段**：`quietHours: { start: 22, end: 8 }` 时，非 `critical` 项被压住；`critical` 仍可穿过。人可以睡觉，系统不睡。
5. **每日打断预算**：`dailyInterruptBudget`（默认 5）限制非 critical 的“送达”次数；超了就留在队列里，等摘要/明天。critical 可以穿透额度；预算不是让人“忍着不看”，而是让系统优先挑真正重要的事。
6. **回来先看摘要**：`digest()` 只给三段——`需要你`（最多 limit 条）、`知会`（不需要行动）、`上次摘要之后已处理`；不输出原始日志。`lastDigestAt` 记录上次摘要时间。

## 3. 人的 OKR：把注意力留给只有人能做的事

`RoleOKR` 新增 `human` 角色模板（`defaultRoleOKR('human')`）：

- **O**：把注意力留给只有人能做的判断、创造和关系；其余交给系统。
- **KRs（事实 → 证据）**
  - H1 每次打断都有明确的问题/决定理由；没有“只是同步”的打断。
  - H2 同一时间最多一个待回答的问题；低优先级进摘要。
  - H3 一份 catch-up 摘要能回答：什么变了、什么卡住、需要我决定什么；不读原始日志。
  - H4 已经回答/决定的事不再问第二遍；在记忆中可查。
- **护栏**：不牺牲睡眠、健康、关系；quiet hours 不打断（critical 除外）；不把响应速度当 KPI；可以拒绝、延后、要求摘要。
- **不做**：不把“忙”当价值；不做 worker 的活；不追日消息数；不被通知牵着走。
- **“已完成”**：回答/决定的记录、摘要被确认、重复问题被压下——不是“我今天回了多少条消息”。

这与个人 OKR 里“O 是方向、KR 是证据、护栏不是 KR、不设周度分数”的原则一致；注意力 OKR 的 KR 是“打扰更少且没有漏掉必须决定的事”，不是“消息处理得更快”。

## 4. 三种角色怎么用它

- **leader/router**：worker 的 `report` 不自动进人；leader 先看摘要/决策；只有需要人决定、或人才能给的信息，才 `attention.enqueue({ requiresHuman: true })`。
- **worker**：卡住时写 `blocked`；问题带 `dedupeKey`；能自己查的不要问人；设计决策停下反馈，不把所有人的注意力当自己的草稿纸。
- **side**：side finding 默认只进 `side:<id>`；只有它发现“parent 必须变”时，才 `escalation` 到 leader/attention；不直接打扰 parent。
- **human**：只看 `next()` 和 `digest()`；可以 `answer` / `dismiss` / `defer`；`stats()` 看今日已被打断几次、还剩多少额度。

## 5. 指标（不是 KPI）

`AttentionManager.stats()` 给出：

- `open` / `needsHuman` / `notices`：队列里还有多少；
- `deliveredToday` / `dailyInterruptBudget` / `remainingToday`：今天被送达几次、还剩多少次；
- `isQuiet`：当前是否安静时段；
- `lastDigestAt`：上次摘要时间；
- `counters`：enqueued / deduped / delivered / answered / dismissed / digests。

**用途是保护人，不是考核人。** 不建议设“每天必须回 N 条”“响应时间 < X 秒”“摘要读完率”这种指标；它们会把“解放注意力”重新变成 KPI。更合理的是把它们当护栏：例如“非 critical 的打断 ≤ 每日预算”“重复问题数下降”“摘要之后没有遗漏的 blocked”。

## 6. 和现有设计的关系

- `docs/ROLE_OKR.md`：leader/worker/side 的 O、KR、done；`human` 是新增的第四种模板。
- `docs/SUPERAGENT_MEMORY.md`：角色视图、会议、档案馆；AttentionManager 是“谁可以打断人”的队列。
- `docs/DESIGN.md`：记忆引擎的 ACL/版本/删除/评测；AttentionManager 不替代记忆，只管理打扰。
- `src/attention.js`：独立 JSON 状态（`attention.json`），与 `memories.json` 分开；`test/attention.test.js` 覆盖一次只问一个、去重、quiet hours、每日预算、catch-up digest。
- `examples/attention_demo.js`：演示上述五项。

## 7. 还能做什么（按优先级）

1. **接 DSH 通知/审批中心**：把 `next()` / `digest()` 接到真实 UI；目前只是库 + CLI/demo，不动运行中的 profile。
2. **Standing orders**：把“这类问题以后直接按规则办”写成可审计的规则，减少重复询问；规则变化要像 Policy 一样有版本。
3. **自动回答**：能从 RoleMemory/OKR 里有证据回答的问题，先自动查并给出“依据”，人只确认；没有依据才打扰。
4. **注意力成本估计**：按消息长度/类型估算阅读秒数；每日预算用“秒”而不只是“条数”。
5. **安静时段与场景**：按人当前场景（上课/实验/睡前）动态调整；这需要 DSH 的日程/设置 API。
6. **长期摘要**：周/月 catch-up 从 RoleMemory 的 decision/meeting/report 里生成“什么变了、什么需要决定”，不重放日志。

## 8. 边界

- `AttentionManager` 是本地 JSON、单进程原型；不是通知服务、不是多租户系统。
- `quietHours` 用本机时区；`dailyInterruptBudget` 按本机日期计；没有持久化“已读回执”之外的送达确认。
- 不会自动替人做决定，也不会自动发消息；真实接入 DSH 前需要权限/审计/设置 UI。
- 不是官方 DeepSeek 项目；MITNC 许可。
