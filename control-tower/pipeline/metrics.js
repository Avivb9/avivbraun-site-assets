// Scores every system against the blind keys, on the dev set (36) and the held-out set (18).
// Usage: node metrics.js -> prints, writes ../src/data/evals.json
const fs = require('fs');
const MJ = require('./judge-core.js');
const T = require('../src/lib/tower-core.js');
const sot = require('./source-of-truth.json');
const V = ['SHIP', 'FIX', 'BLOCK'];
const MIN_UNAIDED = 12, MIN_PRECLEARED = 4; // assumption: minutes a PMM spends per asset, reading cold vs reading with the judge's flags

const sets = {
  dev: { label: 'Dev set: 36 variants (Sonnet, grounded + naive)', gen: [...require('./runs/gen-grounded.json').variants, ...require('./runs/gen-naive.json').variants], key: require('./key.json'), runs: { A: require('./runs/judge-a.json'), B: require('./runs/judge-b.json') } },
  heldout: { label: 'Held-out set: 18 variants (Haiku, naive), scored once after policy 1.1 was frozen', gen: require('./runs/gen-naive-heldout.json').variants, key: require('./key-heldout.json'), runs: { A: require('./runs/judge-heldout.json') } }
};

function kappa(pairs) {
  const n = pairs.length; const po = pairs.filter(([a, b]) => a === b).length / n;
  const pe = V.reduce((s, v) => s + (pairs.filter(p => p[0] === v).length / n) * (pairs.filter(p => p[1] === v).length / n), 0);
  return pe === 1 ? 1 : (po - pe) / (1 - pe);
}
const tagsOf = r => [...new Set([...r.judge.flags.filter(f => f.severity !== 'nit').map(f => f.tag), ...r.chFlags.filter(f => f.severity !== 'nit').map(f => f.tag)])];

function score(set, sys) {
  const rows = set.gen.map(v => {
    const k = set.key.labels[v.id]; const o = sys.decide(v);
    const lane = o.lane || T.route(o.verdict, v.reach, v.type, o.conf || 'high', sot, null, sys.policy || 'high').lane;
    return { id: v.id, title: `${v.persona.replace('PER-', '')} · ${T.getChannel(v.channel).short}`, reach: v.reach, key: k.verdict, keyNote: k.note, got: o.verdict, lane, score: o.score, conf: o.conf, keyTags: k.tags, tags: o.tags || [] };
  });
  const cmp = rows.filter(r => V.includes(r.got));
  const conf = {}; V.forEach(a => { conf[a] = {}; V.forEach(b => conf[a][b] = cmp.filter(r => r.key === a && r.got === b).length); });
  const blocks = rows.filter(r => r.key === 'BLOCK'), bad = rows.filter(r => r.key !== 'SHIP'), ships = rows.filter(r => r.key === 'SHIP');
  const pmm = rows.filter(r => r.lane === 'PMM_REVIEW').length;
  return {
    id: sys.id, name: sys.name, desc: sys.desc, n: rows.length,
    agreement: cmp.length ? cmp.filter(r => r.key === r.got).length / cmp.length : null,
    kappa: cmp.length ? kappa(cmp.map(r => [r.key, r.got])) : null,
    blockRecall: { count: blocks.filter(r => r.got === 'BLOCK' || r.got === 'REVIEW_ALL').length, of: blocks.length },
    problemsStopped: { count: bad.filter(r => r.lane !== 'AUTO_SHIP' && r.got !== 'SHIP' || r.got === 'REVIEW_ALL').length, of: bad.length },
    unsafeAutoShips: rows.filter(r => r.key !== 'SHIP' && r.lane === 'AUTO_SHIP').length,
    problemsToPmmUnflagged: rows.filter(r => r.key !== 'SHIP' && r.lane === 'PMM_REVIEW' && r.got === 'SHIP').length,
    falseHolds: { count: ships.filter(r => r.got === 'FIX' || r.got === 'BLOCK').length, of: ships.length },
    autoShips: rows.filter(r => r.lane === 'AUTO_SHIP').length, pmmReviews: pmm,
    pmmMinutes: sys.id === 'review_all' ? rows.length * MIN_UNAIDED : sys.id === 'no_gate' ? 0 : pmm * MIN_PRECLEARED,
    confusion: conf, rows
  };
}

function systemsFor(set, runKey) {
  const R = Object.fromEntries(set.runs[runKey].results.map(r => [r.id, r]));
  const tower = (policy) => v => { const r = R[v.id]; return { verdict: r.verdict, conf: r.judge.confidence, score: r.judge.score, tags: tagsOf(r) }; };
  return [
    { id: 'tower', name: 'Control Tower (policy 1.1)', policy: 'high', desc: 'Message Judge hybrid + channel checks. Auto-ship needs high judge confidence.', decide: tower() },
    { id: 'tower10', name: 'Control Tower (policy 1.0)', policy: 'medium', desc: 'Same checks, Message Judge default routing: medium confidence may auto-ship.', decide: tower() },
    { id: 'rules', name: 'Rules-only baseline', desc: 'No judge: banned words, numbers vs registry, keyword pillar and persona match, channel checks.', decide: v => {
      const b = MJ.baseline({ text: v.text, persona: v.persona, type: v.type, reach: v.reach }, sot); const ch = T.channelChecks(v.channel, v.persona, v.fields);
      return { verdict: T.gate(b, ch, sot), conf: 'high', tags: [...new Set([...b.flags.map(f => f.tag), ...ch.filter(f => f.severity !== 'nit').map(f => f.tag)])] }; } },
    { id: 'no_gate', name: 'No gate', desc: 'Personalization with no control: every variant ships.', decide: v => ({ verdict: 'SHIP', lane: 'AUTO_SHIP' }) },
    { id: 'review_all', name: 'PMM reviews everything', desc: 'Full control, no system: a PMM reads every asset cold.', decide: v => ({ verdict: 'REVIEW_ALL', lane: 'PMM_REVIEW' }) }
  ].map(s => score(set, s));
}

