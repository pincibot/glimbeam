import { useSyncExternalStore } from 'react';
import { online } from '../config.ts';
import { ACHIEVEMENTS, LOGIN, MISSION_POOL, SEASON_FREE, SEASON_PASS, SEASON_STEP, TOTAL, WEEKLY_GOALS, WEEKLY_ITEMS, item, type Counter, type Reward, type Slot, type Stat } from '../data/catalog.ts';
import { dayKey, dayNumber, weekNumber } from '../core/calendar.ts';
import { hashSeed, Rng } from '../core/rng.ts';
import type { Action, BoardState } from '../core/types.ts';

export interface RunSave { seed: number; index: number; bank: number; score: number; n: number; st: BoardState | null; log: Action[][]; continued?: boolean }
export interface Save {
  v: 1; updated: number; name: string;
  coins: number; hints: number; xp: number;
  /** Level index -> [stars, fewest moves]. */
  levels: Record<string, [number, number]>;
  counters: Partial<Record<Counter, number>>;
  owned: string[]; equip: Record<Slot, string>;
  streak: number; bestStreak: number; lastDaily: number;
  /** Day number -> moves used. */
  dailies: Record<string, number>;
  login: { day: number; step: number };
  missions: { day: number; base: Partial<Record<Counter, number>>; claimed: string[] };
  achieved: string[];
  best: { endless: number; boards: number };
  weekly: { week: number; best: number; claimed: number };
  season: { id: string; xp: number; free: number; pass: number };
  runs: { endless?: RunSave; weekly?: RunSave };
  playMs: number;
  premium: boolean; seasonPass: string;
  /** Rewarded offers used today. */
  offers: { day: number; n: number };
  settings: { sound: boolean; volume: number; motion: boolean; haptics: boolean; lang: string; analytics: boolean | null;
    /** The player chose to go online, under a name. */
    online: boolean };
  seen: string[];
}

const KEY = 'prismshift.save.v1';
export const seasonId = (ms = Date.now()) => new Date(ms).toISOString().slice(0, 7);

export const fresh = (): Save => ({
  v: 1, updated: 0, name: '', coins: 60, hints: 5, xp: 0, levels: {}, counters: {},
  owned: ['midnight', 'hex', 'glass', 'pure'], equip: { theme: 'midnight', gem: 'hex', tile: 'glass', beam: 'pure' },
  streak: 0, bestStreak: 0, lastDaily: 0, dailies: {}, login: { day: 0, step: 0 },
  missions: { day: 0, base: {}, claimed: [] }, achieved: [], best: { endless: 0, boards: 0 },
  weekly: { week: 0, best: 0, claimed: 0 }, season: { id: '', xp: 0, free: 0, pass: 0 }, runs: {}, playMs: 0,
  premium: false, seasonPass: '', offers: { day: 0, n: 0 },
  settings: { sound: true, volume: 0.7, motion: true, haptics: true, lang: '', analytics: null, online: false }, seen: [],
});

const isMap = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Takes a value only where it has the same type as the default, at every depth. */
function fit(def: unknown, v: unknown): unknown {
  if (isMap(def)) return Object.fromEntries(Object.entries(def).map(([k, d]) => [k, fit(d, isMap(v) ? v[k] : undefined)]));
  if (typeof def === 'number') return Number.isFinite(v) ? v : def;
  return typeof v === typeof def && Array.isArray(v) === Array.isArray(def) && v !== null ? v : def;
}
const goodRun = (r: unknown): r is RunSave => {
  if (!isMap(r) || !['seed', 'index', 'bank', 'score', 'n'].every((k) => Number.isFinite(r[k])) || !Array.isArray(r.log) || !r.log.every(Array.isArray)) return false;
  const ints = (a: unknown) => Array.isArray(a) && a.every(Number.isInteger);
  return r.st === null || (isMap(r.st) && ints(r.st.rot) && ints(r.st.pos));
};
/** Fills gaps left by older versions and rejects anything that is not a save. */
export function parse(text: string | null): Save | null {
  if (!text) return null;
  try {
    const d = JSON.parse(text), f = fresh();
    if (!d || d.v !== 1 || !isMap(d.levels) || !Number.isFinite(d.coins)) return null;
    const s = fit(f, d) as Save;
    s.levels = Object.fromEntries(Object.entries(d.levels as Save['levels']).filter(([k, v]) => /^\d+$/.test(k) && Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)));
    const numbers = (m: unknown) => (isMap(m) ? Object.fromEntries(Object.entries(m).filter(([, v]) => Number.isFinite(v))) : {});
    s.counters = numbers(d.counters); s.dailies = numbers(d.dailies) as Save['dailies']; s.missions.base = numbers(d.missions?.base);
    s.settings.analytics = typeof d.settings?.analytics === 'boolean' ? d.settings.analytics : null;
    const strings = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string') : []);
    s.achieved = strings(d.achieved); s.seen = strings(d.seen); s.missions.claimed = strings(d.missions?.claimed);
    s.runs = {};
    for (const k of ['endless', 'weekly'] as const) if (goodRun(d.runs?.[k])) s.runs[k] = d.runs[k];
    s.owned = [...new Set([...f.owned, ...strings(d.owned)])].filter((i) => item(i));
    for (const k of Object.keys(s.equip) as Slot[]) if (!s.owned.includes(s.equip[k])) s.equip[k] = f.equip[k];
    return s;
  } catch { return null; }
}

