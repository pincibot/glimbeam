import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dayNumber, weekNumber } from '../src/core/calendar.ts';
import { ACHIEVEMENTS, ITEMS, WEEKLY_ITEMS } from '../src/data/catalog.ts';
import { en, it as italian } from '../src/i18n.ts';
import * as S from '../src/services/save.ts';

const DAY = 864e5;
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(Date.UTC(2026, 11, 23, 12)); S.replace(S.fresh()); });

describe('saves', () => {
  it('survives broken or foreign data', () => { for (const t of [null, '', '{', '[]', '{"v":2}', '{"v":1,"levels":{},"coins":"x"}']) expect(S.parse(t)).toBeNull(); });
  it('fills in fields an older save lacks', () => { const s = S.parse('{"v":1,"coins":5,"levels":{}}')!; expect(s.coins).toBe(5); expect(s.equip.theme).toBe('midnight'); expect(s.settings.sound).toBe(true); });
  it('falls back when an equipped look is not owned', () => expect(S.parse('{"v":1,"coins":5,"levels":{},"equip":{"theme":"ember"}}')!.equip.theme).toBe('midnight'));
  it('round-trips a save code, but never paid rights', () => {
    S.update((s) => { s.coins = 77; s.name = 'Zoë'; s.premium = true; }); const code = S.exportCode();
    S.replace(S.fresh()); expect(S.importCode(code)).toBe(true); expect(S.get().coins).toBe(77); expect(S.get().name).toBe('Zoë'); expect(S.get().premium).toBe(false);
    expect(S.importCode('nonsense')).toBe(false);
  });
  it('repairs damaged saves instead of crashing on them', () => {
    expect(S.parse('{"v":1,"coins":5,"levels":null}')).toBeNull();
    const s = S.parse('{"v":1,"coins":5,"levels":{"0":[3,1],"1":null,"x":[1,1]},"counters":null,"missions":null,"equip":null,"owned":"x","xp":"9","runs":{"endless":{"seed":1},"weekly":null},"settings":{"sound":"no","lang":7}}')!;
    expect(s.levels).toEqual({ 0: [3, 1] }); expect(s.missions.claimed).toEqual([]); expect(s.xp).toBe(0); expect(s.runs).toEqual({}); expect(s.settings.sound).toBe(true); expect(s.equip.gem).toBe('hex');
    S.replace(s); expect(S.readyCount(S.get())).toBeGreaterThan(0);
  });
  it('gains nothing from turning the clock back', () => {
    S.claimLogin(); S.finishDaily(dayNumber(), 3, 3); S.finishRun('weekly', 500, 3); const c = S.get().coins;
    vi.setSystemTime(Date.now() - 40 * DAY); S.claimLogin(); expect(S.finishDaily(dayNumber(), 3, 3).coins).toBe(0); S.update((s) => S.addXp(s, 1)); S.finishRun('weekly', 10, 0);
    vi.setSystemTime(Date.now() + 40 * DAY); S.claimLogin(); expect(S.get().coins).toBe(c); expect(S.get().streak).toBe(1); expect(S.weeklyBest(S.get())).toBe(500); expect(S.seasonXp(S.get())).toBeGreaterThan(1);
  });
  it('merges two devices without losing records', () => {
    const a = { ...S.fresh(), updated: 1, coins: 500, levels: { 0: [3, 1], 1: [1, 9] } as never, owned: ['midnight', 'ember'] }, b = { ...S.fresh(), updated: 2, coins: 20, levels: { 1: [2, 4], 2: [3, 3] } as never };
    const m = S.merge(a, b); expect(m.levels).toEqual({ 0: [3, 1], 1: [2, 4], 2: [3, 3] }); expect(m.coins).toBe(20); expect(m.owned).toContain('ember');
  });
});
describe('rewards', () => {
  it('pays a level once per star', () => {
    expect(S.finishLevel(0, 4, 9, false, false)).toMatchObject({ stars: 1, coins: 15 });
    expect(S.finishLevel(0, 4, 4, false, false)).toMatchObject({ stars: 3, coins: 10, record: true });
    expect(S.finishLevel(0, 4, 4, false, false).coins).toBe(0);
  });
  it('keeps three unsolved levels open', () => { const s = S.get(); expect([0, 1, 2, 3].map((i) => S.isOpen(s, i))).toEqual([true, true, true, false]); });
  it('gives one login gift a day and does not punish a missed day', () => {
    S.claimLogin(); const c = S.get().coins; S.claimLogin(); expect(S.get().coins).toBe(c);
    vi.setSystemTime(Date.now() + 5 * DAY); S.claimLogin(); expect(S.get().login.step).toBe(2);
  });
  it('counts daily streaks and resets after a gap', () => {
    S.finishDaily(dayNumber(), 3, 3); expect(S.finishDaily(dayNumber(), 3, 3).coins).toBe(0); expect(S.streakNow(S.get())).toBe(1);
    vi.setSystemTime(Date.now() + DAY); S.finishDaily(dayNumber(), 3, 3); expect(S.streakNow(S.get())).toBe(2);
    vi.setSystemTime(Date.now() + 2 * DAY); expect(S.streakNow(S.get())).toBe(0); S.finishDaily(dayNumber(), 3, 3); expect(S.get().streak).toBe(1); expect(S.get().bestStreak).toBe(2);
  });
  it('missions count today only and pay once', () => {
    const m = S.todaysMissions()[0]; S.claimMission(m.id); expect(S.get().missions.claimed).toEqual([]);
    S.update((s) => S.count(s, m.id, m.n)); const c = S.get().coins; S.claimMission(m.id); S.claimMission(m.id); expect(S.get().coins).toBeGreaterThanOrEqual(c + m.coins); expect(S.get().missions.claimed).toEqual([m.id]);
    vi.setSystemTime(Date.now() + DAY); for (const q of S.todaysMissions()) expect(S.missionProgress(S.get(), q.id, q.n)).toBe(0);
  });
  it('weekly gold gives a weekly look, then coins', () => {
    S.finishRun('weekly', 9000, 14); expect([S.claimWeekly(), S.claimWeekly(), S.claimWeekly(), S.claimWeekly()]).toEqual([null, null, WEEKLY_ITEMS[0], null]);
    vi.setSystemTime(Date.now() + 7 * DAY); expect(S.weeklyBest(S.get())).toBe(0); S.finishRun('weekly', 10, 0); expect(S.get().weekly).toEqual({ week: weekNumber(), best: 10, claimed: 0 });
  });
  it('season path pays each step once and starts over with the month', () => {
    S.update((s) => S.addXp(s, 250)); expect(S.seasonReady(S.get())).toBe(2); S.claimSeason(); expect(S.seasonReady(S.get())).toBe(0);
    vi.setSystemTime(Date.UTC(2027, 0, 2)); expect(S.seasonTier(S.get())).toBe(0);
  });
  it('shop refuses what the player cannot afford and never sells reward-only looks', () => {
    expect(S.buy('eclipse')).toBe(false); expect(S.buy('lotus')).toBe(false); expect(S.buy('solstice')).toBe(false);
    S.update((s) => { s.coins = 700; }); expect(S.buy('eclipse')).toBe(true); expect(S.get().coins).toBe(0); expect(S.get().equip.theme).toBe('eclipse'); expect(S.buy('eclipse')).toBe(false);
  });
  it('level thresholds agree with the XP bar', () => { for (let l = 1; l < 40; l++) { expect(S.playerLevel(S.xpForLevel(l))).toBe(l); if (l > 1) expect(S.playerLevel(S.xpForLevel(l) - 1)).toBe(l - 1); } });
});
describe('content', () => {
  it('Italian covers every line and keeps its variables', () => { for (const [k, v] of Object.entries(en)) { const t = (italian as Record<string, string>)[k]; expect(t, k).toBeTruthy(); expect((t.match(/\{\w+\}/g) ?? []).sort(), k).toEqual((v.match(/\{\w+\}/g) ?? []).sort()); } });
  it('ids are unique and texts exist', () => { expect(new Set(ITEMS.map((i) => i.id)).size).toBe(ITEMS.length); for (const a of ACHIEVEMENTS) { expect(en).toHaveProperty(`a_${a.id}`); expect(en).toHaveProperty(`a_${a.id}_d`); } });
});
