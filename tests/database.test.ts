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
  for (const f of ['0001_init', '0002_metrics']) await db.exec(readFileSync(new URL(`../supabase/migrations/${f}.sql`, import.meta.url), 'utf8'));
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
  it('lets players add only their own events and delete only themselves', async () => {
    await as('authenticated', A, `insert into events (user_id, name) values ('${A}', 'store_open')`); await expect(as('authenticated', A, `insert into events (user_id, name) values ('${B}', 'store_open')`)).rejects.toThrow(); await expect(as('authenticated', A, `insert into events (user_id, name) values ('${A}', 'junk')`)).rejects.toThrow();
    await as('authenticated', A, 'select delete_me()'); expect((await db.query('select id from auth.users')).rows.length).toBe(1); expect((await db.query(`select 1 from saves where user_id = '${A}'`)).rows.length).toBe(0);
  });
});