/** Joins two devices: records keep the better value, the wallet follows the newer save. */
export function merge(a: Save, b: Save): Save {
  const [old, cur] = a.updated <= b.updated ? [a, b] : [b, a];
  const levels = { ...old.levels };
  for (const [k, v] of Object.entries(cur.levels)) {
    const o = levels[k];
    levels[k] = o ? [Math.max(o[0], v[0]), Math.min(o[1], v[1])] : v;
  }
  const counters = { ...old.counters };
  for (const [k, v] of Object.entries(cur.counters) as [Counter, number][]) counters[k] = Math.max(counters[k] ?? 0, v);
  return {
    ...cur, levels, counters, xp: Math.max(a.xp, b.xp), name: cur.name || old.name,
    owned: [...new Set([...old.owned, ...cur.owned])], achieved: [...new Set([...old.achieved, ...cur.achieved])],
    seen: [...new Set([...old.seen, ...cur.seen])], dailies: { ...old.dailies, ...cur.dailies },
    bestStreak: Math.max(a.bestStreak, b.bestStreak), playMs: Math.max(a.playMs, b.playMs),
    best: { endless: Math.max(a.best.endless, b.best.endless), boards: Math.max(a.best.boards, b.best.boards) },
    weekly: old.weekly.week === cur.weekly.week
      ? { week: cur.weekly.week, best: Math.max(old.weekly.best, cur.weekly.best), claimed: Math.max(old.weekly.claimed, cur.weekly.claimed) } : cur.weekly,
  };
}

let state: Save = fresh();
export let storageOk = true;
try { state = parse(localStorage.getItem(KEY)) ?? state; } catch { storageOk = false; }
const subs = new Set<() => void>();
let timer = 0, dirty = false, base = state.updated;
/** Writes only real changes. If another tab saved in the meantime, both are kept. */
export function flush() {
  clearTimeout(timer); timer = 0;
  if (!dirty) return;
  try {
    const other = parse(localStorage.getItem(KEY));
    if (other && other.updated > base) { state = merge(other, state); subs.forEach((f) => f()); }
    localStorage.setItem(KEY, JSON.stringify(state)); storageOk = true; dirty = false; base = state.updated;
  } catch { storageOk = false; }
}
export const get = () => state;
/** Going online is always the player's choice: nothing leaves the device before it. */
export const joined = () => online && state.settings.online;
export function update(fn: (s: Save) => void) {
  const next = structuredClone(state);
  fn(next);
  next.updated = Date.now();
  state = next; dirty = true;
  if (!timer) timer = setTimeout(flush, 150) as unknown as number;
  subs.forEach((f) => f());
}
export function replace(s: Save) { state = { ...s, updated: Math.max(s.updated, Date.now()) }; dirty = true; base = Infinity; flush(); subs.forEach((f) => f()); }
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useSave = () => useSyncExternalStore(subscribe, get);
if (typeof window !== 'undefined') {
  addEventListener('storage', (e) => {
    if (e.key !== KEY || dirty) return;
    const s = parse(e.newValue); if (s && s.updated > state.updated) { state = s; base = s.updated; subs.forEach((f) => f()); }
  });
  addEventListener('pagehide', flush);
  addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
}

/* ---------- rules ---------- */

export const playerLevel = (xp: number) => Math.floor((Math.sqrt(1 + xp / 25) - 1) / 2) + 1;
export const xpForLevel = (l: number) => 25 * ((2 * (l - 1) + 1) ** 2 - 1);

/** True when `now` is a later day or week than the recorded one. Setting the clock back earns nothing; a record far in the future was a wrong clock. */
const isLater = (now: number, rec: number) => now > rec || rec > now + 60;

