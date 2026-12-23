import type { SupabaseClient } from '@supabase/supabase-js';
import { config, online } from '../config.ts';
import type { Action } from '../core/types.ts';
import { get, joined, merge, parse, replace, subscribe, update } from './save.ts';

/** Optional cloud layer. The game never waits for it: play is local first, sync happens when it can. */
export type CloudState = 'off' | 'connecting' | 'ready' | 'offline';
export interface Row { place: number; name: string; score: number; boards: number; me: boolean }

let client: SupabaseClient | null = null, uid = '', status: CloudState = joined() ? 'connecting' : 'off', email = '';
const subs = new Set<() => void>();
const set = (s: CloudState) => { status = s; subs.forEach((f) => f()); };
export const cloudStatus = () => status;
export const cloudEmail = () => email;
export const onCloud = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** This page's address with its folder, for links in emails. */
const here = () => new URL('.', location.href).href;

async function connect(): Promise<SupabaseClient | null> {
  if (!joined()) return null;
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(config.supabaseUrl, config.supabaseKey);
  }
  if (!uid) {
    const { data } = await client.auth.getSession();
    let user = data.session?.user;
    if (!user) {
      const r = await client.auth.signInAnonymously();
      if (r.error) throw r.error;
      user = r.data.user ?? undefined;
    }
    uid = user?.id ?? ''; email = user?.email ?? '';
  }
  return client;
}

let busy = false, last = -1;
export async function sync(): Promise<void> {
  if (!joined() || busy || !navigator.onLine) { if (joined() && !navigator.onLine) set('offline'); return; }
  busy = true;
  try {
    const c = (await connect())!;
    const [cloud, rights] = await Promise.all([
      c.from('saves').select('data').eq('user_id', uid).maybeSingle(),
      c.from('entitlements').select('product, season').eq('user_id', uid),
    ]);
    if (cloud.error) throw cloud.error;
    const remote = cloud.data ? parse(JSON.stringify(cloud.data.data)) : null;
    let next = remote ? merge(get(), remote) : get();
    if (!rights.error) next = {
      ...next, premium: rights.data.some((r) => r.product === 'premium'),
      seasonPass: rights.data.filter((r) => r.product === 'pass').map((r) => r.season as string).sort().pop() ?? '',
    };
    if (next.premium && !next.owned.includes('solstice')) next = { ...next, owned: [...next.owned, 'solstice'] };
    if (JSON.stringify(next) !== JSON.stringify(get())) { replace(next); next = get(); }
    const { error } = await c.from('saves').upsert({ user_id: uid, data: next });
    if (error) throw error;
    last = next.updated;
    set('ready');
    void sendPending();
  } catch (e) { console.warn('Cloud sync will retry later', e); set('offline'); } finally { busy = false; }
}

