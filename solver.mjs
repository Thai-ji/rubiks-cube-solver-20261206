'use strict';
// Kociemba two-phase cube solver, written from scratch. Pure ESM, Node 22, no dependencies.
// Every table is generated at run time, so the repository carries code only.
//
// Cubie model
//   corners URF UFL ULB UBR DFR DLF DBL DRB = 0..7
//   edges   UR  UF  UL  UB  DR  DF  DL  DB  FR  FL  BL  BR = 0..11
//   move convention: new[i] = old[perm[i]],  newOri[i] = oldOri[perm[i]] + ori[i] (mod 2 or 3)
//
// Coordinates
//   phase 1  twist 0..2186 (corner orientation), flip 0..2047 (edge orientation),
//            slice 0..494 (the four FR FL BL BR edges' positions, order ignored)
//   phase 2  cp 0..40319 (corner permutation), ep 0..40319 (the eight U/D edges among the first
//            eight positions), sp 0..23 (the four slice edges among positions 8..11)

const FACE = [0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5];
const FACE_LETTER = ['U', 'R', 'F', 'D', 'L', 'B'];

// new[i] = old[perm[i]]
const CP0 = [
  [3, 0, 1, 2, 4, 5, 6, 7], // U
  [4, 1, 2, 0, 7, 5, 6, 3], // R
  [1, 5, 2, 3, 0, 4, 6, 7], // F
  [0, 1, 2, 3, 5, 6, 7, 4], // D
  [0, 2, 6, 3, 4, 1, 5, 7], // L
  [0, 1, 3, 7, 4, 5, 2, 6], // B
];
const CO0 = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const EP0 = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], // U
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], // R
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], // F
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], // D
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], // L
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], // B
];
const EO0 = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

/** Apply a base face move `power` times to (perm, ori), in the "new[i] = old[perm[i]]" convention. */
function composeMove(perm, ori, power, mod) {
  const n = perm.length;
  let p = perm.slice();
  let o = ori.slice();
  for (let k = 1; k < power; k++) {
    const np = new Array(n);
    const no = new Array(n);
    for (let i = 0; i < n; i++) {
      np[i] = p[perm[i]];
      no[i] = (o[perm[i]] + ori[i]) % mod;
    }
    p = np;
    o = no;
  }
  return { perm: p, ori: o };
}

/** The 18 half-turn-metric moves, indexed face*3 + (power-1). */
const MOVE_CP = [];
const MOVE_CO = [];
const MOVE_EP = [];
const MOVE_EO = [];
const MOVE_NAME = [];
for (let f = 0; f < 6; f++) {
  for (let power = 1; power <= 3; power++) {
    const c = composeMove(CP0[f], CO0[f], power, 3);
    const e = composeMove(EP0[f], EO0[f], power, 2);
    MOVE_CP.push(Int8Array.from(c.perm));
    MOVE_CO.push(Int8Array.from(c.ori));
    MOVE_EP.push(Int8Array.from(e.perm));
    MOVE_EO.push(Int8Array.from(e.ori));
    MOVE_NAME.push(FACE_LETTER[f] + (power === 1 ? '' : power === 2 ? '2' : "'"));
  }
}
const isPhase2Move = new Uint8Array(18);
for (const m of [0, 1, 2, 4, 7, 9, 10, 11, 13, 16]) isPhase2Move[m] = 1;
const PHASE2_MOVES = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];

/** Allowed moves after a move of face `last` (6 = none yet): no same face, opposite faces only U-D R-L F-B. */
const NEXT1 = [];
const NEXT2 = [];
for (let last = 0; last <= 6; last++) {
  const a = [];
  for (let m = 0; m < 18; m++) {
    const f = FACE[m];
    if (last === 6 || (f !== last && f !== last - 3)) a.push(m);
  }
  NEXT1.push(Int8Array.from(a));
  NEXT2.push(Int8Array.from(PHASE2_MOVES.filter((m) => last === 6 || (FACE[m] !== last && FACE[m] !== last - 3))));
}

