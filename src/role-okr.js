// Role-specific OKR: leader/router, worker:<id>, side:<id>.
//
// Human OKR lesson: O is a direction, a KR is "what fact changed + evidence",
// guardrails are bottom lines (not KRs), and "not doing" is explicit. We do not
// turn this into a weekly score. Each role has a different O, different KRs and
// different "done" evidence.
import { uniqueStrings } from './cues.js';

export function defaultRoleOKR(role) {
  if (role === 'human') {
    return {
      objective: '把注意力留给只有人能做的判断、创造和关系；其余交给系统。',
      keyResults: [
        { id: 'H1', text: '每次打断都有明确的问题/决定理由；没有“只是同步”的打断。' },
        { id: 'H2', text: '同一时间最多一个待回答的问题；低优先级进摘要。' },
        { id: 'H3', text: '一份 catch-up 摘要能回答：什么变了、什么卡住、需要我决定什么；不读原始日志。' },
        { id: 'H4', text: '已经回答/决定的事不再问第二遍；在记忆中可查。' },
      ],
      guardrails: [
        '不牺牲睡眠、健康、关系',
        'quiet hours 不打断（critical 除外）',
        '不把响应速度当 KPI',
        '可以拒绝、延后、要求摘要',
      ],
      notDoing: [
        '不把“忙”当价值',
        '不做 worker 的活',
        '不追日消息数',
        '不被通知牵着走',
      ],
    };
  }
  if (role === 'leader') {
    return {
      objective: '用最少的人类注意力，让正确的工作被授权、推进、验收。',
      keyResults: [
        { id: 'L1', text: '每个开放 Ticket 都有明确的 Mandate、验收标准和负责人。' },
        { id: 'L2', text: '每个影响多个 worker 的决定都有 decision 记录、影响范围和下一步。' },
        { id: 'L3', text: '每个 worker 报告都有结论、证据和下一步；阻塞项都有 owner。' },
        { id: 'L4', text: '没有把 worker 私有 scratch 拉进 leader 的默认视图。' },
      ],
      guardrails: [
        '不在没有 Mandate 的情况下开工',
        '不默认阅读 worker scratch',
        '尊重人和 agent 的注意力预算',
        '不把记忆当权限',
      ],
      notDoing: [
        '不替 worker 做具体实现',
        '不把 OKR 变成周度 KPI',
        '不用开会广播进度',
        '不越过 Policy/Mandate 扩大范围',
      ],
    };
  }
  if (role.startsWith('worker:')) {
    return {
      objective: '把领到的 Ticket 做到验收标准，并留下可复用证据。',
      keyResults: [
        { id: 'W1', text: 'brief 的每条验收标准都有对应证据（测试/提交/文档）。' },
        { id: 'W2', text: '报告包含 summary/evidence/next；阻塞时有一个具体问题。' },
        { id: 'W3', text: '没有写 leader 的 decision/archive，没有越过 Mandate。' },
        { id: 'W4', text: '完成物能被另一个 worker 接手，不需要重新踩坑。' },
      ],
      guardrails: [
        '在预算/时间盒内工作',
        '不把密钥/隐私写入记忆',
        '不写 decision/archive',
        '遇到设计决策停下反馈',
      ],
      notDoing: [
        '不追全局指标',
        '不隐藏阻塞',
        '不扩大 Ticket 范围',
        '不替别的 worker 做',
      ],
    };
  }
  if (role.startsWith('side:')) {
    return {
      objective: '只回答这个 side 问题，不改变 parent 的工作。',
      keyResults: [
        { id: 'S1', text: '给出一个明确答案，或明确说明无法回答。' },
        { id: 'S2', text: '只写 side scope；没有改 parent 的 goal/todo/plan/decision/archive。' },
        { id: 'S3', text: '若发现需要 parent 改变，产出 escalation/question，不直接动手。' },
      ],
      guardrails: [
        '默认只读',
        'side 不能作为另一个 side 的来源',
        '不继承 parent 的 goal 作为自己的 goal',
        '不写 parent',
      ],
      notDoing: [
        '不假装自己是 worker',
        '不把 side 变成长期项目',
        '不静默扩大 scope',
      ],
    };
  }
  throw new Error(`unknown role: ${role} (expected leader, worker:<id>, side:<id>)`);
}

function normalizeKRs(list) {
  return (list || []).map((kr, index) => {
    if (typeof kr === 'string') return { id: `KR${index + 1}`, text: kr };
    return { id: String(kr.id || `KR${index + 1}`), text: String(kr.text || kr) };
  });
}

export class RoleOKR {
  constructor({ store, leader = 'leader', human = 'human' } = {}) {
    if (!store) throw new Error('RoleOKR requires a store');
    this.store = store;
    this.leader = leader;
    this.human = human;
  }

