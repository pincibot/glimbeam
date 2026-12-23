import type { SupabaseClient } from '@supabase/supabase-js';
import { config, online } from '../config.ts';
import type { Action } from '../core/types.ts';
import { get, merge, parse, replace, subscribe, update } from './save.ts';

/** Optional cloud layer. The game never waits for it: play is local first, sync happens when it can. */
export type CloudState = 'off' | 'connecting' | 'ready' | 'offline';
export interface Row { place: number; name: string; score: number; boards: number; me: boolean }

let client: SupabaseClient | null = null, uid = '', status: CloudState = online ? 'connecting' : 'off', email = '';
const subs = new Set<() => void>();
const set = (s: CloudState) => { status = s; subs.forEach((f) => f()); };
export const cloudStatus = () => status;
export const cloudEmail = () => email;
export const onCloud = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

async function connect(): Promise<SupabaseClient | null> {
  if (!online) return null;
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
  if (!online || busy || !navigator.onLine) { if (online && !navigator.onLine) set('offline'); return; }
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
  if (!online) return false;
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
  if (!online) return true;
  try { const c = await connect(); return !(await c!.from('profiles').update({ name }).eq('id', uid)).error; } catch { return false; }
}
/** Turns the anonymous account into a permanent one; progress stays on the same account. */
export async function linkEmail(address: string): Promise<boolean> {
  try { const c = await connect(); return !(await c!.auth.updateUser({ email: address }, { emailRedirectTo: location.origin })).error; } catch { return false; }
}
export async function signInEmail(address: string): Promise<boolean> {
  try { const c = await connect(); return !(await c!.auth.signInWithOtp({ email: address, options: { shouldCreateUser: false, emailRedirectTo: location.origin } })).error; } catch { return false; }
}
export async function deleteAccount(): Promise<boolean> {
  try { const c = await connect(); const { error } = await c!.rpc('delete_me'); if (!error) { await c!.auth.signOut(); uid = ''; email = ''; } return !error; } catch { return false; }
}
export async function call<T>(fn: string, body: Record<string, unknown>): Promise<T | null> {
  try { const c = await connect(); const { data, error } = await c!.functions.invoke(fn, { body }); return error ? null : (data as T); } catch { return null; }
}
export async function sendEvents(rows: { name: string; props: unknown; at: string }[]): Promise<boolean> {
  try { const c = await connect(); return !(await c!.from('events').insert(rows.map((r) => ({ ...r, user_id: uid })))).error; } catch { return false; }
}

export function startCloud() {
  if (!online) return;
  void sync();
  addEventListener('online', () => void sync());
  let t = 0;
  subscribe(() => { if (!t && get().updated !== last) t = setTimeout(() => { t = 0; if (get().updated !== last) void sync(); }, 15000) as unknown as number; });
  document.addEventListener('visibilitychange', () => { if (document.hidden && get().updated !== last) void sync(); });
}
