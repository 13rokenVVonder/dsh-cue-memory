import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../src/store.js';
import { createController } from '../src/controller.js';
import { evaluate } from '../src/eval.js';

const NOW = new Date('2026-12-28T10:00:00+08:00');

function fresh() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-test-'));
  const store = createStore({ dir, now: () => NOW });
  const controller = createController({ store, now: () => NOW });
  return { dir, store, controller };
}

function seedThree(store) {
  store.remember({
    id: 'ep_bug', type: 'episode',
    text: '2026-10-17 修了 attention 算子的一个 bug，原因是 KV cache 的索引越界。',
    eventTime: '2026-10-17T20:00:00+08:00',
    entities: ['attention', 'KV cache'], topics: ['算子', 'bug'],
    keywords: ['attention', 'bug', 'KV cache'], salience: 0.75,
    source: { kind: 'conversation', ref: 's1' },
  });
  store.remember({
    id: 'ep_advisor', type: 'episode',
    text: '2026-11-05 和导师讨论论文，导师建议先补一组消融实验。',
    eventTime: '2026-11-05T15:00:00+08:00',
    entities: ['导师', '论文'], topics: ['科研'],
    keywords: ['导师', '论文', '消融实验'], salience: 0.7,
    source: { kind: 'conversation', ref: 's2' },
  });
  store.remember({
    id: 'ep_interview', type: 'episode',
    text: '2026-12-24 说好下周三（2026-12-30）有面试，我怕自己会紧张。',
    eventTime: '2026-12-24T09:00:00+08:00',
    entities: ['面试'], topics: ['求职'],
    keywords: ['面试', '紧张', '下周三'], salience: 0.8,
    source: { kind: 'conversation', ref: 's3' },
  });
}