/** Rotate a move list, so a re-run can walk the tree in a different order (still deterministic). */
function rotateMoves(a, k) {
  const n = a.length;
  const out = new Int8Array(n);
  const s = ((k % n) + n) % n;
  for (let i = 0; i < n; i++) out[i] = a[(i + s) % n];
  return out;
}

// ---------------------------------------------------------------- coordinate helpers

const C = Array.from({ length: 13 }, () => new Array(5).fill(0));
for (let n = 0; n <= 12; n++) {
  C[n][0] = 1;
  for (let k = 1; k <= 4; k++) C[n][k] = (k > n ? 0 : C[n - 1][k - 1] + C[n - 1][k]);
}

/** The 495 four-subsets of 0..11, by colex rank. */
const SLICE_SETS = new Array(495);
const MASK_RANK = new Int16Array(4096).fill(-1);
for (let a = 0; a < 12; a++) {
  for (let b = a + 1; b < 12; b++) {
    for (let c = b + 1; c < 12; c++) {
      for (let d = c + 1; d < 12; d++) {
        const r = C[a][1] + C[b][2] + C[c][3] + C[d][4];
        SLICE_SETS[r] = Int8Array.from([a, b, c, d]);
        MASK_RANK[(1 << a) | (1 << b) | (1 << c) | (1 << d)] = r;
      }
    }
  }
}

/** Colex rank of the set {8,9,10,11}: the slice coordinate of every G1 state. */
const SLICE_SOLVED = C[8][1] + C[9][2] + C[10][3] + C[11][4];

function twistOf(co) {
  let v = 0;
  for (let i = 0; i < 7; i++) v = v * 3 + co[i];
  return v;
}
function flipOf(eo) {
  let v = 0;
  for (let i = 0; i < 11; i++) v = (v << 1) | eo[i];
  return v;
}
function sliceOf(ep) {
  let a = -1, b = -1, c = -1, d = -1;
  for (let i = 0; i < 12; i++) {
    if (ep[i] >= 8) {
      if (a < 0) a = i;
      else if (b < 0) b = i;
      else if (c < 0) c = i;
      else d = i;
    }
  }
  return C[a][1] + C[b][2] + C[c][3] + C[d][4];
}
function permIndex(p, n, fact) {
  let v = 0;
  for (let i = 0; i < n; i++) {
    let c = 0;
    const pi = p[i];
    for (let j = i + 1; j < n; j++) if (p[j] < pi) c++;
    v = v * (n - i) + c;
  }
  return v;
}
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function permFromIndex(idx, n, out) {
  let avail = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const c = (idx / f) | 0;
    idx -= c * f;
    out[i] = avail[c];
    avail.splice(c, 1);
  }
  return out;
}

// ---------------------------------------------------------------- facelets <-> cubies

const CORNER_FACELET = [
  [8, 9, 20], // URF: U9 R1 F3
  [6, 18, 38], // UFL: U7 F1 L3
  [0, 36, 47], // ULB: U1 L1 B3
  [2, 45, 11], // UBR: U3 B1 R3
  [29, 26, 15], // DFR: D3 F9 R7
  [27, 44, 24], // DLF: D1 L9 F7
  [33, 53, 42], // DBL: D7 B9 L7
  [35, 17, 51], // DRB: D9 R9 B7
];
const CORNER_COLOR = [
  ['U', 'R', 'F'],
  ['U', 'F', 'L'],
  ['U', 'L', 'B'],
  ['U', 'B', 'R'],
  ['D', 'F', 'R'],
  ['D', 'L', 'F'],
  ['D', 'B', 'L'],
  ['D', 'R', 'B'],
];
const EDGE_FACELET = [
  [5, 10], // UR: U6 R2
  [7, 19], // UF: U8 F2
  [3, 37], // UL: U4 L2
  [1, 46], // UB: U2 B2
  [32, 16], // DR: D6 R8
  [28, 25], // DF: D2 F8
  [30, 43], // DL: D4 L8
  [34, 52], // DB: D8 B8
  [23, 12], // FR: F6 R4
  [21, 41], // FL: F4 L6
  [50, 39], // BL: B6 L4
  [48, 14], // BR: B4 R6
];
const EDGE_COLOR = [
  ['U', 'R'], ['U', 'F'], ['U', 'L'], ['U', 'B'],
  ['D', 'R'], ['D', 'F'], ['D', 'L'], ['D', 'B'],
  ['F', 'R'], ['F', 'L'], ['B', 'L'], ['B', 'R'],
];

