/**
 * Every online feature is off until its public settings are filled in (see .env.example).
 * Only publishable values belong here: anything starting with VITE_ ends up in the browser.
 */
const env = import.meta.env;
export const config = {
  supabaseUrl: (env.VITE_SUPABASE_URL as string) || '',
  supabaseKey: (env.VITE_SUPABASE_ANON_KEY as string) || '',
  /** AdSense publisher id, "ca-pub-...", with H5 Games Ads approved. */
  adsClient: (env.VITE_ADSENSE_CLIENT as string) || '',
  /** Set to "true" once the Stripe functions are deployed and tested. */
  payments: env.VITE_PAYMENTS_ENABLED === 'true',
};
export const online = !!(config.supabaseUrl && config.supabaseKey);
/** The privacy page exists only when it can name who runs the game. */
export const privacyPage = !!(env.VITE_PUBLISHER && env.VITE_CONTACT_EMAIL) && env.MODE !== 'preview';
export const paymentsOn = online && config.payments;
