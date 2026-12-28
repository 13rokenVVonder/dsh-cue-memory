import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/store.js';
import { RoleMemory } from '../src/superagent.js';

const NOW = new Date('2026-12-28T10:00:00+08:00');

function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-superagent-'));
  const store = createStore({ dir, now: () => NOW });
  return { dir, store, roles: new RoleMemory({ store }) };
}

test('role views: brief goes to leader+worker, report to leader+worker+archive, scratch only to worker', () => {
  const { dir, store, roles } = fresh();
  try {
    const brief = roles.brief({ worker: 'w1', taskId: 'T1', goal: 'fix memory bug', acceptance: ['tests pass'] });
    assert.equal(roles.view('worker:w1', 'T1').results[0].id, brief.id);
    assert.equal(roles.view('leader', 'T1').results[0].id, brief.id);
    assert.equal(roles.view('worker:w2', 'T1').results.length, 0);
    assert.equal(roles.view('archive', 'T1').results.length, 0);

    const report = roles.report({ worker: 'w1', taskId: 'T1', status: 'done', summary: 'fixed the bug', evidence: ['commit abc'], parentId: brief.id });
    assert.equal(roles.view('leader', 'fixed the bug').results[0].id, report.id);
    assert.equal(roles.view('worker:w1', 'fixed the bug').results[0].id, report.id);
    assert.equal(roles.view('archive', 'fixed the bug').results[0].id, report.id);
    assert.equal(roles.view('worker:w2', 'fixed the bug').results.length, 0);

    const scratch = roles.scratch({ worker: 'w1', taskId: 'T1', note: 'private scratch idea' });
    assert.equal(roles.view('worker:w1', 'private scratch idea').results[0].id, scratch.id);
    assert.equal(roles.view('leader', 'private scratch idea').results.length, 0);
    assert.equal(roles.view('worker:w2', 'private scratch idea').results.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('meeting record: participants and leader see the pack, non-participants do not', () => {
  const { dir, roles } = fresh();
  try {
    const meeting = roles.meeting({
      id: 'M1',
      agenda: 'choose memory architecture',
      participants: ['w1'],
      briefs: [{ from: 'worker:w1', text: 'workers need isolated scratchpads' }],
      decisions: ['use role-scoped memory views'],
      actions: [{ owner: 'worker:w1', text: 'write a test for ACL', due: '2026-12-29' }],
      dissent: ['w2 worries about extra tooling'],
    });
    assert.equal(roles.view('leader', 'memory architecture').results[0].id, meeting.id);
    assert.equal(roles.view('worker:w1', 'memory architecture').results[0].id, meeting.id);
    assert.equal(roles.view('archive', 'memory architecture').results[0].id, meeting.id);
    assert.equal(roles.view('worker:w2', 'memory architecture').results.length, 0);
    const leaderView = roles.view('leader', 'choose memory architecture').results[0];
    assert.match(leaderView.text, /Actions:/);
    assert.match(leaderView.text, /Dissent/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('decisions and archive: readers, supersession, and archive isolation', () => {
  const { dir, roles } = fresh();
  try {
    const d1 = roles.decision({ id: 'D1', title: 'Choose plan', decision: 'Use plan A', rationale: 'faster', readers: ['w1'] });
    assert.equal(roles.view('worker:w1', 'Use plan A').results[0].id, d1.id);
    assert.equal(roles.view('worker:w2', 'Use plan A').results.length, 0);

    const d2 = roles.decision({ id: 'D2', title: 'Choose plan', decision: 'Use plan B', rationale: 'tests show A is unstable', supersedes: 'D1', readers: ['w1'] });
    assert.equal(roles.view('leader', 'tests show A is unstable').results[0].id, d2.id);
    assert.equal(roles.view('archive', 'Use plan A').results[0].id, d1.id);
    assert.match(d2.record.text, /Supersedes: D1/);

    const arc = roles.archiveItem({ id: 'A1', title: 'Final report', artifact: 'PR #42 merged', sourceRef: 'https://example.test/pr/42', taskId: 'T1' });
    assert.equal(roles.view('archive', 'Final report').results[0].id, arc.id);
    assert.equal(roles.view('leader', 'Final report').results[0].id, arc.id);
    assert.equal(roles.view('worker:w1', 'Final report').results.length, 0);

    const board = roles.board('leader');
    assert.ok(board.count >= 1);
    assert.ok(board.byType.decision);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('side finding: side:<id> and leader can read; workers and other sides cannot', () => {
  const { dir, roles } = fresh();
  try {
    const finding = roles.sideFinding({
      side: 's1',
      question: 'KV cache 索引边界是不是根因？',
      finding: '是，先修 index 边界，不需要改 kernel 主体',
    });
    assert.equal(roles.view('side:s1', 'KV cache 索引边界').results[0].id, finding.id);
    assert.equal(roles.view('leader', 'KV cache 索引边界').results[0].id, finding.id);
    assert.equal(roles.view('worker:w1', 'KV cache 索引边界').results.length, 0);
    assert.equal(roles.view('side:s2', 'KV cache 索引边界').results.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
