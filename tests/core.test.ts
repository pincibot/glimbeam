import { describe, expect, it } from 'vitest';
import levels from '../src/data/levels.json';
import { dailyLevel, dayNumber, weekNumber, weekSeed, msToNextWeek } from '../src/core/calendar.ts';
import { bits } from '../src/core/generator.ts';
import { route, startState, trace } from '../src/core/light.ts';
import { applyAction, runBoard, START_BANK, verifyRun, refund, WEEKLY_BOARDS } from '../src/core/run.ts';
import { hint, solve } from '../src/core/solver.ts';
import { RACE_UNLOCK, raceBoard, verifyRace } from '../src/core/race.ts';
import { TOTAL } from '../src/data/catalog.ts';
import type { Action, Level } from '../src/core/types.ts';

const all = levels as unknown as Level[];
const out = (r: number) => [0, 1, 2, 3].map((d) => (r >> (3 * d)) & 7);
/** Follows hints to the end, the way a stuck player would. */
function playOut(lv: Level): Action[] {
  const st = startState(lv), log: Action[] = [];
  while (!trace(lv, st).solved) { const a = hint(lv, st); if (!a || log.length > 40) throw new Error('hints ran out'); applyAction(lv, st, a); log.push(a); }
  return log;
}
describe('light', () => {
  it('reflects, splits and disperses', () => {
    expect(out(route('m', 0, 1, 1))).toEqual([1, 0, 0, 0]);
    expect(out(route('m', 1, 1, 1))).toEqual([0, 0, 1, 0]);
    expect(out(route('s', 0, 1, 4))).toEqual([4, 4, 0, 0]);
    expect(out(route('p', 0, 1, 7))).toEqual([1, 2, 4, 0]);
    expect(out(route('w', 0, 2, 2))).toEqual([0, 2, 0, 0]); // in from the north, out to the east
    expect(route('w', 0, 1, 2)).toBe(0); // hits the solid back
  });
  it('a prism also joins three colours back into white', () => {
    const joined = out(route('p', 0, 1, 1) | route('p', 0, 0, 2) | route('p', 0, 3, 4));
    expect(joined[0]).toBe(7);
  });
  it('settles when mirrors form a loop', () => {
    const p = (x: number, y: number, r: number) => ({ t: 's' as const, x, y, r });
    const lv: Level = { w: 3, h: 3, src: [{ side: 3, i: 0, c: 1 }], gems: [{ x: 1, y: 1, c: 1 }], walls: [], pieces: [p(0, 0, 0), p(2, 0, 1), p(2, 2, 0), p(0, 2, 1)], par: 0 };
    expect(trace(lv, startState(lv)).solved).toBe(false);
  });
});
describe('campaign', () => {
  it('has 1,000 different boards, as many as the game says', () => { expect(all.length).toBe(TOTAL); expect(new Set(all.map((l) => JSON.stringify(l))).size).toBe(TOTAL); });
  it('every board starts unsolved and its hints finish it in exactly par moves', () => {
    all.forEach((l, i) => { expect(trace(l, startState(l)).solved, `level ${i + 1}`).toBe(false); expect(playOut(l).length, `level ${i + 1}`).toBe(l.par); if (l.lim) expect(l.lim).toBeGreaterThan(l.par); });
  });
  it('par is the true minimum (checked by brute force on small boards)', () => {
    for (const l of all.filter((q) => q.par <= 3)) {
      let front = [startState(l)];
      for (let d = 1; d < l.par; d++) {
        front = front.flatMap((s) => l.pieces.flatMap((p, i) => [-1, ...Array.from({ length: p.rail?.len ?? 0 }, (_, k) => k)].flatMap((q) => { const n = structuredClone(s); return applyAction(l, n, [i, q]) ? [n] : []; })));
        for (const s of front) expect(trace(l, s).solved).toBe(false);
      }
    }
  });
  it('shows the piece a world is about on every board', () => {
    const has = (w: number, f: (l: Level) => boolean) => all.slice(w * 20, w * 20 + 20).every(f), part = (i: number, f: (l: Level) => boolean) => all.slice(i, i + 5).every(f);
    expect(part(0, (l) => l.gems.every((g) => bits(g.c) === 1))).toBe(true); expect(part(5, (l) => l.gems.some((g) => bits(g.c) > 1))).toBe(true);
    expect(part(10, (l) => l.pieces.some((p) => p.rail))).toBe(true); expect(part(15, (l) => l.pieces.some((p) => p.t === 'p'))).toBe(true);
    expect(has(1, (l) => l.gems.some((g) => bits(g.c) > 1))).toBe(true);
    expect(has(2, (l) => l.pieces.some((p) => p.t === 'w'))).toBe(true);
    expect(has(3, (l) => l.pieces.some((p) => p.rail))).toBe(true);
    expect(has(4, (l) => l.pieces.some((p) => p.t === 's'))).toBe(true);
    expect(has(5, (l) => l.pieces.some((p) => p.t === 'p'))).toBe(true);
  });
});
describe('daily and runs', () => {
  it('a year of daily boards is solvable, and the same each time', () => {
    const d = dayNumber();
    for (let i = 0; i < 365; i++) { const l = dailyLevel(d + i); expect(solve(l, startState(l))?.cost).toBe(l.par); }
    expect(dailyLevel(d)).toEqual(dailyLevel(d));
  });
  it('weeks turn over on Monday, UTC', () => {
    const mon = Date.UTC(2026, 11, 21);
    expect(weekNumber(mon)).toBe(weekNumber(mon - 1) + 1); expect(weekNumber(mon + 6.9 * 864e5)).toBe(weekNumber(mon)); expect(msToNextWeek(mon)).toBe(7 * 864e5);
  });
  it('replays an honest run and rejects a tampered one', () => {
    const seed = weekSeed(3000), board = (i: number) => runBoard(seed, i), log: Action[][] = [];
    let bank = START_BANK;
    for (let i = 0; i < 12; i++) { const l = board(i), m = playOut(l); log.push(m); bank += refund(i, l.par) - m.length; }
    const r = verifyRun(board, [...log, []]);
    expect(r?.boards).toBe(12); expect(r!.score).toBeGreaterThan(3000); expect(bank).toBeGreaterThan(0);
    expect(verifyRun(board, [[], ...log])).toBeNull(); // skipped a board
    expect(verifyRun(board, [[[99, -1]]])).toBeNull(); // no such piece
    expect(verifyRun(board, [[[0, 0.5]]])).toBeNull();
    const long = Array.from({ length: WEEKLY_BOARDS + 1 }, () => [[0, -1]] as Action[]);
    expect(verifyRun(() => all[0], long)).toBeNull(); // the run ends at its last board
    expect(verifyRun(() => all[0], [...long.slice(1), []])?.boards).toBe(WEEKLY_BOARDS);
    const wasted = Array.from({ length: START_BANK + 1 }, () => [0, -1] as Action);
    expect(verifyRun(() => all[80], [wasted])).toBeNull(); // more moves than the bank holds
  });
});
describe('races', () => {
  it('boards are hard, solvable and the same for everyone', () => {
    for (let s = 1; s <= 60; s++) { const l = raceBoard(s * 7919); expect(l.par).toBeGreaterThanOrEqual(5); expect(solve(l, startState(l))?.cost).toBe(l.par); }
    expect(raceBoard(42)).toEqual(raceBoard(42));
  });
  it('accepts only moves that really solve the board', () => {
    const l = raceBoard(5), good = playOut(l);
    expect(verifyRace(l, good)).toBe(l.par); expect(verifyRace(l, good.slice(0, -1))).toBeNull(); expect(verifyRace(l, [...good, [0, -1]])).toBeNull(); expect(verifyRace(l, [[99, -1]])).toBeNull();
  });
  it('unlock at the number the database uses', async () => {
    const { readFileSync, readdirSync } = await import('node:fs');
    const sql = readdirSync('supabase/migrations').sort().map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n');
    expect(Number([...sql.matchAll(/function public\.race_min\(\) returns int[^$]*\$\$ select (\d+) \$\$/g)].pop()![1])).toBe(RACE_UNLOCK); expect(RACE_UNLOCK).toBeLessThanOrEqual(TOTAL);
  });
});
describe('server copy', () => {
  it('of the rules matches the game (run "npm run functions:sync" if this fails)', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    for (const f of readdirSync('src/core')) expect(readFileSync(`supabase/functions/_shared/core/${f}`, 'utf8')).toBe(readFileSync(`src/core/${f}`, 'utf8'));
  });
});
