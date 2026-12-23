// Replays a weekly run and stores the score it really earns. The client never sends a score.
import { weekNumber, weekSeed } from '../_shared/core/calendar.ts';
import { runBoard, verifyRun, WEEKLY_BOARDS } from '../_shared/core/run.ts';
import type { Action, Level } from '../_shared/core/types.ts';
import { admin, headers, json, player } from '../_shared/http.ts';

const MAX_BOARDS = WEEKLY_BOARDS + 1, MAX_MOVES = 1500, BUDGET_MS = 900;
const valid = (l: unknown): l is Action[][] => Array.isArray(l) && l.length > 0 && l.length <= MAX_BOARDS && l.flat().length <= MAX_MOVES &&
  l.every((b) => Array.isArray(b) && b.every((a) => Array.isArray(a) && a.length === 2 && a.every(Number.isInteger)));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  const user = await player(req);
  if (!user) return json({ error: 'sign in first' }, 401);
  const body = await req.json().catch(() => null);
  const week = weekNumber();
  if (!body || body.week !== week || !valid(body.log)) return json({ error: 'not a run for this week' }, 400);

  // Boards are the same for everyone, so each is built once and kept.
  const db = admin(), boards: Level[] = [];
  const { data, error } = await db.from('week_boards').select('idx, level').eq('week', week).lt('idx', body.log.length);
  if (error) return json({ error: 'try again' }, 500);
  for (const r of data) boards[r.idx] = r.level;
  const fresh: { week: number; idx: number; level: Level }[] = [], t0 = Date.now();
  for (let i = 0; i < Math.min(body.log.length, WEEKLY_BOARDS) && Date.now() - t0 < BUDGET_MS; i++) if (!boards[i]) fresh.push({ week, idx: i, level: boards[i] = runBoard(weekSeed(week), i) });
  if (fresh.length) await db.from('week_boards').upsert(fresh, { onConflict: 'week,idx', ignoreDuplicates: true });
  for (let i = 0; i < Math.min(body.log.length, WEEKLY_BOARDS); i++) if (!boards[i]) return json({ error: 'preparing boards' }, 503);

  const result = verifyRun((i) => boards[i], body.log);
  if (!result) return json({ error: 'moves do not add up' }, 422);
  const saved = await db.rpc('post_score', { p_user: user.id, p_week: week, p_score: result.score, p_boards: result.boards });
  return saved.error ? json({ error: 'try again' }, 500) : json(result);
});
