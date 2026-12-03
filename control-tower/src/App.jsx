import React, { useMemo, useState, useEffect, useCallback } from 'react';
import { MJ, T, bundle, evals, sot, PERSONAS, CHANNELS, LANES, LANE_ORDER, personaShort, fmtReach, fmtUsd, pct, current, laneOf, variantsFor, cellVariant, auditFor, load, save, highlight } from './model.js';
import { Evals } from './Evals.jsx';
import { SourceOfTruth } from './SourceOfTruth.jsx';
import { HowItWorks } from './HowItWorks.jsx';

const PORTFOLIO = 'https://avivbraun.com/?utm_source=control_tower&utm_medium=portfolio_tool&utm_campaign=job_search&utm_content=footer&utm_term=monday';
const TABS = [
  { id: 'board', label: 'Control board' },
  { id: 'queue', label: 'PMM queue' },
  { id: 'evals', label: 'Evals' },
  { id: 'sot', label: 'Source of truth' },
  { id: 'audit', label: 'Audit trail' },
  { id: 'how', label: 'How it works & limits' }
];
const GENS = [
  { id: 'grounded', label: 'With context pack', sub: 'Tower generator' },
  { id: 'naive', label: 'No context', sub: 'just ask AI' },
  { id: 'heldout', label: 'Held-out', sub: 'other model, no context' }
];

export function Chip({ lane, verdict, children, cls }) {
  const c = lane ? 'l-' + lane : verdict ? 'v-' + verdict : cls || 'c-neutral';
  return <span className={'chip ' + c}><span className="dot" />{children || (lane ? LANES[lane].label : verdict)}</span>;
}

function useHash() {
  const get = () => (location.hash.replace('#', '') || 'board').split('/')[0];
  const [tab, setTab] = useState(get);
  useEffect(() => { const f = () => setTab(get()); window.addEventListener('hashchange', f); return () => window.removeEventListener('hashchange', f); }, []);
  return [TABS.some(t => t.id === tab) ? tab : 'board', id => { location.hash = id; window.scrollTo({ top: 0 }); }];
}

