// Role-based memory layer for a SuperAgent-style system.
//
// One ledger, different views:
//   leader      -> briefs, decisions, reports, meetings (not worker scratchpads)
//   worker:w1   -> its brief, its own scratch/reports, shared decisions/meetings
//   meeting:m1  -> meeting pack (agenda, briefs, decisions, actions)
//   archive     -> immutable artifacts and decisions (not working memory)
//
// The store's ACL scopes are the mechanism; this module only makes the
// conventions explicit and gives callers a small, readable API.

export class RoleMemory {
  constructor({ store, leader = 'leader', archive = 'archive' } = {}) {
    if (!store) throw new Error('RoleMemory requires a store');
    this.store = store;
    this.leader = leader;
    this.archive = archive;
  }

  worker(workerId) {
    return `worker:${workerId}`;
  }

  meetingScope(meetingId) {
    return `meeting:${meetingId}`;
  }

  _remember({ owner, readers = [], ...input }) {
    const scopes = [...new Set([owner, ...readers].filter(Boolean))];
    return this.store.remember({
      ...input,
      scope: owner,
      acl: { scopes, owners: ['local'], readers: ['local'] },
    });
  }

  /** Leader -> worker task contract. Visible to leader and that worker. */
  brief({ worker, taskId, goal, constraints = [], acceptance = [], budget = null, context = '', ttlDays = null }) {
    const text = [
      `Task ${taskId} -> ${worker}`,
      `Goal: ${goal}`,
      `Constraints: ${constraints.length ? constraints.join('; ') : '(none)'}`,
      `Acceptance: ${acceptance.length ? acceptance.join('; ') : '(not specified)'}`,
      `Budget: ${budget == null ? '(not specified)' : budget}`,
      `Context: ${context || '(none)'}`,
    ].join('\n');
    return this._remember({
      owner: this.leader,
      readers: [this.worker(worker)],
      type: 'brief',
      text,
      summary: `Brief ${taskId} -> ${worker}: ${goal}`,
      entities: [taskId, worker],
      topics: ['superagent', 'task'],
      keywords: [taskId, worker, 'brief'],
      tags: ['superagent', 'brief', `task:${taskId}`],
      importance: 'high',
      ttlDays,
    });
  }

  /** Worker -> leader structured report. Visible to leader, the worker, and archive. */
  report({ worker, taskId, status = 'in_progress', summary, evidence = [], decisions = [], questions = [], parentId = null }) {
    const text = [
      `Report ${taskId} from ${worker} [${status}]`,
      `Summary: ${summary}`,
      `Evidence: ${evidence.length ? evidence.join('; ') : '(none)'}`,
      `Decisions: ${decisions.length ? decisions.join('; ') : '(none)'}`,
      `Questions: ${questions.length ? questions.join('; ') : '(none)'}`,
    ].join('\n');
    return this._remember({
      owner: this.worker(worker),
      readers: [this.leader, this.archive],
      type: 'report',
      text,
      summary: `${worker} ${status} ${taskId}: ${summary}`,
      entities: [taskId, worker],
      topics: ['superagent', 'report'],
      keywords: [taskId, worker, 'report', status],
      tags: ['superagent', 'report', `task:${taskId}`, `status:${status}`],
      importance: status === 'blocked' || status === 'failed' ? 'high' : 'normal',
      parentId,
    });
  }

  /** Worker-private scratchpad; not visible to the leader or other workers. */
  scratch({ worker, taskId, note, parentId = null, ttlDays = 14 }) {
    return this._remember({
      owner: this.worker(worker),
      readers: [],
      type: 'note',
      text: note,
      summary: `scratch ${taskId} (${worker})`,
      entities: [taskId, worker],
      topics: ['superagent', 'scratch'],
      keywords: [taskId, worker, 'scratch'],
      tags: ['superagent', 'scratch', `task:${taskId}`],
      importance: 'low',
      parentId,
      ttlDays,
    });
  }

