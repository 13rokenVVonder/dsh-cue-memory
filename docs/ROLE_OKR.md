# 角色 OKR：leader / worker / side 不同的目标，不同的“已完成”

> 独立社区研究，不是 DeepSeek 官方文档。问题意识来自我们在个人 OKR 里讨论过的原则：“O 是方向；KR 是‘到点拿证据核对一次事实变了没有’；护栏不是 KR；不把 OKR 变成周 KPI；复盘五步”。这里把它翻译成 **SuperAgent 的 leader/router、worker、side 三种角色**。
> 官方 DSH Ideas 讨论帖：[deepseek-ai/deepseek-harness#16816](https://github.com/deepseek-ai/deepseek-harness/discussions/16816)。
> 人的注意力队列（human OKR 的实现）：[deepseek-ai/deepseek-harness#16820](https://github.com/deepseek-ai/deepseek-harness/discussions/16820)。

## 1. 人类 OKR 的五条原则，怎么迁移

个人 OKR 里我们反复确认过：

1. **O 是方向，不是本季度任务**。O 可以一辈子不变；KR 只问“到点，哪件事实变了”。
2. **KR 必须有证据**：事实、数字、截图、记录；不是“我努力了”。
3. **护栏不是 KR**（健康、睡眠、体育、隐私、权限）；它们是不能踩的底线。
4. **写“不做”**：不把保研/成绩/别人的评价写成 KR，不设周度分数、达标率、排名。
5. **复盘五步**：读目标 → 摆事实 → 找原因 → 定下一步 → 看 O；不绑星期，事实变了/节点必盘。

迁移到 agent 团队时，同样的五条变成：

- **leader 的 O** 不是“团队做了多少事”，而是“正确的事被授权、推进、验收”；它的 KR 是决策、简报、报告、验收、解除阻塞等**事实**。
- **worker 的 O** 不是“我多努力”，而是“把领到的 Ticket 做到验收标准，留下可复用证据”；它的 KR 是验收证据、结构化报告、不越权。
- **side 的 O** 不是“顺手把 parent 的事也做了”，而是“只回答这个 side 问题，不改变 parent 的工作”；它的 KR 是答案/发现/升级请求，且不写 parent。
- **护栏**：注意力预算、隐私/密钥、Mandate/Policy、ACL、不做范围外的事。
- **复盘**仍按五步，只是“摆事实”的证据来自 `evidence`/`report`/`decision`/`meeting` 记录；不做周度 KPI。

## 2. 三种角色的默认 OKR

代码：`src/role-okr.js` 的 `defaultRoleOKR(role)`。

### leader / router

- **O**：用最少的人类注意力，让正确的工作被授权、推进、验收。
- **KRs（事实 → 证据）**
  - L1 每个开放 Ticket 都有明确的 Mandate、验收标准和负责人。
  - L2 每个影响多个 worker 的决定都有 decision 记录、影响范围和下一步。
  - L3 每个 worker 报告都有结论、证据和下一步；阻塞项都有 owner。
  - L4 没有把 worker 私有 scratch 拉进 leader 默认视图。
- **护栏**：不在没有 Mandate 时开工；不默认读 scratch；尊重人/agent 的注意力预算；不把记忆当权限。
- **不做**：不替 worker 做实现；不把 OKR 变成周 KPI；不用开会广播进度；不越过 Policy 扩大范围。
- **“已完成”**：decision 已记录并有人接、阻塞已解除、Ticket 验收/关闭、悬而未决的问题有 owner。

### worker:<id>

- **O**：把领到的 Ticket 做到验收标准，并留下可复用证据。
- **KRs**
  - W1 brief 的每条验收标准都有对应证据（测试/提交/文档）。
  - W2 报告包含 summary/evidence/next；阻塞时有一个具体问题。
  - W3 没有写 leader 的 decision/archive，没有越过 Mandate。
  - W4 完成物能被另一个 worker 接手，不需要重新踩坑。
- **护栏**：时间/预算盒；不写密钥/隐私；不写 decision/archive；遇到设计决策停下反馈。
- **不做**：不追全局指标；不隐藏阻塞；不扩大 Ticket 范围；不替别的 worker 做。
- **“已完成”**：验收证据已提交 + 报告已写 + leader 可审核。

### side:<id>

- **O**：只回答这个 side 问题，不改变 parent 的工作。
- **KRs**
  - S1 给出一个明确答案，或明确说明无法回答。
  - S2 只写 side scope；没有改 parent 的 goal/todo/plan/decision/archive。
  - S3 若发现需要 parent 改变，产出 escalation/question，不直接动手。
- **护栏**：默认只读；side 不能作为另一个 side 的来源；不继承 parent 的 goal 作为自己的 goal；不写 parent。
- **不做**：不假装自己是 worker；不把 side 变成长期项目；不静默扩大 scope。
- **“已完成”**：答案/发现/escalation 记录在 side scope；parent 没有因 side 被改动。

### human（新增，v0.5）

- **O**：把注意力留给只有人能做的判断、创造和关系；其余交给系统。
- **KRs**：每次打断都有明确理由；同一时间最多一个待回答的问题；一份 catch-up 摘要能回答“什么变了/什么卡住/需要我决定什么”；已回答的事不再问第二遍。
- **护栏**：不牺牲睡眠、健康、关系；quiet hours 不打断（critical 除外）；不把响应速度当 KPI；可以拒绝、延后、要求摘要。
- **不做**：不把“忙”当价值；不做 worker 的活；不追日消息数；不被通知牵着走。
- **“已完成”**：回答/决定的记录、摘要被确认、重复问题被压下——不是“今天回了多少条消息”。

配套的队列实现与规则见 [HUMAN_ATTENTION.md](HUMAN_ATTENTION.md)。

## 3. 为什么“完成掉的事项”必须不同

如果所有角色共用一张“done 清单”，会出现三种假完成：

- leader 把“我做了个决定”当成团队完成；worker 还在实现，事实没变。
- worker 把“我提交了代码”当成验收；leader 还没看，验收事实没变。
- side 把“我顺手改了 parent”当成贡献；parent 的 goal/plan 被污染。

所以 `RoleOKR.check()` 写的是 **`evidence` 记录**，带 `role:<role>` 标签；`RoleOKR.done(role)` 只返回 **该角色自己** 的 `status:done` 证据。leader 读得到 worker 的证据（为了验收），但不会把它算成 leader 的“已完成”。这就像个人 OKR 里“证据”必须对应到具体 KR，不能拿一件事重复算两次。

## 4. side 机制：它现在缺什么，应该补什么

DSH 的 sidechat（公开说明与代码）里，side 是一个从 parent fork 出来的侧边会话：

- `origin: 'side'`，`parentSession` 指向来源；不能作为另一个 side 的来源；
- 默认 **read-only**；`todos`/`plan`/`goal` 在 fork 时被清空/停用，不继承 parent 的 goal；
- 用于“问个旁边的问题”，不是 worker，也不是 Ticket 的 Executor。

目前缺的是：**side 没有自己的目标/OKR，所以它要么没有方向，要么偷偷变成 worker**。本仓库的建议：

- side 的 O 固定为“只回答这个 side 问题，不改变 parent 的工作”；
- side 有自己独立的 `side:<id>` scope 和 OKR；只写自己的 findings；默认只读 parent；
- side 的“已完成”是 answer/finding/escalation，不是 parent 的变更；
- 如果发现需要 parent 改变，写 `escalation`，由 leader 决定是否开 Ticket/decision，而不是 side 直接写 parent；
- 不继承 parent 的 goal/todo/plan，也不允许 side-of-side；这正好与 DSH sidechat 现有的 fork/清理逻辑一致。

## 5. 复盘五步（角色版）

1. **读目标**：读该角色当前 O + KR 原文（不是凭记忆）。
2. **摆事实**：列出 `evidence` 记录（含 id/时间/证据链接）；“没动/证据不足”也是事实。
3. **找原因**：没做；方法不对；外部条件未到；这条 KR/标准本身写错了。
4. **定下一步**：留 1–3 件；写清怎样算事实变了（证据）。
5. **看 O**：这些事还在往 O 走吗？护栏（注意力、隐私、权限、预算）有没有踩线？

**不绑星期；事实变了、节点、阻塞/验收时再盘。** 不设周度分数、达标率、红绿榜。

## 6. “1 年镜头 / 每日杠杆”的角色版

- **leader 1 年镜头**：没有反复返工的决策；团队能不等 leader 就关掉常规 Ticket。
- **worker 1 年镜头**：有一份可复用的 playbook，新 worker 不用重踩同一个坑。
- **side 1 年镜头**：同类 side 问题不重复问；该升级的都能升到 leader。
- **每日杠杆**：leader 解除 1 个阻塞/做完 1 个决定；worker 交 1 份验收证据；side 回答 1 个问题或给出 1 个升级。

## 7. 代码与测试

- `src/role-okr.js`：`RoleOKR.define / check / review / view / done`；`okr` 与 `evidence` 记录类型。
- `test/role-okr.test.js`：验证三种默认 O/KR 不同；side 不继承 parent goal；`done(leader)` 不包含 worker 证据；worker 只看到自己的 done；evidence 的 `parentId` 指向 OKR。
- `examples/role_okr_demo.js`：打印三种模板与各自的 done 列表。
- 这是独立研究原型；不修改 DSH sidechat，也不修改 SuperAgent 官方仓库。

## 8. 想听 DSH / SuperAgent 团队的问题

1. side 是否应该有自己独立的 OKR？还是应该永远只挂一个“side question”，由 parent 的 leader 代为记录？
2. worker 的“done”需要 leader 验收才算，还是 worker 提交验收证据即算（再由 leader 复核）？两种口径会影响 OKR 的 KR 怎么写。
3. leader 的 O 里，要不要把“人类注意力”写成可验证 KR（例如“无谓通知 0 条”）？还是把它当护栏？
4. side 的发现是否默认对 leader 可见，还是必须显式 `escalate` 才可见？
