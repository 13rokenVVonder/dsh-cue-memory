#!/usr/bin/env node
// Tiny local CLI for trying the memory engine without DSH.
import { parseArgs } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore } from './store.js';
import { createController } from './controller.js';
import { evaluate } from './eval.js';
import { formatSearch } from './tools.js';

const { values, positionals } = parseArgs({
  args: process.argv.slice(2),
  allowPositionals: true,
  options: {
    dir: { type: 'string' },
    type: { type: 'string' },
    text: { type: 'string' },
    summary: { type: 'string' },
    'event-time': { type: 'string' },
    entities: { type: 'string' },
    topics: { type: 'string' },
    keywords: { type: 'string' },
    tags: { type: 'string' },
    salience: { type: 'string' },
    importance: { type: 'string' },
    'ttl-days': { type: 'string' },
    scope: { type: 'string' },
    source: { type: 'string' },
    limit: { type: 'string' },
    force: { type: 'boolean', default: false },
    hard: { type: 'boolean', default: false },
    reason: { type: 'string' },
    'dry-run': { type: 'boolean', default: false },
    all: { type: 'boolean', default: false },
    k: { type: 'string' },
  },
});

const cmd = positionals[0];
const dir = values.dir || path.join(os.homedir(), '.dsh', 'dsh-cue-memory');
const store = createStore({ dir });
const controller = createController({ store });
const split = (s) => (s ? String(s).split(',').map((x) => x.trim()).filter(Boolean) : undefined);

function out(value) {
  console.log(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
}

try {
  if (!cmd || cmd === 'help' || cmd === '--help') {
    out(`Usage:
  node src/cli.js --dir <dir> write --text "..." [--type episode|fact|preference|skill|note] [--summary "..."]
  node src/cli.js --dir <dir> search "query" [--scope default] [--limit 5] [--force]
  node src/cli.js --dir <dir> list [--scope default] [--all]
  node src/cli.js --dir <dir> audit <id>
  node src/cli.js --dir <dir> forget <id> [--hard] [--reason "user request"]
  node src/cli.js --dir <dir> consolidate [--scope default] [--dry-run]
  node src/cli.js --dir <dir> stats [--scope default]
  node src/cli.js --dir <dir> eval <cases.json> [--k 5]`);
  } else if (cmd === 'write') {
    const result = store.remember({
      type: values.type || 'episode',
      text: values.text,
      summary: values.summary,
      eventTime: values['event-time'],
      entities: split(values.entities),
      topics: split(values.topics),
      keywords: split(values.keywords),
      tags: split(values.tags),
      salience: values.salience == null ? undefined : Number(values.salience),
      importance: values.importance,
      ttlDays: values['ttl-days'] == null ? undefined : Number(values['ttl-days']),
      scope: values.scope || 'default',
      source: values.source ? { kind: 'cli', ref: values.source } : { kind: 'cli', ref: 'write' },
    });
    out(result);
  } else if (cmd === 'search') {
    const query = positionals.slice(1).join(' ');
    const result = controller.search(query, {
      scope: values.scope || 'default',
      limit: values.limit == null ? null : Number(values.limit),
      force: Boolean(values.force),
    });
    out(formatSearch(result.results, result.decision));
  } else if (cmd === 'list') {
    out(store.list({ scope: values.scope || null, includeArchived: Boolean(values.all) }));
  } else if (cmd === 'audit') {
    out(store.audit(positionals[1]));
  } else if (cmd === 'forget') {
    out(store.forget(positionals[1], { hard: Boolean(values.hard), reason: values.reason || 'user request', by: 'cli' }));
  } else if (cmd === 'consolidate') {
    out(store.consolidate({ scope: values.scope || null, dryRun: Boolean(values['dry-run']) }));
  } else if (cmd === 'stats') {
    out(store.stats(values.scope || 'default'));
  } else if (cmd === 'eval') {
    const file = positionals[1];
    if (!file) throw new Error('eval needs a cases.json path');
    const cases = JSON.parse(fs.readFileSync(file, 'utf8'));
    out(evaluate({ store, controller, cases, k: values.k == null ? 5 : Number(values.k) }));
  } else {
    throw new Error(`unknown command: ${cmd}`);
  }
} catch (error) {
  console.error(`Error: ${error?.message || error}`);
  process.exitCode = 1;
}