  /**
   * Meeting record. Participants bring one-page briefs; the output is agenda +
   * decisions + action items + dissent, not a full transcript.
   */
  meeting({ id, agenda, participants = [], briefs = [], decisions = [], actions = [], dissent = [], facilitator = null }) {
    const scope = this.meetingScope(id);
    const roles = [...new Set([this.leader, facilitator, ...participants.map((p) => this.roleOf(p))].filter(Boolean))];
    const text = [
      `Meeting ${id}`,
      `Agenda: ${agenda}`,
      `Participants: ${roles.join(', ')}`,
      'Briefs:',
      ...(briefs.length ? briefs.map((b) => `- ${b.from || '?'}: ${b.text || b}`) : ['- (none)']),
      'Decisions:',
      ...(decisions.length ? decisions.map((d) => `- ${d}`) : ['- (none)']),
      'Actions:',
      ...(actions.length ? actions.map((a) => `- ${a.owner || '?'}: ${a.text || a}${a.due ? ` (due ${a.due})` : ''}`) : ['- (none)']),
      'Dissent / open questions:',
      ...(dissent.length ? dissent.map((d) => `- ${d}`) : ['- (none)']),
    ].join('\n');
    return this._remember({
      owner: scope,
      readers: [...roles, this.archive],
      type: 'meeting',
      text,
      summary: `Meeting ${id}: ${agenda}`,
      entities: [id, ...participants],
      topics: ['superagent', 'meeting'],
      keywords: [id, 'meeting', ...participants],
      tags: ['superagent', 'meeting', `meeting:${id}`],
      importance: 'high',
    });
  }

  /** Decision record with optional supersession. Visible to leader, archive, and readers. */
  decision({ id, title, decision, rationale = '', supersedes = null, readers = [] }) {
    const text = [
      `Decision ${id}: ${title}`,
      `Decision: ${decision}`,
      `Rationale: ${rationale || '(not recorded)'}`,
      `Supersedes: ${supersedes || '(none)'}`,
    ].join('\n');
    return this._remember({
      owner: this.leader,
      readers: [this.archive, ...readers.map((r) => this.roleOf(r))],
      type: 'decision',
      text,
      summary: `Decision ${id}: ${decision}`,
      entities: [id, ...(supersedes ? [supersedes] : [])],
      topics: ['superagent', 'decision'],
      keywords: [id, 'decision', ...(supersedes ? [supersedes] : [])],
      tags: ['superagent', 'decision', `decision:${id}`, ...(supersedes ? [`supersedes:${supersedes}`] : [])],
      importance: 'protected',
    });
  }

  /** Immutable archive entry. Only archive/leader (and explicit readers) can see it. */
  archiveItem({ id, title, artifact, sourceRef, taskId = null, readers = [] }) {
    const text = [
      `Archive: ${title}`,
      `Artifact: ${artifact}`,
      `Source: ${sourceRef}`,
      `Task: ${taskId || '(none)'}`,
    ].join('\n');
    return this._remember({
      owner: this.archive,
      readers: [this.leader, ...readers.map((r) => this.roleOf(r))],
      type: 'archive',
      text,
      summary: `Archive: ${title}`,
      entities: [id, ...(taskId ? [taskId] : [])],
      topics: ['superagent', 'archive'],
      keywords: [id, 'archive', ...(taskId ? [taskId] : [])],
      tags: ['superagent', 'archive', `archive:${id}`, ...(taskId ? [`task:${taskId}`] : [])],
      importance: 'protected',
    });
  }

  roleOf(role) {
    // Accept either a full scope ("worker:w1", "side:s1") or a worker id ("w1").
    if (typeof role !== 'string') return null;
    if (role === this.leader || role === this.archive || role.startsWith('worker:')
      || role.startsWith('meeting:') || role.startsWith('side:')) return role;
    return this.worker(role);
  }

  /** Side-session finding: written to side:<id>, readable by leader, never parent-writable. */
  sideFinding({ side, question, finding, parentId = null, readers = [] }) {
    const target = this.roleOf(side.startsWith('side:') ? side : `side:${side}`);
    return this._remember({
      owner: target,
      readers: [this.leader, ...readers.map((r) => this.roleOf(r))],
      type: 'note',
      text: `Side question: ${question}\nFinding: ${finding}`,
      summary: `side ${target}: ${question}`,
      entities: [target],
      topics: ['superagent', 'side', 'finding'],
      keywords: [target, 'side', 'finding'],
      tags: ['superagent', 'side', 'finding', `role:${target}`],
      importance: 'normal',
      parentId,
    });
  }

  /** A role's view of the ledger, optionally filtered by a query and record types. */
  view(role, query = '', { limit = 10, types = null } = {}) {
    const target = this.roleOf(role);
    return this.store.searchInScopes(query, [target], { limit, types });
  }

  /** Recent active items in a role's view, grouped by type. */
  board(role, { limit = 50 } = {}) {
    const target = this.roleOf(role);
    const result = this.store.searchInScopes('', [target], { limit });
    const byType = {};
    for (const item of result.results) {
      (byType[item.type] ||= []).push(item);
    }
    return { role: target, count: result.results.length, byType };
  }
}

export function createRoleMemory(options) {
  return new RoleMemory(options);
}