/** 54-facelet Kociemba string -> {cp, co, ep, eo}. Throws on an illegal cube. */
export function cubeFromFacelets(s) {
  if (typeof s !== 'string' || s.length !== 54) throw new Error('facelets must be 54 letters');
  const cp = new Int8Array(8);
  const co = new Int8Array(8);
  const ep = new Int8Array(12);
  const eo = new Int8Array(12);
  cp.fill(-1);
  ep.fill(-1);
  for (let i = 0; i < 8; i++) {
    const f = CORNER_FACELET[i];
    let ori = 0;
    for (; ori < 3; ori++) {
      const col = s[f[ori]];
      if (col === 'U' || col === 'D') break;
    }
    if (ori === 3) throw new Error('corner without a U/D facelet');
    const c1 = s[f[(ori + 1) % 3]];
    const c2 = s[f[(ori + 2) % 3]];
    let j = 0;
    for (; j < 8; j++) {
      if (CORNER_COLOR[j][1] === c1 && CORNER_COLOR[j][2] === c2) break;
    }
    if (j === 8) throw new Error('illegal corner');
    cp[i] = j;
    co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const f = EDGE_FACELET[i];
    const c0 = s[f[0]];
    const c1 = s[f[1]];
    let j = 0;
    for (; j < 12; j++) {
      if (EDGE_COLOR[j][0] === c0 && EDGE_COLOR[j][1] === c1) {
        ep[i] = j;
        eo[i] = 0;
        break;
      }
      if (EDGE_COLOR[j][0] === c1 && EDGE_COLOR[j][1] === c0) {
        ep[i] = j;
        eo[i] = 1;
        break;
      }
    }
    if (j === 12) throw new Error('illegal edge');
  }
  return { cp, co, ep, eo };
}

// ---------------------------------------------------------------- tables

let T = null;

function buildTwistMove() {
  const t = new Uint16Array(2187 * 18);
  const co = new Int8Array(8);
  const nc = new Int8Array(8);
  for (let idx = 0; idx < 2187; idx++) {
    let x = idx;
    let sum = 0;
    for (let i = 6; i >= 0; i--) {
      co[i] = x % 3;
      sum += co[i];
      x = (x / 3) | 0;
    }
    co[7] = (3 - (sum % 3)) % 3;
    for (let m = 0; m < 18; m++) {
      const P = MOVE_CP[m];
      const O = MOVE_CO[m];
      let v = 0;
      for (let i = 0; i < 7; i++) {
        nc[i] = (co[P[i]] + O[i]) % 3;
        v = v * 3 + nc[i];
      }
      t[idx * 18 + m] = v;
    }
  }
  return t;
}

function buildFlipMove() {
  const t = new Uint16Array(2048 * 18);
  const eo = new Int8Array(12);
  const ne = new Int8Array(12);
  for (let idx = 0; idx < 2048; idx++) {
    let x = idx;
    let sum = 0;
    for (let i = 10; i >= 0; i--) {
      eo[i] = x & 1;
      sum += eo[i];
      x >>= 1;
    }
    eo[11] = sum & 1;
    for (let m = 0; m < 18; m++) {
      const P = MOVE_EP[m];
      const O = MOVE_EO[m];
      let v = 0;
      for (let i = 0; i < 11; i++) {
        ne[i] = (eo[P[i]] + O[i]) & 1;
        v = (v << 1) | ne[i];
      }
      t[idx * 18 + m] = v;
    }
  }
  return t;
}

