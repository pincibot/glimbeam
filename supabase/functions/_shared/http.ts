import { createClient } from 'npm:@supabase/supabase-js@2';
// Browsers send only scheme and host as the origin, so a path in SITE_URL is dropped here.
const origin = new URL(Deno.env.get('SITE_URL') ?? 'http://localhost').origin;
export const headers = { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', Vary: 'Origin' };
export const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
// Supabase puts these in the environment by itself. The second name is the older key, switched off in 2027.
const secret = () => { const all = Deno.env.get('SUPABASE_SECRET_KEYS'); return (all && JSON.parse(all).default) || Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!; };
export const admin = () => createClient(Deno.env.get('SUPABASE_URL')!, secret(), { auth: { persistSession: false } });
export async function player(req: Request) {
  const token = req.headers.get('Authorization')?.replace('Bearer ', '');
  if (!token) return null;
  const { data } = await admin().auth.getUser(token);
  return data.user;
}
