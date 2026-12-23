// Creates Stripe Checkout sessions. Prices live in Stripe; the secret key lives in function secrets.
import Stripe from 'npm:stripe@17';
import { headers, json, player } from '../_shared/http.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!);
const PRICE: Record<string, string> = { premium: Deno.env.get('STRIPE_PRICE_PREMIUM')!, pass: Deno.env.get('STRIPE_PRICE_PASS')! };
const site = Deno.env.get('SITE_URL')!;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers });
  const user = await player(req);
  if (!user) return json({ error: 'sign in first' }, 401);
  const body = await req.json().catch(() => ({}));
  try {
    if (body.action === 'prices') {
      const list = await Promise.all(Object.entries(PRICE).map(async ([k, id]) => {
        const p = await stripe.prices.retrieve(id);
        return [k, new Intl.NumberFormat('en', { style: 'currency', currency: p.currency }).format((p.unit_amount ?? 0) / 100)];
      }));
      return json(Object.fromEntries(list));
    }
    if (body.action === 'create' && PRICE[body.product]) {
      const season = body.product === 'pass' ? new Date().toISOString().slice(0, 7) : '';
      const metadata = { user: user.id, product: body.product, season };
      const s = await stripe.checkout.sessions.create({
        mode: 'payment', line_items: [{ price: PRICE[body.product], quantity: 1 }], client_reference_id: user.id,
        metadata, payment_intent_data: { metadata }, customer_email: user.email || undefined, success_url: site, cancel_url: site,
      });
      return json({ url: s.url });
    }
    return json({ error: 'unknown request' }, 400);
  } catch (e) { console.error(e); return json({ error: 'payment service unavailable' }, 502); }
});
