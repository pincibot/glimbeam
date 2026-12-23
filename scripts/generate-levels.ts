/** Builds src/data/levels.json: 6 worlds x 20 boards, each with its exact shortest solution. */
import { writeFileSync } from 'node:fs';
import { generate, bits, type Spec } from '../src/core/generator.ts';
import { rotations, startState } from '../src/core/light.ts';
import { hashSeed, Rng } from '../src/core/rng.ts';
import { solve } from '../src/core/solver.ts';
import type { Level, PieceKind } from '../src/core/types.ts';

const lerp = (a: number, b: number, t: number) => Math.round(a + (b - a) * t);
type Need = (l: Level) => boolean;
const kind = (k: PieceKind): Need => (l) => l.pieces.some((p) => p.t === k);
const rail: Need = (l) => l.pieces.some((p) => p.rail);
const mixed: Need = (l) => l.gems.some((g) => bits(g.c) > 1);
const plain: Need = (l) => !mixed(l);

/** How many pieces a shortest solution touches: the number of real choices, unlike par, which also counts repeat taps. */
function decisions(l: Level): number {
  const from = startState(l), to = solve(l, from, 99, 5e6)!.state;
  return l.pieces.filter((_, i) => to.rot[i] !== from.rot[i] || to.pos[i] !== from.pos[i]).length;
}
/** Ways the board can be set: how hard it is to solve by luck. */
const states = (l: Level) => l.pieces.reduce((n, p) => n * rotations(p) * (p.rail?.len ?? 1), 1);
const hardness = (l: Level) => Math.log2(states(l)) + decisions(l) * 1.5 + l.par * 0.4;

/**
 * World 1 shows mirrors, mixing, rails and prisms, five boards each, so the best ideas come early.
 * Worlds 2 to 6 each go deep on one idea, starting with one easy board and then two choices or more.
 */
function plan(world: number, n: number, rng: Rng): { spec: Spec; need: Need[]; choices: number } {
  const k: PieceKind[] = [];
  const add = (piece: PieceKind, c: number) => { for (let i = 0; i < c; i++) k.push(piece); };
  const one = () => [rng.pick([1, 2, 4])], two = () => rng.shuffle([1, 2, 4]).slice(0, 2), three = () => rng.shuffle([1, 2, 4]);
  const make = (w: number, h: number, colors: number[], gems: number, rails: number, mixes: number, par: [number, number], walls = n % 4): Spec => ({ w, h, colors, kinds: k, gems, rails, mixes, par, walls });
  if (world === 0) {
    const s = n % 5, part = (n / 5) | 0, par = [1, 2, 2, 3, 3][s];
    if (part === 0) { add('m', [1, 2, 3, 3, 4][s]); return { spec: make(4, s < 3 ? 4 : 5, one(), 1, 0, 0, [par, par], 0), need: [plain], choices: par }; }
    if (part === 1) { add('m', [1, 2, 3, 4, 4][s]); return { spec: make(s < 2 ? 4 : 5, 5, s < 2 ? [1, 2] : two(), s < 3 ? 1 : 2, 0, 1, [par, par + 1], 0), need: [mixed], choices: par }; }
    if (part === 2) { add('m', [1, 2, 3, 3, 4][s]); return { spec: make(s < 2 ? 4 : 5, 5, s < 2 ? one() : two(), s < 3 ? 1 : 2, s < 3 ? 1 : 2, 0, [par, par + 1], s), need: [rail], choices: par }; }
    k.push('p'); add('m', [1, 2, 3, 3, 4][s]); return { spec: make(5, s < 2 ? 5 : 6, [7], s < 2 ? 2 : 3, s > 2 ? 1 : 0, 0, [par, par + 1], s), need: [kind('p')], choices: par };
  }
  const t = n / 19, choices = n === 0 ? 1 : lerp(2, world === 5 ? 6 : 5, t), par: [number, number] = [choices, choices + (world === 2 ? 5 : 3)];
  const w = n < 3 ? 4 : n < 10 ? 5 : world > 2 ? 6 : 5, h = n < 3 ? 5 : n < 12 || world < 4 ? 6 : 7;
  switch (world) {
    case 1: add('m', lerp(2, 6, t)); return { spec: make(w, h, n < 10 ? two() : three(), n < 4 ? 1 : n < 13 ? 2 : 3, n % 3 === 2 && n > 4 ? 1 : 0, n > 12 ? 2 : 1, par), need: [mixed], choices };
    case 2: add('w', lerp(1, 3, t)); add('m', lerp(0, 3, t) + (n ? 1 : 0)); return { spec: make(w, h, n < 4 ? one() : n < 14 ? two() : three(), n < 5 ? 1 : 2, n > 13 ? 1 : 0, n < 6 ? 0 : 1, par), need: [kind('w')], choices };
    case 3: add('m', lerp(1, 4, t) + (n ? 1 : 0)); if (n > 9) add('w', 1); return { spec: make(w, h, n < 4 ? one() : n < 14 ? two() : three(), n < 4 ? 1 : 2, n < 5 ? 1 : n < 14 ? 2 : 3, n < 6 ? 0 : 1, par), need: [rail], choices };
    case 4: add('s', n < 8 ? 1 : 2); add('m', lerp(1, 4, t)); if (n > 11) add('w', 1); return { spec: make(w, h, n < 5 ? one() : n < 14 ? two() : three(), n < 10 ? 2 : 3, n < 5 ? 0 : n < 14 ? 1 : 2, n < 6 ? 0 : 1, par), need: [kind('s')], choices };
    default: k.push('p'); add('m', lerp(1, 4, t) + (n ? 1 : 0)); if (n > 5) add('w', 1); if (n > 10) add('s', 1); return { spec: make(n < 3 ? 5 : 6, n < 3 ? 6 : 7, n < 8 ? [7] : [7, rng.pick([1, 2, 4])], n < 6 ? 2 : n < 14 ? 3 : 4, n < 4 ? 0 : n < 12 ? 1 : 2, n < 6 ? 0 : 1, par), need: [kind('p')], choices };
  }
}

