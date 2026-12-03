// Re-scores saved model answers with the current pinned judge-core (no new model calls).
// Used when Message Judge moved 1.1.0 -> 1.1.1 (code-check and routing fixes only; prompt unchanged except the code-flag list).
const fs = require('fs');
const MJ = require('./judge-core.js'); const T = require('../src/lib/tower-core.js'); const sot = require('./source-of-truth.json');
const gens = {}; for (const f of ['gen-grounded', 'gen-naive', 'gen-naive-heldout']) for (const v of require('./runs/' + f + '.json').variants) gens[v.id] = v;
function refin(v, r) {
  const ch = T.getChannel(v.channel);
  const asset = { text: v.text, persona: v.persona, type: v.type, channel: ch.name, reach: v.reach };
  const codeFlags = MJ.codeChecks(asset, sot); const fin = MJ.finalize(asset, sot, codeFlags, MJ.parseJSON(r.raw), 'hybrid');
  const chFlags = T.channelChecks(v.channel, v.persona, v.fields);
  return { ...r, judge: fin, chFlags, verdict: T.gate(fin, chFlags, sot), refinalized: MJ.JUDGE_VERSION, was: r.verdict };
}
for (const name of ['judge-a', 'judge-b', 'judge-heldout']) {
  const d = require('./runs/' + name + '.json'); const orig = name + '.judge-1.1.0.json';
  if (!fs.existsSync('runs/' + orig)) fs.writeFileSync('runs/' + orig, JSON.stringify(d, null, 1));
  const src = require('./runs/' + orig);
  const res = src.results.map(r => refin(gens[r.id], r));
  for (const r of res) if (r.was !== r.verdict) console.log(name, r.id, r.was, '->', r.verdict);
  fs.writeFileSync('runs/' + name + '.json', JSON.stringify({ ...src, judge: MJ.JUDGE_VERSION, refinalizedFrom: 'judge-1.1.0', results: res }, null, 1));
}
const rv = require('./runs/revise.json'); const ro = 'runs/revise.judge-1.1.0.json';
if (!fs.existsSync(ro)) fs.writeFileSync(ro, JSON.stringify(rv, null, 1));
const rsrc = require('./' + ro);
const rres = rsrc.results.map(r => { const v = { ...gens[r.id], fields: r.fields, text: r.text }; const a = refin(v, r.after); if (a.was !== a.verdict) console.log('revise', r.id, a.was, '->', a.verdict); return { ...r, after: a }; });
fs.writeFileSync('runs/revise.json', JSON.stringify({ ...rsrc, results: rres }, null, 1));
