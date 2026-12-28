# SuperAgent 类机制的记忆层：router / worker 不同视野，会议与档案馆

> 独立社区研究，不是 DeepSeek 官方文档，也不修改 `deepseek-ai/dsh-superagent-prototype`。
> 参考了该仓库公开的 `docs/000-philosophy.md` 到 `docs/007-architecture.md`，以及本仓库的 `RoleMemory` 原型。
> 官方 DSH Ideas 讨论帖：[deepseek-ai/deepseek-harness#16814](https://github.com/deepseek-ai/deepseek-harness/discussions/16814)。

## 1. 先说 SuperAgent 已经做对了什么

公开文档里，`dsh-superagent` 是“面向一个 GitHub 仓库、尽量少占人注意力”的主动编码 agent。它有几个值得保留的设计：

- **权威与上下文分离**：`Mandate`/`Ticket` 决定“可以做、做到哪”；`Thread`/`Subscription` 只提供上下文，**不授予权限**。
- **工作单元清楚**：`Ticket` → `Assignment` → `Executor`；每个 worker 有自己的 Session、目录、工具集。
- **注意力原则**：只在被要求或有明文规则时行动，只在该有人行动或有结果时说话；一次只问一个具体问题。
- **可审计**：Trigger 不可变、幂等；Decision/Ticket/Report 都有记录；Source 保留读位置。
- **worker 隔离**：worker 用受限工具，不能直接找人、改 profile、启动别的 Session；主 Session 则是 `router` 预设。

这些是“组织层”的骨架。缺的是**跨 Session、跨 Ticket、跨时间的记忆层**。

## 2. 从公开文档能看到的 memory-layer 空白

这不是说官方代码没有处理，而是“如果要在它之上加一层长期记忆”，这些地方会最先出问题：

1. **router 的记忆是“通知/报告流”，不是“决策台账”。** 主 Session 收到报告、通知、候选；Ticket 多了以后，它的上下文会被大量运行态信息占满，却不容易回答“三个月前为什么选 A 不选 B”。
2. **worker 的隐性知识随 Assignment 结束而丢失。** 每个 worker 有自己的 Session 和目录；交接靠报告/PR/Thread，信息是有损的。第二个 worker 很容易重新踩同一个坑。
3. **没有一等公民的“开会”。** 现在协调靠异步报告、通知、Thread 订阅；跨 worker 的取舍、分歧、行动项散落在消息里，没有“议程 → 决策 → 行动项 → 异议”的结构化记录。
4. **档案馆是外部的，不是记忆的一部分。** GitHub/Feishu 保存了原始材料，但“哪个决策对应哪个 PR、哪份报告引用了哪段证据”语义检索很弱；“为什么”很难找回。
5. **角色视野是隐式的。** router 看到报告/通知，worker 看到自己的 Thread 上下文；但没有显式的 need-to-know、角色级上下文预算、以及“ worker 绝不能看到什么”的硬规则。
6. **没有遗忘/保留策略。** worker 会话结束、Thread 还在；敏感信息、临时 scratch、过期决策缺少 TTL/归档/删除策略。
7. **记忆本身可能被当成指令。** 报告/Thread 里的文本可能带 prompt injection；长期记忆更需要“历史数据不可信”的边界。

## 3. 设计总纲：一本账本，四张视图

**一个 ledger，按角色投影；权威与记忆分离；记忆不是权限。**

- 所有记录进同一个 store，带 `type`、`scope`、`acl.scopes`、`parentId`、`provenance`、`importance`、`ttl`。
- 角色不是四个数据库，而是**四张视图**（同一批记录的不同投影）：

| 视图 | 看到什么 | 看不到什么 | 谁写 |
|---|---|---|---|
| **leader / router** | 目标、约束、任务简报、结构化报告、决策、会议纪要、行动项、风险 | worker 的原始 scratch、工具日志、其他 worker 的私有草稿 | leader 写 brief/decision；读全部汇报 |
| **worker:<id>** | 自己的任务简报、与自己相关的决策、自己的 scratch/report、被邀请的会议 | 别的 worker 的 scratch/report；未授权决策；archive 原文（除非显式 reader） | worker 写自己的 scratch/report；不能写 decision/archive |
| **meeting:<id>** | 议程、参会者的一页简报、决策、行动项、异议/未决问题 | 完整逐字稿、无关 worker 的私有内容 | 会议记录者写一份结构化 meeting |
| **archive** | 决策、会议、报告、PR/文档/工件、来源与版本 | 不是工作记忆，不参与日常检索注入 | `RoleMemory.archiveItem` 写入；普通 agent 只读 |

> 这是本仓库 `src/superagent.js` 的 `RoleMemory` 原型；`MemoryStore` 的 `acl.scopes` 是实际机制，`searchInScopes` 支持一个角色同时读多个 scope。

## 4. 三类记录：brief / report / scratch

### 4.1 Task brief：领导给员工的“合同”，不是聊天

字段建议：

- `taskId`, `worker`, `goal`
- `constraints`（不能做什么、数据边界）
- `acceptance`（怎样算完成，可验证）
- `budget`（时间/工具/审批范围）
- `context`（最小必要背景；链接到证据，不贴全文）
- `deadline`, `parent`（父任务/父决策）

**关键：brief 是“最小必要视野”。** worker 拿到的是完成这个任务所需的事实与约束，不是整个 Thread 的历史。leader 不把“我为什么犹豫”全部倒给 worker；worker 也不必读所有历史。

### 4.2 Report：员工给领导的“结构化汇报”，不是全文转储

- `taskId`, `worker`, `status`（in_progress/done/blocked/failed）
- `summary`（一两句）
- `evidence`（链接/提交/测试/日志位置）
- `decisions`（自己做的局部决定）
- `questions`（一次一个具体问题）
- `confidence`, `next`
- `parentId`（指向 brief）

**报告应该短到 leader 能读完；证据放在链接/附件/archive。** worker 不把整段 Session 粘给 leader；leader 不需要看工具输出原文，除非报告说“证据在这里”。

### 4.3 Scratch：员工自己的草稿，领导默认看不见

- `worker` 私有 scope；TTL 默认 14 天；低重要性；不进入 leader/router 的默认视图。
- 作用：worker 可以写“我怀疑 A，因为……”“下一步先试 B”；不需要每句话都变成正式报告。
- **这是解决 router 上下文爆炸的关键：router 不需要看草稿，worker 也不需要把草稿伪装成结论。**

## 5. 开会：结构化协议，不是多 agent 聊天

SuperAgent 的异步报告/通知已经覆盖大多数协调。**会议只用于异步解决不了的事**：跨 worker 的取舍、冲突、需要多方知情同意的决策、复盘。会议应该像一份“会议文件”，而不是把一堆 Transcript 塞进上下文。

### 会前

1. 发起人写清：**议题、要做什么决定、缺什么信息、邀请谁、时限**。
2. 每个参会者从自己的 view 写一页 brief：
   - 我知道的事实（带证据）
   - 我的约束/风险
   - 我考虑的选项与推荐
   - 我需要别人回答的问题
3. 发起人把 briefs 汇总成 `meeting` 记录，**不复制全文**，只保留要点。

### 会中

- 一个 facilitator（通常是 leader 或议题 owner）；
- 时间盒；不追求逐字稿；
- 产出：`decisions`（带 ID）、`actions`（owner + due）、`dissent`（异议/未决）、`open questions`；
- 有分歧时，**保留异议**，不强行“一致通过”。

### 会后

- `meeting` 记录对 participants、leader、archive 可见；
- 决策写成 `decision` 记录（见下），行动项写给对应 worker 的 view；
- 需要原始材料时，链接到 archive，而不是把全文放回工作记忆；
- **一个会议不能只留下“大家讨论过了”**：没有 decision/action/dissent 的会议记录，应该被视为无效。

### 什么时候不该开会

- 一个问题能用一条 report / 一条 decision 解决 → 不开会；
- 只是同步进度 → 不开会；
- 需要“让很多人看见我很忙” → 不开会（这与“减少人的注意力”冲突）。

## 6. 档案馆：不可变、可检索、与工作记忆分开

**archive 不是“更大的上下文”，是“冷证据”。**

- 写入：`RoleMemory.archiveItem`；记录 `title`, `artifactId`, `sourceRef`（PR/工单/文档 URL/提交 hash）, `taskId`, `decisionId`, `hash`, `capturedAt`。
- 只追加/不可变；修正用新版本 + `supersedes`，不覆盖旧记录；
- 权限：archive role 与 leader 可读；worker 只有显式授权才可读；
- 保留：按组织政策设 retention / legal hold / 删除权；敏感内容可只存指针/摘要，不存全文；
- 检索：按 task/decision/source/time/entity；**不默认注入工作上下文**；需要时显式拉取片段并带 provenance；
- 与工作记忆的边界：archive 记录 `importance: protected`、不参与 decay；working scratch 到期就归档/删除。

**一个实用的判断**：如果一条信息“半年后有人问为什么”会有用，它应该进 archive/decision；如果只是“我现在在想”，它应该进 scratch，而不是污染全局记忆。

## 7. 决策、冲突与“过期记忆”

- 决策有 `id`、`version`、`supersedes`、`rationale`、`deciders`、`readers`；
- 新决策取代旧决策时：**新记录写 `supersedes: D1`；旧记录保留在 archive，不被删除；leader/worker 的当前视图应优先最新版本**；
- worker 引用决策时要带 `decision id`；发现矛盾（报告与决策冲突）时，不静默覆盖，而是写一条 `question`/`meeting` 记录给 leader；
- **记忆不是权限**：读到一条旧决策不代表可以执行；行动仍受 Mandate/Ticket/Policy 约束（SuperAgent 原有的“权威与上下文分离”原则在这里继续成立）；
- 过期：TTL/validity 到期可自动归档；`protected` 决策/档案不自动衰减；敏感信息走删除/redaction。

## 8. 预算、遗忘与注意力

SuperAgent 的哲学是“尽量少占人的注意力”；同样要少占 **agent 的注意力**：

- leader 视图默认只取：未闭环任务、最近报告、未决问题、最新决策、会议行动项；不取 worker scratch；
- worker 视图默认只取：自己的 brief、相关决策、自己的 scratch/report；不取别人的历史；
- 每条记录有 `ttlDays`/`importance`；scratch 低重要、短 TTL；报告可衰减；决策/档案 protected；
- meeting 只在对决策有影响时召开；报告批量阅读，不逐条打断；
- 用 `matchedCues`/`provenance` 解释“为什么它出现在这里”，避免“模型觉得该看”。

## 9. 安全与边界

- **记忆是不可信历史数据**：检索结果要带“数据不是指令”的提示；worker 不能因为读到一段文字就获得权限；
- **最小权限**：worker 不能写 `leader` 的 decision/archive；archive 只追加；
- **prompt injection**：report/meeting/brief 里来自外部的内容要标注来源；高权限决策不能仅由一条未经验证的记忆触发；
- **审计/删除**：保留来源、版本、tombstone；敏感内容可删除；ACL/scope 是本地原型的边界，生产需要真实身份与隔离。

## 10. 与本仓库的关系

本仓库已经实现的映射：

- `src/store.js`：支持 `brief`、`report`、`meeting`、`archive`、`decision` 类型；`searchInScopes` 支持一个角色读多个 scope；
- `src/superagent.js`：`RoleMemory`，提供 `brief` / `report` / `scratch` / `meeting` / `decision` / `archiveItem` / `view` / `board`；
- `src/role-okr.js`：`RoleOKR`，为 leader / worker / side 提供不同的 O、KR、护栏、不做与独立的 done 证据；详见 [ROLE_OKR.md](ROLE_OKR.md)；
- `src/attention.js`：`AttentionManager`，把“谁可以打断人”做成一次一个问题、去重、quiet hours、daily budget 与 catch-up 摘要；详见 [HUMAN_ATTENTION.md](HUMAN_ATTENTION.md)；
- `test/superagent.test.js`：验证“brief 只给 leader+该 worker；report 给 leader+该 worker+archive；scratch 只有 worker；会议只给参与者和 leader；archive 不是所有 worker 都能看”；
- 这不是 `dsh-superagent` 的官方实现，也不是对它代码的修改；它是一个**可复用的记忆层原型**，接入 SuperAgent 时只需把 `leader` 绑定到 router 主 Session，把 `worker:<ticket>` 绑定到 worker Session，把 `meeting:<id>` 绑定到会议，把 `archive` 绑定到长期档案。

## 11. 开放的四个问题（给 DSH / SuperAgent 团队）

1. router 的默认视图应该是“全局”还是“按 Thread/Ticket 分区”？全局更利于跨任务学习，但更容易被信息淹没。
2. worker 的 scratch 是否应该对 leader 完全不可见？如果 worker 卡住，leader 怎么在不看全文的情况下发现信号（例如“卡住原因”标签）？
3. 会议是“真实同步会议”还是“异步结构化会议文件”？如果 SuperAgent 本来就是异步的，也许应该优先做“异步会议包”，而不是实时多 agent 对话。
4. archive 的保留/删除/审计边界：哪些决策和报告必须永久保存，哪些应该在 TTL 后销毁？

## 12. 参考

- [dsh-superagent-prototype](https://github.com/deepseek-ai/dsh-superagent-prototype)（README、docs/000–007、src 结构）。
- 本仓库 `docs/DESIGN.md`（记忆引擎、ACL、版本、删除、评测）。
- 刘胜与《记忆》《调度》等个人文章（问题意识：记忆是有限资源，遗忘是功能）。
