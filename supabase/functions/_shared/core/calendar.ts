import { hashSeed, Rng } from './rng.ts';
import { generate } from './generator.ts';
import { specFor } from './run.ts';
import type { Level } from './types.ts';

/** Days and weeks are counted in UTC, so the whole world shares one board and one reset. */
export const dayNumber = (ms = Date.now()) => Math.floor(ms / 864e5);
export const dayKey = (n: number) => new Date(n * 864e5).toISOString().slice(0, 10);
/** Week number; weeks turn over on Monday 00:00 UTC. */
export const weekNumber = (ms = Date.now()) => Math.floor((dayNumber(ms) + 3) / 7);
export const weekSeed = (w: number) => hashSeed(`week:${w}`);
export const msToNextDay = (ms = Date.now()) => 864e5 - (ms % 864e5);
export const msToNextWeek = (ms = Date.now()) => ((weekNumber(ms) + 1) * 7 - 3) * 864e5 - ms;

export function dailyLevel(day: number): Level {
  const rng = new Rng(hashSeed(`day:${dayKey(day)}`));
  // Gentle on Monday, hardest on Sunday.
  const weekday = (day + 3) % 7;
  return generate(rng, specFor(6 + weekday * 2, rng), 4);
}
