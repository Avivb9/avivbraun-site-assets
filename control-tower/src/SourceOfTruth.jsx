import React, { useState, useMemo, useEffect } from 'react';
import { MJ, T, sot, PROPOSALS, blastRadius, personaShort, fmtReach, highlight } from './model.js';
import { Chip } from './App.jsx';

export function SourceOfTruth({ policy, stage, setOpen }) {
  const [sel, setSel] = useState(['retire-c2']);
  const hits = useMemo(() => blastRadius(sel, stage, policy), [sel, stage, policy]);
  const live = hits.filter(h => h.lane === 'AUTO_SHIP' || h.lane === 'PMM_REVIEW');
  const big = hits.filter(h => h.v.reach >= policy.threshold);
  return (
    <>
      <div className="page-h"><div><div className="eyebrow">One place every agent reads</div><h1>Source of truth</h1>
        <p>Versioned messaging, claims registry, personas, trust rules and routing. The generator gets a slice of it, the judge checks against all of it, and a change here shows its blast radius before it goes live.</p></div>
        <div className="row"><span className="chip c-blue">v{sot.meta.version} · {sot.meta.status}</span><span className="chip c-neutral">owner: {sot.meta.owner}</span></div></div>
      <div className="note warn" style={{ marginBottom: 14 }}>{sot.meta.disclaimer} Sources: {sot.meta.sources.map((s, i) => <span key={s.id}>{i ? ' · ' : ''}<a href={s.url} target="_blank" rel="noopener">{s.id} {s.title.split('(')[0].trim()}</a></span>)}. Shared with Message Judge (<a href="https://message-judge.vercel.app/data/source-of-truth.json" target="_blank" rel="noopener">same file</a>).</div>

      <div className="card" style={{ marginBottom: 14 }}><div className="card-h"><div><h3>Blast radius: propose a change, see what it breaks</h3><p>Re-runs the code checks on every live or queued asset against a proposed v1.1.0. Instant, in your browser, no model calls.</p></div></div>
        <div className="card-b">
          <div className="grid g3" style={{ marginBottom: 12 }}>
            {PROPOSALS.map(p => <label key={p.id} className="flag" style={{ cursor: 'pointer', borderColor: sel.includes(p.id) ? 'var(--blue)' : undefined, boxShadow: sel.includes(p.id) ? '0 0 0 3px var(--blue-t)' : undefined }}>
              <div className="row"><input type="checkbox" checked={sel.includes(p.id)} onChange={e => setSel(s => e.target.checked ? [...s, p.id] : s.filter(x => x !== p.id))} /><b className="small">{p.title}</b></div><span className="small muted">{p.why}</span></label>)}
          </div>
          <div className="tldr" style={{ marginBottom: 10 }}><b>IMPACT</b><ul><li><b>{hits.length}</b> live or queued asset{hits.length === 1 ? '' : 's'} would change status. <b>{big.length}</b> of them are at or over the {policy.threshold.toLocaleString('en-US')} reach line{live.length ? `, ${hits.filter(h => h.lane === 'AUTO_SHIP').length} already auto-shipped` : ''}.</li><li>Without this view, those assets stay in market on the old message. With it, the change ships with its own to-do list.</li></ul></div>
          {hits.length > 0 && <div className="tw"><table className="tbl"><thead><tr><th>Asset</th><th>Reach</th><th>Now</th><th>Under v1.1.0</th><th>What it hits</th></tr></thead><tbody>
            {hits.map(h => <tr key={h.v.id} className="click" onClick={() => setOpen(h.v.id)}><td className="small"><b>{personaShort(h.v.persona)} · {T.getChannel(h.v.channel).short}</b><div className="tiny mono muted">{h.v.id}</div></td><td className="num">{fmtReach(h.v.reach)}</td><td><Chip lane={h.lane} /></td><td><Chip verdict={h.sev === 'block' ? 'BLOCK' : 'FIX'}>{h.sev === 'block' ? 'BLOCK' : 'FIX'}</Chip></td>
              <td className="small">{h.added.map((f, i) => <div key={i}><b>{f.rule}</b> "{f.quote.length > 90 ? f.quote.slice(0, 90) + '…' : f.quote}"</div>)}</td></tr>)}
          </tbody></table></div>}
        </div></div>

      <CheckYourOwn />

      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card"><div className="card-h"><h3>Positioning</h3></div><div className="card-b small">
          <dl className="kv"><dt>Category</dt><dd>{sot.positioning.category}</dd><dt>Core message</dt><dd>{sot.positioning.core_message}</dd><dt>Problem frame</dt><dd>{sot.positioning.problem_frame}</dd></dl>
          <div className="sep" />
          {sot.positioning.pillars.map(p => <div key={p.id} style={{ marginBottom: 10 }}><b>{p.id} · {p.name}</b><div className="muted">{p.message}</div><div className="tiny" style={{ marginTop: 3 }}>Approved: {p.approved_lines.map(l => `"${l}"`).join(' · ')} · proof {p.proof_claims.join(', ')}</div></div>)}
        </div></div>
        <div className="card"><div className="card-h"><h3>Claims registry</h3><span className="tiny muted">every number in an asset must map here</span></div><div className="tw"><table className="tbl"><tbody>
          {sot.claims.map(c => <tr key={c.id}><td className="num">{c.id}</td><td className="small">{c.claim}{c.condition && <div className="tiny muted">Condition: {c.condition}</div>}</td><td><span className={'chip ' + (c.status === 'retired' ? 'v-BLOCK' : c.status === 'approved' ? 'v-SHIP' : 'v-FIX')}>{c.status.replace(/_/g, ' ')}</span></td></tr>)}
        </tbody></table></div></div>
        <div className="card"><div className="card-h"><h3>Personas</h3></div><div className="card-b small" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {sot.personas.map(p => <div key={p.id}><b>{personaShort(p.id)}</b> <span className="muted">· {p.name} · {p.segment}</span><div className="tiny">Pains: {p.pains.join(' · ')}</div><div className="tiny">Words: {p.language.join(', ')} · Turn-offs: {p.turn_offs.join(', ')}</div></div>)}
        </div></div>
        <div className="card"><div className="card-h"><h3>Trust rules, voice and routing</h3></div><div className="card-b small">
          {sot.trust_rules.map(r => <div key={r.id} style={{ marginBottom: 4 }}><b>{r.id}</b> {r.rule}</div>)}
          <div className="sep" /><div><b>Banned words:</b> <span className="muted">{sot.voice.banned_words.join(', ')}</span></div>
          <div style={{ marginTop: 4 }}><b>Retired:</b> <span className="muted">{sot.terminology.retired_terms.map(t => `${t.term} → ${t.replacement}`).join(', ')}</span></div>
          <div className="sep" /><div><b>Routing:</b> reach line {sot.routing.reach_threshold_monthly.toLocaleString('en-US')}/mo · ship score {sot.routing.ship_score} · always PMM: {sot.routing.always_pmm_asset_types.join(', ')} · Tower policy 1.1: auto-ship needs high judge confidence.</div>
        </div></div>
      </div>
    </>
  );
}

