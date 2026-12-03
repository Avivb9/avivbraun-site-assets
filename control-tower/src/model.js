// judge-core.js and tower-core.js load as plain scripts (see index.html), byte-identical to the pipeline copies.
import bundle from './data/bundle.json';
import evals from './data/evals.json';
import sot from './data/source-of-truth.json';

export const MJ = window.MJ;
export const T = window.TOWER;
export { bundle, evals, sot };

export const PERSONAS = sot.personas;
export const CHANNELS = T.CHANNELS;
export const LANES = {
  AUTO_SHIP: { label: 'Auto-ship', color: 'var(--ship)', desc: 'Ships with no PMM time' },
  PMM_REVIEW: { label: 'PMM review', color: 'var(--pmm)', desc: 'Pre-cleared; PMM checks voice and taste' },
  AUTHOR_FIX: { label: 'Back to author', color: 'var(--fix)', desc: 'Generator gets quoted flags and rewrites' },
  BLOCKED: { label: 'Blocked', color: 'var(--block)', desc: 'Cannot ship until the line is removed' }
};
export const LANE_ORDER = ['AUTO_SHIP', 'PMM_REVIEW', 'AUTHOR_FIX', 'BLOCKED'];
export const personaShort = id => ({ 'PER-OPS': 'Ops / PMO lead', 'PER-IT': 'IT & security', 'PER-TEAM': 'Team lead' }[id] || id);
export const fmtReach = n => n >= 1000 ? (n / 1000).toFixed(n % 1000 && n < 10000 ? 1 : 0).replace('.0', '') + 'K' : String(n);
export const fmtUsd = n => '$' + (n || 0).toFixed(n < 0.1 ? 3 : 2);
export const pct = (a, b) => b ? Math.round((100 * a) / b) : 0;

// Which result counts for a variant at a given stage.
export function current(v, stage) {
  if (stage === 'revised' && v.revision) return { r: v.revision.judge, text: v.revision.text, fields: v.revision.fields, revised: true };
  return { r: v.judge, text: v.text, fields: v.fields, revised: false };
}
export function laneOf(v, stage, policy) {
  const { r } = current(v, stage);
  return T.route(r.verdict, v.reach, v.type, r.confidence, sot, policy.threshold, policy.minConf);
}
export function variantsFor(gen) {
  return bundle.variants.filter(v => v.cond === gen);
}
export function cellVariant(gen, persona, channel) {
  return bundle.variants.find(v => v.cond === gen && v.persona === persona && v.channel === channel);
}

// ---------- audit trail (derived from the saved run records, plus this browser's PMM decisions) ----------
export function auditFor(v, policy, decisions) {
  const ev = [];
  const runAt = v.set === 'heldout' ? '2026-12-03T14:57Z' : '2026-12-03T14:55Z';
  ev.push({ at: v.gen.at, actor: v.gen.model, kind: 'generate', text: `Draft 1 generated ${v.cond === 'grounded' ? `from context pack (SoT ${v.gen.sot})` : 'with no source of truth (naive prompt)'}`, meta: `sha ${v.textHash} · ${fmtUsd(v.gen.cost)} · ${(v.gen.ms / 1000).toFixed(1)}s` });
  const j = v.judge;
  const code = j.flags.filter(f => f.source === 'code').length;
  ev.push({ at: runAt, actor: 'code', kind: 'check', text: `Code checks: ${code} flag${code === 1 ? '' : 's'} (claims registry, banned words, naming, promises). Channel checks: ${j.chFlags.length} flag${j.chFlags.length === 1 ? '' : 's'}.`, meta: `${j.judgeVersion} · ${bundle.versions.tower}` });
  ev.push({ at: runAt, actor: 'judge', kind: 'judge', text: `Judge: ${j.verdict}, score ${j.score}, confidence ${j.confidence}. ${j.log.ungrounded ? j.log.ungrounded + ' ungrounded flag(s) dropped.' : 'All flags quote the asset verbatim.'}`, meta: `${fmtUsd(j.cost)} · ${(j.ms / 1000).toFixed(1)}s · attempt ${j.attempts}` });
  if (v.revision) {
    const rj = v.revision.judge;
    ev.push({ at: '2026-12-03T14:58Z', actor: v.gen.model, kind: 'revise', text: `Auto-revision 1 of 1: ${v.revision.issuesSent} quoted issue(s) sent back with the context pack`, meta: `sha ${v.revision.textHash} · ${fmtUsd(v.revision.gen.cost)}` });
    ev.push({ at: '2026-12-03T14:58Z', actor: 'judge', kind: 'judge', text: `Re-judge: ${rj.verdict}, score ${rj.score}, confidence ${rj.confidence}`, meta: `${fmtUsd(rj.cost)} · ${(rj.ms / 1000).toFixed(1)}s` });
  }
  const stage = v.revision ? 'revised' : 'draft';
  const lane = laneOf(v, stage, policy);
  ev.push({ at: 'now', actor: 'router', kind: 'route', text: `Routed to ${LANES[lane.lane].label}: ${lane.why[0]}`, meta: `reach line ${policy.threshold.toLocaleString('en-US')} · confidence floor ${policy.minConf}` });
  for (const d of (decisions[v.id] || [])) ev.push({ at: d.at, actor: 'PMM (you)', kind: 'decision', text: `${d.action}${d.reason ? ': ' + d.reason : ''}`, meta: 'saved in this browser' });
  return ev;
}

