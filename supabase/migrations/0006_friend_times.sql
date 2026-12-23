-- Races between friends now count for the times board, never for points, races or wins.
create or replace function public.race_close(p_race uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.races; n int;
begin
  select * into r from public.races where id = p_race for update;
  if r.id is null or r.closed then return; end if;
  update public.races set closed = true where id = p_race;
  select count(*) into n from public.race_players where race_id = p_race;
  if n < 2 then return; end if;
  if r.code is not null then
    insert into public.race_ratings as t (user_id, best_ms)
      select user_id, greatest(1, round(extract(epoch from finished_at - r.starts_at) * 1000)::int) from public.race_players where race_id = p_race and finished_at is not null
      on conflict (user_id) do update set best_ms = least(t.best_ms, excluded.best_ms);
    return;
  end if;
  update public.race_players set points = case place when 1 then 30 when 2 then 12 when 3 then 6 when 4 then 3 else -8 end where race_id = p_race;
  insert into public.race_ratings as t (user_id, points, races, wins, best_ms)
    select user_id, greatest(points, 0), 1, (coalesce(place, 0) = 1)::int, case when finished_at is not null then greatest(1, round(extract(epoch from finished_at - r.starts_at) * 1000)::int) end from public.race_players where race_id = p_race
    on conflict (user_id) do update set points = greatest(0, t.points + (select p.points from public.race_players p where p.race_id = p_race and p.user_id = t.user_id)),
      races = t.races + 1, wins = t.wins + excluded.wins, best_ms = least(t.best_ms, excluded.best_ms), updated_at = now();
end $$;

-- Someone who has only raced friends has a time but no place on the points ladder.
create or replace function public.race_ladder() returns table (place bigint, name text, points int, races int, wins int, me boolean)
language sql stable security definer set search_path = '' as $$
  with ranked as (select row_number() over (order by t.points desc, t.wins desc, t.updated_at) as place, p.name, t.points, t.races, t.wins, t.user_id = auth.uid() as me
    from public.race_ratings t join public.profiles p on p.id = t.user_id where t.races > 0)
  select r.place, r.name, r.points, r.races, r.wins, r.me from ranked r where r.place <= 50 or r.me order by r.place;
$$;

-- Friend races already played count too.
insert into public.race_ratings as t (user_id, best_ms)
  select p.user_id, greatest(1, min(extract(epoch from p.finished_at - r.starts_at) * 1000)::int)
  from public.race_players p join public.races r on r.id = p.race_id
  where r.code is not null and r.closed and p.finished_at is not null and (select count(*) from public.race_players q where q.race_id = r.id) >= 2 group by p.user_id
  on conflict (user_id) do update set best_ms = least(t.best_ms, excluded.best_ms);
