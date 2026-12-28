// Human attention queue: one question at a time, dedupe, quiet hours, daily
// interrupt budget, and a catch-up digest. The goal is to take as little human
// attention as possible while still getting the decisions a person must make.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';

const URGENCY = { low: 1, normal: 2, high: 3, critical: 4 };
const KINDS = ['question', 'blocked', 'decision', 'notice', 'report'];
const DAY_MS = 86400000;

function dayKey(value) {
  const d = new Date(value);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function baseState() {
  return {
    version: 1,
    items: [],
    lastDigestAt: null,
    counters: { enqueued: 0, deduped: 0, delivered: 0, answered: 0, dismissed: 0, digests: 0 },
  };
}

export class AttentionManager {
  constructor({ dir, quietHours = null, dailyInterruptBudget = 5, now = () => new Date() } = {}) {
    if (!dir) throw new Error('AttentionManager requires a dir');
    this.dir = path.resolve(dir);
    this.file = path.join(this.dir, 'attention.json');
    this.quietHours = quietHours; // { start: 22, end: 8 } in local time, or null
    this.dailyInterruptBudget = Number(dailyInterruptBudget) || 5;
    this.now = typeof now === 'function' ? now : () => new Date(now);
    fs.mkdirSync(this.dir, { recursive: true });
  }

  _load() {
    if (!fs.existsSync(this.file)) return baseState();
    const raw = fs.readFileSync(this.file, 'utf8');
    if (!raw.trim()) return baseState();
    const db = JSON.parse(raw);
    db.items = Array.isArray(db.items) ? db.items : [];
    db.counters = { ...baseState().counters, ...(db.counters || {}) };
    db.lastDigestAt = db.lastDigestAt || null;
    return db;
  }

  _save(db) {
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  _isQuiet(date) {
    if (!this.quietHours) return false;
    const start = Number(this.quietHours.start);
    const end = Number(this.quietHours.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || start === end) return false;
    const hour = new Date(date).getHours();
    if (start > end) return hour >= start || hour < end;
    return hour >= start && hour < end;
  }

  _deliveredToday(db, date) {
    return db.items.filter((i) => i.deliveredAt && dayKey(i.deliveredAt) === dayKey(date)).length;
  }

  enqueue({ from = 'unknown', kind = 'question', text, urgency = 'normal', taskId = null, dedupeKey = null, requiresHuman = null, notBefore = null } = {}) {
    if (!text) throw new Error('text is required');
    if (!KINDS.includes(kind)) throw new Error(`bad kind: ${kind}`);
    const db = this._load();
    const now = this.now().toISOString();
    if (dedupeKey) {
      const existing = db.items.find((i) => i.status === 'open' && i.dedupeKey === dedupeKey);
      if (existing) {
        existing.seenCount += 1;
        existing.updatedAt = now;
        if ((URGENCY[urgency] || 0) > (URGENCY[existing.urgency] || 0)) existing.urgency = urgency;
        db.counters.deduped += 1;
        this._save(db);
        return { action: 'deduped', item: existing };
      }
    }
    const inferredHuman = requiresHuman == null
      ? ['question', 'blocked', 'decision'].includes(kind)
      : Boolean(requiresHuman);
    const item = {
      id: `att_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`,
      from: String(from),
      kind,
      text: String(text),
      urgency: URGENCY[urgency] ? urgency : 'normal',
      taskId: taskId == null ? null : String(taskId),
      dedupeKey: dedupeKey == null ? null : String(dedupeKey),
      requiresHuman: inferredHuman,
      status: 'open',
      createdAt: now,
      updatedAt: now,
      seenCount: 1,
      notBefore: notBefore ? new Date(notBefore).toISOString() : null,
      deliveredAt: null,
      answeredAt: null,
      answer: null,
      dismissedAt: null,
      dismissReason: null,
    };
    db.items.push(item);
    db.counters.enqueued += 1;
    this._save(db);
    return { action: 'enqueued', item };
  }

  /**
   * One question at a time. Quiet hours and the daily budget can hold back
   * non-critical items. Returns {item, reason}; item is null when nothing can
   * be shown now.
   */
  next({ now = this.now() } = {}) {
    const date = new Date(now);
    const db = this._load();
    const open = db.items
      .filter((i) => i.status === 'open' && i.requiresHuman && (!i.notBefore || new Date(i.notBefore) <= date))
      .sort((a, b) => (URGENCY[b.urgency] || 0) - (URGENCY[a.urgency] || 0)
        || new Date(a.createdAt) - new Date(b.createdAt));
    if (!open.length) return { item: null, reason: 'empty' };
    const top = open[0];
    if (this._isQuiet(date) && top.urgency !== 'critical') {
      return { item: null, reason: 'quiet-hours', pending: open.length };
    }
    const delivered = this._deliveredToday(db, date);
    if (delivered >= this.dailyInterruptBudget && top.urgency !== 'critical') {
      return { item: null, reason: 'daily-budget', pending: open.length };
    }
    if (!top.deliveredAt) {
      top.deliveredAt = date.toISOString();
      top.updatedAt = date.toISOString();
      db.counters.delivered += 1;
      this._save(db);
    }
    return { item: top, reason: 'ready' };
  }

  answer({ id, answer, by = 'human' } = {}) {
    if (!id) throw new Error('id is required');
    const db = this._load();
    const item = db.items.find((i) => i.id === id);
    if (!item) throw new Error(`attention item not found: ${id}`);
    if (item.status !== 'open') throw new Error(`attention item is not open: ${id}`);
    const now = this.now().toISOString();
    item.status = 'answered';
    item.answer = String(answer ?? '');
    item.answeredAt = now;
    item.updatedAt = now;
    item.answeredBy = by;
    db.counters.answered += 1;
    this._save(db);
    return item;
  }

  dismiss({ id, reason = 'not needed' } = {}) {
    const db = this._load();
    const item = db.items.find((i) => i.id === id);
    if (!item) throw new Error(`attention item not found: ${id}`);
    item.status = 'dismissed';
    item.dismissedAt = this.now().toISOString();
    item.dismissReason = String(reason);
    item.updatedAt = item.dismissedAt;
    db.counters.dismissed += 1;
    this._save(db);
    return item;
  }

  defer({ id, until } = {}) {
    if (!id || !until) throw new Error('id and until are required');
    const db = this._load();
    const item = db.items.find((i) => i.id === id);
    if (!item) throw new Error(`attention item not found: ${id}`);
    const d = new Date(until);
    if (!Number.isFinite(d.getTime())) throw new Error('until is not a valid date');
    item.notBefore = d.toISOString();
    item.updatedAt = this.now().toISOString();
    this._save(db);
    return item;
  }

  list({ status = 'open', includeNotices = true } = {}) {
    const db = this._load();
    return db.items.filter((i) => (!status || i.status === status)
      && (includeNotices || i.requiresHuman));
  }

  /**
   * Catch-up digest: what needs the person now, low-priority notices, and what
   * was answered since the last digest. No raw logs.
   */
  digest({ now = this.now(), limit = 5 } = {}) {
    const date = new Date(now);
    const db = this._load();
    const open = db.items.filter((i) => i.status === 'open');
    const needs = open.filter((i) => i.requiresHuman)
      .sort((a, b) => (URGENCY[b.urgency] || 0) - (URGENCY[a.urgency] || 0)
        || new Date(a.createdAt) - new Date(b.createdAt));
    const notices = open.filter((i) => !i.requiresHuman);
    const answeredSince = db.lastDigestAt
      ? db.items.filter((i) => i.status === 'answered' && new Date(i.answeredAt) >= new Date(db.lastDigestAt))
      : [];
    const lines = [];
    lines.push(`# Catch-up · ${date.toLocaleString()}`);
    lines.push('');
    if (needs.length) {
      lines.push(`需要你（${needs.length}，先看前 ${Math.min(limit, needs.length)} 条）：`);
      needs.slice(0, limit).forEach((i, idx) => {
        lines.push(`${idx + 1}. [${i.urgency}] ${i.from} · ${i.kind}: ${i.text}${i.seenCount > 1 ? `（重复 ${i.seenCount} 次）` : ''}`);
      });
    } else {
      lines.push('现在没有需要你回答的问题。');
    }
    if (notices.length) {
      lines.push('');
      lines.push(`知会（${notices.length} 条，不需要行动）：`);
      notices.slice(0, limit).forEach((i) => lines.push(`- ${i.from}: ${i.text}`));
    }
    if (answeredSince.length) {
      lines.push('');
      lines.push(`上次摘要之后已处理（${answeredSince.length} 条）：`);
      answeredSince.forEach((i) => lines.push(`- ${i.from}: ${i.text} → ${i.answer}`));
    }
    const text = lines.join('\n');
    db.lastDigestAt = date.toISOString();
    db.counters.digests += 1;
    this._save(db);
    return {
      text,
      needsHuman: needs.length,
      notices: notices.length,
      answeredSince: answeredSince.length,
      shown: Math.min(limit, needs.length),
    };
  }

  stats({ now = this.now() } = {}) {
    const db = this._load();
    const open = db.items.filter((i) => i.status === 'open');
    const delivered = this._deliveredToday(db, new Date(now));
    return {
      open: open.length,
      needsHuman: open.filter((i) => i.requiresHuman).length,
      notices: open.filter((i) => !i.requiresHuman).length,
      deliveredToday: delivered,
      dailyInterruptBudget: this.dailyInterruptBudget,
      remainingToday: Math.max(0, this.dailyInterruptBudget - delivered),
      quietHours: this.quietHours,
      isQuiet: this._isQuiet(now),
      lastDigestAt: db.lastDigestAt,
      counters: db.counters,
    };
  }
}

export function createAttentionManager(options) {
  return new AttentionManager(options);
}
