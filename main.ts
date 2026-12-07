// rubiks-cube-solver-01 entry: read every /input/<id>/cube.txt, write /output/<id>/solution.txt.
// Node 22 runs this file directly; all the solving lives in solver.mjs.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { solveAll } from './solver.mjs';

const INPUT = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const entries = [];
for (const id of readdirSync(INPUT).sort()) {
  const facelets = readFileSync(join(INPUT, id, 'cube.txt'), 'utf8').trim();
  if (!/^[URFDLB]{54}$/.test(facelets)) throw new Error(`${id}/cube.txt is not 54 facelets`);
  entries.push({ id, facelets });
}

// One solve for the whole set, so the shared node pool sees every cube at once.
const answers = solveAll(entries);

for (const { id } of entries) {
  const moves = answers.get(id) ?? [];
  const line = moves.length === 0 ? '\n' : moves.join(' ') + '\n';
  if (Buffer.byteLength(line, 'utf8') > 1024) throw new Error(`${id}: solution.txt over 1024 bytes`);
  mkdirSync(join(OUTPUT, id), { recursive: true });
  writeFileSync(join(OUTPUT, id, 'solution.txt'), line);
}