const out: Level[] = [];
for (let world = 0; world < 6; world++) {
  const set: Level[] = [];
  for (let n = 0; n < 20; n++) {
    let best: Level | null = null;
    for (let round = 0; round < 400 && !best; round++) {
      const rng = new Rng(hashSeed(`glimbeam:${world}:${n}:${round}`)), { spec, need, choices } = plan(world, n, rng);
      const l = generate(rng, spec, 5), want = Math.max(1, choices - Math.floor(round / 80));
      if (need.every((f) => f(l)) && decisions(l) >= want && l.par <= spec.par[1] + 1) best = l;
    }
    if (!best) throw new Error(`no board for ${world}-${n}`);
    if (solve(best, startState(best), 99, 5e6)?.cost !== best.par) throw new Error(`par mismatch in ${world}-${n}`);
    set.push(best);
  }
  // Easy to hard. World 1 keeps its four lessons apart; elsewhere the opener stays first.
  const order = (a: Level, b: Level) => hardness(a) - hardness(b);
  const sorted = world === 0 ? [0, 5, 10, 15].flatMap((i) => set.slice(i, i + 5).sort(order)) : [set[0], ...set.slice(1).sort(order)];
  // Every fifth board is a challenge with a move limit, except the very first lesson.
  sorted.forEach((l, n) => { if (n % 5 === 4 && out.length + n > 4) l.lim = l.par + (world < 2 ? 3 : 2); });
  console.log(`world ${world + 1}  par ${sorted.map((l) => l.par).join(' ')}  | choices ${sorted.map(decisions).join(' ')} | log2 states ${sorted.map((l) => Math.round(Math.log2(states(l)))).join(' ')}`);
  out.push(...sorted);
}
if (new Set(out.map((l) => JSON.stringify(l))).size !== out.length) throw new Error('duplicate boards');
writeFileSync(new URL('../src/data/levels.json', import.meta.url), `[\n${out.map((l) => JSON.stringify(l)).join(',\n')}\n]\n`);
console.log(out.length, 'boards written');
