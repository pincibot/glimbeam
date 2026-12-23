# Earning money

Nothing here is live. Until each part is set up, the game hides it: no empty shop, no fake ads.

## Rewarded ads

Web: apply for AdSense with H5 Games Ads, then set `VITE_ADSENSE_CLIENT`. Google decides who is accepted and usually wants a live site with some traffic. In the EEA, UK and Switzerland you also need a certified consent message (AdSense has one).

Ads only open after a tap on "Watch an ad", at most five a day, for a hint or three moves. Weekly runs allow neither. To use another network, implement `RewardedAds` in `src/services/ads.ts`.

## Premium and season pass

1. In Stripe, create two one-time prices.
2. Set the secrets and deploy:

```
npx supabase secrets set STRIPE_SECRET_KEY=... STRIPE_PRICE_PREMIUM=price_... STRIPE_PRICE_PASS=price_...
npx supabase functions deploy checkout
npx supabase functions deploy stripe-webhook --no-verify-jwt
```

3. In Stripe, add a webhook to `https://YOUR_REF.supabase.co/functions/v1/stripe-webhook` for `checkout.session.completed`, `checkout.session.async_payment_succeeded` and `charge.refunded`. Then set `STRIPE_WEBHOOK_SECRET`.
4. Set `VITE_PAYMENTS_ENABLED=true`, and buy both products in Stripe **test mode**, including a refund, before using live keys.

Purchases belong to the online account. Ask players to add an email first, or a lost phone means a lost purchase. Selling to consumers brings tax, refund and consumer-law duties; check them with an accountant.

## What money can and cannot do

It buys looks, hints and no ads. It never affects the weekly run. The season pass adds a second row of coins, hints and one look.
