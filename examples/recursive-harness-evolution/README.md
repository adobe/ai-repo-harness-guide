# Experimental recursive harness evolution

This optional reference accompanies the [inspection practice](../../guide/09-Keep-It-Current.md) and its before/after probe. It does not add a skill, alter the guide's five-layer model, modify existing harness files or change repository permissions.

## Run

Use Node.js 18+ (no packages, credentials or network). From this directory run:

```sh
node demo.mjs
node test.mjs
```

The demo prints a JSON report. Save it externally if desired for review. The fixture agents are deterministic simulators, not Claude Code, Copilot or other live coding agents. Their training and held-out tasks use different IDs but share synthetic task patterns, so their results do not demonstrate real cross-agent generalization.

## Inputs and adapters

- Inventory: records from a read-only harness audit, with a unique ID, path, measured token estimate, required flag and tags. The example validates the records but does not crawl the repository. Mark every mandatory policy, invariant and entry point as required.
- Policy: ordered IDs of context records; the optimizer proposes changes to optional context selection only. It does not edit or reorder actual repository documentation.
- Tasks: disjoint training and held-out task IDs, categories and fixture context labels; include documentation, test development, API changes, refactoring and defect correction.
- Adapters: at least two explicitly supplied, uniquely named synchronous evaluator objects with an evaluate({context, task, inventory}) method. Return boolean correct, verified and invariants fields plus a nonnegative numeric tokens field. Trusted callers can supply their own controlled benchmark adapter; no live model adapter is shipped. Run actual agent tasks in a separate approved evaluation environment and keep evaluation criteria independent of candidate generation.
- Budget: maximum total estimated context tokens and candidate iterations (3–10000).

## Algorithm

1. Freeze the baseline and benchmark training tasks per adapter.
2. Diagnose failed correctness and verification outcomes.
3. Propose a bounded add, remove or swap of optional context using training evidence.
4. Reject candidates missing required context or exceeding the budget. Reject per-agent and per-task correctness/verification regressions and any invariant failure.
5. Retain only strict training improvements. Track each transformation's reward and trial count; use seeded exploration and mean reward to choose future transformations.
6. Compare the final candidate once on the held-out tasks against the original baseline. A regression in either adapter vetoes the recommendation.

The objective is the mean across adapters of 0.7 × correctness + 0.3 × verification − 0.05 × reported tokens / context budget. The hard gates take precedence over the objective. The versioned JSON report includes candidate context-ID diff, initial diagnostics, per-task measurements, scores, operator history and approval requirement. No changes are applied automatically.

## Limitations

This is a narrow offline proof of concept for issue #62. It optimizes context selection rather than rewriting documents, does not execute repository tasks, and uses synthetic fixture labels to diagnose context gaps. It cannot establish that a real agent follows invariants merely because a file was selected. Production use requires trusted independent task graders, runtime-specific token counts, fresh hidden evaluation tasks, explicit human approval and an actual agent adapter. Persisted learning across separate runs and live benchmarking are outside this first reference.
