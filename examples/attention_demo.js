// Demo: human attention queue — one question at a time, dedupe, quiet hours,
// daily interrupt budget, and a catch-up digest.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { AttentionManager } from '../src/attention.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-attention-demo-'));
let current = new Date(2026, 11, 28, 10, 0, 0);
const attention = new AttentionManager({ dir, quietHours: { start: 22, end: 8 }, dailyInterruptBudget: 3, now: () => current });

const q1 = attention.enqueue({ from: 'worker:w1', kind: 'question', text: 'KV cache 索引用左闭右开吗？', urgency: 'high', taskId: 'T1', dedupeKey: 'kv-boundary' });
const q2 = attention.enqueue({ from: 'worker:w2', kind: 'question', text: '评测集放哪里？', urgency: 'normal', taskId: 'T2' });
const dup = attention.enqueue({ from: 'worker:w1', kind: 'question', text: '索引边界再确认一下？', urgency: 'critical', dedupeKey: 'kv-boundary' });
const notice = attention.enqueue({ from: 'worker:w3', kind: 'notice', text: 'T3 已合并，无需行动', urgency: 'low' });

console.log('enqueue:', { q1: q1.action, q2: q2.action, dup: dup.action, notice: notice.action, dupSeen: dup.item.seenCount });
const first = attention.next();
console.log('\nnext (one question):', first.item?.text, '|', first.reason);
attention.answer({ id: first.item.id, answer: '左闭右开，索引不越界' });
const second = attention.next();
console.log('next after answer:', second.item?.text, '|', second.reason);

console.log('\n=== catch-up digest ===');
console.log(attention.digest({ now: current }).text);

current = new Date(2026, 11, 28, 23, 30, 0);
const night = attention.enqueue({ from: 'worker:w1', kind: 'question', text: '明早再看这个设计问题？', urgency: 'normal' });
const quiet = attention.next();
console.log('\nquiet hours:', { item: quiet.item, reason: quiet.reason, pending: quiet.pending });
const critical = attention.enqueue({ from: 'oncall', kind: 'blocked', text: '线上故障，需要立即决定是否回滚', urgency: 'critical' });
console.log('critical in quiet hours:', attention.next().item?.text);

console.log('\n=== stats ===');
console.log(JSON.stringify(attention.stats({ now: current }), null, 2));
console.log('\nqueue file:', path.join(dir, 'attention.json'));
