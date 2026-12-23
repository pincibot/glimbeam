import { paymentsOn } from '../config.ts';
import { track } from './analytics.ts';
import { call } from './cloud.ts';

export type Product = 'premium' | 'pass';
export { paymentsOn };
/** Prices come from Stripe, so the shop never shows a stale one. */
export const prices = () => (paymentsOn ? call<Record<Product, string>>('checkout', { action: 'prices' }) : Promise.resolve(null));
/** Opens Stripe Checkout. The purchase is granted by the webhook, never by this page. */
export async function checkout(product: Product): Promise<boolean> {
  if (!paymentsOn) return false;
  track('checkout_start', { product });
  const r = await call<{ url: string }>('checkout', { action: 'create', product, origin: location.origin });
  if (!r?.url) return false;
  location.href = r.url;
  return true;
}