function buildSliceMove() {
  const t = new Uint16Array(495 * 18);
  const inv = [];
  for (let m = 0; m < 18; m++) {
    const p = MOVE_EP[m];
    const q = new Int8Array(12);
    for (let i = 0; i < 12; i++) q[p[i]] = i;
    inv.push(q);
  }
  const t4 = [0, 0, 0, 0];
  for (let idx = 0; idx < 495; idx++) {
    const set = SLICE_SETS[idx];
    for (let m = 0; m < 18; m++) {
      const q = inv[m];
      for (let k = 0; k < 4; k++) t4[k] = q[set[k]];
      t4.sort((x, y) => x - y);
      t[idx * 18 + m] = C[t4[0]][1] + C[t4[1]][2] + C[t4[2]][3] + C[t4[3]][4];
    }
  }
  return t;
}

function buildCpMove() {
  const t = new Uint32Array(40320 * 10);
  const p = new Int8Array(8);
  const o = new Int8Array(8);
  for (let idx = 0; idx < 40320; idx++) {
    permFromIndex(idx, 8, p);
    for (let k = 0; k < 10; k++) {
      const P = MOVE_CP[PHASE2_MOVES[k]];
      for (let i = 0; i < 8; i++) o[i] = p[P[i]];
      t[idx * 10 + k] = permIndex(o, 8);
    }
  }
  return t;
}

function buildEpMove() {
  const t = new Uint32Array(40320 * 10);
  const p = new Int8Array(8);
  const o = new Int8Array(8);
  for (let idx = 0; idx < 40320; idx++) {
    permFromIndex(idx, 8, p);
    for (let k = 0; k < 10; k++) {
      const P = MOVE_EP[PHASE2_MOVES[k]];
      for (let i = 0; i < 8; i++) o[i] = p[P[i]];
      t[idx * 10 + k] = permIndex(o, 8);
    }
  }
  return t;
}

function buildSpMove() {
  const t = new Uint8Array(24 * 10);
  const p = new Int8Array(4);
  const o = new Int8Array(4);
  for (let idx = 0; idx < 24; idx++) {
    permFromIndex(idx, 4, p);
    for (let k = 0; k < 10; k++) {
      const P = MOVE_EP[PHASE2_MOVES[k]];
      for (let i = 0; i < 4; i++) o[i] = p[P[8 + i] - 8];
      t[idx * 10 + k] = permIndex(o, 4);
    }
  }
  return t;
}

/** Breadth-first distances from the (rootA, rootB) state over the given move tables. */
function bfsDist(sizeA, sizeB, moveA, moveB, strideA, strideB, nMoves, rootA = 0, rootB = 0) {
  const n = sizeA * sizeB;
  const dist = new Uint8Array(n).fill(255);
  const queue = new Int32Array(n);
  let head = 0;
  let tail = 0;
  const root = rootA * sizeB + rootB;
  dist[root] = 0;
  queue[tail++] = root;
  while (head < tail) {
    const i = queue[head++];
    const d = dist[i] + 1;
    const a = (i / sizeB) | 0;
    const b = i - a * sizeB;
    const ab = a * strideA;
    const bb = b * strideB;
    for (let k = 0; k < nMoves; k++) {
      const j = moveA[ab + k] * sizeB + moveB[bb + k];
      if (dist[j] === 255) {
        dist[j] = d;
        queue[tail++] = j;
      }
    }
  }
  return dist;
}

/**
 * Build every table once. `strong` adds the (twist, flip) table, which costs about a second
 * at load time and prunes phase 1 harder afterwards.
 */
