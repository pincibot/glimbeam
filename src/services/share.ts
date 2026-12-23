/** The public address, also used from the store apps, where the page's own address means nothing to others. */
export const SITE = 'https://pincibot.github.io/glimbeam/';

/** Opens the phone's share menu, or copies the text where there is none. */
export async function share(text: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  const full = `${text}\n${SITE}`;
  if (typeof navigator.share === 'function') {
    try { await navigator.share({ text: full }); return 'shared'; } catch (e) { if ((e as Error).name === 'AbortError') return 'cancelled'; }
  }
  try { await navigator.clipboard.writeText(full); return 'copied'; } catch { return 'failed'; }
}
