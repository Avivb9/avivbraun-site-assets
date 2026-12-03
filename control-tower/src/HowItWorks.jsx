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
      <div className="card" style={{ marginBottom: 14 }}><div className="card-h"><div><h3>Measurement plan: how this earns more autonomy</h3><p>Three layers, each with a baseline, a target and a kill rule. Autonomy (the reach line) moves only on evidence.</p></div></div>
        <div className="tw"><table className="tbl"><thead><tr><th>Layer</th><th>Metric</th><th>Baseline (today)</th><th>Target</th><th>Kill or roll-back rule</th></tr></thead><tbody>
          <tr><td><b>Quality</b></td><td>Unsafe auto-ships (key or spot check says it should not have shipped)</td><td className="num">0 of 21 in evals</td><td className="num">0 per month</td><td>Any one in market → reach line drops one notch until the cause is a test</td></tr>
          <tr><td><b>Quality</b></td><td>Judge vs PMM agreement on spot checks</td><td className="num">83% dev · 50% held-out</td><td className="num">≥ 85% on fresh copy</td><td>Below 75% for 2 weeks → medium-reach assets back to PMM</td></tr>
          <tr><td><b>Quality</b></td><td>PMM override rate on pre-cleared assets</td><td className="num">not measured yet</td><td className="num">&lt; 10% for 4 weeks</td><td>Earns the next notch: line 5K → 10K</td></tr>
          <tr><td><b>Usage</b></td><td>Variants shipped through the Tower / all variants shipped</td><td className="num">0% (new)</td><td className="num">60% of sub-5K assets in a quarter</td><td>Under 20% after 6 weeks → interview PMMs, fix or stop</td></tr>
          <tr><td><b>Usage</b></td><td>PMM minutes per approved asset · rounds to a good result</td><td className="num">~12 min · Idan's "50 → 20 pings"</td><td className="num">≤ 4 min · 1 round</td><td>If review takes longer than writing, the tool failed</td></tr>
          <tr><td><b>Business</b></td><td>CTR or reply rate, persona variant vs one generic control</td><td className="num">generic control</td><td className="num">+10% relative, per persona</td><td>No lift after 2 campaigns → personalize fewer channels</td></tr>
        </tbody></table></div></div>

      <div className="grid g2" style={{ marginBottom: 14 }}>
        <div className="card"><div className="card-h"><h3>The questions an engineer will ask</h3></div><div className="card-b small" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          {[
            ['How do you know it\'s good?', 'A frozen answer key, judge-vs-key agreement and κ, 4 baselines, a second run for stability, and a held-out set from another model. All on the Evals tab, misses included.'],
            ['Which model does what?', `Claude Sonnet writes and judges. Code does every check that can be computed (claims, numbers, naming, UTMs, length), verifies every quote, computes the score and routes. About ${'$'}0.03 per asset end to end.`],
            ['What breaks first?', 'Stale context. A claim changes and live assets keep the old one. The blast-radius view on Source of truth lists every asset a change touches before it ships.'],
            ['What happens when the model changes?', 'The held-out set is the test: a different model\'s copy, scored once. Re-run the frozen keys before any switch; the suite is the contract, not the prompt.'],
            ['Why not something simpler?', `Rules alone caught 1 of 11 blockers. Reviewing everything costs ${evals.sets.dev.systems.find(s => s.id === 'review_all').pmmMinutes} PMM minutes per 36 assets. The judge is the cheapest thing that closes the gap.`],
            ['How does it plug into a marketing agent platform?', 'The source of truth is a plain JSON file any agent can read, and the gate is one function call (judge-core.js) any agent runs before it ships. The Tower is just the first agent to call it.']
          ].map(([q, a]) => <div key={q}><b>{q}</b><div className="muted">{a}</div></div>)}
        </div></div>
        <div className="card"><div className="card-h"><h3>How I built it, and what I left out</h3></div><div className="card-b small" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div><b>What AI did:</b> Claude wrote all 54 variants and the 18 revisions, ran the judge, and helped write the code.</div>
          <div><b>What is still pending human review:</b> the answer-key labels. Claude wrote them acting as the PMM, before the judge ran, and they are hash-frozen; a PMM has not reviewed them yet, so every agreement number is provisional. Also written with Claude: the second-look notes on disagreements, the channel specs and UTMs, and the source-of-truth check against monday.com's public pages.</div>
          <div><b>Reused, not rebuilt:</b> Message Judge's source of truth and judge, pinned by hash. Two bugs this eval found were fixed upstream (audience ranges read as claims; medium confidence auto-shipping), so both tools share one gate.</div>
          <div><b>Left out on purpose:</b> image and layout checks, a live LLM call on the public page without a key, a CMS integration, and auto-tuning the reach line. Each is a real next step; none is needed to prove the loop works.</div>
          <div><b>What I'd change next:</b> get a PMM to re-label the keys, double the held-out set, and add the "no-flag FIX goes to PMM" rule only after it passes a fresh test.</div>
        </div></div>
      </div>
      <p className="tiny muted">Dev numbers at a glance: verdict agreement {Math.round(tw.agreement * 100)}%, κ {tw.kappa.toFixed(2)}, blockers {tw.blockRecall.count}/{tw.blockRecall.of}, unsafe auto-ships {tw.unsafeAutoShips}.</p>
    </>
  );
}
