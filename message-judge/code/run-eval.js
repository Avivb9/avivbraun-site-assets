// Batch eval runner. Usage: node run-eval.js <runName> <mode: hybrid|llm_only> <split: dev|test|all> [model]
// Calls Claude through the Claude Code CLI in print mode with a bare system prompt and no tools.
// Saves every raw model answer, the finalized verdict, cost and latency to runs/<runName>.json.
const { spawn } = require('child_process');
const fs = require('fs');
const MJ = require('./judge-core.js');
const sot = require('./source-of-truth.json');
const cal = require('./calibration-set.json');

const [runName, mode = 'hybrid', split = 'all', model = 'claude-sonnet-5-5'] = process.argv.slice(2);
const CONCURRENCY = 5;

function callClaude(prompt) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn('claude', ['-p', '--system-prompt', 'You are a precise evaluator. Answer with JSON only. Do not use tools.', '--tools', '', '--output-format', 'json', '--model', model], { cwd: '/tmp' });
    let out = '', err = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    p.on('close', () => {
      try { const j = JSON.parse(out); resolve({ text: j.result, cost: j.total_cost_usd, ms: Date.now() - t0, apiMs: j.duration_api_ms }); }
      catch (e) { resolve({ error: (err || out).slice(0, 500), ms: Date.now() - t0 }); }
    });
    p.stdin.write(prompt); p.stdin.end();
  });
}

async function judgeOne(c) {
  const codeFlags = mode === 'hybrid' ? MJ.codeChecks(c, sot) : [];
  const prompt = MJ.buildPrompt(c, sot, codeFlags, mode);
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = await callClaude(prompt);
    if (r.error) { if (attempt === 3) return { id: c.id, error: r.error }; continue; }
    try {
      const judged = MJ.parseJSON(r.text);
      const fin = MJ.finalize(c, sot, codeFlags, judged, mode);
      return { id: c.id, raw: r.text, result: fin, cost: r.cost, ms: r.ms, attempts: attempt };
    } catch (e) { if (attempt === 3) return { id: c.id, error: 'parse: ' + e.message, raw: r.text }; }
  }
}

(async () => {
  const cases = cal.cases.filter(c => split === 'all' || c.split === split);
  const results = []; let i = 0;
  async function worker() { while (i < cases.length) { const c = cases[i++]; const r = await judgeOne(c); results.push(r); process.stderr.write(`${r.id} ${r.error ? 'ERR ' + r.error.slice(0, 80) : r.result.verdict + ' ' + r.result.score}\n`); } }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  results.sort((a, b) => a.id.localeCompare(b.id));
  fs.mkdirSync('runs', { recursive: true });
  fs.writeFileSync(`runs/${runName}.json`, JSON.stringify({ runName, mode, split, model, judge: MJ.JUDGE_VERSION, sot: sot.meta.version, cal: cal.meta.version, at: new Date().toISOString(), results }, null, 1));
  console.log('saved runs/' + runName + '.json');
})();
