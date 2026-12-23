/** A small stand-in for Supabase, with the real migrations in a real Postgres, for the two-player browser test. */
import { readFileSync, readdirSync } from 'node:fs';
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { raceBoard, verifyRace } from '../src/core/race.ts';

const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role; grant execute on function auth.uid() to anon, authenticated, service_role;`);
for (const f of readdirSync('supabase/migrations').sort()) await db.exec(readFileSync(`supabase/migrations/${f}`, 'utf8'));
let line: Promise<unknown> = Promise.resolve();
/** One request at a time, each in its own transaction and role. */
const run = <T>(role: string, uid: string, sql: string, args: unknown[] = []) => {
  const job = line.then(() => db.transaction(async (tx) => { await tx.query(`select set_config('test.uid', $1, true)`, [uid]); await tx.exec(`set local role ${role}`); return (await tx.query<T>(sql, args)).rows; }));
  line = job.catch(() => {}); return job;
};
const b64 = (o: unknown) => Buffer.from(JSON.stringify(o)).toString('base64url');
http.createServer((q, r) => {
  let raw = ''; q.on('data', (d) => { raw += d; }).on('end', async () => {
    r.setHeader('Access-Control-Allow-Origin', '*'); r.setHeader('Access-Control-Allow-Headers', '*'); r.setHeader('Access-Control-Allow-Methods', '*'); r.setHeader('content-type', 'application/json');
    const send = (code: number, o?: unknown) => { r.statusCode = code; r.end(o === undefined ? '' : JSON.stringify(o)); };
    if (q.method === 'OPTIONS') return send(200);
    const url = new URL(q.url!, 'http://x'), path = url.pathname, body = raw ? JSON.parse(raw) : {};
    let uid = ''; try { uid = JSON.parse(Buffer.from(q.headers.authorization!.split('.')[1], 'base64url').toString()).sub ?? ''; } catch { /* signed out */ }
    try {
      if (path === '/auth/v1/signup') {
        const id = randomUUID(), exp = Math.floor(Date.now() / 1000) + 3600; await db.query('insert into auth.users values ($1)', [id]);
        return send(200, { access_token: `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, exp, role: 'authenticated' })}.eA`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user: { id, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });
      }
      if (path === '/auth/v1/logout') return send(204);
      if (path.startsWith('/rest/v1/rpc/')) {
        const fn = path.split('/').pop()!, keys = Object.keys(body), table = /ladder|board|times/.test(fn);
        const rows = await run<{ v: unknown }>('authenticated', uid, table ? `select * from ${fn}(${keys.map((k, i) => `${k} => $${i + 1}`)})` : `select ${fn}(${keys.map((k, i) => `${k} => $${i + 1}`)}) as v`, keys.map((k) => body[k]));
        return send(200, table ? rows : rows[0].v);
      }
      if (path === '/rest/v1/saves' && q.method === 'GET') return send(200, await run('authenticated', uid, 'select data from saves'));
      if (path === '/rest/v1/saves') { await run('authenticated', uid, 'insert into saves (user_id, data) values ($1, $2) on conflict (user_id) do update set user_id = excluded.user_id, data = excluded.data', [body.user_id, JSON.stringify(body.data)]); return send(201); }
      if (path === '/rest/v1/entitlements') return send(200, []);
      if (path === '/rest/v1/profiles') { await run('authenticated', uid, 'update profiles set name = $1', [body.name]); return send(204); }
      if (path === '/functions/v1/finish-race') {
        const [race] = await run<{ seed: string }>('service_role', '', 'select seed from races where id = $1', [body.race]), moves = verifyRace(raceBoard(Number(race.seed)), body.log);
        if (moves === null) return send(422, {});
        return send(200, { place: (await run<{ v: number }>('service_role', '', 'select race_finish($1, $2, $3) as v', [body.race, uid, moves]))[0].v });
      }
      send(404, { message: path });
    } catch (e) { send(400, { message: (e as Error).message }); }
  });
}).listen(5601, () => console.log('ready'));
