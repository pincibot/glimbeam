import { config } from '../config.ts';
import { dayNumber } from '../core/calendar.ts';
import { track } from './analytics.ts';
import { get, update } from './save.ts';

/** Swap in another network (AdMob in the native app, for example) by implementing this. */
export interface RewardedAds { available(): boolean; show(placement: string): Promise<boolean> }

const none: RewardedAds = { available: () => false, show: async () => false };

/** Google H5 Games Ads. Needs an approved AdSense account; the ad only opens after the player taps. */
class H5Ads implements RewardedAds {
  private loaded = false;
  constructor(client: string) {
    const w = window as unknown as { adsbygoogle: unknown[] };
    w.adsbygoogle = w.adsbygoogle || [];
    const s = document.createElement('script');
    s.async = true; s.crossOrigin = 'anonymous'; s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${client}`;
    s.onload = () => { this.loaded = true; w.adsbygoogle.push({ preloadAdBreaks: 'on', sound: 'on' }); };
    document.head.append(s);
  }
  available() { return this.loaded && navigator.onLine; }
  show(name: string) {
    return new Promise<boolean>((done) => {
      let seen = false;
      (window as unknown as { adsbygoogle: unknown[] }).adsbygoogle.push({
        type: 'reward', name, beforeReward: (open: () => void) => open(),
        adDismissed: () => { seen = false; }, adViewed: () => { seen = true; }, adBreakDone: () => done(seen),
      });
    });
  }
}
export const ads: RewardedAds = config.adsClient ? new H5Ads(config.adsClient) : none;

const MAX_PER_DAY = 5;
const left = () => { const o = get().offers; return MAX_PER_DAY - (o.day === dayNumber() ? o.n : 0); };
/** Premium players get the same optional extras without the ad. */
export const offerReady = () => left() > 0 && (get().premium || ads.available());
export async function takeOffer(placement: string): Promise<boolean> {
  if (!offerReady()) return false;
  if (!get().premium) {
    if (!(await ads.show(placement))) return false;
    track('ad_view', { placement });
  }
  update((s) => { const d = dayNumber(); s.offers = { day: d, n: (s.offers.day === d ? s.offers.n : 0) + 1 }; });
  return true;
}
