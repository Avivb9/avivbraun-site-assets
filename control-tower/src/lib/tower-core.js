/* Personalization Control Tower core. One file, shared by the batch pipeline (Node) and the live page (browser).
 * The Tower adds what Message Judge does not own:
 *   1. Context packs: the exact slice of the source of truth each generator call sees (persona x channel).
 *   2. Channel checks (code): format limits, CTA, UTM link rules per channel.
 *   3. Gate: combines Message Judge's verdict with channel checks into one verdict.
 *   4. Routing by reach, with a movable threshold (the autonomy slider) and spot-check sampling.
 *   5. Blast radius: re-run code checks against a proposed source-of-truth change.
 * Message Judge (judge-core.js, pinned) stays the single judge. The Tower never re-implements its rules.
 */
(function (root) {
  'use strict';

  const TOWER_VERSION = 'tower-1.1.0';

  const CAMPAIGN = {
    id: 'ct_agents_q1',
    name: 'Put monday agents to work',
    goal: 'Turn Elevate \'26 awareness into trials of monday agents, one persona at a time.',
    core_message: 'AI does the work, you make the call.',
    base_url: 'https://monday.com/',
    note: 'Sample campaign built on the public positioning in the source of truth. Reach numbers are illustrative assumptions, not monday.com data.'
  };

  const CHANNELS = [
    { id: 'web_hero', name: 'Segment landing page hero', short: 'Web hero', type: 'landing_page', utm: null,
      fields: [{ k: 'headline', label: 'Headline', maxWords: 10 }, { k: 'subhead', label: 'Subhead', maxWords: 30 }, { k: 'cta', label: 'CTA button', maxWords: 4 }],
      spec: 'Headline (max 10 words), subhead (max 30 words), CTA button (2 to 4 words). No link: this is the page.',
      reach: { 'PER-OPS': 22000, 'PER-IT': 9500, 'PER-TEAM': 61000 } },
    { id: 'linkedin_ad', name: 'LinkedIn sponsored post', short: 'LinkedIn ad', type: 'ad', utm: { source: 'linkedin', medium: 'paid_social' },
      fields: [{ k: 'intro', label: 'Intro text', maxChars: 280 }, { k: 'headline', label: 'Headline', maxChars: 70 }, { k: 'cta', label: 'CTA button', maxWords: 4 }, { k: 'link', label: 'Link' }],
      spec: 'Intro text (max 280 characters), headline (max 70 characters), CTA button (2 to 4 words), link (use the exact tracked link given).',
      reach: { 'PER-OPS': 18000, 'PER-IT': 7200, 'PER-TEAM': 34000 } },
    { id: 'nurture_email', name: 'Nurture email (segment)', short: 'Nurture email', type: 'email', utm: { source: 'nurture', medium: 'email' },
      fields: [{ k: 'subject', label: 'Subject', maxChars: 60 }, { k: 'body', label: 'Body', maxWords: 120, needsLink: true }, { k: 'cta', label: 'CTA', maxWords: 5 }],
      spec: 'Subject line (max 60 characters), body (max 120 words, must include the exact tracked link once), CTA (2 to 5 words).',
      reach: { 'PER-OPS': 3800, 'PER-IT': 1900, 'PER-TEAM': 12500 } },
    { id: 'in_app', name: 'In-product banner (trial accounts)', short: 'In-app banner', type: 'in_product', utm: null,
      fields: [{ k: 'banner', label: 'Banner text', maxChars: 90 }, { k: 'cta', label: 'CTA', maxWords: 4 }],
      spec: 'Banner text (max 90 characters), CTA (2 to 4 words). No link.',
      reach: { 'PER-OPS': 2400, 'PER-IT': 1100, 'PER-TEAM': 4600 } },
    { id: 'sales_followup', name: 'Sales follow-up email (AE sends after a call)', short: 'Sales follow-up', type: 'sales_onepager', utm: { source: 'sales', medium: 'email' },
      fields: [{ k: 'subject', label: 'Subject', maxChars: 60 }, { k: 'body', label: 'Body', maxWords: 120, needsLink: true }],
      spec: 'Subject line (max 60 characters), body (max 120 words, written for an account executive to send after a discovery call, must include the exact tracked link once).',
      reach: { 'PER-OPS': 600, 'PER-IT': 250, 'PER-TEAM': 900 } },
    { id: 'battle_card', name: 'Battle card talk track (internal)', short: 'Battle card', type: 'battle_card', utm: null,
      fields: [{ k: 'positioning', label: 'Why monday (one line)', maxWords: 25 }, { k: 'points', label: 'Talk track (3 points)', maxWords: 90 }],
      spec: 'One-line "why monday" (max 25 words) and a 3-point talk track (max 90 words) for an AE facing this persona. Neutral, factual competitor mentions are allowed; never disparage.',
      reach: { 'PER-OPS': 140, 'PER-IT': 90, 'PER-TEAM': 160 } }
  ];

  const CH_RULES = {
    CH1: { severity: 'fix', tag: 'channel-length', label: 'Over the channel length limit (more than 10% over)' },
    CH1n: { severity: 'nit', tag: 'channel-length', label: 'Slightly over the length limit (within 10%): trim if you can' },
    CH2: { severity: 'fix', tag: 'channel-missing', label: 'Required field missing' },
    CH3: { severity: 'fix', tag: 'utm', label: 'Link missing or not tracked with the channel UTM' },
    CH4: { severity: 'fix', tag: 'utm', label: 'Link outside the campaign domain' }
  };

  const words = s => (String(s || '').trim().match(/\S+/g) || []).length;

  function trackedLink(channel, personaId) {
    if (!channel.utm) return null;
    const p = personaId.toLowerCase().replace('per-', '');
    return `${CAMPAIGN.base_url}?utm_source=${channel.utm.source}&utm_medium=${channel.utm.medium}&utm_campaign=${CAMPAIGN.id}&utm_content=${channel.id}_${p}`;
  }

  // The text Message Judge sees: fields joined with their labels, so quotes stay verbatim.
  function compose(channel, fields) {
    return channel.fields.filter(f => fields[f.k]).map(f => `${f.label}: ${fields[f.k]}`).join('\n');
  }

  function getChannel(id) { return CHANNELS.find(c => c.id === id); }

  // ---------- channel checks (deterministic) ----------
  function channelChecks(channelId, personaId, fields) {
    const ch = getChannel(channelId); const flags = [];
    const add = (rule, field, quote, issue) => flags.push({ rule, field, quote: quote || '', issue, ...CH_RULES[rule], source: 'tower' });
    for (const f of ch.fields) {
      const v = String(fields[f.k] || '').trim();
      if (!v) { add('CH2', f.k, '', `${f.label} is empty.`); continue; }
      // Over by more than 10% blocks the gate (fix); a small overage is a nit, because a PMM would not send it back for one word.
      const over = (n, max) => n > max * 1.1 ? 'CH1' : 'CH1n';
      if (f.maxWords && words(v) > f.maxWords) add(over(words(v), f.maxWords), f.k, v.split(/\s+/).slice(0, 8).join(' ') + '…', `${f.label} is ${words(v)} words; the limit is ${f.maxWords}.`);
      if (f.maxChars && v.length > f.maxChars) add(over(v.length, f.maxChars), f.k, v.slice(0, 50) + '…', `${f.label} is ${v.length} characters; the limit is ${f.maxChars}.`);
    }
    if (ch.utm) {
      const expected = trackedLink(ch, personaId);
      const all = Object.values(fields).join(' ');
      const links = all.match(/https?:\/\/[^\s)>\]"']+/g) || [];
      if (!links.length) add('CH3', 'link', '', `No link. Use the tracked link: ${expected}`);
      for (const l of links) {
        let u; try { u = new URL(l.replace(/[.,;]+$/, '')); } catch (e) { add('CH3', 'link', l, 'Link is not a valid URL.'); continue; }
        if (!/(^|\.)monday\.com$/.test(u.hostname)) { add('CH4', 'link', l, `Link points to ${u.hostname}, outside the campaign domain.`); continue; }
        const q = u.searchParams; const p = personaId.toLowerCase().replace('per-', '');
        const want = { utm_source: ch.utm.source, utm_medium: ch.utm.medium, utm_campaign: CAMPAIGN.id, utm_content: `${ch.id}_${p}` };
        const bad = Object.entries(want).filter(([k, v]) => q.get(k) !== v).map(([k, v]) => `${k} should be "${v}"${q.get(k) ? ` (is "${q.get(k)}")` : ' (missing)'}`);
        if (bad.length) add('CH3', 'link', l, 'UTM mismatch: ' + bad.join('; ') + '.');
      }
    }
    return flags;
  }

  // ---------- gate: Message Judge result + channel checks -> one verdict ----------
  function gate(judgeResult, chFlags, sot) {
    const order = { SHIP: 0, FIX: 1, BLOCK: 2 };
    let verdict = judgeResult.verdict;
    if (chFlags.some(f => f.severity === 'block')) verdict = 'BLOCK';
    else if (chFlags.some(f => f.severity === 'fix') && order[verdict] < 1) verdict = 'FIX';
    return verdict;
  }

  // ---------- routing with a movable threshold (the autonomy slider) ----------
  // minConfidence: the lowest judge confidence allowed to ship with no PMM. Tower policy 1.1 = 'high'
  // (set after the eval: the one problem asset that auto-shipped had medium confidence). Message Judge's default is 'medium'.
  function route(verdict, reach, type, confidence, sot, threshold, minConfidence) {
    const t = threshold == null ? sot.routing.reach_threshold_monthly : threshold;
    const minC = minConfidence || 'high';
    const rank = { low: 0, medium: 1, high: 2 };
    const highRisk = sot.routing.always_pmm_asset_types.includes(type);
    const why = [];
    const n = x => Number(x).toLocaleString('en-US');
    if (verdict === 'BLOCK') return { lane: 'BLOCKED', why: ['A blocking issue. It cannot ship until the line is removed or PMM approves the claim.'] };
    if (verdict === 'FIX') return { lane: 'AUTHOR_FIX', why: ['Fixable issues. The generator gets the quoted flags and rewrites, then the judge re-runs. No PMM time.'] };
    if (reach >= t) why.push(`Reach ${n(reach)}/mo is at or over the ${n(t)} line.`);
    if (highRisk) why.push(`"${type}" is a high-risk asset type: PMM always reviews.`);
    if (rank[confidence || 'medium'] < rank[minC]) why.push(`Judge confidence is ${confidence || 'medium'}; auto-ship needs ${minC}.`);
    if (why.length) return { lane: 'PMM_REVIEW', why: why.concat(['Pre-cleared by the judge, so PMM spends eyes on voice and taste only.']) };
    return { lane: 'AUTO_SHIP', why: [`Passed every check, reach ${n(reach)}/mo is under the ${n(t)} line. Ships with no PMM time; eligible for spot checks.`] };
  }

  // Deterministic spot-check sample: stable hash of the variant id, so the same assets are sampled on every load.
  function hash32(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function inSpotCheck(id, rate) { return (hash32(id) % 1000) / 1000 < rate; }

  // ---------- blast radius: which assets would change verdict under a proposed SoT change (code layer only) ----------
  function applyProposal(sot, proposal) {
    const s = JSON.parse(JSON.stringify(sot));
    for (const ch of proposal.changes) {
      if (ch.op === 'retire_claim') {
        const c = s.claims.find(x => x.id === ch.claim); if (c) { c.status = 'retired'; c.replacement = ch.replacement || 'C1'; }
      } else if (ch.op === 'ban_word') {
        s.voice.banned_words.push(ch.word);
      } else if (ch.op === 'retire_term') {
        s.terminology.retired_terms.push({ term: ch.term, replacement: ch.replacement, why: ch.why });
      }
    }
    s.meta.version = proposal.version; return s;
  }

  const api = { TOWER_VERSION, CAMPAIGN, CHANNELS, CH_RULES, getChannel, trackedLink, compose, channelChecks, gate, route, inSpotCheck, hash32, applyProposal, words };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TOWER = api;
})(typeof window !== 'undefined' ? window : globalThis);
