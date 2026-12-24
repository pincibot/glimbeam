/** Runs the real migrations in an in-process Postgres, with stand-ins for the parts Supabase provides. */
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { beforeAll, describe, expect, it } from 'vitest';

const A = '00000000-0000-0000-0000-00000000000a', B = '00000000-0000-0000-0000-00000000000b';
let db: PGlite;
async function as<T = Record<string, unknown>>(role: 'anon' | 'authenticated' | 'service_role', uid: string, sql: string): Promise<T[]> {
  await db.exec(`set role ${role}; select set_config('test.uid', '${uid}', false);`);
  try { return (await db.query<T>(sql)).rows; } finally { await db.exec('reset role'); }
}
beforeAll(async () => {
  db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;`);
  for (const f of ['0001_init', '0002_metrics', '0003_race', '0004_race_unlock_trial', '0005_race_times', '0006_friend_times', '0007_race_unlock_60']) await db.exec(readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'));
  await db.exec(`insert into auth.users values ('${A}'), ('${B}')`);
});
describe('access rules', () => {
  it('makes a profile for each new player', async () => expect((await as('authenticated', A, 'select name from profiles')).length).toBe(1));
  it('keeps saves private', async () => {
    const up = `insert into saves (user_id, data) values ('${A}', '{"v":1}') on conflict (user_id) do update set user_id = excluded.user_id, data = excluded.data`;
    await as('authenticated', A, up); await as('authenticated', A, up);
    expect((await as('authenticated', A, 'select * from saves')).length).toBe(1); expect((await as('authenticated', B, 'select * from saves')).length).toBe(0);
    await expect(as('authenticated', B, `insert into saves (user_id, data) values ('${A}', '{}')`)).rejects.toThrow();
    await expect(as('anon', '', 'select * from saves')).rejects.toThrow();
  });
  it('blocks players from writing scores, purchases and boards', async () => {
    for (const q of [`insert into weekly_scores values (1, '${A}', 99999, 9)`, `select post_score('${A}', 1, 99999, 9)`, `insert into entitlements (user_id, product, payment_ref) values ('${A}', 'premium', 'x')`,
      `select grant_purchase('${A}', 'premium', '', 'x', 1, 'eur')`, `insert into week_boards values (1, 0, '{}')`, 'select * from metrics.dau', `update profiles set id = '${B}'`]) await expect(as('authenticated', A, q), q).rejects.toThrow();
  });
  it('checks names', async () => {
    await as('authenticated', A, `update profiles set name = 'Zoe'`); expect((await as('authenticated', B, 'select name from profiles'))[0].name).not.toBe('Zoe');
    for (const n of ['x', '<b>hi</b>', 'a'.repeat(21)]) await expect(as('authenticated', A, `update profiles set name = '${n}'`)).rejects.toThrow();
  });
  it('ranks the week and keeps the better score', async () => {
    for (const [u, s] of [[A, 500], [B, 900], [A, 300], [A, 700]] as const) await as('service_role', '', `select post_score('${u}', 7, ${s}, 3)`);
    const r = await as('authenticated', A, 'select * from weekly_board(7)');
    expect(r.map((q) => [Number(q.place), q.score, q.me])).toEqual([[1, 900, false], [2, 700, true]]); expect(r[0]).not.toHaveProperty('user_id');
    await expect(as('anon', '', 'select * from weekly_board(7)')).rejects.toThrow();
  });
  it('grants a purchase once, however often the webhook fires, and takes it back on refund', async () => {
    for (let i = 0; i < 2; i++) await as('service_role', '', `select grant_purchase('${A}', 'premium', '', 'pi_1', 399, 'eur')`);
    expect((await as('authenticated', A, 'select product from entitlements')).length).toBe(1); expect((await as('authenticated', B, 'select product from entitlements')).length).toBe(0);
    await as('service_role', '', `select revoke_purchase('pi_1')`); expect((await as('authenticated', A, 'select product from entitlements')).length).toBe(0);
  });
  it('computes the metrics', async () => {
    const ev = (u: string, n: string, day: number, p = '{}') => db.exec(`insert into events (user_id, name, props, at) values ('${u}', '${n}', '${p}', current_date - ${day} + interval '10 hours')`);
    await ev(A, 'session_start', 10); await ev(B, 'session_start', 10); await ev(A, 'session_start', 9); await ev(A, 'session_end', 9, '{"seconds":120}'); await ev(A, 'level_win', 9, '{"level":5}'); await ev(A, 'level_fail', 9, '{"level":5}');
    const r = (await db.query<Record<string, unknown>>('select * from metrics.retention')).rows[0]; expect([Number(r.new_players), Number(r.d1), Number(r.d7), r.d30]).toEqual([2, 50, 0, null]);
    expect(Number((await db.query<{ f: string }>('select fail_percent f from metrics.levels where level = 5')).rows[0].f)).toBe(50);
    await as('service_role', '', `select grant_purchase('${A}', 'pass', '2026-12', 'pi_2', 299, 'eur')`); await db.query('select * from metrics.revenue'); await db.query('select * from metrics.sessions'); await db.query('select * from metrics.ads');
  });
  it('runs a race from lobby to ladder', async () => {
    const C = '00000000-0000-0000-0000-00000000000c', levels = (n: number) => `jsonb_build_object('levels', (select jsonb_object_agg(i, '[3,1]'::jsonb) from generate_series(1, ${n}) i))`;
    await db.exec(`insert into auth.users values ('${C}')`);
    const one = async (u: string, q: string) => Object.values((await as('authenticated', u, `select ${q} as v`))[0])[0] as never;
    const st = (u: string, r: string, lit = 0) => one(u, `race_state('${r}', ${lit})`) as Promise<{ seed: number | null; closed: boolean; starts_in: number | null; players: { me: boolean; lit: number; place: number | null; points: number | null; gone: boolean }[] }>;
    for (const [u, n] of [[A, 60], [B, 1000], [C, 59]] as const) { await db.exec(`delete from saves where user_id = '${u}'`); await db.exec(`insert into saves (user_id, data) values ('${u}', ${levels(n)})`); }
    await expect(one(C, 'race_join()')).rejects.toThrow('locked');
    const r = await one(A, 'race_join()') as string; expect((await st(A, r)).starts_in).toBeNull();
    expect(await one(B, 'race_join()')).toBe(r);
    let s = await st(B, r); expect(s.starts_in).toBeGreaterThan(5000); expect(s.seed).toBeNull(); expect(s.players.length).toBe(2); // the seed stays hidden
    await expect(st(C, r)).rejects.toThrow('not_found'); await expect(as('authenticated', A, 'select seed from races')).rejects.toThrow(); await expect(one(A, `race_finish('${r}', '${A}', 1)`)).rejects.toThrow();
    const finish = async (u: string) => (await as<{ v: number }>('service_role', '', `select race_finish('${r}', '${u}', 9) as v`))[0].v;
    expect(await finish(A)).toBeNull(); // not started yet
    await db.exec(`update races set starts_at = now() - interval '20 seconds', ends_at = now() + interval '4 minutes' where id = '${r}'`);
    s = await st(A, r, 2); expect(s.seed).not.toBeNull(); expect((await st(B, r, 1)).players.find((p) => !p.me)!.lit).toBe(2);
    expect(await finish(B)).toBe(1); expect(await finish(B)).toBe(1); expect((await st(A, r)).closed).toBe(false);
    expect(await finish(A)).toBe(2); s = await st(A, r); expect(s.closed).toBe(true); expect(s.players.map((p) => [p.place, p.points])).toEqual([[1, 30], [2, 12]]);
    expect((await as('authenticated', A, 'select * from race_ladder()')).map((q) => [Number(q.place), q.points, q.wins, q.me])).toEqual([[1, 30, 1, false], [2, 12, 0, true]]);
    const laps = await as<{ ms: number; me: boolean }>('authenticated', A, 'select * from race_times()'); expect(laps.map((q) => q.me)).toEqual([false, true]); expect(laps[0].ms).toBeGreaterThan(19000); expect(laps[1].ms).toBeGreaterThanOrEqual(laps[0].ms);
    await expect(as('anon', '', 'select * from race_times()')).rejects.toThrow();
    // A slower or unfinished race keeps the old best.
    const q = await one(A, 'race_join()') as string; await one(B, 'race_join()'); await db.exec(`update races set starts_at = now() - interval '90 seconds', ends_at = now() + interval '1 minute' where id = '${q}'`);
    await as('service_role', '', `select race_finish('${q}', '${A}', 9)`); await one(B, `race_leave('${q}')`); await st(A, q); expect((await as<{ ms: number }>('authenticated', A, 'select * from race_times()')).map((x) => x.ms)).toEqual(laps.map((x) => x.ms));
  });
  it('friends join by code, and nothing hangs when someone leaves', async () => {
    const run = async (u: string, q: string) => Object.values((await as('authenticated', u, `select ${q} as v`))[0])[0] as never;
    const r = await run(A, 'race_join(null, true)') as string, s = await run(A, `race_state('${r}')`) as { code: string }; expect(s.code).toMatch(/^[A-Z2-9]{5}$/);
    expect(await run(B, 'race_join()')).not.toBe(r); await expect(run(B, `race_join('ZZZZZ')`)).rejects.toThrow('not_found');
    expect(await run(B, `race_join('${s.code.toLowerCase()}')`)).toBe(r);
    await run(B, `race_leave('${r}')`); expect((await run(A, `race_state('${r}')`) as { starts_in: number | null }).starts_in).toBeNull(); // countdown called off
    await run(B, `race_join('${s.code}')`); await db.exec(`update races set starts_at = now() - interval '6 minutes', ends_at = now() - interval '1 second' where id = '${r}'`);
    const e = await run(A, `race_state('${r}')`) as { closed: boolean; players: { place: null; points: null }[] }; expect(e.closed).toBe(true); expect(e.players.every((p) => p.place === null && p.points === null)).toBe(true); // friendly: no points
    // A friendly race improves the best time and leaves the points ladder alone, even for someone new.
    const D = '00000000-0000-0000-0000-00000000000d'; await db.exec(`insert into auth.users values ('${D}'); insert into saves (user_id, data) select '${D}', data from saves where user_id = '${B}'`);
    const ladder = await as('authenticated', A, 'select * from race_ladder()'), f = await run(A, 'race_join(null, true)') as string, code = (await run(A, `race_state('${f}')`) as { code: string }).code;
    await run(D, `race_join('${code}')`); await db.exec(`update races set starts_at = now() - interval '5 seconds', ends_at = now() + interval '1 minute' where id = '${f}'`);
    for (const u of [D, A]) { await as('service_role', '', `select race_finish('${f}', '${u}', 7)`); await new Promise((r) => setTimeout(r, 40)); } // apart, or they tie
    const laps = await as<{ ms: number; me: boolean }>('authenticated', D, 'select * from race_times()'); expect(laps[0].me).toBe(true); expect(laps.length).toBe(3); expect(laps[1].ms).toBeLessThan(9000);
    expect(await as('authenticated', A, 'select * from race_ladder()')).toEqual(ladder);
  });
  it('lets players add only their own events and delete only themselves', async () => {
    await as('authenticated', A, `insert into events (user_id, name) values ('${A}', 'store_open')`); await expect(as('authenticated', A, `insert into events (user_id, name) values ('${B}', 'store_open')`)).rejects.toThrow(); await expect(as('authenticated', A, `insert into events (user_id, name) values ('${A}', 'junk')`)).rejects.toThrow();
    await as('authenticated', A, 'select delete_me()'); expect((await db.query(`select 1 from auth.users where id = '${A}'`)).rows.length).toBe(0); expect((await db.query(`select 1 from auth.users where id = '${B}'`)).rows.length).toBe(1); expect((await db.query(`select 1 from saves where user_id = '${A}'`)).rows.length).toBe(0);
  });
});