  roleOf(role) {
    if (typeof role !== 'string') throw new Error('role must be a string');
    if (role === this.leader || role === this.human || role.startsWith('worker:') || role.startsWith('side:')) return role;
    throw new Error(`unknown role: ${role} (expected leader, worker:<id>, side:<id>)`);
  }

  template(role) {
    return defaultRoleOKR(this.roleOf(role));
  }

  /** Create a role OKR record (O + KRs + guardrails + not doing). */
  define({ role, cycle = 'current', objective = null, keyResults = null, guardrails = null, notDoing = null, readers = [] }) {
    const target = this.roleOf(role);
    const defaults = defaultRoleOKR(target);
    const o = objective || defaults.objective;
    const krs = normalizeKRs(keyResults || defaults.keyResults);
    const guards = guardrails || defaults.guardrails;
    const dont = notDoing || defaults.notDoing;
    const text = [
      `Role OKR ${target} (cycle: ${cycle})`,
      `O: ${o}`,
      'KRs (fact changed -> evidence):',
      ...krs.map((kr) => `- ${kr.id}: ${kr.text}`),
      'Guardrails (not KRs):',
      ...guards.map((g) => `- ${g}`),
      'Not doing:',
      ...dont.map((d) => `- ${d}`),
    ].join('\n');
    return this.store.remember({
      type: 'okr',
      text,
      summary: `OKR ${target}: ${o}`,
      entities: [target, cycle],
      topics: ['superagent', 'okr'],
      keywords: [target, 'okr', cycle, ...krs.map((kr) => kr.id)],
      tags: ['superagent', 'okr', `role:${target}`, `cycle:${cycle}`],
      acl: { scopes: uniqueStrings([target, this.leader, ...readers]) },
      importance: 'protected',
    });
  }

  /**
   * Record one fact/evidence for a KR. This is the "what fact changed" side of
   * the OKR; it is deliberately an evidence record, not a weekly score.
   */
  check({ role, okrId = null, krId, status = 'in_progress', fact, evidenceIds = [], readers = [] }) {
    const target = this.roleOf(role);
    if (!krId) throw new Error('krId is required');
    if (!fact) throw new Error('fact is required');
    const allowed = ['in_progress', 'done', 'blocked', 'dropped'];
    if (!allowed.includes(status)) throw new Error(`bad status: ${status}`);
    const text = [
      `KR ${krId} [${status}] — ${fact}`,
      evidenceIds.length ? `Evidence: ${evidenceIds.join(', ')}` : 'Evidence: (none yet)',
    ].join('\n');
    return this.store.remember({
      type: 'evidence',
      text,
      summary: `${krId} ${status}: ${fact}`,
      parentId: okrId,
      entities: [target, krId],
      topics: ['superagent', 'okr', 'evidence'],
      keywords: [target, krId, status, 'okr'],
      tags: ['superagent', 'okr', 'evidence', `role:${target}`, `kr:${krId}`, `status:${status}`],
      acl: { scopes: uniqueStrings([target, this.leader, ...readers]) },
      importance: status === 'done' ? 'high' : 'normal',
    });
  }

  /** Five-step human-style review, recorded as a note for provenance. */
  review({ role, okrId = null, facts, causes, next, lookAtO, readers = [] }) {
    const target = this.roleOf(role);
    const text = [
      `Role OKR review — ${target}`,
      `1. 摆事实: ${facts || '(not recorded)'}`,
      `2. 找原因: ${causes || '(not recorded)'}`,
      `3. 定下一步: ${next || '(not recorded)'}`,
      `4. 看 O: ${lookAtO || '(not recorded)'}`,
    ].join('\n');
    return this.store.remember({
      type: 'note',
      text,
      summary: `OKR review ${target}`,
      parentId: okrId,
      entities: [target],
      topics: ['superagent', 'okr', 'review'],
      keywords: [target, 'okr', 'review'],
      tags: ['superagent', 'okr', 'okr-review', `role:${target}`],
      acl: { scopes: uniqueStrings([target, this.leader, ...readers]) },
      importance: 'normal',
    });
  }

  /** Role's own view (its OKR + evidence + reviews). */
  view(role, query = '', { limit = 20, types = null } = {}) {
    return this.store.searchInScopes(query, [this.roleOf(role)], { limit, types });
  }

  /** Completed evidence for a role; separate from other roles' done lists. */
  done(role, { limit = 100 } = {}) {
    const target = this.roleOf(role);
    const db = this.store.raw();
    return db.records
      .filter((r) => r.status === 'active' && r.type === 'evidence'
        && (r.tags || []).includes('status:done')
        && (r.tags || []).includes(`role:${target}`))
      .slice(-limit)
      .map((r) => ({
        id: r.id,
        role: target,
        krId: (r.tags || []).find((t) => t.startsWith('kr:'))?.slice(3) || null,
        summary: r.summary,
        text: r.text,
        parentId: r.parentId,
        eventTime: r.eventTime,
      }));
  }
}

export function createRoleOKR(options) {
  return new RoleOKR(options);
}
