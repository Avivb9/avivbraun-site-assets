import React, { useMemo, useState } from 'react';
import { bundle, evals, T, personaShort, fmtUsd, pct, runUnitTests } from './model.js';
import { Chip } from './App.jsx';

const f2 = x => x == null ? '–' : x.toFixed(2);
const frac = o => `${o.count}/${o.of}`;

export function Evals({ setOpen }) {
  const [setId, setSet] = useState('dev');
  const S = evals.sets[setId];
  const tower = S.systems.find(s => s.id === 'tower');
  const tests = useMemo(runUnitTests, []);
  const passed = tests.filter(t => t.pass).length;
  const [g, n] = evals.ablation;
  const st = evals.stability;
  const rv = evals.revision;
  const dis = tower.rows.filter(r => r.key !== r.got);
  const adj = bundle.adjudication.items;
  const sides = dis.reduce((a, r) => { const s = (adj[r.id] || {}).side || 'none'; a[s] = (a[s] || 0) + 1; return a; }, {});
  const devT = evals.sets.dev.systems.find(s => s.id === 'tower'), hoT = evals.sets.heldout.systems.find(s => s.id === 'tower');
  return (
    <>
      <div className="page-h"><div><div className="eyebrow">How do you know it's good?</div><h1>Evals</h1>
        <p>Real Claude output, an answer key frozen before the judge ran (written by Claude as the PMM, pending PMM review), four baselines, a run-to-run stability check, and a held-out set from a different model scored once. The misses are shown, not hidden.</p></div>
        <div className="seg" style={{ minWidth: 300 }}><button className={setId === 'dev' ? 'on' : ''} onClick={() => setSet('dev')}>Dev set (36)</button><button className={setId === 'heldout' ? 'on' : ''} onClick={() => setSet('heldout')}>Held-out (18)</button></div></div>
      <div className="tldr"><b>TL;DR</b><ul>
        <li><b>Safety held on both sets:</b> {devT.unsafeAutoShips + hoT.unsafeAutoShips} of {devT.problemsStopped.of + hoT.problemsStopped.of} problem assets (key says FIX or BLOCK) shipped with no human. Every miss landed in front of a PMM or back with the author.</li>
        <li><b>The context pack is the biggest lever:</b> {n.key.BLOCK}/18 drafts must be blocked without it, {g.key.BLOCK}/18 with it. The judge is the second line, not the first.</li>
        <li><b>Agreement is good on dev, weak on held-out</b> ({Math.round(devT.agreement * 100)}% vs {Math.round(hoT.agreement * 100)}%). The judge errs strict on paraphrased claims and misses bland copy. That's the next calibration target, below.</li>
        <li><b>On held-out, the judge was unsure about every draft:</b> all 18 came back at medium confidence, so none could auto-ship. 10 went to a PMM and 8 went back to the author or were blocked. Safety held because the gate refused to guess, not because the judge was right.</li>
        <li><b>PMM minutes are an estimate:</b> {evals.assumptions.MIN_UNAIDED} min to review an asset from scratch and {evals.assumptions.MIN_PRECLEARED} min for a pre-checked one are assumptions, not measured times. All labels are pending PMM review.</li>
      </ul></div>

      <div className="card" style={{ marginBottom: 14 }}><div className="card-h"><div><h3>Scoreboard · {S.label}</h3><p>Scored against the frozen key. "Unsafe auto-ships" is the number that matters most: a bad asset reaching customers with no human.</p></div></div>
        <div className="tw"><table className="tbl"><thead><tr><th>System</th><th>Verdict agreement</th><th>Cohen's κ</th><th>Blockers caught</th><th>Problems stopped</th><th>Unsafe auto-ships</th><th>Good copy held</th><th>PMM reviews</th><th>PMM min (est.)</th></tr></thead><tbody>
          {S.systems.map(s => <tr key={s.id} className={s.id === 'tower' ? 'hl' : ''}><td><b>{s.name}</b><div className="tiny muted">{s.desc}</div></td>
            <td className="num">{s.agreement == null ? '–' : pct(s.agreement * 100, 100) + '%'}</td><td className="num">{f2(s.kappa)}</td>
            <td className="num">{frac(s.blockRecall)}</td><td className="num">{frac(s.problemsStopped)}</td>
            <td className={'num ' + (s.unsafeAutoShips ? 'bad' : 'good')}>{s.unsafeAutoShips}</td>
            <td className="num">{frac(s.falseHolds)}</td><td className="num">{s.pmmReviews}/{s.n}</td><td className="num">{s.pmmMinutes}</td></tr>)}
        </tbody></table></div>
        <div className="card-b tiny muted">Problems stopped = key says FIX or BLOCK and the asset did not ship unseen. Good copy held = key says SHIP, system said FIX or BLOCK (costs a revision, not PMM time). PMM minutes assume {evals.assumptions.MIN_PRECLEARED} min per pre-cleared asset vs {evals.assumptions.MIN_UNAIDED} min reading cold: an assumption, not a measurement.</div></div>

      <div className="grid g2" style={{ marginBottom: 14 }}>
        <div className="card"><div className="card-h"><h3>Context ablation (dev)</h3><span className="tiny muted">same personas, channels, links and model</span></div><div className="card-b">
          {[['With context pack', g], ['No source of truth', n]].map(([label, a]) => <div key={label} style={{ marginBottom: 14 }}>
            <div className="row" style={{ justifyContent: 'space-between' }}><b className="small">{label}</b><span className="tiny mono muted">mean score {a.meanScore.toFixed(0)} · prompt {Math.round(a.meanPromptChars).toLocaleString('en-US')} chars · {fmtUsd(a.genCost)}</span></div>
            <div className="tiny muted" style={{ margin: '4px 0 3px' }}>Answer key</div><Bar a={a.key} />
            <div className="tiny muted" style={{ margin: '6px 0 3px' }}>Tower verdict</div><Bar a={a.tower} />
          </div>)}
          <p className="small" style={{ margin: 0 }}>The naive drafts failed in the ways PMMs fear: "Your next ops hire doesn't need a desk" (headcount), "Your portfolio runs itself" (no oversight), invented "audit trails" for IT. Grounding removed every blocker at the source; the gate caught 10 of 11 in what remained.</p>
        </div></div>
        <div className="card"><div className="card-h"><h3>Tower confusion matrix · {setId}</h3><span className="tiny muted">rows = key, columns = Tower</span></div><div className="card-b">
          <div className="conf"><div className="h" /><div className="h">SHIP</div><div className="h">FIX</div><div className="h">BLOCK</div>
            {['SHIP', 'FIX', 'BLOCK'].map(k => <React.Fragment key={k}><div className="h">{k}</div>{['SHIP', 'FIX', 'BLOCK'].map(gv => <div key={gv} className={k === gv ? 'd' : tower.confusion[k][gv] ? 'o' : ''}>{tower.confusion[k][gv]}</div>)}</React.Fragment>)}</div>
          <div className="sep" />
          <dl className="kv small"><dt>Run-to-run (dev)</dt><dd>{st.same}/{st.of} same verdict · mean score Δ {st.meanScoreDelta.toFixed(1)}</dd>
            <dt>Flips</dt><dd>{st.flips.map(f => `${f.id} ${f.a}→${f.b}`).join(', ') || 'none'}</dd>
            <dt>Run B κ</dt><dd>{f2(st.runB.kappa)} (run A {f2(devT.kappa)})</dd>
            <dt>Revision loop</dt><dd>{rv.n} sent back once → {rv.toShip} SHIP, {rv.toFix} FIX, {rv.toBlock} BLOCK · {fmtUsd(rv.cost)}</dd>
            <dt>Cost per asset</dt><dd>generate {fmtUsd(evals.cost.genMean)} + judge {fmtUsd(evals.cost.judgeMean)} · judge {(evals.cost.judgeMeanMs / 1000).toFixed(1)}s</dd>
            <dt>All evals, total</dt><dd>{fmtUsd(evals.cost.total)} across {evals.cost.judgeCalls} judge calls</dd></dl>
          <p className="tiny muted" style={{ margin: '8px 0 0' }}>Revisions are judged by the same judge but are not in the answer key, so "after revision" results are the judge's view. High-reach revisions still go to a PMM.</p>
        </div></div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}><div className="card-h"><div><h3>Every disagreement, with a second look ({dis.length} on {setId})</h3><p>Scores always use the frozen key. On a second read: judge right {sides.judge || 0}, key right {sides.key || 0}, both partly {sides.split || 0}.</p></div></div>
        <div className="tw"><table className="tbl"><thead><tr><th>Asset</th><th>Reach</th><th>Key</th><th>Tower</th><th>Lane</th><th>Second look</th></tr></thead><tbody>
          {dis.map(r => { const a = adj[r.id]; return <tr key={r.id} className="click" onClick={() => setOpen(r.id)}><td className="small"><b>{r.title}</b><div className="tiny mono muted">{r.id}</div></td><td className="num">{r.reach.toLocaleString('en-US')}</td><td><Chip verdict={r.key}>{r.key}</Chip></td><td><Chip verdict={r.got}>{r.got}</Chip><div className="tiny mono muted">{r.score} · {r.conf}</div></td><td><Chip lane={r.lane} /></td>
            <td className="small">{a ? <><b className={a.side === 'judge' ? 'good' : a.side === 'key' ? 'bad' : 'meh'}>{a.side === 'judge' ? 'Judge right' : a.side === 'key' ? 'Key right' : 'Both partly'}.</b> {a.why}</> : '–'}</td></tr>; })}
        </tbody></table></div></div>

      <div className="grid g2" style={{ marginBottom: 14 }}>
        <div className="card"><div className="card-h"><h3>Failure patterns → next fix</h3></div><div className="card-b" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {bundle.adjudication.patterns.map(p => <div key={p.id} className="flag"><div className="row"><b className="small">{p.label}</b><span className="chip c-neutral">{p.count} cases</span></div><div className="small"><b>Impact:</b> {p.impact}</div><div className="small"><b>Next:</b> {p.next}</div></div>)}
        </div></div>
        <div className="card"><div className="card-h"><h3>Tests running in your browser</h3><span className={'chip ' + (passed === tests.length ? 'v-SHIP' : 'v-BLOCK')}>{passed}/{tests.length} pass</span></div><div className="card-b small" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {tests.map(t => <div key={t.name} className="row"><span className={t.pass ? 'good' : 'bad'}>{t.pass ? '✓' : '✕'}</span><span>{t.name}</span>{t.err && <span className="tiny bad">{t.err}</span>}</div>)}
          <p className="tiny muted" style={{ margin: '6px 0 0' }}>Unit tests for the channel checks, the gate and the router, run against the same tower-core.js the pipeline uses.</p>
        </div></div>
      </div>

      <div className="card"><div className="card-h"><h3>Protocol and integrity</h3></div><div className="card-b small">
        <ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 4 }}>
          <li>Generate 36 variants with Claude ({bundle.models.generator}): 18 with the Tower's context pack, 18 with a naive prompt. Same channel specs and tracked links for both.</li>
          <li>Label every variant SHIP / FIX / BLOCK against SoT {bundle.versions.sot}, then freeze the key by hash before any judge call.</li>
          <li>Run the Tower (Message Judge hybrid + channel checks) twice, independently. Score both against the key and four baselines.</li>
          <li>One change from the dev results: auto-ship now needs high judge confidence (policy 1.1). Freeze it.</li>
          <li>Generate 18 held-out variants with a different model ({bundle.models.heldoutGenerator}), label and freeze, then score once. Nothing was tuned on it.</li>
          <li>Message Judge moved to 1.1.1 (two code fixes found by this eval, adopted by both tools). Saved model answers were re-scored with no new model calls; one held-out verdict changed (h-team-linkedin_ad BLOCK → FIX).</li>
        </ol>
        <div className="sep" />
        <div className="mono tiny muted" style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>{bundle.frozen.map(l => <span key={l}>{l}</span>)}<span>judge-core sha256 {bundle.versions.judgeSha}</span><span>source-of-truth sha256 {bundle.versions.sotSha}</span></div>
        <p className="tiny muted" style={{ margin: '8px 0 0' }}>Who labeled: Claude acting as the PMM reviewer, to be confirmed by Aviv. Small sets (36 + 18): treat every rate as directional, with wide error bars.</p>
      </div></div>
    </>
  );
}

function Bar({ a }) {
  const tot = a.SHIP + a.FIX + a.BLOCK;
  const seg = (k, c) => a[k] ? <div style={{ width: (a[k] / tot * 100) + '%', background: c }} title={`${k} ${a[k]}`}>{a[k]}</div> : null;
  return <div className="hbar">{seg('SHIP', 'var(--ship)')}{seg('FIX', 'var(--fix)')}{seg('BLOCK', 'var(--block)')}</div>;
}
