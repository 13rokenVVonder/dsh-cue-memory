// Cue-based memory evaluation. Cases are tiny and explicit; no LLM judge.
export function evaluate({ store, controller, cases, k = 5 } = {}) {
  if (!store) throw new Error('evaluate requires a store');
  if (!Array.isArray(cases) || !cases.length) throw new Error('evaluate requires a non-empty cases array');
  const rows = [];
  for (const c of cases) {
    const scope = c.scope || 'default';
    const decision = controller.decide(c.query, { scope });
    let results = [];
    if (decision.needsRetrieve) {
      results = store.search(c.query, { scope, limit: k, types: decision.types }).results;
    }
    const ids = results.map((r) => r.id);
    const expected = Array.isArray(c.expectedIds) ? c.expectedIds : [];
    const forbidden = Array.isArray(c.forbiddenIds) ? c.forbiddenIds : [];
    const hit = expected.length ? expected.some((id) => ids.includes(id)) : ids.length === 0;
    const recall = expected.length ? expected.filter((id) => ids.includes(id)).length / expected.length : 1;
    let mrr = 0;
    for (let i = 0; i < ids.length; i++) {
      if (expected.includes(ids[i])) { mrr = 1 / (i + 1); break; }
    }
    const leakage = forbidden.filter((id) => ids.includes(id));
    const retrievalOk = c.shouldRetrieve === undefined ? true : decision.needsRetrieve === c.shouldRetrieve;
    const pass = hit && leakage.length === 0 && retrievalOk;
    rows.push({
      id: c.id || c.query,
      category: c.category || 'default',
      query: c.query,
      scope,
      expected,
      returned: ids,
      hit,
      recall,
      mrr,
      leakage,
      needsRetrieve: decision.needsRetrieve,
      expectedRetrieve: c.shouldRetrieve,
      retrievalOk,
      pass,
      explanation: decision.reason,
    });
  }
  const total = rows.length;
  const passed = rows.filter((r) => r.pass).length;
  const scoredRows = rows.filter((r) => r.expected.length > 0);
  const recallAtK = scoredRows.length
    ? scoredRows.reduce((s, r) => s + r.recall, 0) / scoredRows.length : 0;
  const mrr = scoredRows.length
    ? scoredRows.reduce((s, r) => s + r.mrr, 0) / scoredRows.length : 0;
  const leakageCases = rows.filter((r) => r.leakage.length).length;
  const retrievalRows = rows.filter((r) => r.expectedRetrieve !== undefined);
  const retrievalAccuracy = retrievalRows.length
    ? retrievalRows.filter((r) => r.retrievalOk).length / retrievalRows.length : null;
  const byCategory = {};
  for (const r of rows) {
    const c = byCategory[r.category] || { total: 0, passed: 0 };
    c.total += 1;
    if (r.pass) c.passed += 1;
    byCategory[r.category] = c;
  }
  return { total, passed, recallAtK, mrr, leakageCases, retrievalAccuracy, byCategory, rows };
}