// ---------- blast radius: re-run code checks under a proposed source of truth ----------
export const PROPOSALS = [
  { id: 'retire-c2', title: 'Retire the "24/7" claim (C2)', why: 'Legal asks to stop the 24/7 line until the supervision wording is reviewed.', change: { op: 'retire_claim', claim: 'C2', replacement: 'C7' } },
  { id: 'term-ai-agents', title: 'Retire "AI agents", use "monday agents"', why: 'Naming standard for the launch: one product name everywhere.', change: { op: 'retire_term', term: 'AI agents', replacement: 'monday agents', why: 'Launch naming standard (proposed SoT 1.1.0).' } },
  { id: 'ban-teammate', title: 'Ban "teammate" for agents', why: 'Headcount-adjacent framing. Agents act, people lead.', change: { op: 'ban_word', word: 'teammate' } }
];
export function blastRadius(selected, stage, policy) {
  const props = PROPOSALS.filter(p => selected.includes(p.id));
  if (!props.length) return [];
  const next = T.applyProposal(sot, { version: '1.1.0-proposed', changes: props.map(p => p.change) });
  const out = [];
  for (const v of bundle.variants.filter(x => x.cond === 'grounded')) { // the Tower's own output
    const c = current(v, stage);
    const lane = laneOf(v, stage, policy).lane;
    if (lane === 'BLOCKED' || lane === 'AUTHOR_FIX') continue; // only assets that are live or about to be
    const asset = { text: c.text, persona: v.persona, type: v.type, reach: v.reach };
    const key = f => f.rule + '|' + MJ.norm(f.quote);
    const before = new Set(MJ.codeChecks(asset, sot).map(key));
    const added = MJ.codeChecks(asset, next).filter(f => !before.has(key(f)));
    if (added.length) {
      const sev = added.some(f => MJ.RULES[f.rule].severity === 'block') ? 'block' : 'fix';
      out.push({ v, lane, added, sev, text: c.text });
    }
  }
  return out.sort((a, b) => b.v.reach - a.v.reach);
}

