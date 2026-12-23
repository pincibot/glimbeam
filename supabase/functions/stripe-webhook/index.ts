// The only place that grants a purchase, and only after checking Stripe's signature.
// Deploy with --no-verify-jwt, because Stripe calls it without a player session.
import Stripe from 'npm:stripe@17';
import { admin } from '../_shared/http.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!);
Deno.serve(async (req) => {
  let event: Stripe.Event;
  try { event = await stripe.webhooks.constructEventAsync(await req.text(), req.headers.get('stripe-signature')!, Deno.env.get('STRIPE_WEBHOOK_SECRET')!); } catch { return new Response('bad signature', { status: 400 }); }
  const db = admin();
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const s = event.data.object as Stripe.Checkout.Session;
    if (s.payment_status === 'paid' && s.metadata?.user) {
      const { error } = await db.rpc('grant_purchase', { p_user: s.metadata.user, p_product: s.metadata.product, p_season: s.metadata.season ?? '', p_ref: String(s.payment_intent), p_amount: s.amount_total ?? 0, p_currency: s.currency ?? '' });
      if (error) return new Response('retry', { status: 500 });
    }
  } else if (event.type === 'charge.refunded') {
    const c = event.data.object as Stripe.Charge;
    if (c.refunded) { const { error } = await db.rpc('revoke_purchase', { p_ref: String(c.payment_intent) }); if (error) return new Response('retry', { status: 500 }); }
  }
  return new Response('ok');
});
