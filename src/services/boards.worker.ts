import { runBoard } from '../core/run.ts';
import { dailyLevel } from '../core/calendar.ts';
self.onmessage = (e: MessageEvent<{ id: number; daily?: number; seed: number; index: number }>) => {
  const { id, daily, seed, index } = e.data;
  self.postMessage({ id, level: daily !== undefined ? dailyLevel(daily) : runBoard(seed, index) });
};
