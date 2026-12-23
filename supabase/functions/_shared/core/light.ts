import type { BoardState, Level, Piece } from './types.ts';

export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];
const SLASH = [1, 0, 3, 2];
const BACK = [3, 2, 1, 0];

export const rotations = (p: Piece) => (p.t === 'w' ? 4 : p.t === 'p' ? 1 : 2);
export const cellOf = (p: Piece, pos: number): [number, number] =>
  p.rail ? (p.rail.axis === 'h' ? [p.rail.x + pos, p.rail.y] : [p.rail.x, p.rail.y + pos]) : [p.x, p.y];

/** Outgoing light, as four masks packed 3 bits per direction, for light `m` travelling `d`. */
export function route(t: Piece['t'], r: number, d: number, m: number): number {
  switch (t) {
    case 'm': return m << (3 * (r ? BACK : SLASH)[d]);
    case 's': return (m << (3 * (r ? BACK : SLASH)[d])) | (m << (3 * d));
    case 'w': {
      const side = (d + 2) & 3;
      if (side === r) return m << (3 * ((r + 1) & 3));
      if (side === ((r + 1) & 3)) return m << (3 * r);
      return 0;
    }
    case 'p': return ((m & 1) << (3 * ((d + 3) & 3))) | ((m & 2) << (3 * d)) | ((m & 4) << (3 * ((d + 1) & 3)));
  }
}

const EMPTY = -1, WALL = -2, GEM = -100, UNKNOWN = 1000;

export interface Light {
  /** Light entering each cell, indexed [cell * 4 + direction of travel]. */
  into: Uint8Array;
  /** Light leaving each cell, same indexing. */
  out: Uint8Array;
  /** Colour received by each gem. */
  gems: number[];
  solved: boolean;
  /** First undecided piece that light reached (solver only). */
  open: number;
}

/**
 * Traces every beam. Light only ever adds up, so the work list always settles, even with loops.
 * With `known`, undecided pieces swallow light and are reported in `open`.
 */
export function trace(lv: Level, st: BoardState, known?: boolean[]): Light {
  const { w, h } = lv, n = w * h;
  const grid = new Int16Array(n).fill(EMPTY);
  for (const [x, y] of lv.walls) grid[y * w + x] = WALL;
  lv.gems.forEach((g, i) => { grid[g.y * w + g.x] = GEM - i; });
  lv.pieces.forEach((p, i) => {
    if (known && !known[i]) {
      const len = p.rail ? p.rail.len : 1;
      for (let k = 0; k < len; k++) { const [x, y] = cellOf(p, k); grid[y * w + x] = UNKNOWN + i; }
    } else { const [x, y] = cellOf(p, st.pos[i]); grid[y * w + x] = i; }
  });
  const into = new Uint8Array(n * 4), out = new Uint8Array(n * 4);
  const gems = lv.gems.map(() => 0);
  let open = -1;
  const stack: number[] = [];
  const enter = (x: number, y: number, d: number, m: number) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const k = (y * w + x) * 4 + d;
    const add = m & ~into[k];
    if (!add) return;
    into[k] |= add;
    stack.push(k, add);
  };
  for (const s of lv.src) {
    const d = (s.side + 2) & 3;
    enter(s.side === 1 ? w - 1 : s.side === 3 ? 0 : s.i, s.side === 2 ? h - 1 : s.side === 0 ? 0 : s.i, d, s.c);
  }
  while (stack.length) {
    const m = stack.pop()!, k = stack.pop()!;
    const d = k & 3, cell = k >> 2, x = cell % w, y = (cell / w) | 0, g = grid[cell];
    let r = 0;
    if (g === EMPTY) r = m << (3 * d);
    else if (g === WALL) continue;
    else if (g <= GEM) { gems[GEM - g] |= m; continue; }
    else if (g >= UNKNOWN) { if (open < 0) open = g - UNKNOWN; continue; }
    else r = route(lv.pieces[g].t, st.rot[g], d, m);
    for (let q = 0; q < 4; q++) {
      const o = (r >> (3 * q)) & 7;
      if (o) { out[cell * 4 + q] |= o; enter(x + DX[q], y + DY[q], q, o); }
    }
  }
  return { into, out, gems, open, solved: lv.gems.every((g, i) => gems[i] === g.c) };
}

export const startState = (lv: Level): BoardState => ({
  rot: lv.pieces.map((p) => p.r), pos: lv.pieces.map((p) => p.pos ?? 0),
});
