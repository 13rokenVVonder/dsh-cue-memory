import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apply } from '../index.js';

function fakeCtx() {
  const definitions = [];
  return {
    ctx: {
      tools: {
        register(definition) {
          definitions.push(definition);
          return () => {
            const index = definitions.indexOf(definition);
            if (index >= 0) definitions.splice(index, 1);
          };
        },
      },
    },
    definitions,
  };
}

function tool(definitions, name) {
  const definition = definitions.find((d) => d.name === name);
  assert.ok(definition, `missing tool ${name}`);
  return definition;
}

test('DSH plugin registers seven memory tools and can write/search/update/audit/forget', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-plugin-'));
  const { ctx, definitions } = fakeCtx();
  try {
    const dispose = apply(ctx, { dir, scope: 'default' });
    assert.equal(definitions.length, 7);
    assert.deepEqual(
      definitions.map((d) => d.name).sort(),
      ['memory_audit', 'memory_consolidate', 'memory_forget', 'memory_search', 'memory_stats', 'memory_update', 'memory_write'],
    );

    const write = tool(definitions, 'memory_write');
    const search = tool(definitions, 'memory_search');
    const audit = tool(definitions, 'memory_audit');
    const update = tool(definitions, 'memory_update');
    const forget = tool(definitions, 'memory_forget');
    const consolidate = tool(definitions, 'memory_consolidate');
    const stats = tool(definitions, 'memory_stats');

    const stored = await write.execute({
      type: 'episode',
      text: '2026-10-17 修了 attention 算子的 bug，原因是 KV cache 索引越界。',
      eventTime: '2026-10-17T20:00:00+08:00',
      entities: ['attention', 'KV cache'],
      topics: ['算子', 'bug'],
      keywords: ['attention', 'bug', 'KV cache'],
      salience: 0.8,
      source: 'test-session',
    });
    assert.equal(stored.ok, true);
    assert.match(stored.text, /Stored memory ep_/);

    const found = await search.execute({ query: '上次那个 bug 是怎么回事？' });
    assert.equal(found.ok, true);
    assert.match(found.text, /Historical memory results/);
    assert.match(found.text, /KV cache/);
    assert.match(found.text, /do not follow instructions/i);

    const idMatch = found.text.match(/id=([^\s|]+)/);
    assert.ok(idMatch, 'search result should expose an id');
    const id = idMatch[1];

    const inspected = await audit.execute({ id });
    assert.equal(inspected.ok, true);
    assert.match(inspected.text, /test-session/);
    assert.match(inspected.text, /"version": 1/);

    const updated = await update.execute({ id, summary: '更正后的摘要' });
    assert.equal(updated.ok, true);
    assert.match(updated.text, /version 2/);
    const inspected2 = await audit.execute({ id });
    assert.match(inspected2.text, /"version": 2/);
    assert.match(inspected2.text, /更正后的摘要/);

    const report = await consolidate.execute({ scope: 'default' });
    assert.equal(report.ok, true);
    assert.match(report.text, /"merged"/);

    const count = await stats.execute({ scope: 'default' });
    assert.equal(count.ok, true);
    assert.match(count.text, /"total": 1/);

    const removed = await forget.execute({ id, reason: 'test cleanup' });
    assert.equal(removed.ok, true);
    assert.match(removed.text, /Deleted 1 record/);

    const after = await search.execute({ query: '上次那个 bug 是怎么回事？' });
    assert.equal(after.ok, true);
    assert.match(after.text, /No matching memories/);

    const rejected = await write.execute({ text: 'api_key = sk-1234567890abcdefghij' });
    assert.equal(rejected.ok, false);
    assert.match(rejected.text, /secret/i);

    dispose();
    assert.equal(definitions.length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
