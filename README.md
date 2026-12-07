# rubiks-cube-solver-01 entry

An entry for make.fun's **Build a rubik's cube solver** bounty
(`rubiks-cube-solver-01-run-20261206`), submitted 2026-12-08.

A two-phase solver written from scratch: a cubie model, the four phase-1 and three phase-2
coordinates, the move and pruning tables, and the search. **Every table is generated at run time**, so
this repository carries code only — no lookup tables on disk, and nothing installed before it runs.

## What the scorer pays for

The checker replays the answer on the cube and pays, per instance:

```
points = 200 + 800 × min(1, par / moves)²        par = the scramble's length − 2  (14 to 16 here)
```

**Solving the cube at all is worth 200; the other 800 hang on how few moves it takes, squared.** The
total is `1000 × the mean`, so a ten-cube set whose solutions average one move shorter gains far more
than one that merely answers every cube.

Against the house baseline `two-phase 1.0.0`, which asks its engine for the first solution of at most
22 moves and averages 21.70:

| | mean moves | score |
| --- | --- | --- |
| house baseline (first solution ≤ 22) | 21.70 | 585,405 |
| this entry | **19.40** | **682,704** |

That is +16.6% over the baseline, and 2.30 moves closer to optimal on average.

## How it gets there

- **One shared node pool for the whole set.** The set is solved as one job rather than ten
  independent ones, so budget moves to the cubes that can still use it instead of being spent evenly.
- **Phase 1** enumerates by iterative deepening on `twist × flip × slice`, pruned with a
  `slice-twist` and a `slice-flip` table.
- **Phase 2** runs inside whatever moves phase 1 left over, pruned with `slice-permutation` pairs.
- Phase 2 is retried at each length below the best answer so far, so a shorter completion of the same
  phase-1 path is found before the search widens.

## Determinism and the wall budget

`RULES.txt` runs each entry twice and requires the two executions to match **byte for byte**, and
warns to budget the wall by work, not by the clock. So the search is cut by **node counts, never by a
timer**: the same set always spends the same nodes and always writes the same bytes. Two local runs
of this entry were byte-identical across all ten answers.

Wall time on the practice set, Node 22.20.0, this machine: **22.4 s and 22.3 s**, against the
competition's 60-second budget for the whole set — about 2.7× headroom. `main.ts` reads
`/input/<id>/cube.txt` and writes `/output/<id>/solution.txt`; `MAKEFUN_INPUT_DIR` and
`MAKEFUN_OUTPUT_DIR` stand in for the mounts outside a container.

## Repository contents

| file | bytes | what |
| --- | --- | --- |
| `solver.mjs` | 23,006 | the solver: cubie model, coordinates, tables, search |
| `main.ts` | 1,186 | the entry: read the set, solve it, write the answers |
| `LICENSE` | 1,065 | MIT |

About 25 KB in total, none of it tables. The competition caps a repository at 1 MiB to bound lookup
tables; this entry carries none, and where a leaderboard tie falls back to repository size, small is
the better side.
