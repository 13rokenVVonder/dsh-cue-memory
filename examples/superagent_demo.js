// Demo: one ledger, four role views.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/store.js';
import { RoleMemory } from '../src/superagent.js';

const now = new Date('2026-12-28T10:00:00+08:00');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-superagent-demo-'));
const store = createStore({ dir, now: () => now });
const roles = new RoleMemory({ store });

const brief = roles.brief({
  worker: 'w1', taskId: 'T1', goal: '修复 KV cache 索引越界',
  constraints: ['不要改公开 API'], acceptance: ['单测通过', '附复现步骤'],
  budget: '2 小时', context: 'bug 在 attention 算子的边界条件',
});
roles.brief({ worker: 'w2', taskId: 'T2', goal: '整理评测集', acceptance: ['覆盖 20 条线索查询'] });

const report = roles.report({
  worker: 'w1', taskId: 'T1', status: 'done', summary: '定位并修复了越界',
  evidence: ['commit abc123', 'test cache_index_test'], parentId: brief.id,
});
roles.scratch({ worker: 'w1', taskId: 'T1', note: '怀疑是 GQA 的 index 边界，不是 kernel 本身' });

const meeting = roles.meeting({
  id: 'M1', agenda: '统一记忆指标', participants: ['w1', 'w2'],
  briefs: [
    { from: 'worker:w1', text: '现场 bug 需要快速定位，不能只看全局指标' },
    { from: 'worker:w2', text: '评测集需要可复现，不能只靠人工感觉' },
  ],
  decisions: ['先定 recall@k，再补 leakage 与 retrieval accuracy'],
  actions: [{ owner: 'worker:w2', text: '补 20 条线索评测', due: '2026-12-30' }],
  dissent: ['w1 担心 recall 高但误召回也高，需要看 leakage'],
});
const decision = roles.decision({
  id: 'D1', title: '记忆评测指标', decision: '同时报告 recall@k、MRR、leakage',
  rationale: '避免只看召回而忽略错误记忆', readers: ['w1', 'w2'],
});
const archive = roles.archiveItem({ id: 'A1', title: 'T1 修复报告', artifact: 'PR #1 merged', sourceRef: 'local-demo://PR/1', taskId: 'T1' });

function show(role, query = '') {
  const { results } = roles.view(role, query, { limit: 20 });
  console.log(`\n=== ${role}${query ? ` | query="${query}"` : ''} ===`);
  for (const r of results) console.log(`- ${r.type} | ${r.id} | ${r.summary}`);
}

console.log('Ledger records:', store.list({ includeArchived: true }).length);
show('leader');
show('worker:w1');
show('worker:w2');
show('archive');
show('worker:w2', 'T1 修复报告');

console.log('\n=== visibility checks ===');
const checks = {
  'leader sees report': roles.view('leader', '定位并修复了越界').results.length > 0,
  'leader does not see w1 scratch': roles.view('leader', '怀疑是 GQA').results.every((r) => r.type !== 'note'),
  'w2 does not see w1 report': roles.view('worker:w2', '定位并修复了越界').results.every((r) => r.id !== report.id),
  'w1 sees meeting': roles.view('worker:w1', '统一记忆指标').results.length > 0,
  'w2 does not see archive artifact': roles.view('worker:w2', 'T1 修复报告').results.every((r) => r.type !== 'archive'),
  'archive sees artifact': roles.view('archive', 'T1 修复报告').results.some((r) => r.id === archive.id),
  'leader sees decision': roles.view('leader', '记忆评测指标').results.some((r) => r.id === decision.id),
};
console.log(JSON.stringify(checks, null, 2));
console.log('\nrecord ids:', { brief: brief.id, report: report.id, meeting: meeting.id, decision: decision.id });
console.log('memory file:', path.join(dir, 'memories.json'));
