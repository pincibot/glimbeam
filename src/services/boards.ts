import BoardWorker from './boards.worker.ts?worker&inline';
import { dailyLevel } from '../core/calendar.ts';
import { runBoard } from '../core/run.ts';
import type { Level } from '../core/types.ts';

/** Builds boards off the main thread, and on it if workers are blocked. The result is identical. */
type Job = { daily?: number; seed: number; index: number };
let worker: Worker | null | undefined, next = 1;
const waiting = new Map<number, { job: Job; done: (l: Level) => void }>(), cache = new Map<string, Promise<Level>>();
const local = (j: Job) => (j.daily !== undefined ? dailyLevel(j.daily) : runBoard(j.seed, j.index));
function fail() { worker = null; for (const [, w] of waiting) w.done(local(w.job)); waiting.clear(); }
function ask(job: Job): Promise<Level> {
  if (worker === undefined) {
    try {
      worker = new BoardWorker();
      worker.onmessage = (e: MessageEvent<{ id: number; level: Level }>) => { waiting.get(e.data.id)?.done(e.data.level); waiting.delete(e.data.id); };
      worker.onerror = fail;
    } catch { worker = null; }
  }
  if (!worker) return new Promise((r) => setTimeout(() => r(local(job)), 0));
  return new Promise((done) => {
    const id = next++; waiting.set(id, { job, done });
    worker!.postMessage({ id, ...job });
    setTimeout(() => { if (waiting.has(id)) fail(); }, 4000);
  });
}
function cached(key: string, job: Job) {
  let p = cache.get(key);
  if (!p) { p = ask(job); cache.set(key, p); if (cache.size > 12) cache.delete(cache.keys().next().value!); }
  return p;
}
export const getRunBoard = (seed: number, index: number) => cached(`${seed}:${index}`, { seed, index });
export const getDaily = (day: number) => cached(`d${day}`, { daily: day, seed: 0, index: 0 });