function CheckYourOwn() {
  const [text, setText] = useState('Meet your new AI teammate: monday agents run your whole portfolio on autopilot, so you can cut headcount by 30%. Rated #1 Work OS by teams everywhere.');
  const [persona, setPersona] = useState('PER-OPS');
  const [type, setType] = useState('ad');
  const [reach, setReach] = useState(12000);
  const [live, setLive] = useState(null);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState(null);
  useEffect(() => { fetch('/api/judge').then(r => r.ok ? r.json() : null).then(j => setLive(j && j.enabled ? j : false)).catch(() => setLive(false)); }, []);
  const asset = { text, persona, type, reach: +reach };
  const code = useMemo(() => MJ.codeChecks(asset, sot).map(f => ({ ...f, ...MJ.RULES[f.rule] })), [text, persona, type]);
  const base = useMemo(() => MJ.baseline(asset, sot), [text, persona, type, reach]);
  async function runJudge() {
    setBusy(true); setRes(null);
    try {
      const cf = MJ.codeChecks(asset, sot); const prompt = MJ.buildPrompt(asset, sot, cf, 'hybrid');
      const r = await fetch('/api/judge', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt }) });
      const j = await r.json(); if (!r.ok) throw new Error(j.error || 'failed');
      const fin = MJ.finalize(asset, sot, cf, MJ.parseJSON(j.text), 'hybrid');
      setRes({ ...fin, lane: T.route(fin.verdict, +reach, type, fin.confidence, sot) });
    } catch (e) { setRes({ error: e.message }); }
    setBusy(false);
  }
  const parts = highlight(text, code);
  const codeVerdict = code.some(f => f.severity === 'block') ? 'BLOCK' : code.some(f => f.severity === 'fix') ? 'FIX' : 'SHIP';
  return (
    <div className="card"><div className="card-h"><div><h3>Check your own copy</h3><p>Paste any line. Code checks run instantly in your browser. {live ? `The LLM judge is live (${live.model}).` : 'The LLM judge layer needs a server key, which this public demo does not expose, so you see the code layer and the rules baseline.'}</p></div></div>
      <div className="card-b grid" style={{ gridTemplateColumns: 'minmax(0,1.3fr) minmax(0,1fr)' }}>
        <div><textarea value={text} onChange={e => setText(e.target.value)} aria-label="Copy to check" />
          <div className="grid g3" style={{ marginTop: 8 }}>
            <select value={persona} onChange={e => setPersona(e.target.value)} aria-label="Persona">{sot.personas.map(p => <option key={p.id} value={p.id}>{personaShort(p.id)}</option>)}</select>
            <select value={type} onChange={e => setType(e.target.value)} aria-label="Asset type">{['ad', 'email', 'landing_page', 'in_product', 'sales_onepager', 'battle_card', 'social_post'].map(t => <option key={t}>{t}</option>)}</select>
            <input type="number" value={reach} onChange={e => setReach(e.target.value)} aria-label="Monthly reach" />
          </div>
          {live && <button className="btn pri" style={{ marginTop: 8 }} onClick={runJudge} disabled={busy}>{busy ? 'Judging…' : 'Run full judge'}</button>}
        </div>
        <div>
          <div className="asset small" style={{ marginBottom: 8 }}>{parts.map((p, i) => p.sev ? <mark key={i} className={p.sev === 'block' ? '' : p.sev}>{p.t}</mark> : <span key={i}>{p.t}</span>)}</div>
          <div className="row" style={{ marginBottom: 6 }}><span className="small"><b>Code layer:</b></span><Chip verdict={codeVerdict}>{codeVerdict}</Chip><span className="small"><b>Rules baseline:</b></span><Chip verdict={base.verdict}>{base.verdict}</Chip></div>
          {code.map((f, i) => <div key={i} className="small" style={{ margin: '3px 0' }}><span className={'sev sev-' + f.severity}>{f.severity}</span> <b>{f.rule}</b> {f.issue}</div>)}
          {!code.length && <div className="small muted">No code flags. Message, persona and subtle trust issues need the LLM judge.</div>}
          {res && (res.error ? <div className="note warn small">Judge call failed: {res.error}</div> : <div className="note small" style={{ marginTop: 8 }}><b>Full judge:</b> {res.verdict} · {res.score} · {res.lane.lane.replace('_', ' ').toLowerCase()} · {res.summary}</div>)}
        </div>
      </div>
    </div>
  );
}