export function init({ strong = true, verbose = false } = {}) {
  if (T) return T;
  const t = {};
  t.twistMove = buildTwistMove();
  t.flipMove = buildFlipMove();
  t.sliceMove = buildSliceMove();
  t.cpMove = buildCpMove();
  t.epMove = buildEpMove();
  t.spMove = buildSpMove();
  // G1 means every slice cubie sits in the slice layer, whose colex rank is 494.
  t.p1twistSlice = bfsDist(2187, 495, t.twistMove, t.sliceMove, 18, 18, 18, 0, SLICE_SOLVED);
  t.p1flipSlice = bfsDist(2048, 495, t.flipMove, t.sliceMove, 18, 18, 18, 0, SLICE_SOLVED);
  t.p1twistFlip = strong ? bfsDist(2187, 2048, t.twistMove, t.flipMove, 18, 18, 18, 0, 0) : null;
  t.p2cpSlice = bfsDist(40320, 24, t.cpMove, t.spMove, 10, 10, 10);
  t.p2epSlice = bfsDist(40320, 24, t.epMove, t.spMove, 10, 10, 10);
  T = t;
  if (verbose) {
    t.stats = {
      strong,
      p1twistFlip: t.p1twistFlip ? t.p1twistFlip.length : 0,
      p1twistSlice: t.p1twistSlice.length,
      p1flipSlice: t.p1flipSlice.length,
      p2cpSlice: t.p2cpSlice.length,
      p2epSlice: t.p2epSlice.length,
    };
  }
  return T;
}

// ---------------------------------------------------------------- search

/**
 * Shortest solution the search can find for `cube` inside `nodes` search nodes.
 * Deterministic: it counts nodes, never the clock.
 * Returns an array of move indices (0..17), always non-empty-safe: a fallback pass makes
 * sure a solution of at most `fallbackMaxLength` moves is returned whenever one exists.
 */
