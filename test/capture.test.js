import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { apply } from '../index.js';

function fakeCtx() {
  const tools = [];
  const listeners = {};
  return {
    tools,
    listeners,
    ctx: {
      tools: {
        register(definition) {
          tools.push(definition);
          return () => {
            const i = tools.indexOf(definition);
            if (i >= 0) tools.splice(i, 1);
          };
        },
      },
      on(event, handler) {
        listeners[event] = handler;
        return () => { delete listeners[event]; };
      },
    },
  };
}

function tool(tools, name) {
  const d = tools.find((x) => x.name === name);
  assert.ok(d, `missing tool ${name}`);
  return d;
}

test('autoCapture: a completed turn becomes an episode and is found by a cue', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-capture-'));
  const { ctx, tools, listeners } = fakeCtx();
  try {
    const dispose = apply(ctx, { dir, scope: 'default', autoCapture: true });
    assert.equal(typeof listeners['session/event'], 'function');
    const onEvent = listeners['session/event'];
    const session = { id: 's1', header: { origin: 'main', cwd: '/tmp/demo' } };
    onEvent(session, { type: 'turn/start', data: { turn: 1 } });
    onEvent(session, {
      type: 'user/message',
      data: { source: { kind: 'user' }, content: [{ type: 'text', text: '我下周三有面试，怕自己会紧张。' }] },
    });
    onEvent(session, {
      type: 'assistant/message',
      data: { message: { content: [{ type: 'text', text: '先别担心，我们列个准备清单。' }] } },
    });
    onEvent(session, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });

    const search = tool(tools, 'memory_search');
    const found = await search.execute({ query: '我面试那件事', auto: false });
    assert.equal(found.ok, true);
    assert.match(found.text, /面试/);
    assert.match(found.text, /s1:1/);
    assert.match(found.text, /Assistant:/);

    // A subagent transcript must not create a duplicate memory.
    const sub = { id: 's2', header: { origin: 'subagent', cwd: '/tmp/demo' } };
    onEvent(sub, { type: 'turn/start', data: { turn: 1 } });
    onEvent(sub, {
      type: 'user/message',
      data: { source: { kind: 'user' }, content: [{ type: 'text', text: '子会话里的用户消息，不应该进入记忆。' }] },
    });
    onEvent(sub, {
      type: 'assistant/message',
      data: { message: { content: [{ type: 'text', text: '子会话回复。' }] } },
    });
    onEvent(sub, { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } });

    const stats = tool(tools, 'memory_stats');
    const count = await stats.execute({ scope: 'default' });
    assert.match(count.text, /"total": 1/);
    dispose();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('autoCapture is off by default (no session listener)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-capture-off-'));
  const { ctx, listeners } = fakeCtx();
  try {
    const dispose = apply(ctx, { dir, scope: 'default' });
    assert.equal(listeners['session/event'], undefined);
    dispose();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
