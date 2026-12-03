import React from 'react';
import { bundle, evals } from './model.js';

const STAGES = [
  { t: 'Source of truth', d: 'Versioned messaging, claims, personas, trust rules', c: '#3b63f6' },
  { t: 'Context pack', d: 'Code slices it per persona × channel', c: '#3b63f6' },
  { t: 'Generate', d: 'Claude writes the variant', c: '#475467' },
  { t: 'Check', d: 'Code checks + LLM judge + channel checks', c: '#6941c6' },
  { t: 'Revise once', d: 'Quoted flags go back; judge re-runs', c: '#dc6803' },
  { t: 'Route by reach', d: '< 5K + high confidence ships; else PMM', c: '#079455' }
];

export function HowItWorks({ go }) {
  const tw = evals.sets.dev.systems.find(s => s.id === 'tower');
  return (
    <>
      <div className="page-h"><div><div className="eyebrow">Design, failure modes, limits</div><h1>How it works</h1><p>The model judges. Code does everything that can be checked or computed. People decide where reach and risk are high.</p></div></div>
      <div className="card diagram" style={{ marginBottom: 14 }}><div className="card-b">
        <svg viewBox="0 0 1200 210" role="img" aria-label="Pipeline: source of truth, context pack, generate, check, revise once, route by reach, with an audit log under every step and PMM rejections fed back as tests">
          {STAGES.map((s, i) => { const x = 10 + i * 198; return <g key={s.t}>
            <rect x={x} y="18" width="178" height="86" rx="12" fill="#fff" stroke="#e4e7ec" />
            <rect x={x} y="18" width="4" height="86" rx="2" fill={s.c} />
            <text x={x + 16} y="46" fontSize="15" fontWeight="650" fill="#101828">{s.t}</text>
            <foreignObject x={x + 14} y="54" width="158" height="46"><div xmlns="http://www.w3.org/1999/xhtml" style={{ fontSize: 12, color: '#475467', lineHeight: 1.35 }}>{s.d}</div></foreignObject>
            {i < STAGES.length - 1 && <path d={`M${x + 180} 61 h14`} stroke="#98a2b3" strokeWidth="2" markerEnd="url(#ar)" />}
          </g>; })}
          <defs><marker id="ar" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L10 5L0 10z" fill="#98a2b3" /></marker></defs>
          <rect x="10" y="128" width="1168" height="34" rx="9" fill="#f2f4f7" stroke="#e4e7ec" />
          <text x="26" y="150" fontSize="12.5" fill="#344054" fontFamily="Geist Mono, monospace">AUDIT LOG · generator, SoT version, text hash, every flag with its quote, cost, latency, lane, PMM decision</text>
          <path d="M1090 104 v10 q0 6 -6 6 H700" stroke="#6941c6" strokeWidth="1.5" fill="none" strokeDasharray="4 4" />
          <text x="10" y="194" fontSize="12.5" fill="#6941c6">↺ A PMM rejection or a spot-check miss becomes a test case for the next judge version. A source-of-truth change shows its blast radius before it goes live.</text>
        </svg>
      </div></div>

      <div className="grid g2" style={{ marginBottom: 14 }}>
        <div className="card"><div className="card-h"><h3>Design decisions (and why)</h3></div><div className="card-b small"><ol style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <li><b>Ground first, judge second.</b> The ablation says the context pack removes most problems before any check runs. A gate alone is the expensive way to quality.</li>
          <li><b>One judge for the whole team.</b> The Tower reuses Message Judge ({bundle.versions.judge}) unmodified and pinned by hash. Two tools, one definition of good, no duplicate rules to drift apart.</li>
          <li><b>Code owns everything checkable.</b> Numbers vs the claims registry, banned words, naming, UTMs, length. The LLM gets only judgment calls, and must quote the asset; code drops any quote it can't find.</li>
          <li><b>Review effort follows reach.</b> Under {bundle.versions && '5,000'} monthly views a PMM wouldn't hand-check it today, so the system doesn't either, but every one is checked and 20% are spot-checked. Over the line, a PMM approves a pre-cleared asset.</li>
          <li><b>Confidence floor.</b> Medium judge confidence can't auto-ship (policy 1.1). It came from the dev eval and was then tested once on held-out data.</li>
          <li><b>One automatic revision, then a human.</b> Loops that retry forever hide problems and burn tokens.</li>
          <li><b>Small tolerance on length.</b> 1 word over is a nit, not a fail. A gate that bounces good copy for nothing trains people to ignore it.</li>
        </ol></div></div>
        <div className="card"><div className="card-h"><h3>Observed failure modes</h3><span className="tiny muted">from the evals, not hypothetical</span></div><div className="card-b small"><ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <li><b>Misses bland copy.</b> "So your team can focus on what matters" passes as SHIP. Reach routing is the backstop: every such miss landed with a PMM.</li>
          <li><b>Over-strict on paraphrased claims.</b> "governed by your IT policies" gets blocked as an unregistered security claim. Costs a revision, and can annoy authors.</li>
          <li><b>Revision can keep a borderline line.</b> One revised email kept "Your next teammate doesn't need a desk" and passed with a nit. It is 12.5K reach, so a PMM sees it.</li>
          <li><b>Run-to-run noise.</b> {evals.stability.of - evals.stability.same} of {evals.stability.of} verdicts flipped between two identical runs. Both flips were FIX↔other, never SHIP↔BLOCK.</li>
          <li><b>Score under 80 with no flag.</b> The author is told to fix something with nothing to fix. Proposed for 1.2: route these to PMM.</li>
        </ul></div></div>
        <div className="card"><div className="card-h"><h3>Limits (read before trusting it)</h3></div><div className="card-b small"><ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <li><b>Sample data.</b> The source of truth is built from monday.com public pages, not internal messaging. Reach numbers are assumptions.</li>
          <li><b>Small sets.</b> 36 + 18 assets. Every rate is directional. The answer key was written by Claude acting as the PMM and still needs a human PMM's sign-off.</li>
          <li><b>Judge results are recorded, not live.</b> The public page shows saved runs and runs code checks live. The LLM judge runs live only where a server key is set.</li>
          <li><b>PMM minutes are estimated</b> ({evals.assumptions.MIN_PRECLEARED} vs {evals.assumptions.MIN_UNAIDED} min per asset), not measured.</li>
          <li><b>Text only.</b> No images, layout or video yet. No check of whether the landing page matches the ad.</li>
          <li><b>Revisions aren't in the key.</b> "After revision" is the judge's view of its own loop.</li>
        </ul></div></div>
        <div className="card"><div className="card-h"><h3>In production at monday, it would</h3></div><div className="card-b small"><ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 7 }}>
          <li>Read the source of truth from a monday doc the PMM team owns, with a changelog and an owner per pillar.</li>
          <li>Use a monday board as the queue: one item per variant, lane as status, the judge's evidence in the item, approvals by PMM in Slack or monday.</li>
          <li>Run a nightly golden set (the frozen key) and alert on a drop in agreement or any unsafe auto-ship.</li>
          <li>Feed in-market data back: which persona × channel variants convert, so the context pack learns what lands, not only what's allowed.</li>
          <li>Track the numbers Idan cares about: PMM minutes per approved asset, rounds to a good result, % shipped with no edits.</li>
        </ul>
          <div className="row" style={{ marginTop: 12 }}><button className="btn" onClick={() => go('evals')}>See the evals</button><button className="btn" onClick={() => go('board')}>Back to the board</button></div>
        </div></div>
      </div>
      <p className="tiny muted">Dev numbers at a glance: verdict agreement {Math.round(tw.agreement * 100)}%, κ {tw.kappa.toFixed(2)}, blockers {tw.blockRecall.count}/{tw.blockRecall.of}, unsafe auto-ships {tw.unsafeAutoShips}.</p>
    </>
  );
}