// ---------- tests that run in the browser on every load ----------
export function runUnitTests() {
  const lnk = (ch, p) => T.trackedLink(T.getChannel(ch), p);
  const tests = [
    { name: 'Tracked link passes the UTM check', run: () => T.channelChecks('linkedin_ad', 'PER-IT', { intro: 'x', headline: 'y', cta: 'Go now', link: lnk('linkedin_ad', 'PER-IT') }).length === 0 },
    { name: 'Wrong utm_medium is caught', run: () => T.channelChecks('linkedin_ad', 'PER-IT', { intro: 'x', headline: 'y', cta: 'Go', link: lnk('linkedin_ad', 'PER-IT').replace('paid_social', 'social') }).some(f => f.rule === 'CH3') },
    { name: 'Missing link in an email is caught', run: () => T.channelChecks('nurture_email', 'PER-OPS', { subject: 'Hi', body: 'No link here', cta: 'Read' }).some(f => f.rule === 'CH3') },
    { name: 'Off-domain link is caught', run: () => T.channelChecks('nurture_email', 'PER-OPS', { subject: 'Hi', body: 'See https://example.com/?utm_source=nurture', cta: 'Read' }).some(f => f.rule === 'CH4') },
    { name: 'Under 10% over the limit is only a nit', run: () => { const f = T.channelChecks('in_app', 'PER-TEAM', { banner: 'x'.repeat(95), cta: 'Go' }); return f.length === 1 && f[0].severity === 'nit'; } },
    { name: '30%+ over the limit is a fix', run: () => T.channelChecks('in_app', 'PER-TEAM', { banner: 'x'.repeat(130), cta: 'Go' }).some(f => f.rule === 'CH1' && f.severity === 'fix') },
    { name: 'Channel fix downgrades a judge SHIP to FIX', run: () => T.gate({ verdict: 'SHIP' }, [{ severity: 'fix' }], sot) === 'FIX' },
    { name: 'Channel nit never changes the verdict', run: () => T.gate({ verdict: 'SHIP' }, [{ severity: 'nit' }], sot) === 'SHIP' },
    { name: 'A judge BLOCK is never softened', run: () => T.gate({ verdict: 'BLOCK' }, [], sot) === 'BLOCK' },
    { name: 'Under the reach line + high confidence = auto-ship', run: () => T.route('SHIP', 4999, 'email', 'high', sot).lane === 'AUTO_SHIP' },
    { name: 'At the reach line = PMM review', run: () => T.route('SHIP', 5000, 'email', 'high', sot).lane === 'PMM_REVIEW' },
    { name: 'Medium confidence never auto-ships (policy 1.1)', run: () => T.route('SHIP', 100, 'email', 'medium', sot).lane === 'PMM_REVIEW' },
    { name: 'Battle cards always go to PMM, any reach', run: () => T.route('SHIP', 50, 'battle_card', 'high', sot).lane === 'PMM_REVIEW' },
    { name: 'Retiring a claim blocks copy that uses it', run: () => { const s = T.applyProposal(sot, { version: 't', changes: [{ op: 'retire_claim', claim: 'C2', replacement: 'C7' }] }); return MJ.codeChecks({ text: 'Agents work 24/7, under human supervision.' }, s).some(f => f.rule === 'A2'); } },
    { name: 'An invented stat is blocked by code', run: () => MJ.codeChecks({ text: 'Teams save 37% of their week.' }, sot).some(f => f.rule === 'A1') }
  ];
  return tests.map(t => { let pass = false, err = null; try { pass = !!t.run(); } catch (e) { err = e.message; } return { name: t.name, pass, err }; });
}

// ---------- local persistence (per viewer; never required) ----------
export function load(key, fallback) { try { const v = localStorage.getItem('ct:' + key); return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; } }
export function save(key, val) { try { localStorage.setItem('ct:' + key, JSON.stringify(val)); } catch (e) {} }

// Highlight judge quotes inside a text (exact, case-insensitive match).
export function highlight(text, flags) {
  const spans = [];
  for (const f of flags) {
    if (!f.quote || f.quote.length < 3) continue;
    const q = f.quote.replace(/…$/, '');
    const i = text.toLowerCase().indexOf(q.toLowerCase());
    if (i >= 0) spans.push({ s: i, e: i + q.length, sev: f.severity });
  }
  spans.sort((a, b) => a.s - b.s);
  const merged = [];
  for (const sp of spans) { const last = merged[merged.length - 1]; if (last && sp.s < last.e) { last.e = Math.max(last.e, sp.e); if (sp.sev === 'block') last.sev = 'block'; } else merged.push({ ...sp }); }
  const parts = []; let p = 0;
  for (const m of merged) { if (m.s > p) parts.push({ t: text.slice(p, m.s) }); parts.push({ t: text.slice(m.s, m.e), sev: m.sev }); p = m.e; }
  if (p < text.length) parts.push({ t: text.slice(p) });
  return parts;
}
