# Personalization Control Tower

**Personalization is free now. Control is the job.**
One core message becomes persona × channel variants. Every variant is checked against a versioned messaging source of truth before it ships, and PMM review follows reach: under 5,000 monthly views and high judge confidence ships alone; above it, a PMM approves a pre-checked asset.

Built by Aviv Braun as a portfolio tool. Sample data built from monday.com public pages; not monday.com's internal messaging; not affiliated with monday.com.

## How it works
1. **Context pack** (`src/lib/tower-core.js`, pipeline `generate.js`): code slices the source of truth per persona × channel.
2. **Generate**: Claude writes the variant from the pack only.
3. **Check**: [Message Judge](https://message-judge.vercel.app) (pinned `judge-core.js`, unmodified, sha256 in the page header) plus Tower channel checks (length with 10% tolerance, CTA, UTM link).
4. **Revise once**: quoted flags and rewrites go back; the judge re-runs.
5. **Route by reach**: reach line × asset risk × judge confidence → Auto-ship / PMM review / Back to author / Blocked.
6. **Audit**: every asset keeps generator, SoT version, text hash, flags, cost, latency, lane and PMM decision.

## Reproduce the evals
```
cd pipeline
node generate.js grounded && node generate.js naive        # 36 dev variants (needs the claude CLI)
node judge.js a && node judge.js b                           # two independent judge runs
node revise.js                                               # one auto-revision for every non-SHIP
TAG=-heldout node generate.js naive claude-haiku-5-5 && SET=naive-heldout node judge.js heldout
node metrics.js && node bundle.js                            # scoreboard + page data
```
Answer keys (`key.json`, `key-heldout.json`) were frozen by hash before any judge run (`runs/frozen-key.txt`).

## Limits
Small sets (36 + 18), key labeled by Claude acting as PMM (pending human sign-off), reach and PMM minutes are assumptions, text only. See the "How it works & limits" tab.