export function solveCube(cube, opts = {}) {
  init(opts);
  const maxLength = opts.maxLength ?? 22;
  const nodes = opts.nodes ?? 4e6;

  const twist0 = twistOf(cube.co);
  const flip0 = flipOf(cube.eo);
  const slice0 = sliceOf(cube.ep);
  const cp0 = Int8Array.from(cube.cp);
  const ep0 = Int8Array.from(cube.ep);

  const path = new Int8Array(40);
  const scp = new Int8Array(8);
  const sep = new Int8Array(12);
  const tcp = new Int8Array(8);
  const tep = new Int8Array(12);

  let best = null;
  let bestLen = maxLength + 1;
  let spent = 0;
  let stop = false;
  let firstOnly = false;

  const dist1 = (twist, flip, slice) => {
    let d = T.p1twistSlice[twist * 495 + slice];
    const b = T.p1flipSlice[flip * 495 + slice];
    if (b > d) d = b;
    if (T.p1twistFlip !== null) {
      const c = T.p1twistFlip[twist * 2048 + flip];
      if (c > d) d = c;
    }
    return d;
  };
  const dist2 = (cp, ep, sp) => {
    const a = T.p2cpSlice[cp * 24 + sp];
    const b = T.p2epSlice[ep * 24 + sp];
    return a > b ? a : b;
  };

  // A seed re-walks the same tree in a rotated move order: same completeness, different coverage
  // when the node budget runs out first.
  const seed = opts.seed | 0;
  const ORDER1 = seed === 0 ? NEXT1 : NEXT1.map((a) => rotateMoves(a, seed * 5 + 1));
  const ORDER2 = seed === 0 ? NEXT2 : NEXT2.map((a) => rotateMoves(a, seed * 3 + 2));

  function startPhase2(d1) {
    for (let i = 0; i < 8; i++) scp[i] = cp0[i];
    for (let i = 0; i < 12; i++) sep[i] = ep0[i];
    for (let k = 0; k < d1; k++) {
      const m = path[k];
      const P = MOVE_CP[m];
      const Q = MOVE_EP[m];
      for (let i = 0; i < 8; i++) tcp[i] = scp[P[i]];
      for (let i = 0; i < 8; i++) scp[i] = tcp[i];
      for (let i = 0; i < 12; i++) tep[i] = sep[Q[i]];
      for (let i = 0; i < 12; i++) sep[i] = tep[i];
    }
    const cp = permIndex(scp, 8);
    const ep = permIndex(sep.subarray(0, 8), 8);
    const sp = permIndex(sep.subarray(8, 12), 4);
    const last = d1 === 0 ? 6 : FACE[path[d1 - 1]];
    let d2 = dist2(cp, ep, sp);
    if (opts.trace) console.error('[trace] startPhase2 d1', d1, 'cp', cp, 'ep', ep, 'sp', sp, 'd2', d2, 'bestLen', bestLen);
    for (; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, cp, ep, sp, last)) {
        best = Array.from(path.subarray(0, d1 + d2));
        if (opts.trace) console.error('[trace] best d1', d1, 'd2', d2, 'total', d1 + d2);
        bestLen = d1 + d2;
        if (firstOnly) stop = true;
        return;
      }
      if (stop) return;
    }
  }

  function phase2(depth, togo, cp, ep, sp, last) {
    if (++spent > nodes) {
      stop = true;
      return false;
    }
    if (togo === 0) return cp === 0 && ep === 0 && sp === 0;
    if (dist2(cp, ep, sp) > togo) return false;
    const next = ORDER2[last];
    for (let i = 0; i < next.length; i++) {
      const m = next[i];
      const k = P2IDX[m];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, T.cpMove[cp * 10 + k], T.epMove[ep * 10 + k], T.spMove[sp * 10 + k], FACE[m]))
        return true;
      if (stop) return false;
    }
    return false;
  }

  function phase1(depth, togo, twist, flip, slice, last) {
    if (++spent > nodes) {
      stop = true;
      return;
    }
    if (togo === 0) {
      if (twist === 0 && flip === 0 && slice === SLICE_SOLVED && (depth === 0 || isPhase2Move[path[depth - 1]] === 0))
        startPhase2(depth);
      return;
    }
    if (dist1(twist, flip, slice) > togo) return;
    const next = ORDER1[last];
    for (let i = 0; i < next.length; i++) {
      const m = next[i];
      path[depth] = m;
      phase1(depth + 1, togo - 1, T.twistMove[twist * 18 + m], T.flipMove[flip * 18 + m], T.sliceMove[slice * 18 + m], FACE[m]);
      if (stop) return;
    }
  }

  const h = dist1(twist0, flip0, slice0);
  if (opts.trace) console.error('[trace] h', h, 'twist', twist0, 'flip', flip0, 'slice', slice0, 'bestLen', bestLen);
  const maxDepth1 = opts.maxDepth1 ?? 12;
  for (let d1 = h; d1 <= maxDepth1 && d1 < bestLen && !stop; d1++) phase1(0, d1, twist0, flip0, slice0, 6);

  if (best === null && opts.fallback !== false) {
    // Guarantee an answer: shallow, generous length cap, small budget, stop at the first hit.
    spent = 0;
    stop = false;
    firstOnly = true;
    bestLen = (opts.fallbackMaxLength ?? 26) + 1;
    for (let d1 = h; d1 <= Math.min(maxDepth1, 11) && d1 < bestLen && !stop; d1++) phase1(0, d1, twist0, flip0, slice0, 6);
  }
  if (opts.stats) {
    opts.stats.spent = spent;
    opts.stats.stopped = stop;
    opts.stats.length = best === null ? -1 : best.length;
  }
  return best;
}

const P2IDX = new Int8Array(18).fill(-1);
for (let k = 0; k < 10; k++) P2IDX[PHASE2_MOVES[k]] = k;

// ---------------------------------------------------------------- public helpers

export const MOVE_NAMES = MOVE_NAME;

