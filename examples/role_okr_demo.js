// Demo: human-style role OKR — leader, worker, side have different O, KRs,
// guardrails and different "done" evidence.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/store.js';
import { RoleOKR, defaultRoleOKR } from '../src/role-okr.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-role-okr-demo-'));
const store = createStore({ dir, now: () => new Date('2026-12-28T10:00:00+08:00') });
const okr = new RoleOKR({ store });

console.log('=== default templates ===');
for (const role of ['leader', 'worker:w1', 'side:s1']) {
  const t = defaultRoleOKR(role);
  console.log(`\n[${role}] O: ${t.objective}`);
  console.log('KRs:', t.keyResults.map((k) => `${k.id}: ${k.text}`).join(' | '));
  console.log('Guardrails:', t.guardrails.join(' / '));
  console.log('Not doing:', t.notDoing.join(' / '));
}

const leader = okr.define({ role: 'leader' });
const w1 = okr.define({ role: 'worker:w1' });
const side = okr.define({ role: 'side:s1' });

okr.check({ role: 'leader', okrId: leader.id, krId: 'L2', status: 'done', fact: 'D1 决策已记录，负责人 w1' });
okr.check({ role: 'worker:w1', okrId: w1.id, krId: 'W1', status: 'done', fact: '单测通过，提交 abc123', evidenceIds: ['test/one'] });
okr.check({ role: 'side:s1', okrId: side.id, krId: 'S1', status: 'done', fact: '回答：建议先修索引边界' });
okr.review({ role: 'worker:w1', okrId: w1.id, facts: 'W1 已完成', causes: '按验收写测试', next: '补交接报告', lookAtO: '仍在往 O 走' });

console.log('\n=== done evidence is separate per role ===');
for (const role of ['leader', 'worker:w1', 'worker:w2', 'side:s1']) {
  console.log(role, '->', okr.done(role).map((r) => `${r.krId}: ${r.summary}`));
}

console.log('\n=== worker view ===');
const view = okr.view('worker:w1', 'Role OKR worker:w1', { limit: 10 }).results;
for (const r of view) console.log(`- ${r.type} | ${r.summary}`);
console.log('\nmemory file:', path.join(dir, 'memories.json'));
