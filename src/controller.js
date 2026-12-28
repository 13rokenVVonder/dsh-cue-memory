// A small, deterministic memory controller.
// It answers: should we retrieve? which kinds? how many? should we write?
import { normalizeText } from './cues.js';

const RETRIEVE_RE = /上次|之前|以前|曾经|记得|回忆|历史|刚才|昨天|前天|上周|上个月|去年|那次|当时|说过|提过|我问过|remember|previously|last time|earlier|history|what did i say|remind me/i;
const WRITE_RE = /记住|记一下|记下|以后|从今以后|从现在起|我喜欢|我不喜欢|我习惯|我决定|我承诺|偏好|remember|from now on|i prefer|i decided|note that/i;

export function createController({ store, now = () => new Date() } = {}) {
  function decide(query, { scope = 'default' } = {}) {
    const q = normalizeText(query);
    let known = { entities: [], topics: [], tags: [], keywords: [] };
    if (store && typeof store.knownCues === 'function') {
      try { known = store.knownCues(scope); } catch { /* empty store is fine */ }
    }
    const cues = [
      ...(known.entities || []), ...(known.topics || []),
      ...(known.tags || []), ...(known.keywords || []),
    ].filter(Boolean);
    const knownHit = cues.some((cue) => q.includes(normalizeText(cue)));
    const trigger = RETRIEVE_RE.test(q);
    const needsRetrieve = trigger || knownHit;
    let types = null;
    if (/偏好|喜欢|习惯|prefer|habit/.test(q)) types = ['preference', 'fact'];
    else if (/上次|那次|当时|last time/.test(q)) types = ['episode'];
    else if (/技能|怎么做|how to|skill/.test(q)) types = ['skill', 'fact'];
    const limit = /所有|全部|all/.test(q) ? 10 : (/上次|那个|那次/.test(q) ? 3 : 5);
    return {
      query,
      scope,
      needsRetrieve,
      types,
      limit,
      shouldWrite: WRITE_RE.test(q),
      reason: needsRetrieve
        ? (trigger ? 'retrieval trigger' : 'known cue')
        : 'no retrieval trigger or known cue',
    };
  }

  function shouldWrite(text) {
    return WRITE_RE.test(normalizeText(text));
  }

  function shouldConsolidate({ count = 0, lastConsolidatedAt = null } = {}) {
    if (count >= 50) return { needs: true, reason: 'count>=50' };
    if (lastConsolidatedAt) {
      const days = (now().getTime() - new Date(lastConsolidatedAt).getTime()) / 86400000;
      if (days >= 7) return { needs: true, reason: '7 days since last consolidation' };
    }
    return { needs: false, reason: 'not due' };
  }

  function search(query, { scope = 'default', limit = null, force = false } = {}) {
    const decision = decide(query, { scope });
    if (!force && !decision.needsRetrieve) {
      return { decision, query, scope, results: [], considered: 0 };
    }
    const result = store.search(query, {
      scope,
      limit: limit ?? decision.limit,
      types: decision.types,
    });
    return { decision, ...result };
  }

  return { decide, shouldWrite, shouldConsolidate, search };
}
