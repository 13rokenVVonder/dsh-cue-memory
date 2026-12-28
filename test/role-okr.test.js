import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/store.js';
import { RoleOKR, defaultRoleOKR } from '../src/role-okr.js';

const NOW = new Date('2026-12-28T10:00:00+08:00');

function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-role-okr-'));
  const store = createStore({ dir, now: () => NOW });
  return { dir, store, okr: new RoleOKR({ store }) };
}

test('default role OKRs differ: leader, worker, side have different O and KRs', () => {
  const leader = defaultRoleOKR('leader');
  const worker = defaultRoleOKR('worker:w1');
  const side = defaultRoleOKR('side:s1');
  assert.match(leader.objective, /授权、推进、验收/);
  assert.match(worker.objective, /Ticket/);
  assert.match(side.objective, /side/);
  assert.notDeepEqual(leader.keyResults.map((k) => k.id), worker.keyResults.map((k) => k.id));
  assert.ok(leader.notDoing.some((x) => /不替 worker/.test(x)));
  assert.ok(worker.notDoing.some((x) => /不隐藏阻塞/.test(x)));
  assert.ok(side.guardrails.some((x) => /不继承 parent/.test(x)));
});

test('human OKR is about protecting attention, not maximizing output', () => {
  const human = defaultRoleOKR('human');
  assert.match(human.objective, /注意力/);
  assert.ok(human.keyResults.some((k) => /一个待回答/.test(k.text)));
  assert.ok(human.keyResults.some((k) => /catch-up/.test(k.text)));
  assert.ok(human.notDoing.some((x) => /不被通知牵着走/.test(x)));
});

test('role OKR visibility and done evidence are separate per role', () => {
  const { dir, store, okr } = fresh();
  try {
    const leader = okr.define({ role: 'leader' });
    const w1 = okr.define({ role: 'worker:w1' });
    const side = okr.define({ role: 'side:s1' });

    assert.match(okr.view('leader', 'OKR leader').results[0].text, /Guardrails/);
    assert.match(okr.view('worker:w1', 'Role OKR worker:w1').results[0].text, /Ticket/);
    assert.ok(okr.view('worker:w2', 'Role OKR worker:w1').results.every((r) => r.id !== w1.id));
    assert.match(okr.view('side:s1', 'Role OKR side:s1').results[0].text, /side 问题/);
    assert.ok(okr.view('worker:w1', 'Role OKR side:s1').results.every((r) => r.id !== side.id));

    const done = okr.check({ role: 'worker:w1', okrId: w1.id, krId: 'W1', status: 'done', fact: '单测通过，提交 abc123', evidenceIds: ['test/one'] });
    assert.equal(done.record.parentId, w1.id);
    assert.match(done.record.text, /单测通过/);
    assert.equal(okr.done('worker:w1').length, 1);
    assert.equal(okr.done('worker:w2').length, 0);
    assert.equal(okr.done('leader').length, 0);
    assert.equal(okr.done('side:s1').length, 0);

    const sideDone = okr.check({ role: 'side:s1', okrId: side.id, krId: 'S1', status: 'done', fact: '回答：建议先修索引边界' });
    assert.match(sideDone.record.summary, /回答/);
    assert.equal(okr.done('side:s1').length, 1);
    assert.equal(okr.done('worker:w1').length, 1);

    const leaderDone = okr.check({ role: 'leader', okrId: leader.id, krId: 'L2', status: 'done', fact: 'D1 决策已记录，负责人 w1' });
    assert.equal(okr.done('leader').length, 1);
    assert.equal(okr.done('worker:w1').length, 1);
    assert.equal(okr.done('leader')[0].krId, 'L2');
    assert.match(leaderDone.record.text, /D1/);

    const review = okr.review({ role: 'worker:w1', okrId: w1.id, facts: 'W1 已完成', causes: '按验收写测试', next: '补交接报告', lookAtO: '仍在往 O 走' });
    assert.match(review.record.text, /Role OKR review/);
    assert.match(okr.view('worker:w1', 'Role OKR review').results[0].text, /摆事实/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
