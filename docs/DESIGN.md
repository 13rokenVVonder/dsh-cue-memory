# 设计说明：从“长上下文”到“记忆系统”

> 社区原型，非 DeepSeek 官方项目。本文说明 `dsh-cue-memory` 做了什么、没做什么、以及为什么这样做。

## 1. 问题：长上下文 ≠ 记忆

DeepSeek 的 MLA、DSA、CED、CSA2、FP4 KV 缓存和 Engram 都在解决“单次推理里，怎样用更少的资源装下更多信息”。它们非常强，但仍然是：

- **单次请求内**的上下文 / 缓存 / 条件记忆；
- 不负责“跨会话还记得什么”；
- 不负责“这条记忆从哪来、谁改过、谁能看、怎么删”；
- 不负责“该忘的时候忘掉”。

`dsh-cue-memory` 把问题往模型外挪一步：**做一个跨会话的、可检索/可压缩/可遗忘/可巩固/可审计的外部记忆系统**，通过 DSH 工具让模型按需存取。

## 2. 人脑给的三条启发（以及两条不要照搬）

启发：

1. **线索提取**：人回忆不是线性扫一遍全部历史，而是由人物、地点、时间、情绪、任务等线索触发。
2. **遗忘是功能**：忘记琐事、保留重要的事，是一种选择性压缩；什么都记得反而检索被噪声淹没。
3. **记忆是重构的**：每次回忆都会改写；记不起来不等于记忆消失，可能只是缺线索。

不要照搬：

- 人脑会**虚构**和**被误导**；AI 记忆应该尽量**可溯源、可审计、可编辑**，而不是追求“像人一样会记错”。
- 人脑没有“权限/删除/版本”的显式机制；AI 记忆从一开始就要有。

## 3. 数据模型

一条记忆（`src/store.js`）包含：

- 内容：`text`, `summary`, `type`（episode/fact/preference/skill/note）
- 时间：`eventTime`, `createdAt`, `updatedAt`, `expiresAt`
- 线索：`entities`, `topics`, `keywords`, `tags`
- 重要性：`salience`（0–1）, `importance`（low/normal/high/protected）, `ttlDays`
- 关系：`parentId`（派生自哪条记忆）
- 审计：`source`, `provenance[]`（来源 + 内容 hash）, `history[]`（版本历史）
- 权限：`acl.scopes`, `acl.owners`, `acl.readers`
- 生命周期：`status`（active/archived）, `accessCount`, `lastAccessedAt`, `promotedAt`, `archivedAt`

存储：`<dir>/memories.json`，结构为 `{version, records, tombstones, audit}`；每次写用临时文件 + rename 原子替换。

## 4. 三条路径

### 写入（write）

`memory_write` / `store.remember()`：

1. 校验 `text`，拒绝明显密钥/口令字符串；
2. 自动补 summary、关键词、实体；
3. 同一 `type + scope + normalized text` 已存在时合并（保留来源、合并 tags），不重复占位；
4. 生成 id、版本 1、provenance、history；
5. 写审计日志并落盘。

v0.2 默认仍是**显式写入**：由模型在用户说“记住”、给出长期偏好、做决定/承诺时调用。另提供**实验性** `autoCapture`（默认 `false`）：开启后监听 `session/event`，在 `turn/end` 把完整的一轮对话写成 episode；事件形状参考现有社区插件，已在 fake event 测试中验证，**仍需在运行中的 DSH profile 上 live 验证**。

### 读取（read）

`memory_search` / `controller.search()`：

1. **控制器**先判断：有没有检索触发词（“上次/之前/记得/历史/…”，或已知 entity/topic/keyword）；是否要限定类型；取几条；
2. `store.search()` 先按 `scope` 过滤 active 记忆；
3. `rank.js` 打分：
   - 45% BM25 文本（记录文本 + summary + 元数据）
   - 20% entity 命中
   - 10% topic/tag 命中
   - 10% keyword 命中
   - 10% recency（时间提示“上次/最近”会加权；显式年月会软过滤）
   - 3% salience
   - 2% accessCount
