import { rotations, startState, trace } from './light.ts';
import { Rng } from './rng.ts';
import { solve } from './solver.ts';
import type { Dir, Level, Piece, PieceKind } from './types.ts';

export interface Spec {
  w: number; h: number;
  /** Colours of the light sources, one beam each. */
  colors: number[];
  /** Pieces to place, in order. */
  kinds: PieceKind[];
  rails: number; gems: number; walls: number;
  par: [number, number];
  /** At least this many gems must need a mixed colour. */
  mixes?: number;
}
export const bits = (m: number) => (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1);

/** Builds a solved board by bending real beams, then scrambles it. Always solvable by construction. */
function attempt(rng: Rng, s: Spec): Level | null {
  const { w, h } = s;
  const lv: Level = { w, h, src: [], gems: [], walls: [], pieces: [], par: 0 };
  const edges: [Dir, number][] = [];
  for (let i = 0; i < w; i++) edges.push([0, i], [2, i]);
  for (let i = 0; i < h; i++) edges.push([1, i], [3, i]);
  rng.shuffle(edges);
  for (const c of s.colors) {
    const e = edges.find(([side, i]) => !lv.src.some((q) => ((q.side + side) & 1) === 0 && q.i === i));
    if (!e) return null;
    lv.src.push({ side: e[0], i: e[1], c });
    edges.splice(edges.indexOf(e), 1);
  }
  const used = new Set<number>();
  const lit = () => {
    const l = trace(lv, startState(lv)), out: { cell: number; mask: number; ways: number }[] = [];
    for (let c = 0; c < w * h; c++) {
      if (used.has(c)) continue;
      let mask = 0, ways = 0;
      for (let d = 0; d < 4; d++) if (l.into[c * 4 + d]) { mask |= l.into[c * 4 + d]; ways++; }
      if (mask) out.push({ cell: c, mask, ways });
    }
    return out;
  };
  for (const t of s.kinds) {
    let cells = lit();
    if (t === 'p') cells = cells.filter((c) => c.ways > 1 || bits(c.mask) > 1);
    if (!cells.length) return null;
    const c = rng.pick(cells).cell;
    used.add(c);
    const p: Piece = { t, x: c % w, y: (c / w) | 0, r: 0 };
    p.r = rng.int(rotations(p));
    if (t === 'w') { // open side must face a beam
      const l = trace(lv, startState(lv));
      const d = [0, 1, 2, 3].filter((q) => l.into[c * 4 + q]);
      const side = (rng.pick(d) + 2) & 3;
      p.r = rng.chance(50) ? side : (side + 3) & 3;
    }
    lv.pieces.push(p);
  }
  for (let g = 0; g < s.gems; g++) {
    const cells = lit();
    if (!cells.length) return null;
    const pool = cells.flatMap((c) => Array<number>(c.ways > 1 && bits(c.mask) > 1 ? 7 : 1).fill(c.cell));
    const c = rng.pick(pool);
    used.add(c);
    lv.gems.push({ x: c % w, y: (c / w) | 0, c: 0 });
  }
  let l = trace(lv, startState(lv));
  lv.gems.forEach((g, i) => { g.c = l.gems[i]; });
  if (lv.gems.some((g) => !g.c) || lv.gems.filter((g) => bits(g.c) > 1).length < (s.mixes ?? 0)) return null;
  const touched = (p: Piece) => [0, 1, 2, 3].some((d) => l.into[(p.y * w + p.x) * 4 + d]);
  const kept = lv.pieces.filter(touched);
  if (kept.length < lv.pieces.length - (lv.pieces.length >> 2)) return null;
  for (const p of lv.pieces) if (!kept.includes(p)) used.delete(p.y * w + p.x);
  lv.pieces = kept;

  // Put some pieces on rails that run over free cells.
  const order = rng.shuffle(lv.pieces.map((_, i) => i));
  let rails = 0;
  for (const i of order) {
    if (rails === s.rails) break;
    const p = lv.pieces[i], h0 = rng.chance(50);
    for (const axis of h0 ? (['h', 'v'] as const) : (['v', 'h'] as const)) {
      const ax = axis === 'h' ? 1 : 0, ay = 1 - ax;
      const free = (k: number) => {
        const x = p.x + ax * k, y = p.y + ay * k;
        return x >= 0 && y >= 0 && x < w && y < h && !used.has(y * w + x);
      };
      let a = 0, b = 0;
      while (b - a < 3) {
        const opts = [free(a - 1) ? -1 : 0, free(b + 1) ? 1 : 0].filter(Boolean);
        if (!opts.length || (b - a >= 1 && rng.chance(35))) break;
        if (rng.pick(opts) < 0) a--; else b++;
      }
      if (b - a < 1) continue;
      for (let k = a; k <= b; k++) used.add((p.y + ay * k) * w + p.x + ax * k);
      p.rail = { axis, x: p.x + ax * a, y: p.y + ay * a, len: b - a + 1 };
      p.pos = -a; rails++;
      break;
    }
  }
  if (rails < s.rails) return null;
  l = trace(lv, startState(lv));
  for (let k = 0, t = 0; k < s.walls && t < 40; t++) {
    const c = rng.int(w * h);
    if (used.has(c) || [0, 1, 2, 3].some((d) => l.into[c * 4 + d])) continue;
    used.add(c); lv.walls.push([c % w, (c / w) | 0]); k++;
  }
  for (const p of lv.pieces) {
    p.r = rng.int(rotations(p));
    if (p.rail) p.pos = rng.int(p.rail.len);
  }
  const start = trace(lv, startState(lv));
  if (start.gems.filter((m, i) => m === lv.gems[i].c).length * 2 > lv.gems.length) return null;
  const sol = solve(lv, startState(lv), s.par[1], 6000);
  if (!sol || sol.cost < s.par[0]) return null;
  lv.par = sol.cost;
  return lv;
}

const quality = (l: Level) => {
  const mix = l.gems.filter((g) => bits(g.c) > 1).length;
  const edge = l.gems.filter((g) => g.x > 0 && g.y > 0 && g.x < l.w - 1 && g.y < l.h - 1).length;
  return l.par * 10 + mix * 8 + edge * 2 - (l.pieces.length * 3);
};

/** Best of `want` valid boards. The spec is loosened step by step, so a board always comes back. */
export function generate(rng: Rng, spec: Spec, want = 3): Level {
  const s = { ...spec, kinds: [...spec.kinds] };
  for (let round = 0; round < 12; round++) {
    let best: Level | null = null, found = 0;
    for (let t = 0; t < 250 && found < want; t++) {
      const l = attempt(rng, s);
      if (l) { found++; if (!best || quality(l) > quality(best)) best = l; }
    }
    if (best) return best;
    s.par = [round % 2 ? Math.max(1, s.par[0] - 1) : s.par[0], s.par[1] + 1];
    if (round === 1) s.mixes = Math.max(0, (s.mixes ?? 0) - 1);
    if (round % 2 === 0 && s.gems > 1) s.gems--;
    if (round > 1) s.rails = Math.max(0, s.rails - 1);
  }
  throw new Error('Could not build a board for this spec');
}
