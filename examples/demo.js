// Demo: seed a tiny memory store, run cue queries and the cue-retrieval eval,
// then run consolidation (dedupe + TTL/decay/archive + promotion).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from '../src/store.js';
import { createController } from '../src/controller.js';
import { evaluate } from '../src/eval.js';
import { formatSearch } from '../src/tools.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const fixedNow = new Date('2026-12-28T10:00:00+08:00');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cue-memory-demo-'));
const store = createStore({ dir, now: () => fixedNow });
const controller = createController({ store, now: () => fixedNow });

const seeds = JSON.parse(fs.readFileSync(path.join(here, 'seed.json'), 'utf8'));
for (const seed of seeds) store.remember(seed);
console.log(`Seeded ${seeds.length} records in ${dir}`);

const queries = [
  '上次那个 bug 是怎么回事？',
  '我导师之前怎么说论文的？',
  '我面试那件事准备得怎么样？',
  '我平时喜欢怎么安排复杂任务？',
];
for (const query of queries) {
  const result = controller.search(query, { scope: 'default' });
  console.log('\n=== query:', query);
  console.log(formatSearch(result.results, result.decision));
}

const cases = JSON.parse(fs.readFileSync(path.join(here, 'eval_cases.json'), 'utf8'));
const evalResult = evaluate({ store, controller, cases, k: 5 });
console.log('\n=== cue-retrieval eval (before consolidation)');
console.log(JSON.stringify({
  total: evalResult.total,
  passed: evalResult.passed,
  recallAtK: Number(evalResult.recallAtK.toFixed(3)),
  mrr: Number(evalResult.mrr.toFixed(3)),
  leakageCases: evalResult.leakageCases,
  retrievalAccuracy: evalResult.retrievalAccuracy,
  byCategory: evalResult.byCategory,
}, null, 2));

const report = store.consolidate({ scope: 'default' });
console.log('\n=== consolidation report');
console.log(JSON.stringify(report, null, 2));

const after = controller.search('我上次在楼下吃了什么？', { scope: 'default' });
console.log('\n=== old low-salience memory after consolidation');
console.log(formatSearch(after.results, after.decision));

console.log('\nMemory file:', path.join(dir, 'memories.json'));
