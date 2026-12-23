import { flush } from './save.ts';

/**
 * The stored copy opens at once, even offline. This looks for a newer one at every start and every time the
 * player comes back to the game, and switches to it as soon as that interrupts nothing.
 */
export function keepFresh() {
  const sw = navigator.serviceWorker, updating = !!sw.controller; // no controller: first visit, already the newest
  const calm = () => !document.querySelector('.play') && !document.querySelector('dialog[open]') && !(document.activeElement instanceof HTMLInputElement) && !(document.activeElement instanceof HTMLTextAreaElement);
  let waiting = false;
  sw.addEventListener('controllerchange', () => {
    if (!updating || waiting) return;
    waiting = true;
    const h = setInterval(() => { if (!calm()) return; clearInterval(h); flush(); location.reload(); }, 400);
  });
  const start = async () => {
    try {
      const reg = await sw.register('./sw.js', { updateViaCache: 'none' });
      let last = Date.now();
      document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - last > 60000) { last = Date.now(); reg.update().catch(() => { /* offline */ }); } });
    } catch { /* the game works without it */ }
  };
  if (document.readyState === 'complete') void start(); else addEventListener('load', () => void start());
}
