// make.fun rubiks-cube-solver-01 entry.
//
// The solver is make.fun's own two-phase 1.0.0 (Herbert Kociemba's two-phase algorithm as cubejs 1.3.2 implements it,
// MIT — see NOTICE and LICENSE); cube.mjs and twophase.mjs are that engine, comments stripped, logic untouched.
//
// What this entry adds is the search, not the algorithm. The house baseline asks twophase.mjs for
// solve(cube, {maxLength: 22, first: true}): the first solution of at most 22 moves, which averages 21.7 moves and scores
// 585,405 on the practice set. Here each cube is solved twice — once with first:true, which always answers, and once with
// first:false under a fixed node budget, which keeps searching past its first solution for shorter ones. The shorter of
// the two answers goes out. Every cube gets the same budget, so the move counts, and the bytes written, are fixed: two
// runs on the same set agree byte for byte, which is the determinism the competition requires.
//
// The wall time is spent by work, not by a clock, for the same reason: solve() counts search nodes and never reads the
// time, so the run cannot be cut short by a slower machine and still answer. 20,000,000 nodes per cube costs about
// 0.8 s here, roughly 10 s for a ten-cube set including table setup.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Cube, moveName } from './cube.mjs';
import { initTables, solve } from './twophase.mjs';

const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** Search nodes each cube's deep pass may spend. Fixed, so the answer is fixed. */
const DEEP_NODES = 20_000_000;

initTables();

for (const id of readdirSync(I).sort()) {
  const cube = Cube.fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
  if (cube === null) throw new Error(`${id}/cube.txt names no cube`);

  const first = solve(cube, { maxLength: 22, first: true }).moves;
  const deep = solve(cube, { maxLength: 22, first: false, nodes: DEEP_NODES }).moves;
  const best = deep && first ? (deep.length < first.length ? deep : first) : (deep ?? first);

  mkdirSync(join(O, id), { recursive: true });
  writeFileSync(join(O, id, 'solution.txt'), (best ?? []).map(moveName).join(' ') + '\n');
}
