# Switch on accounts, cloud saves and the leaderboard

1. Create a project at supabase.com.
2. In **Authentication**, turn on anonymous sign-ins and email. Turn on CAPTCHA or rate limits before you grow, because anonymous sign-ups can be abused. Set the site URL to your game's address.
3. The easy way: add the repository secret `SUPABASE_ACCESS_TOKEN` and run the **Server** action. Or by hand, from this folder:

```
npx supabase login
npx supabase link --project-ref YOUR_REF
npx supabase db push
npx supabase secrets set SITE_URL=https://your-game.pages.dev
npm run functions:sync
npx supabase functions deploy submit-run finish-race
```

4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then build and publish again.
5. Test: finish a level on one device, protect it with an email in **You**, sign in on a second device, and check that progress arrives. Finish a weekly run and look for it in the leaderboard.

The anon key is meant to be public. The `service_role` key is not: it stays in Supabase.

## Fix these before switching it on

Found in the review of 23 December 2026, and still open:

- Have a lawyer check the online part of `public/privacy.html`.
- Player names are not filtered for insults, and players cannot report each other yet.
- `events` has no rate limit and no deletion date.
- `checkout` lets a player buy the same thing twice, and the webhook ignores payment disputes.

## Live races

They open at 30 solved levels, as a trial (the plan was 1,000). To change that, edit `RACE_UNLOCK` in `src/core/race.ts` **and** add a migration like `0004_race_unlock_trial.sql`, then the race texts are right by themselves.

- The board's seed stays on the server until the start, so nobody can solve it early.
- `finish-race` replays the moves, and the server's clock decides who was first.
- Races with a code are friendly: they count for the times board, not for points. Others give 30, 12, 6 or 3 points by place, and take 8 for not finishing.
- Everyone in a race asks the server for news once a second. That is simple and enough for a small game; move to Supabase Realtime if many race at once.
- A player can fake solved levels by editing their own save. That lets them in early, but does not help them win.

## How it is protected

- Players can read and write only their own rows. `tests/database.test.ts` proves it.
- The game sends its move list, never a score. The server replays the moves on that week's boards and works the score out.
- A program that solves puzzles could still post strong runs. Watch the top of the table if prizes ever have value. Today they are looks only.

## Metrics

Open the SQL editor and query `metrics.dau`, `mau`, `retention` (D1, D7, D30), `sessions`, `levels` (failure rate), `ads` and `revenue` (conversion and revenue per active user). They count only players who agreed to share play data, so real totals are higher. Payments are always recorded, so revenue per active user reads high.

## Multiplayer later

Boards come from a seed, and a game is a list of moves. Two players can race on the same seed by exchanging moves over Supabase Realtime, and the server can check both with `verifyRun`.
