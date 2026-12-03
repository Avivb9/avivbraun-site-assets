// Builds the page's data bundle from the saved runs. Everything shown on the page traces back to a file in runs/.
const fs = require('fs'); const crypto = require('crypto');
const T = require('../src/lib/tower-core.js'); const MJ = require('./judge-core.js'); const sot = require('./source-of-truth.json');
const sha = s => crypto.createHash('sha256').update(s).digest('hex').slice(0, 12);
const runs = { A: require('./runs/judge-a.json'), B: require('./runs/judge-b.json'), H: require('./runs/judge-heldout.json') };
const rev = Object.fromEntries(require('./runs/revise.json').results.map(r => [r.id, r]));
const keys = { ...require('./key.json').labels, ...require('./key-heldout.json').labels };
const adj = require('./adjudication.json');
const byId = run => Object.fromEntries(run.results.map(r => [r.id, r]));
const A = byId(runs.A), B = byId(runs.B), H = byId(runs.H);
const slim = r => r && ({ verdict: r.verdict, score: r.judge.score, confidence: r.judge.confidence, pillar: r.judge.pillar, summary: r.judge.summary, levels: r.judge.levels, caps: r.judge.caps,
  flags: r.judge.flags.map(f => ({ rule: f.rule, quote: f.quote, issue: f.issue, rewrite: f.rewrite, rewriteCheck: f.rewriteCheck, severity: f.severity, tag: f.tag, label: f.label, source: f.source })),
  chFlags: r.chFlags, log: { ungrounded: r.judge.log.ungrounded.length, unknownRule: r.judge.log.unknownRule.length, duplicates: r.judge.log.duplicates }, cost: r.cost, ms: r.ms, attempts: r.attempts, judgeVersion: r.judge.judge });
const variants = [];
for (const [file, set] of [['gen-grounded', 'dev'], ['gen-naive', 'dev'], ['gen-naive-heldout', 'heldout']]) {
  const g = require('./runs/' + file + '.json');
  for (const v of g.variants) {
    const j = set === 'heldout' ? H[v.id] : A[v.id];
    const r = rev[v.id];
    variants.push({ id: v.id, set, cond: v.id[0] === 'g' ? 'grounded' : v.id[0] === 'n' ? 'naive' : 'heldout', persona: v.persona, channel: v.channel, type: v.type, reach: v.reach,
      fields: v.fields, text: v.text, textHash: sha(v.text), gen: { model: g.model, cost: v.gen.cost, ms: v.gen.ms, at: v.gen.at, sot: v.gen.sot, promptChars: v.gen.prompt_chars },
      judge: slim(j), judgeB: set === 'dev' ? slim(B[v.id]) : null,
      revision: r ? { fields: r.fields, text: r.text, textHash: sha(r.text), issuesSent: r.issues.length, gen: r.gen, judge: slim(r.after) } : null,
      key: keys[v.id], adjudication: adj.items[v.id] || null });
  }
}
const frozen = fs.readFileSync('runs/frozen-key.txt', 'utf8').trim().split('\n');
const bundle = { builtAt: new Date().toISOString(), versions: { tower: T.TOWER_VERSION, judge: MJ.JUDGE_VERSION, sot: sot.meta.version,
    judgeSha: crypto.createHash('sha256').update(fs.readFileSync('./judge-core.js')).digest('hex'), sotSha: crypto.createHash('sha256').update(fs.readFileSync('./source-of-truth.json')).digest('hex') },
  models: { generator: runs.A.model, judge: runs.A.model, heldoutGenerator: require('./runs/gen-naive-heldout.json').model },
  frozen, adjudication: adj, variants };
fs.writeFileSync('../src/data/bundle.json', JSON.stringify(bundle));
console.log('variants', variants.length, 'bytes', fs.statSync('../src/data/bundle.json').size);
