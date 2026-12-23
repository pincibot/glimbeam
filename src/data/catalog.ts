/** Campaign levels: 50 worlds of 20. */
export const TOTAL = 1000;

export type Slot = 'theme' | 'gem' | 'tile' | 'beam';
/** How an item is earned. Every item only changes looks. */
export type Source = { coins: number } | { free: true } | { weekly: true } | { premium: true } | { season: true };
export interface Item { id: string; slot: Slot; name: string; get: Source }

export const ITEMS: Item[] = [
  { id: 'midnight', slot: 'theme', name: 'Midnight', get: { free: true } },
  { id: 'aurora', slot: 'theme', name: 'Aurora', get: { coins: 250 } },
  { id: 'orchid', slot: 'theme', name: 'Orchid', get: { coins: 250 } },
  { id: 'ember', slot: 'theme', name: 'Ember', get: { coins: 400 } },
  { id: 'abyss', slot: 'theme', name: 'Abyss', get: { coins: 400 } },
  { id: 'eclipse', slot: 'theme', name: 'Eclipse', get: { coins: 700 } },
  { id: 'solstice', slot: 'theme', name: 'Solstice', get: { premium: true } },
  { id: 'hex', slot: 'gem', name: 'Hex cut', get: { free: true } },
  { id: 'brilliant', slot: 'gem', name: 'Brilliant', get: { coins: 150 } },
  { id: 'star', slot: 'gem', name: 'Star', get: { coins: 200 } },
  { id: 'drop', slot: 'gem', name: 'Drop', get: { coins: 300 } },
  { id: 'lotus', slot: 'gem', name: 'Lotus', get: { weekly: true } },
  { id: 'snow', slot: 'gem', name: 'Snowflake', get: { weekly: true } },
  { id: 'glass', slot: 'tile', name: 'Glass', get: { free: true } },
  { id: 'wire', slot: 'tile', name: 'Wire', get: { coins: 200 } },
  { id: 'steel', slot: 'tile', name: 'Steel', get: { coins: 300 } },
  { id: 'gold', slot: 'tile', name: 'Gold leaf', get: { coins: 600 } },
  { id: 'opal', slot: 'tile', name: 'Opal', get: { season: true } },
  { id: 'pure', slot: 'beam', name: 'Pure', get: { free: true } },
  { id: 'pulse', slot: 'beam', name: 'Pulse', get: { coins: 200 } },
  { id: 'sparks', slot: 'beam', name: 'Sparks', get: { coins: 350 } },
  { id: 'twin', slot: 'beam', name: 'Twin', get: { coins: 350 } },
  { id: 'comet', slot: 'beam', name: 'Comet', get: { weekly: true } },
];
export const item = (id: string) => ITEMS.find((i) => i.id === id)!;
export const WEEKLY_ITEMS = ITEMS.filter((i) => 'weekly' in i.get).map((i) => i.id);

/** bg: two background stops and a glow; board: cell and frame colours used by the canvas. */
export const THEMES: Record<string, { a: string; b: string; glow: string; panel: string; line: string; accent: string; cell: number; frame: number }> = {
  midnight: { a: '#060a1d', b: '#101a45', glow: '#2742a8', panel: '#121c48', line: '#2b3a7d', accent: '#6fa8ff', cell: 0x16225a, frame: 0x0a1131 },
  aurora: { a: '#04131c', b: '#083544', glow: '#0f8a7c', panel: '#0a3040', line: '#1d5c6b', accent: '#5ff0cf', cell: 0x0e3c4c, frame: 0x061d28 },
  orchid: { a: '#140722', b: '#35124f', glow: '#8b2fa8', panel: '#2d1146', line: '#5d2d82', accent: '#f08cff', cell: 0x3b185a, frame: 0x1a0a2c },
  ember: { a: '#17070d', b: '#431425', glow: '#b03a3a', panel: '#3a1424', line: '#73304a', accent: '#ff9d7a', cell: 0x4a1b2e, frame: 0x200a14 },
  abyss: { a: '#010610', b: '#04213d', glow: '#0561a3', panel: '#07243f', line: '#164a74', accent: '#4fd0ff', cell: 0x0a2c4c, frame: 0x031222 },
  eclipse: { a: '#050506', b: '#17171d', glow: '#4a4a5e', panel: '#1c1c23', line: '#3a3a48', accent: '#ffffff', cell: 0x23232c, frame: 0x0c0c10 },
  solstice: { a: '#0d0a26', b: '#3a1f52', glow: '#d0783a', panel: '#2a1b48', line: '#5a3f7c', accent: '#ffcf70', cell: 0x37245c, frame: 0x150e30 },
};

