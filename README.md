# Glimbeam

A light puzzle for phone and desktop. Tap mirrors to turn them, drag pieces along rails, and mix red, green and blue beams until every crystal is lit.

Built with TypeScript, Phaser 3 (the board), React (menus) and Vite. It is an installable web app that works offline.

## Run it

You need Node 22 or newer.

```
npm install
npm run dev        # play at http://localhost:5173
npm test           # rules, 1,000 levels, saves, database rules
npm run e2e        # plays the built game in Chromium (needs Python + Playwright)
npm run build      # production files in dist/
npm run preview    # serve dist/ locally
```

`npm run dev` also prints a Network address. Open it on an iPhone on the same Wi-Fi to test there.

## What is where

| Folder | Holds |
|---|---|
| `src/core` | Rules: light, solver, board generator, run scoring. No browser code, so the server uses it too |
| `src/game` | The Phaser board and everything drawn on it |
| `src/ui`, `src/main.tsx` | Menus, play screen, app shell |
| `src/services` | Saves, sound, cloud, ads, payments, analytics |
| `src/data` | 1,000 levels (generated) and the catalogue of looks and rewards |
| `supabase` | Database, access rules, metrics, server functions |
| `android`, `ios`, `.github` | Store apps and their automatic builds |
| `store` | Store texts and screenshots |
| `docs` | How to publish, switch on the backend, earn money, and package for the stores |

## Status

| Part | State |
|---|---|
| Levels, daily, endless, weekly run, missions, achievements, season path, looks, statistics | Working and tested |
| Offline play, install to home screen | Offline tested in Chromium. Not yet tried on a real iPhone |
| Database, access rules, metrics | Tested in a local Postgres. Not deployed |
| Weekly score check (`submit-run`) | Run in Deno against a stand-in API. Not deployed |
| Accounts, cloud save, online leaderboard | Written, never run against a live Supabase project |
| Rewarded ads, Stripe payments | Written, never run with real accounts. Hidden in the game until switched on |
| iOS and Android apps | Projects, icons and automatic builds are ready. Never compiled yet: the first GitHub Actions run will do it |
| Windows | Packaged from the published site with PWABuilder. Not done yet |

## Useful changes

- **Levels:** edit `scripts/generate-levels.ts`, then `npm run levels`. Every board is solved exhaustively, so its par is the true minimum. Changing levels after launch changes what saved stars refer to.
- **Rules in `src/core`:** run `npm run functions:sync` afterwards so the server checks scores with the same rules. Changing the generator changes the daily and weekly boards, so do it at the start of a week.
- **Open source notices:** run `npm run notices` after adding or updating a package.
- **Languages:** add a column in `src/i18n.ts`.
