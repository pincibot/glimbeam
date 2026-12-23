import { rotations, trace } from './light.ts';
import type { Action, BoardState, Level } from './types.ts';

export interface Solution { cost: number; state: BoardState }

/**
 * Exact shortest solution. Decides pieces only when light reaches them and drops a branch as soon as
 * a gem receives a colour it does not want, because light can never be taken away again.
 */
export function solve(lv: Level, from: BoardState, maxCost = 99, maxNodes = 200000): Solution | null {
  const known = lv.pieces.map(() => false);
  const st: BoardState = { rot: [...from.rot], pos: [...from.pos] };
  let best: Solution | null = null, bound = maxCost + 1, nodes = 0;
  const walk = (cost: number) => {
    if (cost >= bound || ++nodes > maxNodes) return;
    const l = trace(lv, st, known);
    for (let i = 0; i < l.gems.length; i++) if (l.gems[i] & ~lv.gems[i].c) return;
    if (l.open < 0) {
      if (l.solved) { best = { cost, state: { rot: [...st.rot], pos: [...st.pos] } }; bound = cost; }
      return;
    }
    const p = lv.pieces[l.open], i = l.open, n = rotations(p), len = p.rail?.len ?? 1;
    const r0 = st.rot[i], p0 = st.pos[i];
    known[i] = true;
    for (let slide = 0; slide < 2; slide++) for (let dr = 0; dr < n; dr++) for (let q = 0; q < len; q++) {
      if ((q !== p0) !== !!slide) continue;
      st.rot[i] = (r0 + dr) % n; st.pos[i] = q;
      walk(cost + dr + slide);
    }
    st.rot[i] = r0; st.pos[i] = p0; known[i] = false;
  };
  walk(0);
  return nodes > maxNodes && !best ? null : best;
}

/** Next move on a shortest route from here, or null when none is needed or known. */
export function hint(lv: Level, from: BoardState): Action | null {
  const s = solve(lv, from);
  if (!s) return null;
  for (let i = 0; i < lv.pieces.length; i++) {
    if (s.state.pos[i] !== from.pos[i]) return [i, s.state.pos[i]];
    if (s.state.rot[i] !== from.rot[i]) return [i, -1];
  }
  return null;
}