export type Reward = { coins?: number; hints?: number; item?: string };
export const LOGIN: Reward[] = [{ coins: 20 }, { coins: 30 }, { hints: 1 }, { coins: 40 }, { coins: 50 }, { hints: 2 }, { coins: 120, hints: 1 }];

export type Counter = 'levels' | 'stars3' | 'daily' | 'boards' | 'gems' | 'mixed' | 'white' | 'rotates' | 'slides' | 'nohint' | 'runs' | 'challenges';
export const MISSION_POOL: { id: Counter; n: number; coins: number }[] = [
  { id: 'levels', n: 3, coins: 25 }, { id: 'stars3', n: 2, coins: 30 }, { id: 'daily', n: 1, coins: 30 },
  { id: 'boards', n: 8, coins: 30 }, { id: 'gems', n: 15, coins: 25 }, { id: 'mixed', n: 5, coins: 25 },
  { id: 'rotates', n: 40, coins: 20 }, { id: 'slides', n: 8, coins: 25 }, { id: 'nohint', n: 3, coins: 25 },
];

export type Stat = Counter | 'totalStars' | 'bestStreak' | 'bestBoards' | 'playerLevel' | 'perfectWorlds' | 'owned';
export const ACHIEVEMENTS: { id: string; stat: Stat; n: number; coins: number }[] = [
  { id: 'first', stat: 'levels', n: 1, coins: 10 }, { id: 'lv20', stat: 'levels', n: 20, coins: 40 },
  { id: 'lv60', stat: 'levels', n: 60, coins: 100 }, { id: 'lv120', stat: 'levels', n: 120, coins: 300 },
  { id: 'lv300', stat: 'levels', n: 300, coins: 400 }, { id: 'lv600', stat: 'levels', n: 600, coins: 600 }, { id: 'lv1000', stat: 'levels', n: 1000, coins: 1500 },
  { id: 'st50', stat: 'totalStars', n: 50, coins: 50 }, { id: 'st180', stat: 'totalStars', n: 180, coins: 150 },
  { id: 'st360', stat: 'totalStars', n: 360, coins: 500 }, { id: 'world', stat: 'perfectWorlds', n: 1, coins: 120 },
  { id: 'mix50', stat: 'mixed', n: 50, coins: 50 }, { id: 'white10', stat: 'white', n: 10, coins: 50 },
  { id: 'chal10', stat: 'challenges', n: 10, coins: 60 }, { id: 'run10', stat: 'bestBoards', n: 10, coins: 50 },
  { id: 'run25', stat: 'bestBoards', n: 25, coins: 200 }, { id: 'day1', stat: 'daily', n: 1, coins: 20 },
  { id: 'streak7', stat: 'bestStreak', n: 7, coins: 100 }, { id: 'streak30', stat: 'bestStreak', n: 30, coins: 400 },
  { id: 'rot1000', stat: 'rotates', n: 1000, coins: 80 }, { id: 'own5', stat: 'owned', n: 9, coins: 80 },
];

/** Weekly run score goals. Gold also gives a weekly-only look. */
export const WEEKLY_GOALS = [{ at: 1500, coins: 40 }, { at: 4000, coins: 80 }, { at: 8000, coins: 120, item: true }];

/** Season path: one step per 120 XP earned in the calendar month. */
export const SEASON_STEP = 120;
export const SEASON_FREE: Reward[] = Array.from({ length: 20 }, (_, i) =>
  (i + 1) % 5 === 0 ? { coins: 60 + i * 4, hints: 1 } : (i + 1) % 3 === 0 ? { hints: 1 } : { coins: 20 + i * 2 });
export const SEASON_PASS: Reward[] = Array.from({ length: 20 }, (_, i) =>
  i === 9 ? { item: 'opal' } : (i + 1) % 4 === 0 ? { hints: 2 } : { coins: 40 + i * 4 });
