-- Business metrics, readable from the Supabase dashboard only (the schema is not exposed to the app).
create schema if not exists metrics;
revoke all on schema metrics from public, anon, authenticated;

create view metrics.active_days as select distinct user_id, at::date as day from public.events;
create view metrics.dau as select day, count(*) as players from metrics.active_days group by day;
create view metrics.mau as select date_trunc('month', day)::date as month, count(distinct user_id) as players from metrics.active_days group by 1;

-- Retention counts a cohort only once the day in question is over.
create view metrics.retention as
with first as (select user_id, min(day) as day0 from metrics.active_days group by user_id)
select f.day0, count(*) as new_players,
  case when f.day0 + 1 < current_date then round(100.0 * count(*) filter (where exists (select 1 from metrics.active_days a where a.user_id = f.user_id and a.day = f.day0 + 1)) / count(*), 1) end as d1,
  case when f.day0 + 7 < current_date then round(100.0 * count(*) filter (where exists (select 1 from metrics.active_days a where a.user_id = f.user_id and a.day = f.day0 + 7)) / count(*), 1) end as d7,
  case when f.day0 + 30 < current_date then round(100.0 * count(*) filter (where exists (select 1 from metrics.active_days a where a.user_id = f.user_id and a.day = f.day0 + 30)) / count(*), 1) end as d30
from first f group by f.day0;

create view metrics.sessions as
select at::date as day, count(*) as sessions, round(avg((props->>'seconds')::numeric)) as avg_seconds from public.events
where name = 'session_end' and (props->>'seconds') ~ '^\d{1,6}$' group by 1;

create view metrics.levels as
select (props->>'level')::int as level, count(*) filter (where name = 'level_start') as starts, count(*) filter (where name = 'level_win') as wins,
  count(*) filter (where name = 'level_fail') as fails,
  round(100.0 * count(*) filter (where name = 'level_fail') / nullif(count(*) filter (where name in ('level_win','level_fail')), 0), 1) as fail_percent
from public.events where name in ('level_start','level_win','level_fail') and (props->>'level') ~ '^\d{1,3}$' group by 1;

create view metrics.ads as select at::date as day, count(*) as rewarded_views, count(distinct user_id) as viewers from public.events where name = 'ad_view' group by 1;

-- Revenue is written by the payment webhook, in cents.
create table metrics.payments (payment_ref text primary key, user_id uuid, product text not null, amount int not null, currency text not null, at timestamptz not null default now());
alter table metrics.payments enable row level security;
create function public.grant_purchase(p_user uuid, p_product text, p_season text, p_ref text, p_amount int, p_currency text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.entitlements (user_id, product, season, payment_ref) values (p_user, p_product, p_season, p_ref) on conflict do nothing;
  insert into metrics.payments (payment_ref, user_id, product, amount, currency) values (p_ref, p_user, p_product, p_amount, p_currency) on conflict do nothing;
end $$;
create function public.revoke_purchase(p_ref text) returns void language sql security definer set search_path = '' as $$
  delete from public.entitlements where payment_ref = p_ref;
  delete from metrics.payments where payment_ref = p_ref;
$$;
revoke execute on function public.grant_purchase(uuid, text, text, text, int, text), public.revoke_purchase(text) from public, anon, authenticated;
grant execute on function public.grant_purchase(uuid, text, text, text, int, text), public.revoke_purchase(text) to service_role;

create view metrics.revenue as
select m.month, m.players as mau, count(p.payment_ref) as purchases, count(distinct p.user_id) as buyers,
  round(100.0 * count(distinct p.user_id) / nullif(m.players, 0), 2) as conversion_percent,
  p.currency, round(coalesce(sum(p.amount), 0) / 100.0, 2) as revenue, round(coalesce(sum(p.amount), 0) / 100.0 / nullif(m.players, 0), 4) as revenue_per_active_user
from metrics.mau m left join metrics.payments p on date_trunc('month', p.at)::date = m.month group by m.month, m.players, p.currency;
