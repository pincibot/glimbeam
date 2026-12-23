-- Trial: races open at 30 solved levels instead of 1,000. To go back, add a new file like this one with 1000,
-- set RACE_UNLOCK in src/core/race.ts to the same number, and run the Server and Website actions.
create or replace function public.race_min() returns int language sql immutable set search_path = '' as $$ select 30 $$;
