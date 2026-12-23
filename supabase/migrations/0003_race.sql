-- Live races: up to four players, one hard board, first to finish wins.
-- Players never touch these tables directly. Time and finishing order come from the server's clock,
-- the board's seed stays secret until the start, and race_finish runs only after the moves were replayed.

create table public.races (
  id uuid primary key default gen_random_uuid(),
  code text unique,                       -- set for races between friends
  seed bigint not null default floor(random() * 4294967296)::bigint,
  created_at timestamptz not null default now(),
  starts_at timestamptz, ends_at timestamptz,
  closed boolean not null default false
);
create index races_open on public.races (created_at) where not closed;
create table public.race_players (
  race_id uuid not null references public.races on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  joined_at timestamptz not null default now(),
  seen_at timestamptz not null default now(),
  lit smallint not null default 0,
  finished_at timestamptz, moves int, place int, points int, left_at timestamptz,
  primary key (race_id, user_id)
);
create index race_players_user on public.race_players (user_id, joined_at desc);
create table public.race_ratings (
  user_id uuid primary key references auth.users on delete cascade,
  points int not null default 0 check (points >= 0), races int not null default 0, wins int not null default 0, updated_at timestamptz not null default now()
);
alter table public.races enable row level security;
alter table public.race_players enable row level security;
alter table public.race_ratings enable row level security;
revoke all on public.races, public.race_players, public.race_ratings from anon, authenticated;
grant all on public.races, public.race_players, public.race_ratings to service_role;

create function public.race_min() returns int language sql immutable set search_path = '' as $$ select 1000 $$;
create function public.race_allowed() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.saves s where s.user_id = auth.uid() and jsonb_typeof(s.data->'levels') = 'object'
    and (select count(*) from jsonb_object_keys(s.data->'levels')) >= public.race_min());
$$;

