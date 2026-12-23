import { generate, type Spec } from './generator.ts';
import { startState, trace, rotations } from './light.ts';
import { hashSeed, Rng } from './rng.ts';
import type { Action, BoardState, Level, PieceKind } from './types.ts';

export const START_BANK = 10;
/** A weekly run is over after this many boards, so the ranking rewards skill and not patience. */
export const WEEKLY_BOARDS = 40;

export function applyAction(lv: Level, st: BoardState, [i, q]: Action): boolean {
  const p = lv.pieces[i];
  if (!p) return false;
  if (q === -1) {
    const n = rotations(p);
    if (n === 1) return false;
    st.rot[i] = (st.rot[i] + 1) % n;
    return true;
  }
  if (!p.rail || !Number.isInteger(q) || q < 0 || q >= p.rail.len || q === st.pos[i]) return false;
  st.pos[i] = q;
  return true;
}

/** Difficulty curve for generated modes. */
export function specFor(tier: number, rng: Rng): Spec {
  const t = Math.min(tier, 24);
  const size = t < 3 ? 5 : t < 9 ? 6 : 7;
  const w = Math.min(6, size), h = size;
  const count = Math.min(7, 2 + Math.floor(t / 3));
  const pool: PieceKind[] = t < 3 ? ['m'] : t < 6 ? ['m', 'm', 'w'] : ['m', 'm', 'w', 's'];
  const kinds = Array.from({ length: count }, () => rng.pick(pool));
  const white = t >= 8 && rng.chance(45);
  const colors = white ? (t > 14 ? [7, rng.pick([1, 2, 4])] : [7])
    : rng.shuffle([1, 2, 4]).slice(0, t < 2 ? 1 : t < 10 ? 2 : 3);
  if (white) kinds.splice(1, 0, 'p');
  const par = Math.min(8, 1 + Math.floor(t / 3));
  return {
    w, h, colors, kinds, par: [par, par + 2],
    rails: t < 4 ? 0 : t < 10 ? 1 : 2,
    gems: Math.min(4, Math.max(colors.length, 1 + Math.floor(t / 5))),
    walls: rng.int(4), mixes: white || t < 2 ? 0 : 1,
  };
}

export function runBoard(seed: number, index: number): Level {
  const rng = new Rng(hashSeed(`${seed}:${index}`));
  return generate(rng, specFor(index, rng), 2);
}
/** Moves returned to the bank for clearing a board. The spare moves dry up as the run goes on. */
export const refund = (index: number, par: number) => par + (index < 6 ? 2 : index < 16 ? 1 : 0);
export const boardPoints = (index: number, par: number, moves: number) =>
  par * 100 + index * 20 + (moves <= par ? 150 : 0);

/** Replays a run move by move. The server uses this, so a posted score has to be a playable one. */
export function verifyRun(board: (index: number) => Level, log: Action[][]): { score: number; boards: number } | null {
  let bank = START_BANK, score = 0, boards = 0;
  if (log.length > WEEKLY_BOARDS + 1 || log[WEEKLY_BOARDS]?.length) return null;
  for (let b = 0; b < Math.min(log.length, WEEKLY_BOARDS); b++) {
    const lv = board(b), st = startState(lv);
    let solved = false, n = 0;
    for (const a of log[b]) {
      if (solved || bank <= 0 || !applyAction(lv, st, a)) return null;
      bank--; n++;
      solved = trace(lv, st).solved;
    }
    if (!solved) return b === log.length - 1 ? { score, boards } : null;
    score += boardPoints(b, lv.par, n); boards++;
    bank += refund(b, lv.par);
  }
  return { score, boards };
}
