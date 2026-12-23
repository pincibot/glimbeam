// Replays a player's moves on the race's board, then lets the database record the finishing time.
import { raceBoard, verifyRace } from '../_shared/core/race.ts';
import type { Action } from '../_shared/core/types.ts';
import { admin, headers, json, player } from '../_shared/http.ts';

const valid = (l: unknown): l is Action[] => Array.isArray(l) && l.length > 0 && l.length <= 2000 && l.every((a) => Array.isArray(a) && a.length === 2 && a.every(Number.isInteger));
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  const user = await player(req);
  if (!user) return json({ error: 'sign in first' }, 401);
  const body = await req.json().catch(() => null);
  if (!body || typeof body.race !== 'string' || !valid(body.log)) return json({ error: 'bad request' }, 400);
  const db = admin(), { data } = await db.from('races').select('seed').eq('id', body.race).maybeSingle();
  if (!data) return json({ error: 'no such race' }, 404);
  const moves = verifyRace(raceBoard(Number(data.seed)), body.log);
  if (moves === null) return json({ error: 'moves do not solve the board' }, 422);
  const r = await db.rpc('race_finish', { p_race: body.race, p_user: user.id, p_moves: moves });
  if (r.error) return json({ error: 'try again' }, 500);
  if (Math.random() < 0.02) await db.rpc('race_cleanup');
  return json({ place: r.data });
});
