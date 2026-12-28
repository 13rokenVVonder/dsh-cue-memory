// Cue extraction and text utilities. No external dependencies.
import { createHash } from 'node:crypto';

const STOPWORDS = new Set([
  '的', '了', '是', '在', '我', '你', '他', '她', '它', '我们', '你们', '他们',
  '这', '那', '这个', '那个', '一个', '什么', '怎么', '怎样', '吗', '呢', '吧',
  '和', '与', '或', '就', '都', '也', '还', '很', '把', '被', '给', '对', '从',
  '到', '为', '之', '其', '着', '过', '有', '没有', '不', '会', '能', '可以',
  'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'for', 'with', 'is',
  'are', 'was', 'were', 'be', 'been', 'it', 'this', 'that', 'i', 'you', 'we',
  'they', 'he', 'she', 'my', 'your', 'our', 'do', 'does', 'did', 'what', 'how',
]);

export function normalizeText(text) {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeForDedupe(text) {
  return normalizeText(text).replace(/[\p{P}\p{S}\s]+/gu, '');
}

export function tokenize(text) {
  const s = normalizeText(text);
  const tokens = [];
  for (const m of s.matchAll(/[a-z][a-z0-9_.+-]{1,}/g)) {
    if (!STOPWORDS.has(m[0])) tokens.push(m[0]);
  }
  for (const m of s.matchAll(/[\u3400-\u9fff]+/g)) {
    const run = m[0];
    // Bigrams only: unigrams create noisy matches like 上 in 上次 vs 晚上.
    if (run.length === 1) {
      if (!STOPWORDS.has(run)) tokens.push(run);
      continue;
    }
    for (let i = 0; i < run.length - 1; i++) {
      const bg = run.slice(i, i + 2);
      if (!STOPWORDS.has(bg)) tokens.push(bg);
    }
  }
  return tokens;
}

export function uniqueStrings(values) {
  const out = [];
  const seen = new Set();
  for (const value of values || []) {
    if (typeof value !== 'string') continue;
    const v = value.trim();
    if (!v) continue;
    const key = v.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}

export function topKeywords(tokens, limit = 8) {
  const counts = new Map();
  for (const token of tokens) {
    if (token.length < 2) continue;
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
    .slice(0, limit)
    .map(([token]) => token);
}

export function extractEntities(text) {
  const out = [];
  const s = String(text ?? '');
  for (const m of s.matchAll(/[A-Za-z][A-Za-z0-9_.+-]{2,}/g)) {
    if (!STOPWORDS.has(m[0].toLowerCase())) out.push(m[0]);
  }
  for (const m of s.matchAll(/[「“"]([^」”"\n]{2,40})[」”"]/g)) {
    out.push(m[1]);
  }
  return uniqueStrings(out).slice(0, 24);
}

export function extractTopics(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(/#([\p{L}\p{N}_-]{1,40})/gu)) {
    out.push(m[1]);
  }
  return uniqueStrings(out);
}

export function extractTags(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(/\b(?:tag|标签)[:：]\s*([^\n,，;；]+)/giu)) {
    for (const part of m[1].split(/[,，;；]/)) out.push(part.trim());
  }
  return uniqueStrings(out);
}

const DAY_MS = 86400000;

function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

function cnNumber(value) {
  const digits = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
  if (value === '十') return 10;
  if (value.startsWith('十')) return 10 + (digits[value.slice(1)] || 0);
  if (value.endsWith('十')) return (digits[value.slice(0, -1)] || 0) * 10;
  return digits[value] || 0;
}

/**
 * Returns a time hint from the query. explicit=true means start/end can be
 * used as a soft filter; recency=true means "prefer recent items".
 */
export function parseTimeHint(query, now = new Date()) {
  const q = normalizeText(query);
  const base = startOfDay(now);
  const mk = (start, end, label, explicit = true) => ({
    label, start: start.toISOString(), end: end.toISOString(), explicit, recency: false,
  });
  let m;
  if ((m = q.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) {
    const s = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return mk(s, new Date(s.getTime() + DAY_MS), m[0]);
  }
  if ((m = q.match(/(\d{4})-(\d{1,2})/))) {
    const s = new Date(Number(m[1]), Number(m[2]) - 1, 1);
    const e = new Date(Number(m[1]), Number(m[2]), 1);
    return mk(s, e, m[0]);
  }
  if ((m = q.match(/(\d{4})年(\d{1,2})月/))) {
    const s = new Date(Number(m[1]), Number(m[2]) - 1, 1);
    const e = new Date(Number(m[1]), Number(m[2]), 1);
    return mk(s, e, m[0]);
  }
  if ((m = q.match(/(十?[一二三四五六七八九])月/))) {
    const month = cnNumber(m[1]) - 1;
    const s = new Date(now.getFullYear(), month, 1);
    const e = new Date(now.getFullYear(), month + 1, 1);
    return mk(s, e, m[0]);
  }
  if (q.includes('昨天')) {
    const s = new Date(base.getTime() - DAY_MS);
    return mk(s, new Date(s.getTime() + DAY_MS), '昨天');
  }
  if (q.includes('前天')) {
    const s = new Date(base.getTime() - 2 * DAY_MS);
    return mk(s, new Date(s.getTime() + DAY_MS), '前天');
  }
  if (q.includes('今天')) return mk(base, new Date(base.getTime() + DAY_MS), '今天');
  if (q.includes('上周')) return mk(new Date(base.getTime() - 7 * DAY_MS), new Date(base.getTime() + DAY_MS), '上周');
  if (q.includes('上个月')) {
    const s = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const e = new Date(now.getFullYear(), now.getMonth(), 1);
    return mk(s, e, '上个月');
  }
  if (q.includes('去年')) {
    const s = new Date(now.getFullYear() - 1, 0, 1);
    const e = new Date(now.getFullYear(), 0, 1);
    return mk(s, e, '去年');
  }
  if (q.includes('上次') || q.includes('最近') || q.includes('之前') || q.includes('以前') || q.includes('刚才')) {
    return { label: '最近', explicit: false, recency: true };
  }
  return null;
}

export function recencyScore(eventTime, now = new Date(), halfLifeDays = 30) {
  const t = new Date(eventTime || now).getTime();
  if (!Number.isFinite(t)) return 0.5;
  const ageDays = Math.max(0, (now.getTime() - t) / DAY_MS);
  return Math.exp(-ageDays / Math.max(1, halfLifeDays));
}

export function jaccard(a, b) {
  const A = new Set(a || []);
  const B = new Set(b || []);
  if (!A.size && !B.size) return 1;
  let inter = 0;
  for (const x of A) if (B.has(x)) inter++;
  return inter / (A.size + B.size - inter);
}

export function hashText(text) {
  return createHash('sha256').update(String(text ?? '')).digest('hex');
}

const SECRET_PATTERNS = [
  /\bsk-[A-Za-z0-9_-]{16,}\b/,
  /\bghp_[A-Za-z0-9]{20,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\b(?:password|passwd|pwd|api[_-]?key|secret|access[_-]?token)\s*[:=]\s*\S{6,}/i,
];

export function looksLikeSecret(text) {
  const s = String(text ?? '');
  return SECRET_PATTERNS.some((re) => re.test(s));
}

export function isoNow(now = new Date()) {
  return (now instanceof Date ? now : new Date(now)).toISOString();
}

export { DAY_MS };
