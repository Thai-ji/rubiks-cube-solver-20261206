# rubiks-cube-solver-01 entry

An entry for make.fun's **Build a rubik's cube solver** bounty
(`rubiks-cube-solver-01-run-20261206`), submitted 2026-12-08.

## What the solver is, and what is ours

The solver is **make.fun's own two-phase 1.0.0** — Herbert Kociemba's two-phase algorithm as
[cubejs 1.3.2](https://github.com/ldez/cubejs) implements it, MIT. That engine ships inside the
competition kit under `baselines/two-phase/`, and it is the house baseline every entry is measured
against. `cube.mjs` and `twophase.mjs` here are that engine with its comments stripped: **the logic
is untouched, and the attribution is in `NOTICE` and `LICENSE` beside them.**

What this entry adds is **the search, not the algorithm.**

The baseline calls `solve(cube, {maxLength: 22, first: true})` — the first solution of at most 22
moves. It never looks for a shorter one, so it averages 21.7 moves and scores **585,405** on the
practice set (its published dev score).

This entry solves each cube **twice**: once with `first: true`, which always answers, and once with
`first: false` under a fixed node budget, which keeps searching past its first solution for shorter
ones. The shorter of the two answers goes out.

The scorer gives `200 + 800 × min(1, par / moves)²` per cube, where `par` is the scramble length
less two — the practice set's `par` runs 14 to 16. **Moves are worth far more than the 200 points
that merely solving earns**, which is why the whole entry is about shortening solutions.

| setting | mean moves | score | wall |
| --- | --- | --- | --- |
| baseline (`first: true`, 22) | 21.7 | 585,405 | 0.3 s |
| this entry (`first: false`, 20M nodes) | 19.7 | **667,388** | 11 s |
| same, 60M nodes | 19.7 | 667,388 | 26 s |
| same, 120M nodes | 19.4 | 677,010 | 54 s |

Past about 20M nodes per cube the engine stops finding anything shorter, so the entry spends its
budget where it pays and no further.

## Determinism

Every cube gets the same node budget, and `twophase.mjs` counts **search nodes, never the clock** —
so move counts, and the bytes written, are fixed. Two runs on the same set agree byte for byte,
which the competition requires. That is also why the budget is a node count and not a time limit: a
search cut short by a clock would answer differently on a slower machine.

## Run it

```
node /bot/main.ts
```

Reads `/input/<id>/cube.txt`, writes `/output/<id>/solution.txt` (a space-separated move string,
half-turn metric). `MAKEFUN_INPUT_DIR` and `MAKEFUN_OUTPUT_DIR` stand in for the mounts outside a
container. Node 22, no dependencies, no install step.

## Repository contents

| file | bytes | what |
| --- | --- | --- |
| `main.ts` | ~2,100 | the entry: solve twice, keep the shorter |
| `twophase.mjs` | 10,051 | make.fun's two-phase engine (MIT), comments stripped |
| `cube.mjs` | 5,930 | the cube model that engine needs (MIT), comments stripped |
| `NOTICE` | 1,611 | upstream copyright and licence lines |
| `LICENSE` | 1,065 | MIT |

About 21 KB in total. The competition caps a repository at 1 MiB to bound lookup tables; this entry
carries none, and where a leaderboard tie falls back to repository size, small is the better side.
