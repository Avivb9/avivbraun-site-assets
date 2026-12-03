// Revision loop: every variant the gate did not pass goes back to the generator once, with the judge's quoted flags,
// rewrites and channel issues, plus the context pack. Then the judge re-runs. Max 1 automatic revision; still failing -> PMM.
// Usage: node revise.js  -> runs/revise.json
const fs = require('fs');
const T = require('../src/lib/tower-core.js');
const sot = require('./source-of-truth.json');
const { judgeAsset, callClaude } = require('./judge.js');
const { spawn } = require('child_process');
const gen = [...require('./runs/gen-grounded.json').variants, ...require('./runs/gen-naive.json').variants];
const A = Object.fromEntries(require('./runs/judge-a.json').results.map(r => [r.id, r]));
const model = 'claude-sonnet-5-5';

function callGen(prompt) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn('claude', ['-p', '--system-prompt', 'You are a B2B SaaS copywriter revising an asset after review. Answer with JSON only. Do not use tools.', '--tools', '', '--output-format', 'json', '--model', model], { cwd: '/tmp' });
    let out = ''; p.stdout.on('data', d => out += d);
    p.on('close', () => { try { const j = JSON.parse(out); resolve({ text: j.result, cost: j.total_cost_usd, ms: Date.now() - t0 }); } catch (e) { resolve({ error: out.slice(0, 300) }); } });
    p.stdin.write(prompt); p.stdin.end();
  });
}

function packFor(v) {
  const persona = sot.personas.find(p => p.id === v.persona); const ch = T.getChannel(v.channel);
  const pillars = sot.positioning.pillars.filter(p => persona.lead_pillars.includes(p.id));
  const ids = [...new Set(pillars.flatMap(p => p.proof_claims))];
  return { core_message: sot.positioning.core_message, lead_pillars: pillars.map(p => ({ id: p.id, message: p.message, approved_lines: p.approved_lines })),
    persona: { name: persona.name, pains: persona.pains, language: persona.language, turn_offs: persona.turn_offs },
    allowed_claims: sot.claims.filter(c => ids.includes(c.id)).map(c => ({ id: c.id, claim: c.claim, condition: c.condition || null })),
    trust_rules: sot.trust_rules.map(r => r.rule), banned_words: sot.voice.banned_words, channel: { spec: ch.spec, tracked_link: T.trackedLink(ch, v.persona) } };
}

(async () => {
  const todo = gen.filter(v => A[v.id].verdict !== 'SHIP');
  const out = []; let i = 0;
  async function worker() {
    while (i < todo.length) {
      const v = todo[i++]; const r = A[v.id]; const ch = T.getChannel(v.channel);
      const issues = [...r.judge.flags.filter(f => f.severity !== 'nit').map(f => ({ rule: f.rule, severity: f.severity, quote: f.quote, issue: f.issue, suggested_rewrite: f.rewrite || null })),
        ...r.chFlags.filter(f => f.severity !== 'nit').map(f => ({ rule: f.rule, severity: f.severity, field: f.field, issue: f.issue }))];
      const prompt = `Revise this asset so it passes review. Fix every issue below. Keep what works. Use only the context pack: no new facts, numbers or claims.

## Context pack (source of truth v${sot.meta.version})
${JSON.stringify(packFor(v), null, 1)}

## Current asset (fields)
${JSON.stringify(v.fields, null, 1)}

## Review issues (quoted from the asset)
${JSON.stringify(issues, null, 1)}

Return JSON only with the same fields: {${ch.fields.map(f => `"${f.k}":"..."`).join(',')}}`;
      let g, fields;
      for (let a = 1; a <= 3 && !fields; a++) { g = await callGen(prompt); try { fields = JSON.parse(g.text.slice(g.text.indexOf('{'), g.text.lastIndexOf('}') + 1)); } catch (e) {} }
      const rv = { ...v, id: v.id, fields, text: T.compose(ch, fields) };
      const j = await judgeAsset(rv);
      out.push({ id: v.id, before: r.verdict, issues, fields, text: rv.text, gen: { cost: g.cost, ms: g.ms }, after: j });
      process.stderr.write(`${v.id} ${r.verdict} -> ${j.error || j.verdict + ' ' + j.judge.score + ' ' + j.judge.confidence}\n`);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  out.sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync('runs/revise.json', JSON.stringify({ at: new Date().toISOString(), model, results: out }, null, 1));
})();
