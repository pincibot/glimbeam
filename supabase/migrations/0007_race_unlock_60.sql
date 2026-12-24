-- Races open at 60 solved levels. To change it, add a new file like this one,
-- set RACE_UNLOCK in src/core/race.ts to the same number, and run the Server and Website actions.
create or replace function public.race_min() returns int language sql immutable set search_path = '' as $$ select 60 $$;
