# Message Judge

Paste any marketing asset. Message Judge checks it against a versioned messaging source of truth, quotes the exact words that drift, suggests a rewrite, and routes review by reach.

**Design rule: the model judges, code does the rest.**

1. Code checks (`judge-core.js` → `codeChecks`): every number against the claims registry, retired claims, missing beta labels or sources, banned words, naming, forbidden promises.
2. Claude judge (`buildPrompt`): 5 criteria with anchored levels. Every flag must quote the asset verbatim and cite a rule id, plus a rewrite.
3. Code verifies (`finalize`): drops flags whose quote is not in the asset, takes severity from the rule table, re-checks rewrites, computes the score (capped by verified flags), and routes (`route`): under 5,000 monthly reach + clean + high confidence = auto-ship; otherwise author fix, PMM review or blocked.

## Files
- `index.html`: the app (static, no build step).
- `judge-core.js`: one file shared by the app and the eval runner (Node `require` or browser `window.MJ`).
- `data/source-of-truth.json`: the sample source of truth (built only from monday.com public pages; not internal messaging).
- `eval/`: calibration set with the answer key (10 dev, 20 held-out), every raw run, adjudication notes.

**Label status:** the answer key was drafted by Claude before the judge ran and has not yet been reviewed by a PMM. All agreement numbers are raw and provisional until that review, and the 4 adjudications in `eval/adjudication.json` don't count until aviv accepts them. `eval/calibration-set.json` is left byte-identical to the frozen hash.
- `code/run-eval.js`, `code/metrics.js`: batch runner (Claude Code CLI, Sonnet 5.5) and scoreboard.
- `api/judge.js`: optional server judge, enabled only if `ANTHROPIC_API_KEY` is set on the Vercel project. Without it, the app uses the viewer's own key (sent only to api.anthropic.com) or stored results.

## Results (held-out, 20 assets)
Hybrid judge 80% agreement with the key (κ 0.70), 0 bad assets judged ship, 6/6 blockers caught. Rules-only baseline 75%, 4/6. Claude-only ablation 75%. Re-run: 20/20 same verdict. About $0.03 and 7 s per asset. Small, self-labeled sample set; see the app's Evals and Limits.

Built by Aviv Braun. https://avivbraun.com/?utm_source=github&utm_medium=readme&utm_campaign=job_search&utm_content=message_judge