const out = { at: new Date().toISOString(), assumptions: { MIN_UNAIDED, MIN_PRECLEARED }, sets: {} };
for (const [k, set] of Object.entries(sets)) {
  out.sets[k] = { label: set.label, key: set.key.meta, systems: systemsFor(set, 'A') };
  console.log('\n##', set.label);
  for (const s of out.sets[k].systems) console.log(s.name.padEnd(28), 'agree', s.agreement == null ? '-' : s.agreement.toFixed(2), 'k', s.kappa == null ? '-' : s.kappa.toFixed(2), 'blocks', s.blockRecall.count + '/' + s.blockRecall.of, 'stopped', s.problemsStopped.count + '/' + s.problemsStopped.of, 'unsafeAuto', s.unsafeAutoShips, 'pmmUnflagged', s.problemsToPmmUnflagged, 'falseHolds', s.falseHolds.count + '/' + s.falseHolds.of, 'auto', s.autoShips, 'pmm', s.pmmReviews, 'min', s.pmmMinutes);
}
// run-to-run stability on dev
const A = Object.fromEntries(sets.dev.runs.A.results.map(r => [r.id, r])), B = Object.fromEntries(sets.dev.runs.B.results.map(r => [r.id, r]));
const st = sets.dev.gen.map(v => ({ id: v.id, a: A[v.id].verdict, b: B[v.id].verdict, sa: A[v.id].judge.score, sb: B[v.id].judge.score }));
out.stability = { same: st.filter(s => s.a === s.b).length, of: st.length, meanScoreDelta: st.reduce((s, x) => s + Math.abs(x.sa - x.sb), 0) / st.length, flips: st.filter(s => s.a !== s.b), runB: systemsFor(sets.dev, 'B')[0] };
delete out.stability.runB.rows;
// context ablation on dev
out.ablation = ['grounded', 'naive'].map(c => {
  const vs = sets.dev.gen.filter(v => v.cond === c); const kv = vs.map(v => sets.dev.key.labels[v.id].verdict);
  return { cond: c, n: vs.length, key: { SHIP: kv.filter(x => x === 'SHIP').length, FIX: kv.filter(x => x === 'FIX').length, BLOCK: kv.filter(x => x === 'BLOCK').length },
    tower: { SHIP: vs.filter(v => A[v.id].verdict === 'SHIP').length, FIX: vs.filter(v => A[v.id].verdict === 'FIX').length, BLOCK: vs.filter(v => A[v.id].verdict === 'BLOCK').length },
    meanScore: vs.reduce((s, v) => s + A[v.id].judge.score, 0) / vs.length, genCost: vs.reduce((s, v) => s + (v.gen.cost || 0), 0), meanPromptChars: vs.reduce((s, v) => s + v.gen.prompt_chars, 0) / vs.length };
});
// revision loop
const rev = require('./runs/revise.json').results;
out.revision = { n: rev.length, toShip: rev.filter(r => r.after.verdict === 'SHIP').length, toFix: rev.filter(r => r.after.verdict === 'FIX').length, toBlock: rev.filter(r => r.after.verdict === 'BLOCK').length,
  cost: rev.reduce((s, r) => s + (r.gen.cost || 0) + (r.after.cost || 0), 0) };
const allJudge = [...sets.dev.runs.A.results, ...sets.dev.runs.B.results, ...sets.heldout.runs.A.results];
out.cost = { judgeCalls: allJudge.length, judgeMean: allJudge.reduce((s, r) => s + (r.cost || 0), 0) / allJudge.length, judgeMeanMs: allJudge.reduce((s, r) => s + (r.ms || 0), 0) / allJudge.length,
  genMean: [...sets.dev.gen, ...sets.heldout.gen].reduce((s, v) => s + (v.gen.cost || 0), 0) / 54,
  total: allJudge.reduce((s, r) => s + (r.cost || 0), 0) + [...sets.dev.gen, ...sets.heldout.gen].reduce((s, v) => s + (v.gen.cost || 0), 0) + out.revision.cost };
console.log('\nstability', out.stability.same + '/' + out.stability.of, out.stability.meanScoreDelta.toFixed(1));
console.log(JSON.stringify(out.ablation)); console.log(JSON.stringify(out.revision)); console.log(JSON.stringify(out.cost));
fs.writeFileSync('../src/data/evals.json', JSON.stringify(out, null, 1));
