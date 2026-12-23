import { online } from '../config.ts';
import { sendEvents } from './cloud.ts';
import { get } from './save.ts';

/** Nothing is recorded or sent unless a backend exists and the player has said yes. */
export type EventName = 'session_start' | 'session_end' | 'level_start' | 'level_win' | 'level_fail' | 'run_end' | 'daily_win' | 'ad_view' | 'store_open' | 'checkout_start';
let queue: { name: string; props: unknown; at: string }[] = [], began = Date.now(), sending = false;
const allowed = () => online && get().settings.analytics === true;

export function track(name: EventName, props: Record<string, string | number | boolean> = {}) {
  if (!allowed()) return;
  queue.push({ name, props, at: new Date().toISOString() });
  if (queue.length > 200) queue.shift();
  if (queue.length >= 20) void send();
}
async function send() {
  if (sending || !queue.length || !allowed()) return;
  sending = true;
  const batch = queue.slice(0, 50);
  if (await sendEvents(batch)) queue = queue.slice(batch.length);
  sending = false;
}
export function startAnalytics() {
  track('session_start');
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { track('session_end', { seconds: Math.round((Date.now() - began) / 1000) }); void send(); }
    else { began = Date.now(); track('session_start'); }
  });
}
export const dropQueue = () => { queue = []; };
