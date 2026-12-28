import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AttentionManager } from '../src/attention.js';

function fresh({ now = () => new Date(2026, 11, 28, 10, 0, 0), quietHours = null, dailyInterruptBudget = 5 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-attention-'));
  const attention = new AttentionManager({ dir, quietHours, dailyInterruptBudget, now });
  return { dir, attention };
}

test('one question at a time, dedupe, and answer flow', () => {
  const { dir, attention } = fresh();
  try {
    const q1 = attention.enqueue({ from: 'worker:w1', kind: 'question', text: 'KV cache 索引用左闭右开吗？', urgency: 'high', taskId: 'T1', dedupeKey: 'kv-boundary' });
    const q2 = attention.enqueue({ from: 'worker:w2', kind: 'question', text: '评测集放哪里？', urgency: 'normal', taskId: 'T2' });
    const dup = attention.enqueue({ from: 'worker:w1', kind: 'question', text: 'KV cache 索引边界？', urgency: 'critical', dedupeKey: 'kv-boundary' });
    assert.equal(q1.action, 'enqueued');
    assert.equal(dup.action, 'deduped');
    assert.equal(dup.item.seenCount, 2);
    assert.equal(dup.item.urgency, 'critical');
    assert.equal(attention.list().length, 2);

    const first = attention.next();
    assert.equal(first.item.id, q1.item.id);
    assert.equal(first.reason, 'ready');
    attention.answer({ id: q1.item.id, answer: '左闭右开，索引不越界' });
    const second = attention.next();
    assert.equal(second.item.id, q2.item.id);
    assert.equal(attention.list({ status: 'open' }).length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('quiet hours hold normal items but allow critical ones', () => {
  const { dir, attention } = fresh({ now: () => new Date(2026, 11, 28, 23, 30, 0), quietHours: { start: 22, end: 8 } });
  try {
    const normal = attention.enqueue({ from: 'worker:w1', kind: 'question', text: '这个要不要现在决定？', urgency: 'normal' });
    const held = attention.next();
    assert.equal(held.item, null);
    assert.equal(held.reason, 'quiet-hours');
    const critical = attention.enqueue({ from: 'worker:w1', kind: 'blocked', text: '线上故障，需要立即决定回滚。', urgency: 'critical' });
    const allowed = attention.next();
    assert.equal(allowed.item.id, critical.item.id);
    assert.equal(normal.item.status, 'open');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('daily interrupt budget stops non-critical interruptions; critical bypasses', () => {
  const { dir, attention } = fresh({ dailyInterruptBudget: 2 });
  try {
    const q1 = attention.enqueue({ from: 'a', kind: 'question', text: '问题一' });
    const q2 = attention.enqueue({ from: 'b', kind: 'question', text: '问题二' });
    const q3 = attention.enqueue({ from: 'c', kind: 'question', text: '问题三' });
    assert.equal(attention.next().item.id, q1.item.id);
    attention.answer({ id: q1.item.id, answer: '答一' });
    assert.equal(attention.next().item.id, q2.item.id);
    attention.answer({ id: q2.item.id, answer: '答二' });
    const blocked = attention.next();
    assert.equal(blocked.item, null);
    assert.equal(blocked.reason, 'daily-budget');
    const critical = attention.enqueue({ from: 'oncall', kind: 'blocked', text: '需要立即处理', urgency: 'critical' });
    const allowed = attention.next();
    assert.equal(allowed.item.id, critical.item.id);
    const stats = attention.stats();
    assert.equal(stats.deliveredToday, 3);
    assert.equal(stats.remainingToday, 0);
    assert.equal(stats.open, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('catch-up digest shows needs/notices/answered and avoids raw logs', () => {
  const { dir, attention } = fresh({ now: () => new Date(2026, 11, 28, 10, 0, 0) });
  try {
    const q = attention.enqueue({ from: 'worker:w1', kind: 'question', text: '评测指标用哪套？', urgency: 'high' });
    attention.enqueue({ from: 'worker:w2', kind: 'notice', text: 'T2 已合并，无需行动' });
    const first = attention.digest();
    assert.match(first.text, /需要你/);
    assert.match(first.text, /知会/);
    assert.match(first.text, /评测指标用哪套/);
    attention.answer({ id: q.item.id, answer: '先 recall@k，再看 leakage' });
    const second = attention.digest({ now: new Date(2026, 11, 28, 10, 5, 0) });
    assert.match(second.text, /上次摘要之后已处理/);
    assert.match(second.text, /先 recall@k/);
    const stats = attention.stats();
    assert.equal(stats.counters.digests, 2);
    assert.equal(stats.counters.enqueued, 2);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
