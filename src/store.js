// Local-first JSON memory store. Single file, atomic writes, no external deps.
import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  normalizeText, normalizeForDedupe, tokenize, uniqueStrings, topKeywords,
  extractEntities, extractTopics, extractTags, hashText, looksLikeSecret,
  jaccard, DAY_MS,
} from './cues.js';
import { searchRecords, recordTokens } from './rank.js';

const TYPES = ['episode', 'fact', 'preference', 'skill', 'note', 'brief', 'report', 'meeting', 'archive', 'decision', 'okr', 'evidence'];
const IMPORTANCE = ['low', 'normal', 'high', 'protected'];

function clamp(value, lo, hi) {
  const n = Number(value);
  if (!Number.isFinite(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

function asArray(value) {
  if (!value) return [];
  return Array.isArray(value) ? value : [value];
}

function shortSummary(text) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim();
  return s.length > 180 ? `${s.slice(0, 180)}…` : s;
}

export class MemoryStore {
  constructor({ dir, now = () => new Date(), halfLifeDays = 45 } = {}) {
    if (!dir) throw new Error('MemoryStore requires a dir');
    this.dir = path.resolve(dir);
    this.file = path.join(this.dir, 'memories.json');
    this.now = typeof now === 'function' ? now : () => new Date(now);
    this.halfLifeDays = halfLifeDays;
    fs.mkdirSync(this.dir, { recursive: true });
  }

  _empty() {
    return { version: 1, records: [], tombstones: [], audit: [] };
  }

  _load() {
    if (!fs.existsSync(this.file)) return this._empty();
    const raw = fs.readFileSync(this.file, 'utf8');
    if (!raw.trim()) return this._empty();
    const db = JSON.parse(raw);
    db.records = Array.isArray(db.records) ? db.records : [];
    db.tombstones = Array.isArray(db.tombstones) ? db.tombstones : [];
    db.audit = Array.isArray(db.audit) ? db.audit : [];
    db.version = db.version || 1;
    return db;
  }

  _save(db) {
    const tmp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  _nowIso() {
    return this.now().toISOString();
  }

  _audit(db, action, id, detail = null) {
    db.audit.push({ at: this._nowIso(), action, id, detail });
    if (db.audit.length > 5000) db.audit = db.audit.slice(-5000);
  }

  _canRead(record, scope, principal = 'local') {
    const acl = record.acl || {};
    const scopes = acl.scopes || ['default'];
    if (!scopes.includes('*') && !scopes.includes(scope)) return false;
    const owners = acl.owners || ['local'];
    const readers = acl.readers || ['local'];
    return owners.includes(principal) || readers.includes(principal);
  }

  _canReadAny(record, scopes, principal = 'local') {
    const acl = record.acl || {};
    const recordScopes = acl.scopes || ['default'];
    if (!recordScopes.includes('*') && !recordScopes.some((s) => scopes.includes(s))) return false;
    const owners = acl.owners || ['local'];
    const readers = acl.readers || ['local'];
    return owners.includes(principal) || readers.includes(principal);
  }

  _makeAcl(input, scope) {
    const acl = input.acl && typeof input.acl === 'object' ? input.acl : {};
    return {
      scopes: uniqueStrings(asArray(acl.scopes).length ? acl.scopes : [scope]),
      owners: uniqueStrings(asArray(acl.owners).length ? acl.owners : ['local']),
      readers: uniqueStrings(asArray(acl.readers).length ? acl.readers : ['local']),
    };
  }

  _makeSource(input) {
    if (typeof input === 'string') return { kind: 'manual', ref: input, excerpt: null };
    const s = input && typeof input === 'object' ? input : {};
    return {
      kind: String(s.kind || 'manual'),
      ref: s.ref == null ? null : String(s.ref),
      excerpt: s.excerpt == null ? null : String(s.excerpt),
    };
  }

  _id(type) {
    const prefix = {
      episode: 'ep', fact: 'fact', preference: 'pref', skill: 'skill', note: 'note',
      brief: 'brief', report: 'rep', meeting: 'mtg', archive: 'arc', decision: 'dec',
      okr: 'okr', evidence: 'ev',
    }[type] || 'mem';
    return `${prefix}_${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
  }

  remember(input = {}) {
    const text = String(input.text ?? '').trim();
    if (!text) throw new Error('text is required');
    if (looksLikeSecret(text) || looksLikeSecret(input.summary || '')) {
      throw new Error('Refusing to store a secret-looking string (API key, password, token)');
    }
    const type = TYPES.includes(input.type) ? input.type : 'episode';
    const scope = String(input.scope || 'default');
    const db = this._load();
    const duplicate = input.allowDuplicate === true ? null : db.records.find((r) => r.status === 'active'
      && r.type === type
      && normalizeForDedupe(r.text) === normalizeForDedupe(text)
      && (r.acl?.scopes || []).includes(scope));
    if (duplicate) {
      const now = this._nowIso();
      duplicate.salience = Math.max(duplicate.salience, clamp(input.salience ?? 0.5, 0, 1));
      duplicate.entities = uniqueStrings([...(duplicate.entities || []), ...(input.entities || [])]);
      duplicate.topics = uniqueStrings([...(duplicate.topics || []), ...(input.topics || [])]);
      duplicate.keywords = uniqueStrings([...(duplicate.keywords || []), ...(input.keywords || [])]);
      duplicate.tags = uniqueStrings([...(duplicate.tags || []), ...(input.tags || [])]);
      duplicate.provenance.push({
        source: this._makeSource(input.source || duplicate.source),
        capturedAt: now,
        contentHash: hashText(text),
      });
      duplicate.version += 1;
      duplicate.updatedAt = now;
      duplicate.history.push({ version: duplicate.version, at: now, action: 'merge-duplicate', by: 'local' });
      this._audit(db, 'remember-duplicate', duplicate.id, { type });
      this._save(db);
      return { id: duplicate.id, action: 'merged', record: duplicate };
    }

    const nowDate = this.now();
    const now = nowDate.toISOString();
    const eventDate = input.eventTime ? new Date(input.eventTime) : nowDate;
    if (!Number.isFinite(eventDate.getTime())) throw new Error('eventTime is not a valid date');
    const summary = String(input.summary ?? '').trim() || shortSummary(text);
    const keywords = uniqueStrings(input.keywords?.length ? input.keywords
      : topKeywords(tokenize(`${text} ${summary}`), 8));
    const entities = uniqueStrings(input.entities?.length ? input.entities : extractEntities(text));
    const topics = uniqueStrings(input.topics?.length ? input.topics : extractTopics(text));
    const tags = uniqueStrings(input.tags?.length ? input.tags : extractTags(text));
    const importance = IMPORTANCE.includes(input.importance) ? input.importance : 'normal';
    const ttlDays = input.ttlDays == null ? null : Number(input.ttlDays);
    const expiresAt = input.expiresAt
      ? new Date(input.expiresAt).toISOString()
      : (ttlDays && ttlDays > 0 ? new Date(nowDate.getTime() + ttlDays * DAY_MS).toISOString() : null);
    if (ttlDays != null && (!Number.isFinite(ttlDays) || ttlDays <= 0)) throw new Error('ttlDays must be a positive number');
    if (input.expiresAt && !Number.isFinite(new Date(input.expiresAt).getTime())) throw new Error('expiresAt is not a valid date');

    const record = {
      id: input.id ? String(input.id) : this._id(type),
      type,
      text,
      summary,
      createdAt: now,
      updatedAt: now,
      eventTime: eventDate.toISOString(),
      source: this._makeSource(input.source),
      entities,
      topics,
      keywords,
      tags,
      salience: clamp(input.salience ?? 0.5, 0, 1),
      importance,
      ttlDays,
      expiresAt,
      status: 'active',
      version: 1,
      parentId: input.parentId == null ? null : String(input.parentId),
      acl: this._makeAcl(input, scope),
      provenance: [{
        source: this._makeSource(input.source),
        capturedAt: now,
        contentHash: hashText(text),
      }],
      history: [{ version: 1, at: now, action: 'create', by: 'local' }],
      accessCount: 0,
      lastAccessedAt: null,
      promotedAt: null,
      archivedAt: null,
      archiveReason: null,
      consolidatedAt: null,
    };
    if (db.records.some((r) => r.id === record.id) || db.tombstones.some((t) => t.id === record.id)) {
      throw new Error(`id already exists: ${record.id}`);
    }
    db.records.push(record);
    this._audit(db, 'remember', record.id, { type, scope });
    this._save(db);
    return { id: record.id, action: 'created', record };
  }

  update(id, patch = {}, { by = 'local' } = {}) {
    const db = this._load();
    const record = db.records.find((r) => r.id === id);
    if (!record) throw new Error(`memory not found: ${id}`);
    const allowed = ['text', 'summary', 'type', 'eventTime', 'entities', 'topics', 'keywords', 'tags', 'salience', 'importance', 'ttlDays', 'expiresAt'];
    const before = {};
    for (const key of allowed) {
      if (Object.prototype.hasOwnProperty.call(patch, key)) before[key] = record[key];
    }
    if (before.text != null && looksLikeSecret(patch.text)) throw new Error('Refusing to store a secret-looking string');
    if (patch.type != null && !TYPES.includes(patch.type)) throw new Error(`bad type: ${patch.type}`);
    if (patch.importance != null && !IMPORTANCE.includes(patch.importance)) throw new Error(`bad importance: ${patch.importance}`);
    if (patch.text != null) record.text = String(patch.text).trim();
    if (patch.summary != null) record.summary = String(patch.summary).trim() || shortSummary(record.text);
    if (patch.type != null) record.type = patch.type;
    if (patch.eventTime != null) {
      const d = new Date(patch.eventTime);
      if (!Number.isFinite(d.getTime())) throw new Error('eventTime is not a valid date');
      record.eventTime = d.toISOString();
    }
    if (patch.entities != null) record.entities = uniqueStrings(asArray(patch.entities));
    if (patch.topics != null) record.topics = uniqueStrings(asArray(patch.topics));
    if (patch.keywords != null) record.keywords = uniqueStrings(asArray(patch.keywords));
    if (patch.tags != null) record.tags = uniqueStrings(asArray(patch.tags));
    if (patch.salience != null) record.salience = clamp(patch.salience, 0, 1);
    if (patch.importance != null) record.importance = patch.importance;
    if (patch.ttlDays != null) record.ttlDays = Number(patch.ttlDays);
    if (patch.expiresAt != null) record.expiresAt = new Date(patch.expiresAt).toISOString();
    const now = this._nowIso();
    record.version += 1;
    record.updatedAt = now;
    record.history.push({ version: record.version, at: now, action: 'update', by, before });
    this._audit(db, 'update', id, { by, changed: Object.keys(before) });
    this._save(db);
    return { id, action: 'updated', record };
  }

  searchInScopes(query, scopes = ['default'], { limit = 5, types = null, principal = 'local' } = {}) {
    const targets = uniqueStrings(asArray(scopes));
    if (!targets.length) return { query, scopes: targets, results: [], considered: 0 };
    const db = this._load();
    const reader = (r) => r.status === 'active' && this._canReadAny(r, targets, principal);
    const readable = db.records.filter(reader);
    const results = searchRecords(readable, query, { limit, now: this.now(), types });
    const now = this._nowIso();
    for (const result of results) {
      const record = db.records.find((r) => r.id === result.id);
      if (record) {
        record.accessCount = (record.accessCount || 0) + 1;
        record.lastAccessedAt = now;
      }
    }
    if (results.length) this._save(db);
    return { query, scopes: targets, results, considered: readable.length };
  }

  search(query, { scope = 'default', limit = 5, types = null, principal = 'local' } = {}) {
    const result = this.searchInScopes(query, [scope], { limit, types, principal });
    return { query, scope, results: result.results, considered: result.considered };
  }

  forget(id, { hard = false, reason = 'user request', by = 'local' } = {}) {
    const db = this._load();
    const existing = db.records.find((r) => r.id === id);
    if (!existing) {
      const tomb = db.tombstones.find((t) => t.id === id);
      if (tomb) return { ok: true, alreadyDeleted: true, deleted: [], tombstone: tomb };
      throw new Error(`memory not found: ${id}`);
    }
    const toDelete = new Set([id]);
    let changed = true;
    while (changed) {
      changed = false;
      for (const r of db.records) {
        if (r.parentId && toDelete.has(r.parentId) && !toDelete.has(r.id)) {
          toDelete.add(r.id);
          changed = true;
        }
      }
    }
    const now = this._nowIso();
    const tombstones = [];
    for (const rid of toDelete) {
      const record = db.records.find((r) => r.id === rid);
      if (!record) continue;
      db.records = db.records.filter((r) => r.id !== rid);
      const tomb = {
        id: rid,
        type: record.type,
        deletedAt: now,
        deletedBy: by,
        reason: rid === id ? reason : `derived from deleted ${id}`,
        mergedInto: null,
        contentHash: hard ? null : hashText(record.text),
        hard: Boolean(hard),
      };
      db.tombstones.push(tomb);
      tombstones.push(tomb);
      this._audit(db, 'forget', rid, { reason: tomb.reason, hard: Boolean(hard) });
    }
    this._save(db);
    return { ok: true, deleted: [...toDelete], tombstones };
  }

  _mergeInto(db, keeper, other, now, report) {
    keeper.salience = Math.max(keeper.salience, other.salience);
    keeper.accessCount += other.accessCount || 0;
    keeper.entities = uniqueStrings([...(keeper.entities || []), ...(other.entities || [])]);
    keeper.topics = uniqueStrings([...(keeper.topics || []), ...(other.topics || [])]);
    keeper.keywords = uniqueStrings([...(keeper.keywords || []), ...(other.keywords || [])]);
    keeper.tags = uniqueStrings([...(keeper.tags || []), ...(other.tags || [])]);
    keeper.provenance.push(...(other.provenance || []));
    keeper.version += 1;
    keeper.updatedAt = now;
    keeper.history.push({ version: keeper.version, at: now, action: 'merge', by: 'consolidate', mergedId: other.id });
    db.records = db.records.filter((r) => r.id !== other.id);
    db.tombstones.push({
      id: other.id,
      type: other.type,
      deletedAt: now,
      deletedBy: 'consolidate',
      reason: 'merged-duplicate',
      mergedInto: keeper.id,
      contentHash: hashText(other.text),
      hard: false,
    });
    this._audit(db, 'consolidate-merge', other.id, { mergedInto: keeper.id });
    report.merged += 1;
    report.mergedIds.push(other.id);
  }

  consolidate({ scope = null, dryRun = false } = {}) {
    const db = this._load();
    const nowDate = this.now();
    const now = nowDate.toISOString();
    const report = {
      merged: 0, archived: 0, expired: 0, promoted: 0, kept: 0,
      mergedIds: [], archivedIds: [], expiredIds: [], promotedIds: [],
    };
    const inScope = (r) => !scope || this._canRead(r, scope, 'local');
    let candidates = db.records.filter((r) => r.status === 'active' && inScope(r));

    // 1) exact duplicates (same type + normalized text)
    const seen = new Map();
    for (const r of [...candidates]) {
      const key = `${r.type}|${normalizeForDedupe(r.text)}`;
      if (seen.has(key)) {
        const keeper = seen.get(key);
        if (keeper && db.records.includes(keeper) && db.records.includes(r)) {
          this._mergeInto(db, keeper, r, now, report);
        }
      } else {
        seen.set(key, r);
      }
    }

    // 2) near duplicates (same type, Jaccard >= 0.9, non-trivial text)
    candidates = db.records.filter((r) => r.status === 'active' && inScope(r));
    for (let i = 0; i < candidates.length; i++) {
      const a = candidates[i];
      if (!db.records.includes(a)) continue;
      const aTokens = new Set(recordTokens(a));
      if (aTokens.size < 6) continue;
      for (let j = i + 1; j < candidates.length; j++) {
        const b = candidates[j];
        if (!db.records.includes(b) || a.type !== b.type) continue;
        const bTokens = new Set(recordTokens(b));
        if (bTokens.size < 6) continue;
        if (jaccard([...aTokens], [...bTokens]) >= 0.9) {
          this._mergeInto(db, a, b, now, report);
        }
      }
    }

    // 3) TTL, decay, promotion
    const active = db.records.filter((r) => r.status === 'active' && inScope(r));
    for (const r of active) {
      const protectedItem = r.importance === 'protected';
      if (r.expiresAt && new Date(r.expiresAt).getTime() <= nowDate.getTime()) {
        r.status = 'archived';
        r.archivedAt = now;
        r.archiveReason = 'ttl';
        report.archived += 1;
        report.expired += 1;
        report.archivedIds.push(r.id);
        report.expiredIds.push(r.id);
        this._audit(db, 'consolidate-ttl', r.id, { expiresAt: r.expiresAt });
        continue;
      }
      if (protectedItem) {
        report.kept += 1;
        continue;
      }
      const eventDate = r.eventTime || r.createdAt;
      const ageDays = Math.max(0, (nowDate.getTime() - new Date(eventDate).getTime()) / DAY_MS);
      const lastUsed = r.lastAccessedAt || eventDate;
      const decayAgeDays = Math.max(0, (nowDate.getTime() - new Date(lastUsed).getTime()) / DAY_MS);
      const effective = (r.salience ?? 0.5) * Math.exp(-decayAgeDays / this.halfLifeDays);
      if (ageDays > 30 && effective < 0.12) {
        r.status = 'archived';
        r.archivedAt = now;
        r.archiveReason = 'decay';
        report.archived += 1;
        report.archivedIds.push(r.id);
        this._audit(db, 'consolidate-decay', r.id, { effective: Number(effective.toFixed(4)), ageDays: Math.round(decayAgeDays) });
        continue;
      }
      if (r.type === 'episode' && ageDays >= 7 && ((r.accessCount || 0) >= 3 || (r.salience ?? 0) >= 0.9)) {
        r.promotedAt = now;
        r.consolidatedAt = now;
        r.importance = r.importance === 'low' ? 'normal' : r.importance;
        report.promoted += 1;
        report.promotedIds.push(r.id);
        this._audit(db, 'consolidate-promote', r.id, { accessCount: r.accessCount, salience: r.salience });
      }
      report.kept += 1;
    }
    if (!dryRun) {
      this._audit(db, 'consolidate', null, { ...report, scope });
      this._save(db);
    }
    return report;
  }

  audit(id) {
    const db = this._load();
    const record = db.records.find((r) => r.id === id) || null;
    const tombstone = db.tombstones.find((t) => t.id === id) || null;
    return {
      id,
      record,
      tombstone,
      history: record?.history || [],
      provenance: record?.provenance || [],
      acl: record?.acl || null,
      relatedTombstones: db.tombstones.filter((t) => t.mergedInto === id),
      auditTrail: db.audit.filter((a) => a.id === id).slice(-50),
    };
  }

  list({ scope = null, includeArchived = false, principal = 'local' } = {}) {
    const db = this._load();
    return db.records
      .filter((r) => (includeArchived || r.status === 'active'))
      .filter((r) => !scope || this._canRead(r, scope, principal))
      .map((r) => ({
        id: r.id, type: r.type, summary: r.summary, eventTime: r.eventTime,
        salience: r.salience, importance: r.importance, version: r.version,
        status: r.status, acl: r.acl, accessCount: r.accessCount,
      }));
  }

  stats(scope = 'default') {
    const db = this._load();
    const rows = db.records.filter((r) => this._canRead(r, scope, 'local'));
    const byType = {};
    const byStatus = {};
    for (const r of rows) {
      byType[r.type] = (byType[r.type] || 0) + 1;
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    }
    return { scope, total: rows.length, byType, byStatus, tombstones: db.tombstones.length, auditEntries: db.audit.length };
  }

  knownCues(scope = 'default') {
    const db = this._load();
    const rows = db.records.filter((r) => r.status === 'active' && this._canRead(r, scope, 'local'));
    const collect = (key) => uniqueStrings(rows.flatMap((r) => r[key] || []));
    return {
      entities: collect('entities'),
      topics: collect('topics'),
      tags: collect('tags'),
      keywords: collect('keywords'),
    };
  }

  raw() {
    return this._load();
  }
}

export function createStore(options) {
  return new MemoryStore(options);
}

export { TYPES, IMPORTANCE };
