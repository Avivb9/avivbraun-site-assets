// Computes the scoreboard from saved runs. Usage: node metrics.js > results.json
const MJ = require('./judge-core.js');
const sot = require('./source-of-truth.json');
const cal = require('./calibration-set.json');
const load = n => require('./runs/' + n + '.json');
const LABELS = ['SHIP', 'FIX', 'BLOCK'];

function kappa(pairs) {
  const n = pairs.length; const po = pairs.filter(([a, b]) => a === b).length / n;
  let pe = 0; for (const l of LABELS) pe += (pairs.filter(p => p[0] === l).length / n) * (pairs.filter(p => p[1] === l).length / n);
  return (po - pe) / (1 - pe);
}
function confusion(pairs) { const m = {}; for (const k of LABELS) { m[k] = {}; for (const s of LABELS) m[k][s] = pairs.filter(([a, b]) => a === k && b === s).length; } return m; }

function score(name, systemFor) {
  const cases = cal.cases.filter(c => c.split === 'test');
  const rows = cases.map(c => {
    const s = systemFor(c);
    const keyLane = MJ.route(c, sot, c.key.verdict, 'high').lane;
    const tags = new Set((s.flags || []).map(f => f.tag));
    return { id: c.id, title: c.title, key: c.key.verdict, got: s.verdict, keyLane, lane: s.lane.lane, score: s.score,
      keyTags: c.key.tags, caught: c.key.tags.filter(t => tags.has(t)), extraTags: [...tags].filter(t => !c.key.tags.includes(t) && t !== 'voice-nit') };
  });
  const pairs = rows.map(r => [r.key, r.got]);
  const notShip = rows.filter(r => r.key !== 'SHIP');
  const ship = rows.filter(r => r.key === 'SHIP');
  const blocks = rows.filter(r => r.key === 'BLOCK');
  const allTags = rows.reduce((s, r) => s + r.keyTags.length, 0);
  return {
    system: name, n: rows.length,
    verdictAgreement: rows.filter(r => r.key === r.got).length / rows.length,
    kappa: kappa(pairs),
    laneAgreement: rows.filter(r => r.keyLane === r.lane).length / rows.length,
    falsePass: { count: notShip.filter(r => r.got === 'SHIP').length, of: notShip.length },
    autoShipLeaks: rows.filter(r => r.key !== 'SHIP' && r.lane === 'AUTO_SHIP').length,
    overReview: { count: ship.filter(r => r.got !== 'SHIP').length, of: ship.length },
    blockerRecall: { count: blocks.filter(r => r.got === 'BLOCK').length, of: blocks.length },
    issueRecall: { count: rows.reduce((s, r) => s + r.caught.length, 0), of: allTags },
    confusion: confusion(pairs), rows
  };
}

const A = load('test-hybrid-a'), B = load('test-hybrid-b'), L = load('test-llm-only');
const byId = run => Object.fromEntries(run.results.map(r => [r.id, r]));
const a = byId(A), b = byId(B), l = byId(L);

const hybrid = score('Hybrid judge (code checks + Claude judge)', c => a[c.id].result);
const llmOnly = score('Claude judge only (no code checks)', c => l[c.id].result);
const base = score('Rules + keywords baseline (no LLM)', c => MJ.baseline(c, sot));

function grounding(run) {
  let kept = 0, dropped = 0, unknown = 0;
  for (const r of run.results) { kept += r.result.flags.filter(f => f.source === 'judge').length; dropped += r.result.log.ungrounded.length; unknown += r.result.log.unknownRule.length; }
  return { judgeFlagsKept: kept, ungroundedDropped: dropped, unknownRuleDropped: unknown, groundedRate: kept / (kept + dropped + unknown || 1) };
}
const ids = Object.keys(a);
const retest = {
  verdictSame: ids.filter(i => a[i].result.verdict === b[i].result.verdict).length, of: ids.length,
  laneSame: ids.filter(i => a[i].result.lane.lane === b[i].result.lane.lane).length,
  meanScoreDiff: ids.reduce((s, i) => s + Math.abs(a[i].result.score - b[i].result.score), 0) / ids.length,
  runB: score('Hybrid judge, second run', c => b[c.id].result),
  diffs: ids.filter(i => a[i].result.verdict !== b[i].result.verdict).map(i => ({ id: i, a: a[i].result.verdict, b: b[i].result.verdict, key: cal.cases.find(c => c.id === i).key.verdict }))
};
const costs = run => ({ meanUsd: run.results.reduce((s, r) => s + (r.cost || 0), 0) / run.results.length, meanSec: run.results.reduce((s, r) => s + r.ms, 0) / run.results.length / 1000 });

const dev1 = load('dev-1'), dev2 = load('dev-2');
const devAgree = run => run.results.filter(r => r.result.verdict === cal.cases.find(c => c.id === r.id).key.verdict).length;

console.log(JSON.stringify({
  generated: new Date().toISOString(), model: A.model, judge: A.judge, sot: A.sot, cal: A.cal,
  dev: { before: { judge: dev1.judge, agree: devAgree(dev1), of: dev1.results.length }, after: { judge: dev2.judge, agree: devAgree(dev2), of: dev2.results.length } },
  systems: [hybrid, llmOnly, base], grounding: { hybrid: grounding(A), llmOnly: grounding(L) }, retest,
  cost: { hybrid: costs(A), llmOnly: costs(L) }
}, null, 1));
