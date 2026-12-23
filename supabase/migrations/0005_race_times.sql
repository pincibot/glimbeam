-- Best finishing time of each player in ranked races. Kept with the rating, because old races are deleted.
alter table public.race_ratings add column best_ms int check (best_ms > 0);

create or replace function public.race_close(p_race uuid) returns void language plpgsql security definer set search_path = '' as $$
declare r public.races; n int;
begin
  select * into r from public.races where id = p_race for update;
  if r.id is null or r.closed then return; end if;
  update public.races set closed = true where id = p_race;
  select count(*) into n from public.race_players where race_id = p_race;
  if r.code is not null or n < 2 then return; end if;   -- races between friends do not count
  update public.race_players set points = case place when 1 then 30 when 2 then 12 when 3 then 6 when 4 then 3 else -8 end where race_id = p_race;
  insert into public.race_ratings as t (user_id, points, races, wins, best_ms)
    select user_id, greatest(points, 0), 1, (coalesce(place, 0) = 1)::int, case when finished_at is not null then greatest(1, round(extract(epoch from finished_at - r.starts_at) * 1000)::int) end from public.race_players where race_id = p_race
    on conflict (user_id) do update set points = greatest(0, t.points + (select p.points from public.race_players p where p.race_id = p_race and p.user_id = t.user_id)),
      races = t.races + 1, wins = t.wins + excluded.wins, best_ms = least(t.best_ms, excluded.best_ms), updated_at = now();
end $$;
update public.race_ratings t set best_ms = b.ms from (
  select p.user_id, min(extract(epoch from p.finished_at - r.starts_at) * 1000)::int as ms
  from public.race_players p join public.races r on r.id = p.race_id where r.code is null and r.closed and p.finished_at is not null group by p.user_id) b
where b.user_id = t.user_id and b.ms > 0;

create function public.race_times() returns table (place bigint, name text, ms int, races int, me boolean)
language sql stable security definer set search_path = '' as $$
  with ranked as (select row_number() over (order by t.best_ms, t.updated_at) as place, p.name, t.best_ms as ms, t.races, t.user_id = auth.uid() as me
    from public.race_ratings t join public.profiles p on p.id = t.user_id where t.best_ms is not null)
  select r.place, r.name, r.ms, r.races, r.me from ranked r where r.place <= 50 or r.me order by r.place;
$$;
revoke execute on function public.race_times() from public, anon, authenticated;
grant execute on function public.race_times() to authenticated;
