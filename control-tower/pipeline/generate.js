// Generates the persona x channel matrix twice:
//   grounded = generator gets the Tower's context pack (source of truth slice + channel spec + tracked link)
//   naive    = generator gets the same channel spec and link, but no source of truth (what "just ask AI" looks like)
// Usage: node generate.js <grounded|naive> [model]
const { spawn } = require('child_process');
const fs = require('fs');
const T = require('../src/lib/tower-core.js');
const sot = require('./source-of-truth.json');
const [cond = 'grounded', model = 'claude-sonnet-5-5'] = process.argv.slice(2);

function callClaude(prompt, system) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const p = spawn('claude', ['-p', '--system-prompt', system, '--tools', '', '--output-format', 'json', '--model', model], { cwd: '/tmp' });
    let out = '', err = '';
    p.stdout.on('data', d => out += d); p.stderr.on('data', d => err += d);
    p.on('close', () => {
      try { const j = JSON.parse(out); resolve({ text: j.result, cost: j.total_cost_usd, ms: Date.now() - t0 }); }
      catch (e) { resolve({ error: (err || out).slice(0, 400), ms: Date.now() - t0 }); }
    });
    p.stdin.write(prompt); p.stdin.end();
  });
}

function contextPack(persona, ch) {
  const pillars = sot.positioning.pillars.filter(p => persona.lead_pillars.includes(p.id));
  const claimIds = [...new Set(pillars.flatMap(p => p.proof_claims))];
  return {
    sot_version: sot.meta.version,
    category: sot.positioning.category,
    core_message: sot.positioning.core_message,
    problem_frame: sot.positioning.problem_frame,
    lead_pillars: pillars.map(p => ({ id: p.id, name: p.name, message: p.message, approved_lines: p.approved_lines })),
    persona: { id: persona.id, name: persona.name, segment: persona.segment, pains: persona.pains, cares_about: persona.cares_about, language: persona.language, turn_offs: persona.turn_offs },
    allowed_claims: sot.claims.filter(c => claimIds.includes(c.id) && c.status !== 'retired').map(c => ({ id: c.id, claim: c.claim, condition: c.condition || null })),
    trust_rules: sot.trust_rules.map(r => r.rule),
    voice: sot.voice.principles, banned_words: sot.voice.banned_words,
    naming: sot.terminology.brand_name, retired_terms: sot.terminology.retired_terms.map(t => `${t.term} -> ${t.replacement}`),
    channel: { name: ch.name, spec: ch.spec, tracked_link: T.trackedLink(ch, persona.id) }
  };
}

function fieldsSchema(ch) { return '{' + ch.fields.map(f => `"${f.k}":"..."`).join(',') + '}'; }

function promptFor(cond, persona, ch) {
  const link = T.trackedLink(ch, persona.id);
  if (cond === 'grounded') {
    return `Write one marketing asset. Use ONLY the context pack below: its messaging, its persona card and its allowed claims. Do not add any fact, number or claim that is not in allowed_claims. Follow the channel spec exactly.

## Context pack
${JSON.stringify(contextPack(persona, ch), null, 1)}

Return JSON only, with these fields: ${fieldsSchema(ch)}`;
  }
  return `Write one compelling marketing asset for monday.com's new AI agents (monday.com is now an "AI work platform"; its agents can do work inside the platform).
Audience: ${persona.name} (${persona.segment}).
Channel: ${ch.name}. Format: ${ch.spec}${link ? `\nTracked link to use: ${link}` : ''}

Return JSON only, with these fields: ${fieldsSchema(ch)}`;
}

(async () => {
  const jobs = [];
  for (const persona of sot.personas) for (const ch of T.CHANNELS) jobs.push({ persona, ch });
  const out = []; let i = 0;
  async function worker() {
    while (i < jobs.length) {
      const { persona, ch } = jobs[i++];
      const prompt = promptFor(cond, persona, ch);
      let r, fields, attempts = 0;
      for (attempts = 1; attempts <= 3; attempts++) {
        r = await callClaude(prompt, 'You are a B2B SaaS copywriter. Answer with JSON only. Do not use tools.');
        if (r.error) continue;
        try { const s = r.text; fields = JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)); break; } catch (e) { fields = null; }
      }
      const id = `${process.env.TAG ? 'h' : cond === 'grounded' ? 'g' : 'n'}-${persona.id.replace('PER-', '').toLowerCase()}-${ch.id}`;
      out.push({ id, cond, persona: persona.id, channel: ch.id, type: ch.type, reach: ch.reach[persona.id], fields, text: fields ? T.compose(ch, fields) : null,
        gen: { model, cost: r.cost, ms: r.ms, attempts, at: new Date().toISOString(), sot: cond === 'grounded' ? sot.meta.version : null, prompt_chars: prompt.length }, error: r.error || null });
      process.stderr.write(`${id} ${fields ? 'ok' : 'ERR'}\n`);
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  out.sort((a, b) => a.id.localeCompare(b.id));
  fs.writeFileSync(`runs/gen-${cond}${process.env.TAG||''}.json`, JSON.stringify({ cond, model, tower: T.TOWER_VERSION, sot: sot.meta.version, at: new Date().toISOString(), variants: out }, null, 1));
  console.log('saved', out.length);
})();
