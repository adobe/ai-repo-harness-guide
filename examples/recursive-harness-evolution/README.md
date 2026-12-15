# Experimental recursive harness evolution

This optional reference accompanies the [inspection practice](../../guide/09-Keep-It-Current.md) and its before/after probe. It does not add a skill, alter the guide's five-layer model, modify existing harness files or change repository permissions.

## Run

Use Node.js 18+ (no packages, credentials or network). From this directory run:

```sh
node demo.mjs                      # inventory of this repository's harness
node demo.mjs /path/to/repository  # inventory of another repository
node test.mjs
```

`demo.mjs` lists the harness files at the canonical locations: root `AGENTS.md`, `CLAUDE.md` and the files it `@`-references, `INVARIANTS.md`, nested `AGENTS.md` files, and each `.agents/skills/<skill>/SKILL.md` with its `references/`. Symlinked skills are followed. Each record has the path, line and byte counts, tags, and `required: true` for auto-loaded files. `overLineBudget` lists `AGENTS.md` files over 200 lines and `SKILL.md` files over 100, the defaults `harness-inspect` checks.

Token counts are tokenizer-relative, so the scan never estimates them. Count them with your agent's tokenizer, save them as a JSON object of path to count, and pass the file:

```sh
node demo.mjs /path/to/repository tokens.json
```

The report then adds `inventory`, the input the optimizer takes, and `autoLoadedTokens` to compare with the context budget.

## Inputs and adapters

- Inventory: the output of `withTokens(scanHarness(root), tokens)` in [`inventory.mjs`](inventory.mjs), or hand-written records with a unique ID, path, token count, required flag and tags.
- Policy: ordered IDs of context records; the optimizer proposes changes to optional context selection only. It does not edit or reorder actual repository documentation.
- Tasks: disjoint training and held-out task IDs and categories, each with the context IDs it needs. You supply these for your repository; include documentation, test development, API changes, refactoring and defect correction.
- Adapters: at least two explicitly supplied, uniquely named synchronous evaluator objects with an evaluate({context, task, inventory}) method. Return boolean correct, verified and invariants fields plus a nonnegative numeric tokens field. No live model adapter is shipped. Run actual agent tasks in a separate approved evaluation environment and keep evaluation criteria independent of candidate generation.
- Budget: maximum total context tokens and candidate iterations (3–10000).

## Simulated run

```sh
node simulate.mjs
```

This runs the search on built-in records, tasks and two deterministic simulators, not Claude Code, Copilot or other live coding agents. Its training and held-out tasks share task patterns. The result shows how the search and the gates behave; `gatePassed: true` there is not a recommendation for any repository.

## Algorithm

1. Freeze the baseline and benchmark training tasks per adapter.
2. Diagnose failed correctness and verification outcomes.
3. Propose a bounded add, remove or swap of optional context using training evidence.
4. Reject candidates missing required context or exceeding the budget. Reject per-agent and per-task correctness/verification regressions and any invariant failure.
5. Retain only strict training improvements. Track each transformation's reward and trial count; use seeded exploration and mean reward to choose future transformations.
6. Compare the final candidate once on the held-out tasks against the original baseline. A regression in either adapter sets `gatePassed` to false.

The objective is the mean across adapters of 0.7 × correctness + 0.3 × verification − 0.05 × reported tokens / context budget. The hard gates take precedence over the objective. The versioned JSON report includes candidate context-ID diff, initial diagnostics, per-task measurements, scores, operator history and approval requirement. No changes are applied automatically.

## Limitations

This is a narrow offline proof of concept for issue #62. It optimizes context selection rather than rewriting documents and does not execute repository tasks. The inventory comes from the repository; the tasks, their context labels and the adapter outcomes are whatever the caller supplies. It cannot establish that a real agent follows invariants merely because a file was selected. Production use requires trusted independent task graders, runtime-specific token counts, fresh hidden evaluation tasks, explicit human approval and an actual agent adapter. Persisted learning across separate runs and live benchmarking are outside this first reference.