4. 返回结果带 `matchedCues`、来源、版本；
5. 更新 `accessCount` 与 `lastAccessedAt`（用于后续巩固/晋升）。

中文分词是**零依赖的 bigram + 英文词**；没有向量/语义模型。这是有意的最小实现：先把线索/索引/控制器的骨架跑通，嵌入与 rerank 是下一步。

### 维护（maintain）

`memory_consolidate` / `store.consolidate()`：

- **合并**：同 type 的精确重复（写入时已合并；consolidate 再兜底）与 near-duplicate（token Jaccard ≥ 0.9，且 token 数 ≥ 6）；合并时保留来源、合并 tags、累加 access、追加历史；
- **TTL**：`expiresAt` 到期 → archived（`archiveReason: ttl`）；
- **衰减**：`effective = salience × exp(-lastUsedDays / 45)`；若 `effective < 0.12` 且 `lastUsedDays > 30` → archived（`archiveReason: decay`）；`protected` 跳过；
- **晋升**：episode 且事件已过 ≥ 7 天，且 `accessCount ≥ 3` 或 `salience ≥ 0.9` → 打 `promotedAt` 标记（v0.2 **不生成新的语义事实**；接 LLM 摘要器是下一步）；
- 报告：merged / archived / expired / promoted / kept。

`memory_forget` / `store.forget()`：

- 删除原始记录；
- 沿 `parentId` 级联删除派生记录；
- 保留无内容 tombstone（id、type、删除时间、原因、可选 contentHash；`hard:true` 时连 hash 也不留）；
- 审计日志保留。

## 5. 控制器

`src/controller.js` 是**确定性的启发式**，不是学习型策略：

- `decide(query)` → `{needsRetrieve, types, limit, shouldWrite, reason}`
  - 触发词：上次/之前/以前/曾经/记得/回忆/历史/刚才/昨天/前天/上周/上个月/去年/那次/当时/说过/提过/… 或英文 remember/previously/last time/earlier/history/what did I say/remind me；
  - 或 query 包含 store 里已知的 entity/topic/keyword/tag；
  - 偏好/习惯 → 只搜 preference/fact；上次/那次 → episode；技能 → skill/fact；
  - “所有/全部” → limit 10；否则 5（“上次/那个/那次” → 3）；
  - `shouldWrite`：记住/以后/我喜欢/我习惯/我决定/偏好/remember/from now on/…。
- `shouldConsolidate({count, lastConsolidatedAt})`：count ≥ 50 或距离上次 ≥ 7 天。

**为什么是启发式？** 这是一份可运行、可测试的 baseline；把控制器换成一个小的学习型 router（带检索收益/成本反馈）是自然的下一步，但必须先有评测集。

## 6. 来源、版本、权限、删除

- **来源**：`source {kind, ref, excerpt}` + `provenance[]`（capturedAt + contentHash）；
- **版本**：`version` + `history[]`；`update()` 会记录 before 快照（文本/摘要/salience/importance）；
- **权限**：`acl.scopes`（默认 `[scope]`）；`store.search` 先按 scope 过滤；`owners/readers` 预留给多主体；
- **删除**：见上；tombstone 让“删过”可验证；
- **注意**：这是单用户本地原型的 ACL，不是多租户安全边界；生产使用需要真实身份/隔离/加密。

## 7. 面向“线索提取”的评测

`src/eval.js` 接受：

```json
{
  "id": "eval_bug",
  "category": "模糊线索",
  "query": "上次那个 bug 是怎么回事？",
  "expectedIds": ["ep_bug"],
  "forbiddenIds": ["ep_interview"],
  "shouldRetrieve": true
}
```

输出：`hit`, `recall`, `mrr`, `leakage`, `retrievalOk`, `pass`；聚合：`passed`, `recallAtK`, `mrr`, `leakageCases`, `retrievalAccuracy`, `byCategory`。

