import { generate } from './generator.ts';
import { startState, trace } from './light.ts';
import { hashSeed, Rng } from './rng.ts';
import { applyAction } from './run.ts';
import type { Action, Level, PieceKind } from './types.ts';

/** Levels to solve before live races open. The database checks the same number (race_min, last set in 0004_race_unlock_trial.sql). 30 is a trial; the plan was 1,000. */
export const RACE_UNLOCK = 30;
export const RACE_PLAYERS = 4;

/** One hard board per race, the same for everyone in it. */
export function raceBoard(seed: number): Level {
  const rng = new Rng(hashSeed(`race:${seed}`)), kinds: PieceKind[] = ['p', 'w', rng.pick(['w', 's']), 's', 'm', 'm', 'm', 'm'];
  return generate(rng, { w: 6, h: 7, colors: [7, rng.pick([1, 2, 4])], kinds, rails: 2, gems: 4, walls: rng.int(4), mixes: 1, par: [7, 12] }, 2);
}
/** Replays a player's moves. Returns how many it took, or null if they do not solve the board. */
export function verifyRace(lv: Level, log: Action[]): number | null {
  const st = startState(lv);
  for (let i = 0; i < log.length; i++) {
    if (!applyAction(lv, st, log[i])) return null;
    if (trace(lv, st).solved) return i === log.length - 1 ? log.length : null;
  }
  return null;
}