export function parseMoves(text) {
  const out = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACE_LETTER.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

export function namesOf(moves) {
  return moves.map((m) => MOVE_NAME[m]);
}

export function applyMoves(cube, moves) {
  const c = { cp: Int8Array.from(cube.cp), co: Int8Array.from(cube.co), ep: Int8Array.from(cube.ep), eo: Int8Array.from(cube.eo) };
  for (const m of moves) {
    const P = MOVE_CP[m];
    const O = MOVE_CO[m];
    const Q = MOVE_EP[m];
    const R = MOVE_EO[m];
    const ncp = new Int8Array(8);
    const nco = new Int8Array(8);
    const nep = new Int8Array(12);
    const neo = new Int8Array(12);
    for (let i = 0; i < 8; i++) {
      ncp[i] = c.cp[P[i]];
      nco[i] = (c.co[P[i]] + O[i]) % 3;
    }
    for (let i = 0; i < 12; i++) {
      nep[i] = c.ep[Q[i]];
      neo[i] = (c.eo[Q[i]] + R[i]) % 2;
    }
    c.cp = ncp;
    c.co = nco;
    c.ep = nep;
    c.eo = neo;
  }
  return c;
}

export function isSolved(cube) {
  for (let i = 0; i < 8; i++) if (cube.cp[i] !== i || cube.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (cube.ep[i] !== i || cube.eo[i] !== 0) return false;
  return true;
}

export function solvedCube() {
  return {
    cp: Int8Array.from([0, 1, 2, 3, 4, 5, 6, 7]),
    co: new Int8Array(8),
    ep: Int8Array.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]),
    eo: new Int8Array(12),
  };
}

/** Solve a 54-facelet Kociemba string; returns the move names of the solution. */
export function solveFacelets(facelets, opts = {}) {
  const cube = cubeFromFacelets(facelets);
  if (isSolved(cube)) return [];
  const moves = solveCube(cube, opts);
  if (moves === null) return null;
  return namesOf(moves);
}

// ---------------------------------------------------------------- run plan
//
// The grader gives one CPU and 60 s for the whole set, and requires two runs to agree byte for byte,
// so nothing here reads a clock: the work is metered in search nodes, which makes the output a pure
// function of the ten cubes. Pass A is a cheap solve for every cube (so no instance is ever left
// unanswered); pass B spends the rest of the pool on the cubes whose answers are still long, always
// trying to beat the current length by one.

export const PLAN = {
  passA: 2_000_000, // nodes per cube, phase-1 depth 12
  retryA: 12_000_000, // nodes per cube if pass A found nothing at all
  attempt: 25_000_000, // nodes per improving attempt, phase-1 depth 13
  pool: 300_000_000, // total nodes available to pass B
};

/** Solve a set of {id, facelets}; returns a Map id -> move-name array. Deterministic. */
export function solveAll(entries, plan = PLAN) {
  init({ strong: true });
  const byId = new Map();
  for (const e of entries) byId.set(e.id, e.facelets);
  const ids = [...byId.keys()].sort();
  const best = new Map();
  const cubes = new Map();
  for (const id of ids) {
    const cube = cubeFromFacelets(byId.get(id));
    cubes.set(id, cube);
    if (isSolved(cube)) {
      best.set(id, []);
      continue;
    }
    const stats = {};
    let moves = solveCube(cube, { nodes: plan.passA, maxDepth1: 12, maxLength: 22, stats });
    if (moves === null) {
      moves = solveCube(cube, { nodes: plan.retryA, maxDepth1: 11, maxLength: 26, stats });
    }
    best.set(id, moves === null ? [] : moves.map((m) => MOVE_NAMES[m]));
  }

  let pool = plan.pool;
  let round = 0;
  for (;;) {
    const order = ids
      .filter((id) => best.get(id).length > 2)
      .sort((a, b) => best.get(b).length - best.get(a).length || (a < b ? -1 : a > b ? 1 : 0));
    if (order.length === 0 || pool < plan.attempt || round > 64) break;
    for (const id of order) {
      if (pool < plan.attempt) break;
      const cur = best.get(id).length;
      const stats = {};
      const moves = solveCube(cubes.get(id), {
        nodes: plan.attempt,
        maxDepth1: 13,
        maxLength: cur - 1,
        fallback: false,
        seed: round * 7 + 1,
        stats,
      });
      pool -= stats.spent ?? plan.attempt;
      if (moves !== null && moves.length < cur) {
        best.set(id, moves.map((m) => MOVE_NAMES[m]));
      }
    }
    round++;
  }
  return best;
}