create function public.race_close(p_race uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.races; n int;
begin
  select * into r from public.races where id = p_race for update;
  if r.id is null or r.closed then return; end if;
  update public.races set closed = true where id = p_race;
  select count(*) into n from public.race_players where race_id = p_race;
  if r.code is not null or n < 2 then return; end if;   -- races between friends do not count
  update public.race_players set points = case place when 1 then 30 when 2 then 12 when 3 then 6 when 4 then 3 else -8 end where race_id = p_race;
  insert into public.race_ratings as t (user_id, points, races, wins)
    select user_id, greatest(points, 0), 1, (coalesce(place, 0) = 1)::int from public.race_players where race_id = p_race
    on conflict (user_id) do update set points = greatest(0, t.points + (select p.points from public.race_players p where p.race_id = p_race and p.user_id = t.user_id)),
      races = t.races + 1, wins = t.wins + excluded.wins, updated_at = now();
end $$;

-- Joins a waiting race, or opens one. With a code: a friend's race. p_private: open one with a code.
create function public.race_join(p_code text default null, p_private boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r uuid; c text; tries int := 0;
begin
  if me is null then raise exception 'sign_in'; end if;
  if not public.race_allowed() then raise exception 'locked'; end if;
  if (select count(*) from public.race_players where user_id = me and joined_at > now() - interval '1 hour') > 60 then raise exception 'slow_down'; end if;
  perform pg_advisory_xact_lock(7321);
  -- Leaving an unfinished race behind when joining another.
  update public.race_players p set left_at = now() from public.races q where q.id = p.race_id and not q.closed and p.user_id = me and p.left_at is null and p.finished_at is null;
  if p_code is not null then
    select q.id into r from public.races q where q.code = upper(btrim(p_code)) and not q.closed and (q.starts_at is null or q.starts_at > now())
      and q.created_at > now() - interval '30 minutes' and (select count(*) from public.race_players p where p.race_id = q.id and p.left_at is null and p.user_id <> me) < 4;
    if r is null then raise exception 'not_found'; end if;
  elsif not p_private then
    select q.id into r from public.races q where q.code is null and not q.closed and (q.starts_at is null or q.starts_at > now() + interval '2 seconds')
      and (select count(*) from public.race_players p where p.race_id = q.id and p.left_at is null) < 4
      and exists (select 1 from public.race_players p where p.race_id = q.id and p.left_at is null and p.user_id <> me and p.seen_at > now() - interval '8 seconds')
      order by q.created_at limit 1;
  end if;
  if r is null then
    if p_private then
      loop
        c := (select string_agg(substr('ABCDEFGHJKMNPQRSTUVWXYZ23456789', 1 + floor(random() * 31)::int, 1), '') from generate_series(1, 5));
        exit when not exists (select 1 from public.races where code = c); tries := tries + 1; if tries > 20 then raise exception 'try_again'; end if;
      end loop;
    end if;
    insert into public.races (code) values (c) returning id into r;
  end if;
  insert into public.race_players (race_id, user_id) values (r, me) on conflict (race_id, user_id) do update set left_at = null, seen_at = now();
  -- The second player starts the countdown. Friends get longer, so a third and fourth can still type the code.
  if (select count(*) from public.race_players where race_id = r and left_at is null) >= 2 then
    update public.races set starts_at = now() + case when code is null then interval '8 seconds' else interval '15 seconds' end where id = r and starts_at is null;
    update public.races set ends_at = starts_at + interval '5 minutes' where id = r;
  end if;
  return r;
end $$;

-- Asked about once a second by each player. Also reports how many crystals the caller has lit.
create function public.race_state(p_race uuid, p_lit int default 0) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r public.races; started boolean;
begin
  update public.race_players set seen_at = now(), lit = case when finished_at is null then least(greatest(coalesce(p_lit, 0), 0), 9) else lit end
    where race_id = p_race and user_id = me and left_at is null;
  if not exists (select 1 from public.race_players where race_id = p_race and user_id = me) then raise exception 'not_found'; end if;
  select * into r from public.races where id = p_race for update;
  started := r.starts_at is not null and r.starts_at <= now();
  if not started and r.starts_at is not null and (select count(*) from public.race_players where race_id = p_race and left_at is null and seen_at > now() - interval '8 seconds') < 2 then
    update public.races set starts_at = null, ends_at = null where id = p_race returning * into r;   -- the opponent went away
  end if;
  if started and not r.closed and (r.ends_at <= now() or not exists (
      select 1 from public.race_players where race_id = p_race and finished_at is null and left_at is null and seen_at > now() - interval '30 seconds')) then
    perform public.race_close(p_race);
    select * into r from public.races where id = p_race;
  end if;
  return jsonb_build_object('id', r.id, 'code', r.code, 'closed', r.closed, 'seed', case when started then r.seed end,
    'starts_in', (extract(epoch from r.starts_at - clock_timestamp()) * 1000)::bigint, 'ends_in', (extract(epoch from r.ends_at - clock_timestamp()) * 1000)::bigint,
    'players', (select jsonb_agg(jsonb_build_object('name', f.name, 'me', p.user_id = me, 'lit', p.lit, 'moves', p.moves, 'place', p.place, 'points', p.points,
        'time', (extract(epoch from p.finished_at - r.starts_at) * 1000)::bigint, 'gone', p.finished_at is null and (p.left_at is not null or p.seen_at < now() - interval '12 seconds'))
        order by p.place nulls last, p.joined_at) from public.race_players p join public.profiles f on f.id = p.user_id where p.race_id = p_race and (started or p.left_at is null)));
end $$;

create function public.race_leave(p_race uuid) returns void language sql security definer set search_path = '' as $$
  update public.race_players set left_at = now() where race_id = p_race and user_id = auth.uid() and finished_at is null and left_at is null;
$$;

-- Service only: called by finish-race once the moves have been replayed.
create function public.race_finish(p_race uuid, p_user uuid, p_moves int) returns int language plpgsql security definer set search_path = '' as $$
declare r public.races; pl int;
begin
  select * into r from public.races where id = p_race for update;
  if r.id is null or r.closed or r.starts_at is null or r.starts_at > now() or r.ends_at < now() then return null; end if;
  select place into pl from public.race_players where race_id = p_race and user_id = p_user;
  if pl is not null then return pl; end if;
  select 1 + count(*) into pl from public.race_players where race_id = p_race and finished_at is not null;
  update public.race_players set finished_at = clock_timestamp(), moves = p_moves, place = pl, seen_at = now() where race_id = p_race and user_id = p_user and left_at is null;
  if not found then return null; end if;
  -- Once someone has won, the others get one more minute.
  update public.races set ends_at = least(ends_at, now() + interval '60 seconds') where id = p_race;
  if not exists (select 1 from public.race_players where race_id = p_race and finished_at is null and left_at is null) then perform public.race_close(p_race); end if;
  return pl;
end $$;

create function public.race_ladder() returns table (place bigint, name text, points int, races int, wins int, me boolean)
language sql stable security definer set search_path = '' as $$
  with ranked as (select row_number() over (order by t.points desc, t.wins desc, t.updated_at) as place, p.name, t.points, t.races, t.wins, t.user_id = auth.uid() as me
    from public.race_ratings t join public.profiles p on p.id = t.user_id)
  select r.place, r.name, r.points, r.races, r.wins, r.me from ranked r where r.place <= 50 or r.me order by r.place;
$$;

-- Old races are only clutter. Called now and then by finish-race.
create function public.race_cleanup() returns void language sql security definer set search_path = '' as $$ delete from public.races where created_at < now() - interval '30 days' $$;

revoke execute on function public.race_min(), public.race_allowed(), public.race_close(uuid), public.race_join(text, boolean), public.race_state(uuid, int), public.race_leave(uuid), public.race_finish(uuid, uuid, int), public.race_ladder(), public.race_cleanup() from public, anon, authenticated;
grant execute on function public.race_join(text, boolean), public.race_state(uuid, int), public.race_leave(uuid), public.race_ladder() to authenticated;
grant execute on function public.race_finish(uuid, uuid, int), public.race_cleanup() to service_role;