- expectedIds 为空且 shouldRetrieve=false 的用例，用来测“**不该检索时不要乱检索**”；
- forbiddenIds 用例测“**不要捞出不相关的记忆**”；
- 当前 `examples/eval_cases.json` 只有 7 条手工用例，结果全过；这只是 smoke test，**不是 benchmark**。
- 下一步：加入真实长会话、时间顺序、来源归属、矛盾更新、该忘、权限隔离、成本/延迟等更难的用例。

## 8. 和 DeepSeek 已有工作的关系

| 组件 | 所在层次 | 和本插件的关系 |
|---|---|---|
| DSA indexer | 单次前向 token 选择 | 可看作“线索选择器”的雏形；不是跨会话检索 |
| MLA / CED / CSA2 / FP4 | 单次推理缓存压缩/复用/精度 | 本插件把它类比为“记忆压缩”；不替代模型内机制 |
| Engram | 参数化条件记忆 | “权重里的记忆”；本插件是“模型外的记忆” |
| DeepSeek Harness | Agent 框架/插件 | 本插件通过 `ctx.tools` 提供 7 个记忆工具（含 `memory_update`）；可选 `session/event` 自动捕获；工具结果标注“历史数据不可信” |

**不是替代关系**：模型内记忆负责能力与效率；外部记忆负责跨会话、来源、权限、删除与可控遗忘。两者可以叠加。

## 9. 局限与下一步

- 自动 session 捕获是实验性、默认关闭；无向量嵌入；无 LLM 摘要/重写；无多进程写锁；无加密；JSON 全量读写，数据大时需换 SQLite/向量库。
- 控制器是启发式；near-dup 阈值/衰减参数未在真实数据上调过。
- 尚未在运行中的 DSH profile 上做 live load；17 条单元测试用 fake `ctx.tools` / fake `session/event` 验证了 7 个工具注册、调用、捕获、角色视图与角色 OKR。
- 下一步优先级：① 在真实 DSH profile 上 live 验证 `autoCapture` 的事件形状；② 用 embedding/rerank 提升模糊线索；③ 接入 LLM 做 episode→fact 的摘要/晋升；④ 建更真实的评测集；⑤ DSH 设置面板。

## 10. 引用与致谢

- [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（插件机制、`ctx.tools.register` 的 raw ToolDefinition 形状）
- 社区插件 `zhangbowen028943/obsidian-memory-dsh-plugin`、`bonyz/dsh-shiyi-memory`（参考了 bundle manifest 与工具注册方式）
- 记忆/遗忘的人类视角来自刘胜与的《记忆》《调度》等个人文章；本文仅借用其问题意识，不声称任何技术等价。

## 11. SuperAgent 角色记忆（v0.3）

`src/superagent.js` 在同一 store 上提供 `RoleMemory`：`leader`、`worker:<id>`、`meeting:<id>`、`archive` 四张视图；记录类型扩展为 `brief` / `report` / `meeting` / `archive` / `decision`；`searchInScopes` 允许一个角色读多个 scope。

设计动机、四种视图的权限矩阵、会议协议、档案馆规则、决策 supersedes、注意力预算与安全边界见 [SUPERAGENT_MEMORY.md](SUPERAGENT_MEMORY.md)。`test/superagent.test.js` 验证了“brief 只给 leader+该 worker；report 给 leader+该 worker+archive；scratch 只有 worker；会议只给参与者；archive 不是所有 worker 都能看”。

v0.4 的 `src/role-okr.js` 把人类 OKR 的“O 是方向，KR 是事实变了 + 证据，护栏不是 KR，不把 OKR 变周 KPI”迁移到 leader / worker / side 三种角色：每类有自己的 O、KR、护栏、不做与独立的 done 证据；side 对齐 DSH sidechat 的只读/fork 语义。详见 [ROLE_OKR.md](ROLE_OKR.md)。

v0.5 的 `src/attention.js` 把“谁可以打断人”做成队列：一次只问一个问题、去重、quiet hours、daily interrupt budget、catch-up digest；`human` OKR 把注意力当预算而不是 KPI。详见 [HUMAN_ATTENTION.md](HUMAN_ATTENTION.md)。