export function give(s: Save, r: Reward) {
  s.coins += r.coins ?? 0; s.hints += r.hints ?? 0;
  if (r.item && !s.owned.includes(r.item)) s.owned.push(r.item);
}
export function addXp(s: Save, n: number) {
  const before = playerLevel(s.xp);
  s.xp += n;
  s.coins += (playerLevel(s.xp) - before) * 25;
  if (seasonId() > s.season.id || s.season.id > seasonId(Date.now() + 62 * 864e5)) s.season = { id: seasonId(), xp: 0, free: 0, pass: 0 };
  if (s.season.id === seasonId()) s.season.xp += n;
}
export const count = (s: Save, k: Counter, n = 1) => { rollMissions(s); s.counters[k] = (s.counters[k] ?? 0) + n; };

export function statOf(s: Save, k: Stat): number {
  const stars = Object.values(s.levels);
  switch (k) {
    case 'levels': return stars.length;
    case 'totalStars': return stars.reduce((a, b) => a + b[0], 0);
    case 'bestStreak': return s.bestStreak;
    case 'bestBoards': return s.best.boards;
    case 'playerLevel': return playerLevel(s.xp);
    case 'owned': return s.owned.length;
    case 'perfectWorlds': return Array.from({ length: TOTAL / 20 }, (_, w) => w).filter((w) => Array.from({ length: 20 }, (_, i) => s.levels[w * 20 + i]?.[0]).every((x) => x === 3)).length;
    default: return s.counters[k] ?? 0;
  }
}

export const todaysMissions = (day = dayNumber()) => {
  const p = new Rng(hashSeed(`missions:${dayKey(day)}`)).shuffle([...MISSION_POOL]);
  return p.slice(0, 3);
};
function rollMissions(s: Save) {
  const d = dayNumber();
  if (isLater(d, s.missions.day)) s.missions = { day: d, base: { ...s.counters }, claimed: [] };
}
export const missionProgress = (s: Save, id: Counter, n: number) =>
  s.missions.day !== dayNumber() ? 0 : Math.min(n, (s.counters[id] ?? 0) - (s.missions.base[id] ?? 0));

export function claimMission(id: Counter) {
  const m = todaysMissions().find((q) => q.id === id);
  if (!m || missionProgress(state, id, m.n) < m.n || state.missions.claimed.includes(id)) return;
  update((s) => { s.missions.claimed.push(id); give(s, { coins: m.coins }); addXp(s, 30); });
}
export const loginReady = (s: Save) => isLater(dayNumber(), s.login.day);
/** The seven steps never reset: missing a day costs nothing. */
export function claimLogin() {
  if (!loginReady(state)) return;
  update((s) => { give(s, LOGIN[s.login.step % 7]); s.login = { day: dayNumber(), step: s.login.step + 1 }; });
}
export const achievementReady = (s: Save, a: (typeof ACHIEVEMENTS)[number]) => !s.achieved.includes(a.id) && statOf(s, a.stat) >= a.n;
export function claimAchievement(id: string) {
  const a = ACHIEVEMENTS.find((q) => q.id === id);
  if (a && achievementReady(state, a)) update((s) => { s.achieved.push(id); give(s, { coins: a.coins }); });
}
export const seasonXp = (s: Save) => (s.season.id === seasonId() ? s.season.xp : 0);
export const seasonTier = (s: Save) => Math.min(20, Math.floor(seasonXp(s) / SEASON_STEP));
export const hasPass = (s: Save) => s.seasonPass === seasonId();
export const seasonReady = (s: Save) => {
  const same = s.season.id === seasonId(), t = seasonTier(s);
  return same ? t - s.season.free + (hasPass(s) ? t - s.season.pass : 0) : 0;
};
export function claimSeason() {
  if (seasonReady(state) <= 0) return;
  update((s) => {
    const t = seasonTier(s);
    while (s.season.free < t) give(s, SEASON_FREE[s.season.free++]);
    if (hasPass(s)) while (s.season.pass < t) give(s, SEASON_PASS[s.season.pass++]);
  });
}
export const readyCount = (s: Save) =>
  (loginReady(s) ? 1 : 0) + seasonReady(s) + ACHIEVEMENTS.filter((a) => achievementReady(s, a)).length +
  todaysMissions().filter((m) => missionProgress(s, m.id, m.n) >= m.n && !s.missions.claimed.includes(m.id)).length;

export function buy(id: string): boolean {
  const it = item(id);
  if (!('coins' in it.get) || state.owned.includes(id) || state.coins < it.get.coins) return false;
  const price = it.get.coins;
  update((s) => { s.coins -= price; s.owned.push(id); s.equip[it.slot] = id; });
  return true;
}
export const equip = (id: string) => { if (state.owned.includes(id)) update((s) => { s.equip[item(id).slot] = id; }); };