test('multi-cue search: fuzzy time cue + keyword, person cue, event cue', () => {
  const { dir, store } = fresh();
  try {
    seedThree(store);
    assert.equal(store.search('上次那个 bug 是怎么回事？').results[0].id, 'ep_bug');
    assert.equal(store.search('我导师之前怎么说论文的？').results[0].id, 'ep_advisor');
    assert.equal(store.search('我面试那件事准备得怎么样？').results[0].id, 'ep_interview');
    const none = store.search('今天天气怎么样？');
    assert.equal(none.results.length, 0);
    const bug = store.search('上次那个 bug 是怎么回事？').results[0];
    assert.ok(bug.matchedCues.some((c) => c.startsWith('entity:') || c.startsWith('token:') || c.startsWith('keyword:')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('controller: retrieve only with a cue, and decide when to write', () => {
  const { dir, store, controller } = fresh();
  try {
    seedThree(store);
    assert.equal(controller.decide('今天天气怎么样？').needsRetrieve, false);
    assert.equal(controller.decide('上次那个 bug 是怎么回事？').needsRetrieve, true);
    assert.equal(controller.decide('我导师之前怎么说论文的？').needsRetrieve, true);
    assert.equal(controller.shouldWrite('记住，我以后用中文回答。'), true);
    assert.equal(controller.shouldWrite('今天天气怎么样？'), false);
    const auto = controller.search('今天天气怎么样？');
    assert.equal(auto.results.length, 0);
    const forced = controller.search('今天天气怎么样？', { force: true });
    assert.equal(forced.decision.needsRetrieve, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('scope ACL: a memory in scope A is invisible in scope B', () => {
  const { dir, store } = fresh();
  try {
    store.remember({ id: 'm_default', text: '默认范围：课程项目 A 的进度。', scope: 'default', entities: ['项目A'] });
    store.remember({ id: 'm_secret', text: '私有范围：项目 X 的内部决定。', scope: 'project-x', entities: ['项目X'] });
    assert.equal(store.search('X 的内部决定', { scope: 'default' }).results.length, 0);
    assert.equal(store.search('X 的内部决定', { scope: 'project-x' }).results[0].id, 'm_secret');
    assert.equal(store.list({ scope: 'default' }).length, 1);
    assert.equal(store.list({ scope: 'project-x' }).length, 1);
    assert.equal(store.stats('default').total, 1);
    assert.equal(store.stats('project-x').total, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('forget removes the record, cascades to children, and keeps a content-free tombstone', () => {
  const { dir, store } = fresh();
  try {
    store.remember({ id: 'ep_parent', text: '父记录：项目 A 的原始决定。', entities: ['项目A'] });
    store.remember({ id: 'fact_child', text: '子记录：从父记录提炼的偏好。', parentId: 'ep_parent', type: 'fact' });
    assert.equal(store.search('项目 A 的原始决定').results[0].id, 'ep_parent');
    const result = store.forget('ep_parent', { hard: true, reason: '用户要求删除' });
    assert.ok(result.deleted.includes('ep_parent'));
    assert.ok(result.deleted.includes('fact_child'));
    assert.equal(store.search('项目 A 的原始决定').results.length, 0);
    const audit = store.audit('ep_parent');
    assert.equal(audit.record, null);
    assert.equal(audit.tombstone.reason, '用户要求删除');
    assert.equal(audit.tombstone.hard, true);
    assert.equal(audit.tombstone.contentHash, null);
    const child = store.audit('fact_child');
    assert.match(child.tombstone.reason, /derived from deleted ep_parent/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('version and provenance: update appends history, source is preserved', () => {
  const { dir, store } = fresh();
  try {
    store.remember({ id: 'ep_v', text: '项目 A 最初计划周三上线。', source: { kind: 'conversation', ref: 'session-42' }, entities: ['项目A'] });
    store.update('ep_v', { summary: '项目 A 改为周五上线' }, { by: 'test' });
    const audit = store.audit('ep_v');
    assert.equal(audit.record.version, 2);
    assert.equal(audit.history.length, 2);
    assert.equal(audit.history[1].before.summary, '项目 A 最初计划周三上线。');
    assert.equal(audit.record.source.ref, 'session-42');
    assert.equal(audit.provenance.length, 1);
    assert.equal(audit.provenance[0].source.ref, 'session-42');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('consolidation: dedupe, TTL/decay archive, protect, promote', () => {
  const { dir, store } = fresh();
  try {
    const dupText = '2026-12-10 决定每周日晚上做一次复盘。';
    store.remember({ id: 'ep_dup_a', text: dupText, eventTime: '2026-12-10T21:00:00+08:00', salience: 0.6, entities: ['复盘'], allowDuplicate: true });
    store.remember({ id: 'ep_dup_b', text: dupText, eventTime: '2026-12-11T21:00:00+08:00', salience: 0.7, entities: ['复盘'], allowDuplicate: true });
    store.remember({ id: 'ep_old', text: '2026-06-01 中午吃了楼下的牛肉面。', eventTime: '2026-06-01T12:00:00+08:00', salience: 0.1, entities: ['楼下'] });
    store.remember({ id: 'fact_protected', text: '我习惯把复杂任务拆成 25 分钟的小块。', eventTime: '2026-06-01T12:00:00+08:00', salience: 0.05, importance: 'protected', entities: ['复杂任务'] });
    store.remember({ id: 'ep_pop', text: '2026-12-01 pop 项目复盘计划，每周固定一次。', eventTime: '2026-12-01T12:00:00+08:00', salience: 0.9, entities: ['pop'] });
    for (let i = 0; i < 3; i++) store.search('pop 项目复盘');
    const report = store.consolidate({ scope: 'default' });
    assert.equal(report.merged, 1);
    assert.ok(report.archived >= 1);
    const rows = store.list({ includeArchived: true, scope: 'default' });
    const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
    assert.equal(byId.ep_dup_b, undefined);
    assert.equal(byId.ep_dup_a.status, 'active');
    assert.equal(byId.ep_old.status, 'archived');
    assert.equal(byId.ep_old.importance, 'normal');
    assert.equal(byId.fact_protected.status, 'active');
    assert.equal(byId.fact_protected.importance, 'protected');
    assert.ok(report.promotedIds.includes('ep_pop'));
    const tomb = store.audit('ep_dup_b').tombstone;
    assert.equal(tomb.mergedInto, 'ep_dup_a');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('secrets are rejected before they reach storage', () => {
  const { dir, store } = fresh();
  try {
    assert.throws(() => store.remember({ text: 'api_key = sk-1234567890abcdefghij' }), /secret/i);
    assert.throws(() => store.remember({ text: 'github token ghp_123456789012345678901234567890' }), /secret/i);
    assert.equal(store.list({ scope: 'default' }).length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('cue-retrieval eval reports recall, MRR, leakage and no-retrieval cases', () => {
  const { dir, store, controller } = fresh();
  try {
    seedThree(store);
    store.remember({ id: 'fact_pref', type: 'preference', text: '我习惯把复杂任务拆成 25 分钟的小块。', keywords: ['复杂任务', '25分钟'], salience: 0.9, importance: 'protected' });
    const cases = [
      { id: 'bug', category: 'fuzzy', query: '上次那个 bug 是怎么回事？', expectedIds: ['ep_bug'], forbiddenIds: ['ep_interview'], shouldRetrieve: true },
      { id: 'advisor', category: 'person', query: '我导师之前怎么说论文的？', expectedIds: ['ep_advisor'], shouldRetrieve: true },
      { id: 'none', category: 'none', query: '今天天气怎么样？', expectedIds: [], forbiddenIds: ['ep_bug'], shouldRetrieve: false },
      { id: 'pref', category: 'preference', query: '我平时喜欢怎么安排复杂任务？', expectedIds: ['fact_pref'], shouldRetrieve: true },
    ];
    const result = evaluate({ store, controller, cases, k: 5 });
    assert.equal(result.total, 4);
    assert.equal(result.passed, 4);
    assert.equal(result.leakageCases, 0);
    assert.equal(result.retrievalAccuracy, 1);
    assert.ok(result.recallAtK > 0.9);
    assert.ok(result.mrr > 0.9);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
