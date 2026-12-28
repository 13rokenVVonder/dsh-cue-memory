// Multi-cue ranking: BM25 text + entity + topic + keyword + recency + salience + access.
import {
  normalizeText, tokenize, parseTimeHint, recencyScore, DAY_MS,
} from './cues.js';

export function recordTokens(record) {
  const parts = [
    record.type, record.text, record.summary,
    ...(record.entities || []), ...(record.topics || []),
    ...(record.keywords || []), ...(record.tags || []),
  ].join(' ');
  return tokenize(parts);
}

function includesCue(query, cue) {
  const q = normalizeText(query);
  const c = normalizeText(cue);
  if (!c) return false;
  if (q.includes(c)) return true;
  const ct = tokenize(c);
  if (!ct.length) return false;
  const qt = new Set(tokenize(q));
  return ct.some((t) => qt.has(t));
}

/**
 * Pure function over an array of active, readable records.
 * Returns ranked results with an explanation of which cues matched.
 */
export function searchRecords(records, query, { limit = 5, now = new Date(), types = null } = {}) {
  const q = normalizeText(query);
  const qTokens = [...new Set(tokenize(q))];
  const hint = parseTimeHint(q, now);
  const docs = records.map((record) => ({ record, tokens: recordTokens(record) }));
  const N = docs.length || 1;
  const avgdl = docs.reduce((sum, d) => sum + d.tokens.length, 0) / N || 1;
  const df = new Map();
  for (const d of docs) {
    for (const t of new Set(d.tokens)) df.set(t, (df.get(t) || 0) + 1);
  }
  const k1 = 1.2;
  const b = 0.75;
  const scored = [];
  for (const d of docs) {
    const r = d.record;
    if (types && types.length && !types.includes(r.type)) continue;
    const tf = new Map();
    for (const t of d.tokens) tf.set(t, (tf.get(t) || 0) + 1);
    let bm25 = 0;
    for (const t of qTokens) {
      const f = tf.get(t) || 0;
      if (!f) continue;
      const idf = Math.log(1 + (N - (df.get(t) || 0) + 0.5) / ((df.get(t) || 0) + 0.5));
      bm25 += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * d.tokens.length / avgdl));
    }
    const textScore = bm25 > 0 ? Math.log1p(bm25) : 0;
    const entityHits = (r.entities || []).filter((e) => includesCue(q, e));
    const topicHits = (r.topics || []).filter((t) => includesCue(q, t));
    const tagHits = (r.tags || []).filter((t) => includesCue(q, t));
    const keywordHits = (r.keywords || []).filter((k) => includesCue(q, k));
    const hasCue = bm25 > 0 || entityHits.length || topicHits.length || tagHits.length || keywordHits.length;
    const recencyOnly = Boolean(hint?.recency && qTokens.length <= 4);
    if (q && !hasCue && !recencyOnly) continue;
    if (!q && !r) continue;

    let rec = recencyScore(r.eventTime || r.createdAt, now, 30);
    if (hint?.recency) rec = Math.min(1, rec + 0.2);
    let timePenalty = 1;
    if (hint?.explicit && hint.start && hint.end) {
      const t = new Date(r.eventTime || r.createdAt).getTime();
      const s = new Date(hint.start).getTime();
      const e = new Date(hint.end).getTime();
      if (!(t >= s && t < e)) timePenalty = 0.35;
    }
    const access = Math.min(1, Math.log1p(r.accessCount || 0) / Math.log(11));
    const score = (
      0.45 * textScore
      + 0.20 * (entityHits.length ? 1 : 0)
      + 0.10 * (topicHits.length || tagHits.length ? 1 : 0)
      + 0.10 * (keywordHits.length ? 1 : 0)
      + 0.10 * rec
      + 0.03 * (r.salience ?? 0.5)
      + 0.02 * access
    ) * timePenalty;

    const matched = [];
    if (bm25 > 0) {
      matched.push(...qTokens.filter((t) => tf.has(t)).slice(0, 6).map((t) => `token:${t}`));
    }
    if (entityHits.length) matched.push(...entityHits.slice(0, 3).map((e) => `entity:${e}`));
    if (topicHits.length) matched.push(...topicHits.slice(0, 3).map((t) => `topic:${t}`));
    if (tagHits.length) matched.push(...tagHits.slice(0, 3).map((t) => `tag:${t}`));
    if (keywordHits.length) matched.push(...keywordHits.slice(0, 3).map((k) => `keyword:${k}`));
    if (hint) matched.push(`time:${hint.label}`);
    if (recencyOnly && !hasCue) matched.push('fallback:recent');

    scored.push({
      record: r,
      score,
      matchedCues: [...new Set(matched)],
      recency: rec,
      timePenalty,
    });
  }
  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    const ta = new Date(a.record.eventTime || a.record.createdAt).getTime() || 0;
    const tb = new Date(b.record.eventTime || b.record.createdAt).getTime() || 0;
    return tb - ta;
  });
  return scored.slice(0, Math.max(0, limit)).map((s) => ({
    id: s.record.id,
    type: s.record.type,
    summary: s.record.summary,
    text: s.record.text,
    score: Number(s.score.toFixed(4)),
    matchedCues: s.matchedCues,
    eventTime: s.record.eventTime,
    source: s.record.source,
    version: s.record.version,
    salience: s.record.salience,
    importance: s.record.importance,
    status: s.record.status,
    acl: s.record.acl,
  }));
}

export { DAY_MS };
