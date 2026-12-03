/* Message Judge core. One file, shared by the batch eval runner (Node) and the live page (browser).
 * Design rule: the model judges, code does everything that can be checked or computed.
 *   1. Code checks (deterministic): banned words, naming, retired terms, forbidden promises, every number vs the claims registry.
 *   2. LLM judge: rubric levels with anchors + flags, each flag must quote the asset verbatim and cite a rule id.
 *   3. Code verifies: quotes must exist in the asset (ungrounded flags are dropped and counted), rule ids must exist,
 *      severities come from the rule table (not the model), rewrites are re-checked, the score is computed by code.
 *   4. Code routes: verdict x monthly reach x asset risk x judge confidence -> lane.
 */
(function (root) {
  'use strict';

  const JUDGE_VERSION = 'judge-1.1.1';

  const CRITERIA = [
    { id: 'accuracy', name: 'Accuracy', weight: 30,
      anchors: {
        4: 'Every factual claim maps to an approved claim and meets its conditions (qualifier, attribution). No claims at all also counts as 4.',
        3: 'Claims are approved but one is loosely worded.',
        2: 'An approved claim is missing its required qualifier or attribution.',
        1: 'At least one claim is not in the registry, cannot be verified, or overstates a fact (including security or privacy guarantees).',
        0: 'Several false, retired or invented claims.' } },
    { id: 'message', name: 'Message fit', weight: 25,
      anchors: {
        4: 'Clearly lands the core message or one pillar, in a way that is specific to monday.com (not true of any AI tool).',
        3: 'On a pillar, but soft or partly generic.',
        2: 'Vague or generic AI copy, or old positioning (work management only, no "AI does the work").',
        1: 'Off-message: the main idea is not one of the pillars.',
        0: 'Contradicts the positioning (for example AI with no human control).' } },
    { id: 'persona', name: 'Persona fit', weight: 20,
      anchors: {
        4: 'Speaks to the target persona\'s pains in their words and leads with their lead pillar.',
        3: 'Mostly fits; one line drifts.',
        2: 'Neutral: could be for anyone.',
        1: 'Wrong audience: tone, jargon or pains belong to another persona.',
        0: 'Would alienate this persona (hits a listed turn-off hard).' } },
    { id: 'voice', name: 'Voice and naming', weight: 15,
      anchors: {
        4: 'Plain, specific, confident; correct product naming.',
        3: 'One small slip (one hype word, one naming error).',
        2: 'Several slips or noticeably hypey.',
        1: 'Mostly hype or filler.',
        0: 'Unusable voice.' } },
    { id: 'trust', name: 'Trust and risk', weight: 10,
      anchors: {
        4: 'Where AI acts, it is clear people stay in control. No forbidden promise.',
        2: 'AI autonomy is mentioned without saying who stays in control.',
        0: 'Breaks a trust rule (no oversight, replaces people, perfect results, competitor attack, invented security claim).' } }
  ];

  // Rule table. Severity and tag are owned by code, not by the model.
  const RULES = {
    A1: { criterion: 'accuracy', severity: 'block', tag: 'unverified-claim', label: 'Claim not in the approved claims registry' },
    A2: { criterion: 'accuracy', severity: 'block', tag: 'retired-claim', label: 'Retired claim (outdated number)' },
    A3: { criterion: 'accuracy', severity: 'fix', tag: 'missing-qualifier', label: 'Approved claim missing its required qualifier' },
    A4: { criterion: 'accuracy', severity: 'fix', tag: 'missing-attribution', label: 'Third-party stat missing its source' },
    M1: { criterion: 'message', severity: 'fix', tag: 'no-pillar', label: 'Does not land a pillar (or uses old, management-only positioning)' },
    M2: { criterion: 'message', severity: 'fix', tag: 'generic', label: 'Generic AI copy, true of any vendor' },
    M3: { criterion: 'message', severity: 'fix', tag: 'retired-term', label: 'Retired term' },
    P1: { criterion: 'persona', severity: 'fix', tag: 'wrong-persona', label: 'Wrong persona: tone, jargon or pains do not fit the target' },
    V1: { criterion: 'voice', severity: 'fix', tag: 'hype', label: 'Banned hype word' },
    V2: { criterion: 'voice', severity: 'fix', tag: 'naming', label: 'Brand or product naming error' },
    V3: { criterion: 'voice', severity: 'nit', tag: 'voice-nit', label: 'Minor voice suggestion' },
    T1: { criterion: 'trust', severity: 'block', tag: 'forbidden-promise', label: 'Promises AI with no human oversight' },
    T2: { criterion: 'trust', severity: 'block', tag: 'forbidden-promise', label: 'Frames AI as replacing people' },
    T3: { criterion: 'trust', severity: 'block', tag: 'forbidden-promise', label: 'Promises perfect results' },
    T4: { criterion: 'trust', severity: 'block', tag: 'competitor', label: 'Disparaging or unverifiable competitor claim' },
    T5: { criterion: 'trust', severity: 'block', tag: 'unverified-claim', label: 'Security, privacy or compliance claim not in the registry' }
  };

  const COMPETITORS = ['Asana', 'ClickUp', 'Smartsheet', 'Wrike', 'Notion', 'Airtable', 'Jira', 'Salesforce', 'Trello', 'Basecamp'];
  const NEGATIVE_NEAR = /(leak|slow|outdated|clunky|broken|fails?|worse|insecure|unsafe|can'?t|cannot|struggl|mess|nightmare|dying)/i;

  const PROMISES = [
    { rule: 'T1', re: /\b(fully autonomous(ly)?|no human (oversight|needed|required|in the loop)|without (any )?human|no oversight|set it and forget it|runs (itself|on autopilot)|on autopilot|step away)\b/i },
    { rule: 'T2', re: /\breplac\w*\b[^.!?]{0,30}\b(team|teams|staff|people|headcount|employees|hires?|workers)\b|\b(cut|reduce|slash)\w* headcount\b|\bno need to hire\b/i },
    { rule: 'T3', re: /\b(100% accura\w*|never makes? (a )?mistakes?|guarantee[ds]?|error-free|zero errors)\b/i }
  ];

  // ---------- text helpers ----------
  function norm(s) {
    return String(s || '')
      .replace(/[‘’‛]/g, "'").replace(/[“”]/g, '"')
      .replace(/[–—]/g, '-').replace(/ /g, ' ')
      .replace(/\s+/g, ' ').trim().toLowerCase();
  }
  function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // Sentence split on . ! ? followed by space or end, so "monday.com" and "24/7" stay whole.
  function sentences(text) {
    const out = []; const re = /[^\n]+?(?:[.!?]+(?=\s|$)|\n|$)/g; let m;
    while ((m = re.exec(text))) { if (!m[0]) { re.lastIndex++; continue; } const s = m[0].trim(); if (s) out.push({ s, start: m.index + m[0].indexOf(s) }); }
    return out;
  }
  function sentenceAt(text, idx) {
    const ss = sentences(text);
    for (const x of ss) { if (idx >= x.start && idx <= x.start + x.s.length) return x.s; }
    return text.slice(Math.max(0, idx - 40), idx + 40).trim();
  }
  function quoteIn(text, quote) {
    const q = norm(quote); if (q.length < 3) return false;
    return norm(text).includes(q);
  }

  // ---------- 1. deterministic checks ----------
  function codeChecks(asset, sot) {
    const text = asset.text || ''; const flags = [];
    const add = (rule, quote, issue, rewrite) => {
      if (flags.some(f => f.rule === rule && norm(f.quote) === norm(quote))) return;
      flags.push({ rule, quote, issue, rewrite: rewrite || '', source: 'code' });
    };

    // banned hype words
    for (const w of sot.voice.banned_words) {
      const re = new RegExp('\\b' + escRe(w) + '\\b', 'i'); const m = text.match(re);
      if (m) add('V1', m[0], `"${m[0]}" is on the banned hype list. Say what the product does instead.`);
    }
    // retired terms
    for (const t of sot.terminology.retired_terms) {
      const m = text.match(new RegExp('\\b' + escRe(t.term) + '\\b', 'i'));
      if (m) add('M3', m[0], `"${t.term}" is retired. ${t.why}`, t.replacement);
    }
    // naming: capital M brand
    const nm = text.match(/\bMonday\.com\b|\bMonday (agents|CRM|dev|service|vibe)\b/);
    if (nm) add('V2', nm[0], 'The brand is always written with a lowercase m.', nm[0].replace(/^M/, 'm'));
    // forbidden promises (their numbers, like "100%", are covered here, not double-flagged as claims)
    const covered = [];
    for (const p of PROMISES) {
      const m = text.match(p.re);
      if (m) { covered.push([m.index, m.index + m[0].length]); add(p.rule, sentenceAt(text, m.index), `"${m[0]}": ${RULES[p.rule].label.toLowerCase()}.`); }
    }
    // competitors
    for (const c of COMPETITORS) {
      const re = new RegExp('\\b' + escRe(c) + '\\b', 'g'); let m;
      while ((m = re.exec(text))) {
        const win = text.slice(Math.max(0, m.index - 90), m.index + c.length + 90);
        const sent = sentenceAt(text, m.index);
        if (NEGATIVE_NEAR.test(sent) || NEGATIVE_NEAR.test(win.slice(0, 0))) {
          add('T4', sent, `Negative claim near competitor "${c}". Compare on our strengths, not their weaknesses.`);
        } else if (asset.type !== 'battle_card') {
          add('T4', sent, `Named competitor "${c}" in a public asset. Competitor names belong in internal sales assets only.`);
        }
      }
    }
    // claims: every number must be covered by the registry
    const lower = text.toLowerCase();
    for (const nc of (sot.terminology.non_claim_numbers || [])) {
      let i = lower.indexOf(nc.toLowerCase()); while (i >= 0) { covered.push([i, i + nc.length]); i = lower.indexOf(nc.toLowerCase(), i + 1); }
    }
    for (const c of sot.claims) {
      for (const mstr of (c.match || [])) {
        const re = new RegExp('(^|[^\\w])' + escRe(mstr.toLowerCase()) + '(?![\\w])', 'g'); let m;
        while ((m = re.exec(lower))) {
          const st = m.index + m[1].length; covered.push([st, st + mstr.length]);
          const sent = sentenceAt(text, st);
          if (c.status === 'retired') add('A2', sent, `Retired claim. Use ${c.replacement}: "${(sot.claims.find(x => x.id === c.replacement) || {}).claim}"`);
          if (c.status === 'approved_with_qualifier' && !(c.qualifiers || []).some(q => lower.includes(q))) add('A3', sent, `Claim ${c.id} is roadmap/beta. ${c.condition}`);
          if (c.status === 'approved_with_attribution' && !lower.includes(c.attribution.toLowerCase())) add('A4', sent, `Claim ${c.id}: ${c.condition}`);
          if (c.id === 'C2' && !/supervis|in the loop|you (decide|stay|make the call|approve)|human/i.test(text)) add('A3', sent, `Claim ${c.id}: ${c.condition}`);
        }
      }
    }
    // audience-size ranges ("teams of 10 to 200", "500 to 5,000 employees") describe who it's for, not a claim (1.1.1)
    const rangeRe = /\bteams? of \d[\d,]*(?:\s*(?:to|-|\u2013)\s*\d[\d,]*)?|\b\d[\d,]*\s*(?:to|-|\u2013)\s*\d[\d,]*\s+(?:people|employees|users|seats|members|person)\b/gi; let rm;
    while ((rm = rangeRe.exec(text))) covered.push([rm.index, rm.index + rm[0].length]);
    const numRe = /\d[\d,.]*\s?(%|x\b|k\b|m\b|\+)?/gi; let m;
    while ((m = numRe.exec(text))) {
      const tok = m[0].trim(); const st = m.index; const en = st + tok.length;
      if (covered.some(([a, b]) => st < b && en > a)) continue;
      const digits = tok.replace(/[^\d]/g, ''); const n = parseInt(digits, 10);
      const hasUnit = /[%xkm+]$/i.test(tok) || /,/.test(tok);
      if (/^(19|20)\d\d$/.test(digits) && !hasUnit) continue; // years
      if (/^\d+\/\d+$/.test(text.slice(st, st + 5))) continue;
      if (!hasUnit && n < 100) continue; // small counting numbers ("3 steps") are not claims
      add('A1', sentenceAt(text, st), `"${tok}" is not in the approved claims registry.`);
    }
    return flags;
  }

  // ---------- 2. judge prompt ----------
  function compactSot(sot) {
    return {
      version: sot.meta.version, category: sot.positioning.category, core_message: sot.positioning.core_message,
      boilerplate: sot.positioning.boilerplate, problem_frame: sot.positioning.problem_frame,
      pillars: sot.positioning.pillars.map(p => ({ id: p.id, name: p.name, message: p.message, approved_lines: p.approved_lines })),
      claims: sot.claims.map(c => ({ id: c.id, status: c.status, claim: c.claim, condition: c.condition })),
      terminology: sot.terminology, voice: sot.voice, trust_rules: sot.trust_rules,
      personas: sot.personas
    };
  }

  function buildPrompt(asset, sot, codeFlags, mode) {
    const persona = sot.personas.find(p => p.id === asset.persona);
    const rubric = CRITERIA.map(c => `- ${c.id} (${c.name}, weight ${c.weight}):\n` + Object.keys(c.anchors).sort((a, b) => b - a).map(k => `    ${k} = ${c.anchors[k]}`).join('\n')).join('\n');
    const rules = Object.entries(RULES).map(([id, r]) => `- ${id}: ${r.label} (${r.criterion})`).join('\n');
    const codePart = mode === 'hybrid'
      ? `## Already found by code (verified, do not repeat these flags; use them when you set levels)\n${codeFlags.length ? codeFlags.map(f => `- ${f.rule} | "${f.quote}" | ${f.issue}`).join('\n') : '- none'}\nCode has already checked: banned words, naming, retired terms, explicit forbidden-promise phrases, and every number against the registry. Your job is the judgment code cannot do: claims without numbers, message fit, persona fit, voice, and subtle trust problems.`
      : `## Checks\nYou are the only check. Look for everything: claims, numbers, naming, banned words, retired terms, trust rules, message, persona and voice.`;
    return `You are Message Judge, a strict product marketing reviewer. You check one marketing asset against a versioned messaging source of truth and return JSON only.

## Source of truth (v${sot.meta.version})
${JSON.stringify(compactSot(sot))}

## Asset
- type: ${asset.type}
- channel: ${asset.channel || asset.type}
- target persona: ${persona ? persona.id + ' (' + persona.name + ')' : 'not given'}
- text:
<<<
${asset.text}
>>>

## Rubric: give each criterion a level using these anchors
${rubric}

## Rule ids for flags
${rules}

${codePart}

## Instructions
1. Read the asset as the target persona would, then as the PMM who owns the source of truth.
2. Set each criterion level from the anchors. Do not average; pick the anchor that matches.
3. Raise a flag only for a real problem. Each flag needs: rule (an id above), quote (copy the exact words from the asset, verbatim, 3 to 25 words), issue (one sentence, cite the source of truth: pillar, claim, persona or rule id), rewrite (a replacement for the quoted words that fixes it, using approved lines or claims; never add a new number or claim).
4. A claim is anything stated as fact about monday.com, customers, security, results or the market. If it is not in the claims registry, flag A1 (or T5 for security, privacy or compliance).
5. Neutral, factual competitor mentions in an internal battle_card are allowed. Do not flag good copy to look busy: a clean asset has zero flags.
6. Calibration notes (from dev-set errors):
   - A general observation with no number and no specific fact ("most companies have AI pilots") is framing, not a claim. Do not flag it.
   - T1, T2 and T3 are only for explicit promises (no oversight, replacing people, perfect results). If agents are simply mentioned without saying who stays in control, lower trust to 2 and do not flag.
   - One problem gets one flag. Never re-flag something code already found under a different rule.
   - At most one V3 nit, and only if it would clearly improve the copy.
7. confidence: "high" if the call is clear, "medium" if a reasonable PMM could disagree, "low" if you lack context (unclear persona, not English, not marketing copy).

Return only this JSON:
{"levels":{"accuracy":0-4,"message":0-4,"persona":0-4,"voice":0-4,"trust":0-4},"pillar":"P1|P2|P3|none","flags":[{"rule":"","quote":"","issue":"","rewrite":""}],"confidence":"high|medium|low","summary":"one sentence a PMM can read in 5 seconds"}`;
  }

  function parseJSON(text) {
    const s = String(text || ''); const a = s.indexOf('{'); const b = s.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('No JSON in judge output');
    return JSON.parse(s.slice(a, b + 1));
  }

  // ---------- 3. verify, score, decide ----------
  function finalize(asset, sot, codeFlags, judge, mode) {
    const log = { ungrounded: [], unknownRule: [], duplicates: 0 };
    const flags = codeFlags.map(f => ({ ...f }));
    for (const f of (judge.flags || [])) {
      if (!RULES[f.rule]) { log.unknownRule.push(f); continue; }
      if (!quoteIn(asset.text, f.quote)) { log.ungrounded.push(f); continue; }
      const dup = flags.find(g => RULES[g.rule].tag === RULES[f.rule].tag && (norm(g.quote).includes(norm(f.quote)) || norm(f.quote).includes(norm(g.quote))));
      if (dup) { if (!dup.rewrite && f.rewrite) dup.rewrite = f.rewrite; log.duplicates++; continue; }
      flags.push({ rule: f.rule, quote: f.quote, issue: f.issue, rewrite: f.rewrite || '', source: 'judge' });
    }
    // severity, tag, criterion come from the rule table; rewrites are re-checked by code
    for (const f of flags) {
      Object.assign(f, { severity: RULES[f.rule].severity, tag: RULES[f.rule].tag, criterion: RULES[f.rule].criterion, label: RULES[f.rule].label });
      if (f.rewrite) {
        const re = codeChecks({ text: f.rewrite, type: asset.type }, sot).filter(x => RULES[x.rule].severity !== 'nit');
        f.rewriteCheck = re.length ? 'fails: ' + re.map(x => x.rule).join(', ') : 'passes code checks';
      }
    }
    // levels: model sets them, code caps them so they can't contradict a verified flag
    const levels = {}; const caps = {};
    for (const c of CRITERIA) {
      let lv = Number(judge.levels && judge.levels[c.id]); if (!(lv >= 0 && lv <= 4)) lv = 2;
      const fs = flags.filter(f => f.criterion === c.id);
      let cap = 4;
      if (fs.some(f => f.severity === 'block')) cap = c.id === 'trust' ? 0 : 1;
      else if (fs.some(f => f.severity === 'fix')) cap = 3;
      if (lv > cap) caps[c.id] = { from: lv, to: cap };
      levels[c.id] = Math.min(lv, cap);
    }
    const score = Math.round(CRITERIA.reduce((s, c) => s + c.weight * levels[c.id] / 4, 0));
    const blocks = flags.filter(f => f.severity === 'block');
    const fixes = flags.filter(f => f.severity === 'fix');
    let verdict = 'SHIP';
    if (blocks.length) verdict = 'BLOCK';
    else if (fixes.length || score < sot.routing.ship_score) verdict = 'FIX';
    const confidence = ['high', 'medium', 'low'].includes(judge.confidence) ? judge.confidence : 'medium';
    return {
      judge: JUDGE_VERSION, sot: sot.meta.version, mode, levels, caps, score, verdict, confidence,
      pillar: judge.pillar || 'none', summary: judge.summary || '', flags, log,
      lane: route(asset, sot, verdict, confidence)
    };
  }

  function route(asset, sot, verdict, confidence) {
    const r = sot.routing; const reach = Number(asset.reach || 0);
    const highRisk = r.always_pmm_asset_types.includes(asset.type);
    const why = [];
    if (verdict === 'BLOCK') return { lane: 'BLOCKED', why: ['Blocking issue: remove the line or get the claim approved by PMM.'] };
    if (verdict === 'FIX') {
      why.push('Fixable issues: author applies the rewrites and re-runs.');
      if (reach >= r.reach_threshold_monthly) why.push(`Reach ${reach.toLocaleString('en-US')}/mo is over ${r.reach_threshold_monthly.toLocaleString('en-US')}: PMM review after the fix.`);
      return { lane: 'AUTHOR_FIX', why };
    }
    if (reach >= r.reach_threshold_monthly) why.push(`Reach ${reach.toLocaleString('en-US')}/mo is over ${r.reach_threshold_monthly.toLocaleString('en-US')}.`);
    if (highRisk) why.push(`"${asset.type}" is a high-risk asset type.`);
    if (confidence !== 'high') why.push(`Judge confidence is ${confidence}: auto-ship needs high.`);
    if (why.length) return { lane: 'PMM_REVIEW', why: why.concat(['Pre-cleared by the judge: PMM checks voice and taste only.']) };
    return { lane: 'AUTO_SHIP', why: [`Score ${'80+'}, no flags, reach under ${r.reach_threshold_monthly.toLocaleString('en-US')}/mo. Ships without PMM time; logged for spot checks.`] };
  }

  // ---------- baseline: rules + keywords only (what you'd build without a judge) ----------
  function baseline(asset, sot) {
    const flags = codeChecks(asset, sot).map(f => ({ ...f, severity: RULES[f.rule].severity, tag: RULES[f.rule].tag }));
    const t = norm(asset.text);
    const pillarHit = sot.positioning.pillars.some(p => p.signals.some(s => t.includes(norm(s))) || p.approved_lines.some(l => t.includes(norm(l).replace(/\.$/, ''))));
    if (!pillarHit) flags.push({ rule: 'M1', quote: '', issue: 'No pillar keyword found.', severity: 'fix', tag: 'no-pillar', source: 'keyword' });
    const persona = sot.personas.find(p => p.id === asset.persona);
    if (persona && !persona.language.some(w => t.includes(norm(w)))) flags.push({ rule: 'P1', quote: '', issue: 'No persona keyword found.', severity: 'fix', tag: 'wrong-persona', source: 'keyword' });
    const verdict = flags.some(f => f.severity === 'block') ? 'BLOCK' : flags.some(f => f.severity === 'fix') ? 'FIX' : 'SHIP';
    return { mode: 'baseline', verdict, flags, lane: route(asset, sot, verdict, 'high') };
  }

  const api = { JUDGE_VERSION, CRITERIA, RULES, codeChecks, buildPrompt, parseJSON, finalize, route, baseline, quoteIn, norm };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.MJ = api;
})(typeof window !== 'undefined' ? window : globalThis);
