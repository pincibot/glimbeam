-- Glimbeam backend. Every table has row level security; players reach only their own rows.
-- Scores, purchases and weekly boards can be written by the server functions only.

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  name text not null default 'Player' check (char_length(btrim(name)) between 2 and 20 and name !~ '[<>[:cntrl:]]'),
  created_at timestamptz not null default now()
);
create table public.saves (
  user_id uuid primary key references auth.users on delete cascade,
  data jsonb not null check (pg_column_size(data) < 200000),
  updated_at timestamptz not null default now()
);
create table public.weekly_scores (
  week int not null,
  user_id uuid not null references auth.users on delete cascade,
  score int not null check (score >= 0), boards int not null check (boards >= 0),
  created_at timestamptz not null default now(),
  primary key (week, user_id)
);
create index weekly_rank on public.weekly_scores (week, score desc, created_at);
create table public.week_boards (week int not null, idx int not null, level jsonb not null, primary key (week, idx));
create table public.entitlements (
  user_id uuid not null references auth.users on delete cascade,
  product text not null check (product in ('premium', 'pass')),
  season text not null default '',
  payment_ref text not null unique,
  created_at timestamptz not null default now(),
  primary key (user_id, product, season)
);
create table public.events (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users on delete cascade,
  name text not null check (name in ('session_start','session_end','level_start','level_win','level_fail','run_end','daily_win','ad_view','store_open','checkout_start')),
  props jsonb not null default '{}' check (pg_column_size(props) < 2000),
  at timestamptz not null default now()
);
create index events_when on public.events (at, name);
create index events_user on public.events (user_id, at);

alter table public.profiles enable row level security;
alter table public.saves enable row level security;
alter table public.weekly_scores enable row level security;
alter table public.week_boards enable row level security;
alter table public.entitlements enable row level security;
alter table public.events enable row level security;

create policy "own profile: read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile: rename" on public.profiles for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));
create policy "own save: read" on public.saves for select to authenticated using (user_id = (select auth.uid()));
create policy "own save: create" on public.saves for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own save: update" on public.saves for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own scores: read" on public.weekly_scores for select to authenticated using (user_id = (select auth.uid()));
create policy "own purchases: read" on public.entitlements for select to authenticated using (user_id = (select auth.uid()));
create policy "own events: add" on public.events for insert to authenticated with check (user_id = (select auth.uid()));

revoke all on public.profiles, public.saves, public.weekly_scores, public.week_boards, public.entitlements, public.events from anon, authenticated;
grant select on public.profiles, public.saves, public.weekly_scores, public.entitlements to authenticated;
grant update (name) on public.profiles to authenticated;
grant insert (user_id, data), update (user_id, data) on public.saves to authenticated;
grant insert (user_id, name, props, at) on public.events to authenticated;
grant all on public.profiles, public.saves, public.weekly_scores, public.week_boards, public.entitlements, public.events to service_role;

create function public.touch_save() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger touch_save before insert or update on public.saves for each row execute function public.touch_save();

create function public.new_player() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name) values (new.id, 'Player ' || upper(substr(md5(new.id::text), 1, 4)));
  return new;
end $$;
create trigger new_player after insert on auth.users for each row execute function public.new_player();

-- Top 50, plus the caller's own row if it is further down. Shows names only, never ids.
create function public.weekly_board(p_week int) returns table (place bigint, name text, score int, boards int, me boolean)
language sql stable security definer set search_path = '' as $$
  with ranked as (
    select row_number() over (order by s.score desc, s.created_at) as place, p.name, s.score, s.boards, s.user_id = auth.uid() as me
    from public.weekly_scores s join public.profiles p on p.id = s.user_id where s.week = p_week
  )
  select r.place, r.name, r.score, r.boards, r.me from ranked r where r.place <= 50 or r.me order by r.place;
$$;

-- Called by submit-run after it has replayed the moves. Keeps the better score.
create function public.post_score(p_user uuid, p_week int, p_score int, p_boards int) returns void
language sql security definer set search_path = '' as $$
  insert into public.weekly_scores as w (week, user_id, score, boards) values (p_week, p_user, p_score, p_boards)
  on conflict (week, user_id) do update set score = excluded.score, boards = excluded.boards, created_at = now()
  where excluded.score > w.score;
$$;

create function public.delete_me() returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  delete from auth.users where id = auth.uid();
end $$;

revoke execute on function public.weekly_board(int), public.post_score(uuid, int, int, int), public.delete_me(), public.new_player(), public.touch_save() from public, anon, authenticated;
grant execute on function public.weekly_board(int), public.delete_me() to authenticated;
grant execute on function public.post_score(uuid, int, int, int) to service_role;