export default function App() {
  const [tab, go] = useHash();
  const [intro, setIntro] = useState(() => !load('intro-seen', false));
  const [policy, setPolicy] = useState({ threshold: 5000, minConf: 'high' });
  const [gen, setGen] = useState('grounded');
  const [stage, setStage] = useState('revised');
  const [open, setOpen] = useState(null);
  const [decisions, setDecisions] = useState(() => load('decisions', {}));
  const [toast, setToast] = useState(null);

  const effStage = gen === 'heldout' ? 'draft' : stage;
  const vs = useMemo(() => variantsFor(gen), [gen]);
  const lanes = useMemo(() => Object.fromEntries(vs.map(v => [v.id, laneOf(v, effStage, policy)])), [vs, effStage, policy]);
  const queue = vs.filter(v => lanes[v.id].lane === 'PMM_REVIEW');
  const pending = queue.filter(v => !(decisions[v.id] || []).length);

  const decide = useCallback((id, action, reason) => {
    setDecisions(d => { const n = { ...d, [id]: [...(d[id] || []), { action, reason, at: new Date().toISOString() }] }; save('decisions', n); return n; });
    setToast(`${action} · logged to the audit trail`); setTimeout(() => setToast(null), 2200);
  }, []);
  const closeIntro = () => { setIntro(false); save('intro-seen', true); };
  useEffect(() => { const f = e => { if (e.key === 'Escape') { setOpen(null); if (intro) closeIntro(); } }; window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [intro]);
  useEffect(() => { document.body.style.overflow = intro || open ? 'hidden' : ''; }, [intro, open]);

  const openV = open && bundle.variants.find(v => v.id === open);
  return (
    <>
      {intro && <Intro onClose={closeIntro} onEvals={() => { closeIntro(); go('evals'); }} />}
      <header className="top">
        <div className="top-in">
          <div className="brand"><Logo /><div>Personalization Control Tower<small>Right message, right persona, right channel. Checked before it ships.</small></div></div>
          <div className="sp" />
          <div className="vchips">
            <span className="vchip" title={`judge-core sha256 ${bundle.versions.judgeSha}`}>{bundle.versions.judge}</span>
            <span className="vchip" title={`source of truth sha256 ${bundle.versions.sotSha}`}>SoT {bundle.versions.sot}</span>
            <span className="vchip">{bundle.versions.tower}</span>
            <span className="vchip sample" title="Built from monday.com public pages. Reach numbers are assumptions.">Sample data</span>
          </div>
          <button className="btn sm" onClick={() => setIntro(true)}>Intro</button>
        </div>
        <nav className="tabs" aria-label="Sections">
          {TABS.map(t => <button key={t.id} className={'tab' + (tab === t.id ? ' on' : '')} onClick={() => go(t.id)} aria-current={tab === t.id}>{t.label}{t.id === 'queue' && <span className="n">{pending.length}</span>}</button>)}
        </nav>
      </header>
      <main>
        {tab === 'board' && <Board {...{ vs, lanes, policy, setPolicy, gen, setGen, stage: effStage, setStage, open, setOpen }} />}
        {tab === 'queue' && <Queue {...{ vs, lanes, queue, decisions, decide, setOpen, gen, policy, stage: effStage }} />}
        {tab === 'evals' && <Evals setOpen={setOpen} />}
        {tab === 'sot' && <SourceOfTruth policy={policy} stage={effStage} setOpen={setOpen} />}
        {tab === 'audit' && <Audit {...{ policy, decisions, setOpen }} />}
        {tab === 'how' && <HowItWorks go={go} />}
      </main>
      <footer className="site-foot">
        <span>Built by <a href={PORTFOLIO} target="_blank" rel="noopener">Aviv Braun</a> as a portfolio tool. Uses Message Judge as its gate. Sample data from monday.com public pages; not affiliated with monday.com.</span>
        <span className="mono">built {bundle.builtAt.slice(0, 10)}</span>
      </footer>
      {openV && <Drawer v={openV} policy={policy} stage={openV.cond === 'heldout' ? 'draft' : effStage} decisions={decisions} decide={decide} onClose={() => setOpen(null)} />}
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}

function Logo({ size = 30 }) {
  return <span className="logo" style={{ width: size, height: size }}><svg width={size * .6} height={size * .6} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M12 3v3M12 18v3M3 12h3M18 12h3" stroke="#93b1ff" strokeWidth="2" strokeLinecap="round" />
    <circle cx="12" cy="12" r="5" stroke="#fff" strokeWidth="2" /><circle cx="12" cy="12" r="1.6" fill="#5c80ff" /></svg></span>;
}

/* ---------------- Intro slide ---------------- */
function Intro({ onClose, onEvals }) {
  const dev = evals.sets.dev.systems, ho = evals.sets.heldout.systems;
  const tw = dev.find(s => s.id === 'tower'), rules = dev.find(s => s.id === 'rules'), all = dev.find(s => s.id === 'review_all');
  const twH = ho.find(s => s.id === 'tower');
  const [g, n] = evals.ablation;
  return (
    <div className="intro" role="dialog" aria-modal="true" aria-label="About the Personalization Control Tower">
      <div className="wrap">
        <div className="kick"><Logo size={26} /> Personalization Control Tower <span>PMM AI builder portfolio</span><span>sample data</span></div>
        <h1>Personalization is free now. <em>Control is the job.</em></h1>
        <p className="lead">AI can write a version of every message for every persona and every channel. The hard part is knowing each one is right before it ships, without a PMM reading all of them. The Tower turns one core message into persona and channel variants, checks every one against the source of truth, and spends PMM eyes only where reach and risk are high.</p>
        <div className="cols">
          <div className="col"><h3>The PMM pain</h3><ul><li>"Who controls personalization at scale: right message, right user, right place?"</li><li>Checking AI output is the bottleneck, not writing it.</li><li>If review takes longer than writing, the tool failed.</li></ul></div>
          <div className="col"><h3>The system</h3>
            <div className="flow"><b>Context pack</b><i>→</i><b>Generate</b><i>→</i><b>Judge + channel checks</b><i>→</i><b>Revise once</b><i>→</i><b>Route by reach</b><i>→</i><b>Audit</b></div>
            <p style={{ marginTop: 10 }}>Under 5,000 monthly reach and high judge confidence: ships alone. Above it, PMM approves a pre-checked asset in minutes.</p></div>
          <div className="col"><h3>How I know it works</h3><p>54 real Claude-generated variants, labeled before the judge ran (by Claude acting as the PMM; pending PMM review), scored against 4 baselines, plus a held-out set from a different model. Every number on this page is reproducible from the saved runs.</p></div>
        </div>
        <div className="stats">
          <div className="stat"><div className="v">{tw.unsafeAutoShips + twH.unsafeAutoShips} of {tw.problemsStopped.of + twH.problemsStopped.of}</div><div className="k">problem assets that shipped with no human (dev + held-out)</div></div>
          <div className="stat"><div className="v">{n.key.BLOCK} → {g.key.BLOCK}</div><div className="k">must-block assets per 18 without vs with the context pack</div></div>
          <div className="stat"><div className="v">{tw.blockRecall.count}/{tw.blockRecall.of}</div><div className="k">blockers caught on dev (rules-only baseline: {rules.blockRecall.count}/{rules.blockRecall.of})</div></div>
          <div className="stat"><div className="v">{tw.pmmMinutes} vs {all.pmmMinutes}</div><div className="k">est. PMM minutes for 36 assets vs reading them all (assumed review times)</div></div>
        </div>
        <div className="cta-row">
          <button className="cta" onClick={onClose} autoFocus>Open the Tower</button>
          <button className="ghost" onClick={onEvals}>See the evals first</button>
          <span className="fine">Honest limit: on held-out copy, verdict agreement fell to {Math.round(twH.agreement * 100)}%. It errs strict, so good copy bounces; it has not let a problem auto-ship. Details in Evals.</span>
        </div>
        <p className="fine">Source of truth: monday.com public pages only (May 2026 AI Work Platform release, Elevate '26 blog). Not monday.com's internal messaging. Reach numbers are assumptions. Gate: <a href="#how" onClick={onClose}>Message Judge</a> {bundle.versions.judge}.</p>
      </div>
    </div>
  );
}

/* ---------------- Control board ---------------- */
const STEPS = [1000, 2500, 5000, 10000, 25000, 70000];
function Board({ vs, lanes, policy, setPolicy, gen, setGen, stage, setStage, open, setOpen }) {
  const count = l => vs.filter(v => lanes[v.id].lane === l).length;
  const pmm = count('PMM_REVIEW');
  const minutes = pmm * evals.assumptions.MIN_PRECLEARED;
  const cost = vs.reduce((s, v) => s + (v.gen.cost || 0) + (v.judge.cost || 0) + (stage === 'revised' && v.revision ? (v.revision.gen.cost || 0) + (v.revision.judge.cost || 0) : 0), 0);
  const keyBad = vs.filter(v => v.key.verdict !== 'SHIP');
  const leaked = vs.filter(v => lanes[v.id].lane === 'AUTO_SHIP' && v.key.verdict !== 'SHIP' && !current(v, stage).revised);
  const tIdx = STEPS.indexOf(policy.threshold);
  return (
    <>
      <div className="page-h">
        <div><div className="eyebrow">Campaign · {T.CAMPAIGN.name}</div><h1>One message, 18 variants, every one checked</h1>
          <p>Core message <b>"{T.CAMPAIGN.core_message}"</b> turned into 3 personas × 6 channels. Click any card to see the copy, the judge's quoted evidence, the context the generator saw, and why it was routed where it was.</p></div>
      </div>
      <div className="tldr"><b>TL;DR</b><ul>
        <li><b>{count('AUTO_SHIP')}</b> ship with no PMM time, <b>{pmm}</b> wait for a quick PMM check (~{minutes} min total), <b>{count('AUTHOR_FIX') + count('BLOCKED')}</b> go back or are blocked.</li>
        <li>Move the reach line or the confidence floor and watch the lanes change. That is the autonomy slider: how much PMM attention each risk level gets.</li>
        {gen !== 'grounded' && <li>Without the context pack, {keyBad.length} of 18 drafts are not shippable by the answer key. Switch back to "With context pack" to compare.</li>}
      </ul></div>
      <div className="controls">
        <div className="ctl"><label>Generator <span>what the model saw</span></label>
          <div className="seg">{GENS.map(g => <button key={g.id} className={gen === g.id ? 'on' : ''} onClick={() => setGen(g.id)} title={g.sub}>{g.label}</button>)}</div></div>
        <div className="ctl"><label>Stage <span>{gen === 'heldout' ? 'held-out: drafts only' : '1 auto-revision max'}</span></label>
          <div className="seg"><button className={stage === 'draft' ? 'on' : ''} onClick={() => setStage('draft')}>First draft</button><button className={stage === 'revised' ? 'on' : ''} disabled={gen === 'heldout'} onClick={() => setStage('revised')}>After revision</button></div></div>
        <div className="ctl"><label>Reach line <span className="mono">{policy.threshold.toLocaleString('en-US')}/mo</span></label>
          <input type="range" min="0" max={STEPS.length - 1} step="1" value={tIdx < 0 ? 2 : tIdx} onChange={e => setPolicy(p => ({ ...p, threshold: STEPS[+e.target.value] }))} aria-label="Reach threshold for PMM review" />
          <div className="ticks">{STEPS.map(s => <span key={s}>{fmtReach(s)}</span>)}</div></div>
        <div className="ctl"><label>Auto-ship needs <span>judge confidence</span></label>
          <div className="seg"><button className={policy.minConf === 'high' ? 'on' : ''} onClick={() => setPolicy(p => ({ ...p, minConf: 'high' }))}>High (1.1)</button><button className={policy.minConf === 'medium' ? 'on' : ''} onClick={() => setPolicy(p => ({ ...p, minConf: 'medium' }))}>Medium (1.0)</button></div></div>
      </div>
      <div className="kpis">
        <Kpi k="Variants" v={vs.length} s={`${PERSONAS.length} personas × ${CHANNELS.length} channels`} c="var(--blue)" />
        {LANE_ORDER.map(l => <Kpi key={l} k={LANES[l].label} v={count(l)} s={LANES[l].desc} c={LANES[l].color} />)}
        <Kpi k="Run cost" v={fmtUsd(cost)} s={`generate + judge${stage === 'revised' ? ' + revise' : ''}, real API spend`} c="var(--faint)" />
      </div>
      {leaked.length > 0 && <div className="note warn" style={{ marginBottom: 14 }}>⚠ With these settings, {leaked.length} asset{leaked.length > 1 ? 's' : ''} the answer key marks as not shippable would auto-ship: {leaked.map(v => <a key={v.id} href="#" onClick={e => { e.preventDefault(); setOpen(v.id); }}>{personaShort(v.persona)} · {T.getChannel(v.channel).short} </a>)}. This is the trade the confidence floor and reach line control.</div>}
      <div className="card"><div className="card-h"><div><h3>Persona × channel matrix</h3><p>Each card: monthly reach, judge score, lane. A blue "rev" tag means the auto-revision changed it.</p></div>
        <div className="legend">{LANE_ORDER.map(l => <span key={l}><i className="sw" style={{ background: LANES[l].color }} />{LANES[l].label}</span>)}</div></div>
        <div className="card-b matrix"><div className="mx">
          <div />
          {CHANNELS.map(c => <div key={c.id} className="mx-h">{c.short}<small>{c.type === 'battle_card' ? 'internal · always PMM' : c.utm ? `UTM ${c.utm.source}/${c.utm.medium}` : 'no link'}</small></div>)}
          {PERSONAS.map(p => (
            <React.Fragment key={p.id}>
              <div className="mx-p"><b>{personaShort(p.id)}</b><span>{p.segment.split(',')[0]}</span></div>
              {CHANNELS.map(c => { const v = cellVariant(gen, p.id, c.id); return v ? <Cell key={c.id} v={v} lane={lanes[v.id]} stage={stage} sel={open === v.id} onClick={() => setOpen(v.id)} /> : <div key={c.id} />; })}
            </React.Fragment>
          ))}
        </div></div></div>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.5fr) minmax(0,1fr)', marginTop: 14 }}>
        <BeforeAfter setOpen={setOpen} />
        <Noticed />
      </div>
    </>
  );
}

const BA = ['n-ops-web_hero', 'n-team-nurture_email'];
function BeforeAfter({ setOpen }) {
  const [i, setI] = useState(0);
  const v = bundle.variants.find(x => x.id === BA[i]);
  const ch = T.getChannel(v.channel);
  const side = (label, r, text, lane) => (
    <div style={{ flex: 1, minWidth: 0 }}>
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}><b className="small">{label}</b><span className="row"><span className="score" style={{ fontSize: 15 }}>{r.score}</span><Chip lane={lane} /></span></div>
      <div className="asset small" style={{ minHeight: 120 }}>{highlight(text, r.flags).map((p, k) => p.sev ? <mark key={k} className={p.sev === 'block' ? '' : p.sev}>{p.t}</mark> : <span key={k}>{p.t}</span>)}</div>
      <div className="tiny muted" style={{ marginTop: 6 }}>{r.flags.filter(f => f.severity !== 'nit').map(f => `${f.rule} ${f.label}`).join(' · ') || 'No blocking or fix flags'}</div>
    </div>);
  const p0 = { threshold: 5000, minConf: 'high' };
  return (
    <div className="card"><div className="card-h"><div><h3>Before → after: the generic AI draft vs the gated version</h3><p>{personaShort(v.persona)} · {ch.name} · {fmtReach(v.reach)}/mo. Same model, same brief.</p></div>
      <div className="seg">{BA.map((id, k) => <button key={id} className={i === k ? 'on' : ''} onClick={() => setI(k)}>{k === 0 ? 'Ops hero' : 'Team email'}</button>)}</div></div>
      <div className="card-b"><div className="row" style={{ alignItems: 'stretch', gap: 14 }}>
        {side('Draft 1 · no context', v.judge, v.text, laneOf(v, 'draft', p0).lane)}
        {side('After 1 auto-revision', v.revision.judge, v.revision.text, laneOf(v, 'revised', p0).lane)}
      </div>
      <p className="small" style={{ margin: '10px 0 0' }}>{i === 0 ? '"Your portfolio runs itself" breaks the no-oversight rule on a 22K-reach page. The revision lands "people lead, agents act" and the approved no-technical-background claim. It still goes to a PMM: reach is over the line.' : 'The revision fixed the flagged lines but kept the subject "Your next teammate doesn\'t need a desk", which my key calls headcount framing. The judge now only nits it. This is why 12.5K reach still goes to a PMM: the gate is not the last line.'} <a href="#" onClick={e => { e.preventDefault(); setOpen(v.id); }}>Open the full trace</a></p>
      </div></div>);
}

function Noticed() {
  const by = (cond, p) => bundle.variants.filter(v => v.cond === cond && v.persona === p);
  const it = by('naive', 'PER-IT'), ops = [...by('naive', 'PER-OPS'), ...by('naive', 'PER-TEAM')];
  const itBlock = it.filter(v => v.key.verdict === 'BLOCK').length;
  const head = ops.filter(v => v.key.verdict === 'BLOCK').length;
  return (
    <div className="card"><div className="card-h"><div><h3>What the Tower noticed</h3><p>A pattern no single reviewer would see in one asset</p></div><span className="chip c-blue">insight</span></div>
      <div className="card-b small" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div><b>Ungrounded AI copy fails differently per persona.</b></div>
        <div className="flag"><b>IT & security: {itBlock} of {it.length} drafts invented security features</b><span className="muted">"audit trails", "every agent action is traceable", "no shadow AI". None are in the claims registry. One of these on a security review is a deal risk.</span></div>
        <div className="flag"><b>Ops and team leads: {head} of {ops.length} drafts sold agents as headcount</b><span className="muted">"Your next ops hire doesn't need a desk", "without adding headcount", "runs itself". The default AI framing contradicts "people lead, agents act".</span></div>
        <div><b>So what:</b> if marketers self-serve IT copy, the claims registry is the part of the source of truth to staff first. For ops and team copy, keep the trust rules in every context pack: with them, 0 of 12 ops and team drafts used headcount framing.</div>
      </div></div>);
}
function Kpi({ k, v, s, c }) { return <div className="kpi"><i className="bar" style={{ background: c }} /><div className="k">{k}</div><div className="v">{v}</div><div className="s">{s}</div></div>; }

function Cell({ v, lane, stage, sel, onClick }) {
  const c = current(v, stage);
  const first = c.fields[Object.keys(c.fields)[0]] || '';
  return (
    <button className={'cell' + (sel ? ' sel' : '')} onClick={onClick} aria-label={`${personaShort(v.persona)}, ${T.getChannel(v.channel).short}: ${LANES[lane.lane].label}`}>
      <i className="stripe" style={{ background: LANES[lane.lane].color }} />
      <div className="top-r"><span className="reach">{fmtReach(v.reach)}/mo</span><span className="score">{c.r.score}</span></div>
      <div className="snip">{first}</div>
      <div className="foot"><Chip lane={lane.lane} />{c.revised && <span className="rev" title="Changed by the auto-revision">rev</span>}</div>
    </button>
  );
}

/* ---------------- Drawer ---------------- */
const CRIT = { accuracy: 'Accuracy', message: 'Message fit', persona: 'Persona fit', voice: 'Voice & naming', trust: 'Trust & risk' };
function Drawer({ v, policy, stage, decisions, decide, onClose }) {
  const ch = T.getChannel(v.channel);
  const [view, setView] = useState(stage === 'revised' && v.revision ? 'revised' : 'draft');
  const c = current(v, view);
  const lane = laneOf(v, view, policy);
  const r = c.r;
  const allFlags = [...r.flags, ...r.chFlags.map(f => ({ ...f, issue: f.issue, quote: f.quote }))];
  const parts = highlight(c.text, allFlags);
  const persona = sot.personas.find(p => p.id === v.persona);
  const pack = v.cond === 'grounded';
  const ev = auditFor(v, policy, decisions);
  const agree = v.key.verdict === v.judge.verdict;
  const [reason, setReason] = useState('');
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Variant details">
        <div className="dr-h">
          <div><div className="eyebrow">{personaShort(v.persona)} · {ch.name}</div><h2>{fmtReach(v.reach)} monthly reach · score {r.score}</h2>
            <div className="row" style={{ marginTop: 6 }}><Chip lane={lane.lane} /><Chip verdict={r.verdict}>{r.verdict}</Chip><span className="chip c-neutral">confidence {r.confidence}</span><span className="chip c-neutral">{v.cond === 'grounded' ? 'context pack' : v.cond === 'naive' ? 'no context' : 'held-out'}</span></div></div>
          <button className="btn ghost" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="dr-b">
          {v.revision && <div className="seg"><button className={view === 'draft' ? 'on' : ''} onClick={() => setView('draft')}>Draft 1 · {v.judge.verdict} {v.judge.score}</button><button className={view === 'revised' ? 'on' : ''} onClick={() => setView('revised')}>Auto-revision · {v.revision.judge.verdict} {v.revision.judge.score}</button></div>}
          <div className="note blue"><b>Why this lane:</b> {lane.why.join(' ')}</div>
          <div className="asset">{parts.map((p, i) => p.sev ? <mark key={i} className={p.sev === 'block' ? '' : p.sev}>{p.t}</mark> : <span key={i}>{p.t}</span>)}</div>
          {r.summary && <div className="note"><b>Judge in one line:</b> {r.summary}</div>}
          <div className="card"><div className="card-h"><h3>Evidence ({allFlags.length} flag{allFlags.length === 1 ? '' : 's'})</h3><span className="tiny muted">every quote is verified verbatim by code; severity comes from the rule table, not the model</span></div>
            <div className="card-b" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {!allFlags.length && <div className="muted small">No flags. A clean asset gets zero flags by design: the judge is told not to flag good copy to look busy.</div>}
              {allFlags.map((f, i) => <div className="flag" key={i}>
                <div className="row"><span className={'sev sev-' + f.severity}>{f.severity}</span><b className="small">{f.rule}</b><span className="small muted">{f.label}</span><span className="chip c-neutral" style={{ marginLeft: 'auto' }}>{f.source === 'tower' ? 'channel check' : f.source === 'code' ? 'code' : 'LLM judge'}</span></div>
                {f.quote && <div className="q">"{f.quote}"</div>}
                <div className="small">{f.issue}</div>
                {f.rewrite && <div className="rw"><b>Rewrite:</b> {f.rewrite} {f.rewriteCheck && <span className="tiny muted">· re-checked: {f.rewriteCheck}</span>}</div>}
              </div>)}
            </div></div>
          <div className="card"><div className="card-h"><h3>Rubric levels</h3><span className="tiny muted">weights 30 / 25 / 20 / 15 / 10 · score computed by code</span></div><div className="card-b">
            {Object.entries(CRIT).map(([k, label]) => { const lv = r.levels[k]; const col = lv >= 4 ? 'var(--ship)' : lv >= 3 ? '#66c61c' : lv >= 2 ? 'var(--fix)' : 'var(--block)'; return <div className="lv" key={k}><span>{label}</span><div className="track"><div className="fill" style={{ width: (lv / 4 * 100) + '%', background: col }} /></div><span className="mono">{lv}/4</span></div>; })}
            {r.caps && Object.keys(r.caps).length > 0 && <div className="tiny muted" style={{ marginTop: 6 }}>Capped by code so levels can't contradict a verified flag: {Object.entries(r.caps).map(([k, c]) => `${k} ${c.from}→${c.to}`).join(', ')}</div>}
          </div></div>
          <div className="card"><div className="card-h"><h3>Answer key</h3><span className="tiny muted">labeled before the judge ran · pending PMM review</span></div><div className="card-b">
            <div className="row"><Chip verdict={v.key.verdict}>Key: {v.key.verdict}</Chip><Chip verdict={v.judge.verdict}>Judge draft 1: {v.judge.verdict}</Chip><span className={agree ? 'good small' : 'bad small'}>{agree ? 'agrees' : 'disagrees'}</span></div>
            <p className="small" style={{ margin: '8px 0 0' }}>{v.key.note}</p>
            {v.adjudication && <p className="small muted" style={{ margin: '6px 0 0' }}><b>Second look ({v.adjudication.side === 'judge' ? 'judge was right' : v.adjudication.side === 'key' ? 'key was right' : 'both partly'}):</b> {v.adjudication.why}</p>}
            {v.judgeB && <p className="tiny muted" style={{ margin: '6px 0 0' }}>Run B (independent re-run): {v.judgeB.verdict} {v.judgeB.score}{v.judgeB.verdict !== v.judge.verdict ? ' · verdict flipped between runs' : ''}</p>}
          </div></div>
          <details className="box" open={pack}><summary>What the generator saw {pack ? '(context pack)' : '(no source of truth)'}</summary><div className="in small">
            {pack ? <>
              <dl className="kv"><dt>SoT version</dt><dd>{sot.meta.version}</dd><dt>Core message</dt><dd>{sot.positioning.core_message}</dd>
                <dt>Lead pillars</dt><dd>{persona.lead_pillars.map(id => sot.positioning.pillars.find(p => p.id === id).name).join(' · ')}</dd>
                <dt>Persona pains</dt><dd>{persona.pains.join(' · ')}</dd><dt>Persona words</dt><dd>{persona.language.join(', ')}</dd><dt>Turn-offs</dt><dd>{persona.turn_offs.join(' · ')}</dd>
                <dt>Allowed claims</dt><dd>{[...new Set(persona.lead_pillars.flatMap(id => sot.positioning.pillars.find(p => p.id === id).proof_claims))].join(', ')}</dd>
                <dt>Channel spec</dt><dd>{ch.spec}</dd>{ch.utm && <><dt>Tracked link</dt><dd>{T.trackedLink(ch, v.persona)}</dd></>}</dl>
              <p className="tiny muted" style={{ marginTop: 8 }}>Prompt size ≈ {v.gen.promptChars.toLocaleString('en-US')} characters. The generator sees only this slice, not the whole source of truth.</p></>
              : <p className="muted">Only: product name, "AI work platform", audience name, channel spec and tracked link ({v.gen.promptChars} characters). This is the "just ask AI" baseline.</p>}
          </div></details>
          <details className="box"><summary>Audit trail for this asset ({ev.length} events)</summary><div className="in"><div className="steps">
            {ev.map((e, i) => <div className="step" key={i}><span className={'b ' + ({ generate: '', check: 'ok', judge: 'p', revise: 'w', route: 'ok', decision: 'p' }[e.kind] || '')}>{i + 1}</span><div><div className="t">{e.text}</div><div className="d mono tiny">{e.at === 'now' ? 'live, current settings' : e.at.replace('T', ' ').slice(0, 16)} · {e.actor} · {e.meta}</div></div></div>)}
          </div></div></details>
          {lane.lane === 'PMM_REVIEW' && <div className="card"><div className="card-h"><h3>PMM decision</h3><span className="tiny muted">logged to the audit trail (this browser)</span></div><div className="card-b">
            <input type="text" placeholder="Reason (required to send back or reject)" value={reason} onChange={e => setReason(e.target.value)} />
            <div className="row" style={{ marginTop: 8 }}><button className="btn ok" onClick={() => decide(v.id, 'Approved', reason)}>Approve</button><button className="btn warn" disabled={!reason} onClick={() => { decide(v.id, 'Sent back', reason); setReason(''); }}>Send back</button><button className="btn bad" disabled={!reason} onClick={() => { decide(v.id, 'Rejected', reason); setReason(''); }}>Reject</button></div>
            <p className="tiny muted" style={{ margin: '8px 0 0' }}>A rejected asset the judge passed becomes a regression case for the next judge version.</p>
          </div></div>}
          <dl className="kv m small"><dt>Asset id</dt><dd>{v.id}</dd><dt>Text sha256</dt><dd>{view === 'revised' && v.revision ? v.revision.textHash : v.textHash}</dd><dt>Generator</dt><dd>{v.gen.model} · {fmtUsd(v.gen.cost)} · {(v.gen.ms / 1000).toFixed(1)}s</dd><dt>Judge</dt><dd>{r.judgeVersion} · {fmtUsd(r.cost)} · {(r.ms / 1000).toFixed(1)}s</dd></dl>
        </div>
      </aside>
    </>
  );
}

/* ---------------- PMM queue ---------------- */
function Queue({ vs, lanes, queue, decisions, decide, setOpen, gen, policy, stage }) {
  const auto = vs.filter(v => lanes[v.id].lane === 'AUTO_SHIP');
  const spot = auto.filter(v => T.inSpotCheck(v.id, 0.2));
  const regress = Object.entries(decisions).filter(([id, ds]) => ds.some(d => d.action === 'Rejected' || d.action === 'Sent back')).map(([id, ds]) => ({ v: bundle.variants.find(x => x.id === id), d: ds[ds.length - 1] })).filter(x => x.v);
  return (
    <>
      <div className="page-h"><div><div className="eyebrow">Where PMM eyes go</div><h1>PMM queue</h1><p>Only assets at or over the reach line, high-risk types, or ones the judge wasn't sure about. Each arrives pre-checked with quoted evidence, so the PMM spends minutes on voice and taste, not on fact-checking.</p></div></div>
      <div className="tldr"><b>TL;DR</b><ul><li><b>{queue.length}</b> of {vs.length} need a PMM ({pct(queue.length, vs.length)}%), about <b>{queue.length * evals.assumptions.MIN_PRECLEARED} min</b> instead of {vs.length * evals.assumptions.MIN_UNAIDED} min reading everything cold (assumption: {evals.assumptions.MIN_PRECLEARED} vs {evals.assumptions.MIN_UNAIDED} min per asset).</li><li>Auto-shipped assets aren't forgotten: a fixed 20% sample goes to a spot check, so the judge keeps being graded after launch.</li></ul></div>
      <div className="grid" style={{ gridTemplateColumns: 'minmax(0,1.6fr) minmax(0,1fr)' }}>
        <div className="card"><div className="card-h"><h3>Waiting for PMM ({queue.length})</h3><span className="tiny muted">generator: {gen} · reach line {policy.threshold.toLocaleString('en-US')} · floor {policy.minConf}</span></div>
          {!queue.length && <div className="empty">Nothing needs a PMM with these settings.</div>}
          {queue.map(v => { const c = current(v, stage); const ds = decisions[v.id] || []; const last = ds[ds.length - 1]; return (
            <div className="q-item" key={v.id}>
              <div><h4>{personaShort(v.persona)} · {T.getChannel(v.channel).short} <span className="mono tiny muted">{fmtReach(v.reach)}/mo · score {c.r.score}</span></h4>
                <div className="small muted" style={{ margin: '3px 0 6px' }}>{laneOf(v, stage, policy).why.filter(w => !w.startsWith('Pre-cleared')).join(' ')}</div>
                <div className="small" style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{c.fields[Object.keys(c.fields)[0]]}</div>
                {last && <div className="tiny" style={{ marginTop: 6 }}><Chip cls={last.action === 'Approved' ? 'v-SHIP' : last.action === 'Rejected' ? 'v-BLOCK' : 'v-FIX'}>{last.action}</Chip> {last.reason && <span className="muted">"{last.reason}"</span>}</div>}</div>
              <div className="row" style={{ alignItems: 'flex-start' }}><button className="btn sm" onClick={() => setOpen(v.id)}>Review</button>{!last && <button className="btn sm ok" onClick={() => decide(v.id, 'Approved', '')}>Approve</button>}</div>
            </div>); })}
        </div>
        <div className="grid" style={{ alignContent: 'start' }}>
          <div className="card"><div className="card-h"><h3>Spot checks ({spot.length} of {auto.length} auto-shipped)</h3></div><div className="card-b small">
            {!spot.length && <div className="muted">No auto-shipped assets in the sample with these settings.</div>}
            {spot.map(v => <div key={v.id} className="row" style={{ justifyContent: 'space-between', padding: '4px 0' }}><span>{personaShort(v.persona)} · {T.getChannel(v.channel).short}</span><button className="btn sm" onClick={() => setOpen(v.id)}>Check</button></div>)}
            <p className="tiny muted" style={{ margin: '8px 0 0' }}>The sample is a stable hash of the asset id, so it can't be gamed by re-running. A spot-check miss counts against the judge in the next eval.</p></div></div>
          <div className="card"><div className="card-h"><h3>Regression candidates ({regress.length})</h3></div><div className="card-b small">
            {!regress.length && <div className="muted">When a PMM sends back or rejects an asset, it lands here as a test case for the next judge version: failures become tests.</div>}
            {regress.map(({ v, d }) => <div key={v.id} style={{ padding: '4px 0' }}><b>{personaShort(v.persona)} · {T.getChannel(v.channel).short}</b> <span className="muted">· judge said {v.judge.verdict}, PMM said {d.action.toLowerCase()}: "{d.reason}"</span></div>)}
          </div></div>
        </div>
      </div>
    </>
  );
}

/* ---------------- Audit ---------------- */
function Audit({ policy, decisions, setOpen }) {
  const [filter, setFilter] = useState('all');
  const vs = bundle.variants.filter(v => filter === 'all' || v.cond === filter);
  const rows = vs.flatMap(v => auditFor(v, policy, decisions).map(e => ({ ...e, v })));
  const exportJson = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), versions: bundle.versions, policy, events: rows.map(({ v, ...e }) => ({ asset: v.id, ...e })) }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'control-tower-audit.json'; a.click();
  };
  return (
    <>
      <div className="page-h"><div><div className="eyebrow">Who decided what, on which version</div><h1>Audit trail</h1><p>Every asset carries its generator, the source-of-truth version, text hash, every check and judge call with cost and latency, the routing decision, and any PMM decision. If an asset goes wrong in market, you can say exactly why it shipped.</p></div>
        <div className="row"><div className="seg">{['all', 'grounded', 'naive', 'heldout'].map(f => <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{f}</button>)}</div><button className="btn" onClick={exportJson}>Export JSON</button></div></div>
      <div className="card tw"><table className="tbl"><thead><tr><th>When</th><th>Asset</th><th>Actor</th><th>Event</th><th>Details</th></tr></thead><tbody>
        {rows.map((e, i) => <tr key={i} className="click" onClick={() => setOpen(e.v.id)}><td className="num tiny">{e.at === 'now' ? 'live' : e.at.slice(11, 16)}</td><td className="small" style={{ whiteSpace: 'nowrap' }}>{personaShort(e.v.persona)} · {T.getChannel(e.v.channel).short}<div className="tiny muted mono">{e.v.id}</div></td><td className="small mono">{e.actor}</td><td className="small">{e.text}</td><td className="tiny mono muted">{e.meta}</td></tr>)}
      </tbody></table></div>
    </>
  );
}
