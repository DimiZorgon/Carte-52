-- 002_protect_profile_stats_trigger.sql
-- Prevent non-service_role clients from mutating match-derived profile stats

CREATE OR REPLACE FUNCTION public.protect_profile_stats()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF COALESCE(pg_catalog.current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     AND current_user NOT IN ('postgres', 'supabase_admin') THEN
    IF NEW.games_played IS DISTINCT FROM OLD.games_played
       OR NEW.games_won IS DISTINCT FROM OLD.games_won
       OR NEW.stops_called IS DISTINCT FROM OLD.stops_called
       OR NEW.stops_succeeded IS DISTINCT FROM OLD.stops_succeeded THEN
      RAISE EXCEPTION 'Protected profile stats columns can only be modified by service_role'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_stats_before_update ON public.profiles;
CREATE TRIGGER protect_profile_stats_before_update
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_stats();