/** Three stars allow one spare move for every four in the shortest solution. */
export const starsFor = (par: number, moves: number) => (moves <= par + (par >> 2) ? 3 : moves <= par + 2 + (par >> 1) ? 2 : 1);
/** The next three unsolved levels are always open, so one hard board never blocks the way. */
export function isOpen(s: Save, i: number) {
  let gaps = 0;
  for (let k = 0; k < i; k++) if (!s.levels[k] && ++gaps > 2) return false;
  return true;
}
export const nextLevel = (s: Save, total: number) => { for (let i = 0; i < total; i++) if (!s.levels[i]) return i; return total - 1; };

export interface Win { coins: number; xp: number; stars: number; record: boolean }
export function finishLevel(i: number, par: number, moves: number, limited: boolean, usedHint: boolean): Win {
  const stars = starsFor(par, moves), old = state.levels[i];
  const gained = Math.max(0, stars - (old?.[0] ?? 0));
  const w: Win = { stars, coins: (old ? 0 : 10) + gained * 5, xp: old ? 5 : 20 + par * 2, record: !!old && moves < old[1] };
  update((s) => {
    count(s, 'levels'); if (stars === 3) count(s, 'stars3'); if (!usedHint) count(s, 'nohint');
    if (limited && !old) count(s, 'challenges');
    s.levels[i] = [Math.max(stars, old?.[0] ?? 0), Math.min(moves, old?.[1] ?? 999)];
    s.coins += w.coins; addXp(s, w.xp);
  });
  return w;
}
export const streakNow = (s: Save) => (s.lastDaily >= dayNumber() - 1 ? s.streak : 0);
export function finishDaily(day: number, par: number, moves: number): Win {
  const stars = starsFor(par, moves), first = !(day in state.dailies) && isLater(day, state.lastDaily);
  const streak = state.lastDaily === day - 1 ? state.streak + 1 : 1;
  const coins = first ? 30 + stars * 5 + Math.min(streak, 10) * 3 : 0;
  update((s) => {
    const old = s.dailies[day];
    s.dailies[day] = old === undefined ? moves : Math.min(old, moves);
    if (first) {
      count(s, 'daily'); s.streak = streak; s.lastDaily = day; s.bestStreak = Math.max(s.bestStreak, streak);
      if (streak % 7 === 0) s.hints += 2;
      s.coins += coins; addXp(s, 60);
    }
  });
  return { stars, coins, xp: first ? 60 : 0, record: false };
}
export function finishRun(mode: 'endless' | 'weekly', score: number, boards: number): Win {
  const wk = weekNumber(), prev = mode === 'weekly' ? (state.weekly.week === wk ? state.weekly.best : 0) : state.best.endless;
  const w: Win = { stars: 0, coins: Math.floor(boards * 3), xp: boards * 6, record: score > prev };
  update((s) => {
    count(s, 'runs'); delete s.runs[mode];
    if (mode === 'weekly') { if (isLater(wk, s.weekly.week)) s.weekly = { week: wk, best: 0, claimed: 0 }; if (s.weekly.week === wk) s.weekly.best = Math.max(s.weekly.best, score); }
    else s.best.endless = Math.max(s.best.endless, score);
    s.best.boards = Math.max(s.best.boards, boards);
    s.coins += w.coins; addXp(s, w.xp);
  });
  return w;
}
export const weeklyBest = (s: Save) => (s.weekly.week === weekNumber() ? s.weekly.best : 0);
export const weeklyReady = (s: Save) => s.weekly.week === weekNumber() && s.weekly.claimed < 3 && s.weekly.best >= WEEKLY_GOALS[s.weekly.claimed].at;
export function claimWeekly(): string | null {
  if (!weeklyReady(state)) return null;
  const g = WEEKLY_GOALS[state.weekly.claimed];
  const look = g.item ? WEEKLY_ITEMS.find((i) => !state.owned.includes(i)) : undefined;
  update((s) => { s.weekly.claimed++; give(s, { coins: g.coins + (g.item && !look ? 150 : 0), item: look }); });
  return look ?? null;
}

/** Save codes let a player move progress by hand, with no account. */
export const exportCode = () => btoa(unescape(encodeURIComponent(JSON.stringify(state))));
export function importCode(code: string): boolean {
  try {
    const s = parse(decodeURIComponent(escape(atob(code.trim()))));
    if (!s) return false;
    // Settings belong to the device. Paid items come from the server only, never from a code.
    replace({ ...s, settings: state.settings, premium: state.premium, seasonPass: state.seasonPass });
    return true;
  } catch { return false; }
}
export const reset = () => replace({ ...fresh(), settings: state.settings, premium: state.premium, seasonPass: state.seasonPass });