/** Posts the move list, not a score. The server replays it and works the score out itself. */
const PENDING = 'prismshift.pending.v1';
export async function submitWeekly(week: number, log: Action[][]): Promise<boolean> {
  if (!joined()) return false;
  // Kept until the server confirms, so a run finished on a plane still counts later.
  try { localStorage.setItem(PENDING, JSON.stringify({ week, log })); } catch { /* storage blocked */ }
  try {
    const c = await connect();
    for (let i = 0; i < 12; i++) {
      const { error } = await c!.functions.invoke('submit-run', { body: { week, log } });
      const code = (error as { context?: { status?: number } } | null)?.context?.status;
      // 503: the server is still preparing this week's boards. 4xx: it will never accept this run.
      if (!error || (code && code >= 400 && code < 500)) { try { localStorage.removeItem(PENDING); } catch { /* ignore */ } return !error; }
      if (code !== 503) return false;
    }
  } catch { /* offline: tried again on the next sync */ }
  return false;
}
async function sendPending() {
  try { const p = JSON.parse(localStorage.getItem(PENDING) ?? 'null'); if (p) await submitWeekly(p.week, p.log); } catch { /* ignore */ }
}
export async function leaderboard(week: number): Promise<Row[] | null> {
  try {
    const c = await connect();
    const { data, error } = await c!.rpc('weekly_board', { p_week: week });
    return error ? null : (data as Row[]);
  } catch { return null; }
}
export async function rename(name: string) {
  update((s) => { s.name = name; });
  if (!joined()) return true;
  try { const c = await connect(); return !(await c!.from('profiles').update({ name }).eq('id', uid)).error; } catch { return false; }
}
/** Turns the anonymous account into a permanent one; progress stays on the same account. */
export async function linkEmail(address: string): Promise<boolean> {
  try { const c = await connect(); return !(await c!.auth.updateUser({ email: address }, { emailRedirectTo: here() })).error; } catch { return false; }
}
export async function signInEmail(address: string): Promise<boolean> {
  try { const c = await connect(); return !(await c!.auth.signInWithOtp({ email: address, options: { shouldCreateUser: false, emailRedirectTo: here() } })).error; } catch { return false; }
}
export async function deleteAccount(): Promise<boolean> {
  try { const c = await connect(); const { error } = await c!.rpc('delete_me'); if (!error) { await c!.auth.signOut(); uid = ''; email = ''; update((s) => { s.settings.online = false; }); set('off'); } return !error; } catch { return false; }
}
export async function call<T>(fn: string, body: Record<string, unknown>): Promise<T | null> {
  try { const c = await connect(); const { data, error } = await c!.functions.invoke(fn, { body }); return error ? null : (data as T); } catch { return null; }
}
export async function sendEvents(rows: { name: string; props: unknown; at: string }[]): Promise<boolean> {
  try { const c = await connect(); return !(await c!.from('events').insert(rows.map((r) => ({ ...r, user_id: uid })))).error; } catch { return false; }
}

/** The player agreed to go online and picked a name. Only now is an account made. */
export async function goOnline(name: string): Promise<boolean> {
  update((s) => { s.settings.online = true; s.name = name; });
  set('connecting');
  await sync();
  if (status === 'ready' && (await rename(name))) return true;
  if (!uid) { update((s) => { s.settings.online = false; }); set('off'); }
  return false;
}

/* ---------- live races ---------- */

export interface RacePlayer { name: string; me: boolean; lit: number; moves: number | null; place: number | null; points: number | null; time: number | null; gone: boolean }
export interface RaceState { id: string; code: string | null; closed: boolean; seed: number | null; starts_in: number | null; ends_in: number | null; players: RacePlayer[] }
export interface Rung { place: number; name: string; points: number; races: number; wins: number; me: boolean }
export async function raceJoin(code: string | null, friends: boolean): Promise<{ id?: string; error?: string }> {
  try {
    await sync(); // the server looks at the uploaded save to see that races are open for this player
    const c = await connect(), { data, error } = await c!.rpc('race_join', { p_code: code, p_private: friends });
    return error ? { error: error.message } : { id: data as string };
  } catch { return { error: 'offline' }; }
}
export async function raceState(id: string, lit: number): Promise<RaceState | null> {
  try { const c = await connect(), { data, error } = await c!.rpc('race_state', { p_race: id, p_lit: lit }); return error ? null : (data as RaceState); } catch { return null; }
}
export async function raceLeave(id: string) { try { const c = await connect(); await c!.rpc('race_leave', { p_race: id }); } catch { /* the server notices by itself */ } }
export async function raceFinish(id: string, log: Action[]): Promise<boolean> {
  for (let i = 0; i < 5; i++) { if (await call('finish-race', { race: id, log })) return true; await new Promise((r) => setTimeout(r, 400 * (i + 1))); }
  return false;
}
export async function raceLadder(): Promise<Rung[] | null> {
  try { const c = await connect(), { data, error } = await c!.rpc('race_ladder'); return error ? null : (data as Rung[]); } catch { return null; }
}

export interface Lap { place: number; name: string; ms: number; races: number; me: boolean }
export async function raceTimes(): Promise<Lap[] | null> {
  try { const c = await connect(), { data, error } = await c!.rpc('race_times'); return error ? null : (data as Lap[]); } catch { return null; }
}

export function startCloud() {
  if (!online) return;
  void sync();
  addEventListener('online', () => void sync());
  let t = 0;
  subscribe(() => { if (!t && joined() && get().updated !== last) t = setTimeout(() => { t = 0; if (get().updated !== last) void sync(); }, 15000) as unknown as number; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && get().updated !== last) void sync(); });
}
