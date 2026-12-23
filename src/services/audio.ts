import { isNative, nativeBuzz } from '../native.ts';
import { get } from './save.ts';

/** All sound is synthesised, so there is nothing to download or license. */
let ctx: AudioContext | null = null, bus: GainNode;
function ready(): AudioContext | null {
  const { sound, volume } = get().settings;
  if (!sound) return null;
  try {
    if (!ctx) {
      ctx = new AudioContext();
      bus = ctx.createGain();
      const wet = ctx.createDelay(0.5), fb = ctx.createGain(), comp = ctx.createDynamicsCompressor();
      wet.delayTime.value = 0.17; fb.gain.value = 0.28;
      bus.connect(comp); bus.connect(wet); wet.connect(fb); fb.connect(wet); fb.connect(comp); comp.connect(ctx.destination);
    }
    if (ctx.state !== 'running') void ctx.resume();
    bus.gain.value = volume * 0.5;
    return ctx;
  } catch { return null; }
}
function tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = 'sine', to?: number) {
  const c = ctx!, t = c.currentTime + at, o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(bus); o.start(t); o.stop(t + len + 0.02);
}
const bell = (f: number, at: number, v = 0.3) => { tone(f, at, 0.9, v); tone(f * 2.01, at, 0.5, v * 0.35); tone(f * 3.98, at, 0.2, v * 0.15); };
/** One note per colour; mixed colours ring as chords. */
const NOTE: Record<number, number> = { 1: 523.25, 2: 659.25, 4: 783.99 };

export const sfx = {
  tap() { if (ready()) tone(420, 0, 0.05, 0.12, 'triangle'); },
  rotate() { if (ready()) { tone(330, 0, 0.09, 0.22, 'triangle', 560); tone(1800, 0.05, 0.03, 0.05, 'square'); } },
  slide() { if (ready()) { tone(240, 0, 0.14, 0.24, 'sine', 380); tone(1400, 0.1, 0.03, 0.05, 'square'); } },
  deny() { if (ready()) tone(170, 0, 0.12, 0.2, 'triangle', 130); },
  gem(color: number) { if (ready()) [1, 2, 4].filter((b) => color & b).forEach((b, i) => bell(NOTE[b], i * 0.05, 0.26)); },
  win() { if (ready()) [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => bell(f, i * 0.085, 0.24)); },
  star(i: number) { if (ready()) bell([783.99, 987.77, 1174.66][i], 0, 0.3); },
  lose() { if (ready()) [392, 349.23, 293.66].forEach((f, i) => tone(f, i * 0.16, 0.4, 0.22, 'triangle')); },
  coin() { if (ready()) { tone(988, 0, 0.08, 0.18, 'square'); tone(1319, 0.07, 0.22, 0.16, 'square'); } },
};
export function buzz(ms: number | number[]) {
  if (!get().settings.haptics) return;
  if (isNative) { void nativeBuzz(Array.isArray(ms)); return; }
  try { navigator.vibrate?.(ms); } catch { /* iPhone browsers have no vibration */ }
}
