// Runs Message Judge (pinned judge-1.1.0, hybrid) + Tower channel checks on every generated variant.
// Usage: node judge.js <runName>  -> runs/judge-<runName>.json
const { spawn } = require('child_process');
const fs = require('fs');
const MJ = require('./judge-core.js');
const T = require('../src/lib/tower-core.js');
const sot = require('./source-of-truth.json');
const [runName = 'a', model = 'claude-sonnet-5-5'] = process.argv.slice(2);

function callClaude(prompt) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn('claude', ['-p', '--system-prompt', 'You are a precise evaluator. Answer with JSON only. Do not use tools.', '--tools', '', '--output-format', 'json', '--model', model], { cwd: '/tmp' });
    let out = '', err = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    p.on('close', () => { try { const j = JSON.parse(out); resolve({ text: j.result, cost: j.total_cost_usd, ms: Date.now() - t0 }); } catch (e) { resolve({ error: (err || out).slice(0, 400) }); } });
    p.stdin.write(prompt); p.stdin.end();
  });
}

async function judgeAsset(v) {
  const ch = T.getChannel(v.channel);
  const asset = { text: v.text, persona: v.persona, type: v.type, channel: ch.name, reach: v.reach };
  const codeFlags = MJ.codeChecks(asset, sot);
  const prompt = MJ.buildPrompt(asset, sot, codeFlags, 'hybrid');
  for (let a = 1; a <= 3; a++) {
    const r = await callClaude(prompt);
    if (r.error) continue;
    try {
      const judged = MJ.parseJSON(r.text);
      const fin = MJ.finalize(asset, sot, codeFlags, judged, 'hybrid');
      const chFlags = T.channelChecks(v.channel, v.persona, v.fields);
      const verdict = T.gate(fin, chFlags, sot);
      return { id: v.id, judge: fin, chFlags, verdict, raw: r.text, cost: r.cost, ms: r.ms, attempts: a };
    } catch (e) { if (a === 3) return { id: v.id, error: 'parse ' + e.message }; }
  }
  return { id: v.id, error: 'judge call failed' };
}
module.exports = { judgeAsset, callClaude };

if (require.main === module) (async () => {
  const vs = process.env.SET ? require('./runs/gen-'+process.env.SET+'.json').variants : [...require('./runs/gen-grounded.json').variants, ...require('./runs/gen-naive.json').variants];
  const out = []; let i = 0;
  async function worker() { while (i < vs.length) { const v = vs[i++]; const r = await judgeAsset(v); out.push(r); process.stderr.write(`${v.id} ${r.error || r.verdict + ' ' + r.judge.score}\n`); } }
  await Promise.all(Array.from({ length: 6 }, worker));
  out.sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync(`runs/judge-${runName}.json`, JSON.stringify({ runName, model, judge: MJ.JUDGE_VERSION, tower: T.TOWER_VERSION, sot: sot.meta.version, at: new Date().toISOString(), results: out }, null, 1));
  console.log('saved', out.length);
})();
