-- 001_initial_schema.sql
-- Carte-52 (STOP / Marmotte / Dutch) Initial Database Schema, RLS, Functions & Views

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Profiles
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE,
  avatar_url text,
  friend_code text NOT NULL UNIQUE,
  selected_card_back text NOT NULL DEFAULT 'classic_red'
    CHECK (selected_card_back IN (
      'classic_red',
      'royal_blue',
      'emerald_gold',
      'obsidian_noir',
      'bordeaux_vintage',
      'purple_ornate'
    )),
  sound_enabled boolean NOT NULL DEFAULT true,
  haptics_enabled boolean NOT NULL DEFAULT true,
  games_played integer NOT NULL DEFAULT 0 CHECK (games_played >= 0),
  games_won integer NOT NULL DEFAULT 0 CHECK (games_won >= 0),
  stops_called integer NOT NULL DEFAULT 0 CHECK (stops_called >= 0),
  stops_succeeded integer NOT NULL DEFAULT 0 CHECK (stops_succeeded >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Friendships
CREATE TABLE IF NOT EXISTS public.friendships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  addressee_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'blocked')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT friendships_no_self CHECK (requester_id <> addressee_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS friendships_unordered_pair_uidx
  ON public.friendships (LEAST(requester_id, addressee_id), GREATEST(requester_id, addressee_id));

CREATE INDEX IF NOT EXISTS friendships_requester_id_idx
  ON public.friendships (requester_id);

CREATE INDEX IF NOT EXISTS friendships_addressee_id_idx
  ON public.friendships (addressee_id);

-- 3. Matches
CREATE TABLE IF NOT EXISTS public.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code text NOT NULL,
  mode text NOT NULL CHECK (mode IN ('SINGLE_ROUND', 'TARGET_SCORE')),
  target_score integer,
  rounds_played integer NOT NULL DEFAULT 1,
  winner_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  ended_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS matches_winner_id_idx
  ON public.matches (winner_id);

-- 4. Match Participants
CREATE TABLE IF NOT EXISTS public.match_participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  player_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  display_name text NOT NULL,
  is_bot boolean NOT NULL DEFAULT false,
  bot_difficulty text CHECK (bot_difficulty IS NULL OR bot_difficulty IN ('EASY', 'MEDIUM', 'HARD')),
  seat_index integer NOT NULL,
  final_score integer NOT NULL,
  rank integer NOT NULL,
  stops_called integer NOT NULL DEFAULT 0,
  stops_succeeded integer NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS match_participants_match_id_idx
  ON public.match_participants (match_id);

CREATE INDEX IF NOT EXISTS match_participants_player_id_idx
  ON public.match_participants (player_id);

CREATE INDEX IF NOT EXISTS match_participants_player_match_idx
  ON public.match_participants (player_id, match_id);

-- 5. Push Subscriptions
CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  endpoint text NOT NULL UNIQUE,
  p256dh text NOT NULL,
  auth text NOT NULL,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS push_subscriptions_user_id_idx
  ON public.push_subscriptions (user_id);

-- 6. Game Invites
CREATE TABLE IF NOT EXISTS public.game_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_code text NOT NULL,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '15 minutes')
);

CREATE INDEX IF NOT EXISTS game_invites_recipient_status_idx
  ON public.game_invites (recipient_id, status);

CREATE INDEX IF NOT EXISTS game_invites_sender_id_idx
  ON public.game_invites (sender_id);

-- Functions & Triggers

CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  NEW.updated_at := pg_catalog.now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS friendships_touch_updated_at ON public.friendships;
CREATE TRIGGER friendships_touch_updated_at
  BEFORE UPDATE ON public.friendships
  FOR EACH ROW
  EXECUTE FUNCTION public.touch_updated_at();

CREATE OR REPLACE FUNCTION public.generate_friend_code()
RETURNS text
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  code text;
  raw_bytes bytea;
  i integer;
BEGIN
  LOOP
    raw_bytes := pg_catalog.decode(
      pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''),
      'hex'
    );
    code := 'STP-';
    FOR i IN 0..5 LOOP
      code := code || pg_catalog.substr(chars, (pg_catalog.get_byte(raw_bytes, i) % 32) + 1, 1);
    END LOOP;
    EXIT WHEN NOT EXISTS (
      SELECT 1 FROM public.profiles p WHERE p.friend_code = code
    );
  END LOOP;
  RETURN code;
END;
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  base_username text;
  candidate_username text;
  v_friend_code text;
  v_avatar_url text;
  attempt integer := 0;
BEGIN
  base_username := COALESCE(
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'username'), ''),
    NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(pg_catalog.btrim(pg_catalog.split_part(COALESCE(NEW.email, ''), '@', 1)), ''),
    'Joueur'
  );
  base_username := pg_catalog.left(base_username, 24);
  v_avatar_url := NULLIF(pg_catalog.btrim(NEW.raw_user_meta_data ->> 'avatar_url'), '');
  v_friend_code := public.generate_friend_code();

  LOOP
    IF attempt = 0 THEN
      candidate_username := base_username;
    ELSE
      candidate_username := pg_catalog.left(base_username, 18) || '_' || pg_catalog.substr(
        pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''),
        1,
        5
      );
    END IF;

    BEGIN
      INSERT INTO public.profiles (id, username, avatar_url, friend_code)
      VALUES (NEW.id, candidate_username, v_avatar_url, v_friend_code);
      EXIT;
    EXCEPTION
      WHEN unique_violation THEN
        attempt := attempt + 1;
        IF attempt > 10 THEN
          candidate_username := 'Joueur_' || pg_catalog.substr(
            pg_catalog.replace(NEW.id::text, '-', ''),
            1,
            8
          );
          INSERT INTO public.profiles (id, username, avatar_url, friend_code)
          VALUES (NEW.id, candidate_username, v_avatar_url, public.generate_friend_code())
          ON CONFLICT (id) DO NOTHING;
          EXIT;
        END IF;
    END;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_user();

CREATE OR REPLACE FUNCTION public.user_participated_in_match(p_match_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.match_participants mp
    WHERE mp.match_id = p_match_id
      AND mp.player_id = (SELECT auth.uid())
  );
$$;

REVOKE ALL ON FUNCTION public.user_participated_in_match(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.user_participated_in_match(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.record_match_result(
  p_room_code text,
  p_mode text,
  p_target_score integer,
  p_rounds_played integer,
  p_winner_id uuid,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_participants jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_match_id uuid;
BEGIN
  INSERT INTO public.matches (
    room_code,
    mode,
    target_score,
    rounds_played,
    winner_id,
    started_at,
    ended_at
  )
  VALUES (
    p_room_code,
    p_mode,
    p_target_score,
    GREATEST(1, COALESCE(p_rounds_played, 1)),
    p_winner_id,
    COALESCE(p_started_at, pg_catalog.now()),
    COALESCE(p_ended_at, pg_catalog.now())
  )
  RETURNING id INTO v_match_id;

  INSERT INTO public.match_participants (
    match_id,
    player_id,
    display_name,
    is_bot,
    bot_difficulty,
    seat_index,
    final_score,
    rank,
    stops_called,
    stops_succeeded
  )
  SELECT
    v_match_id,
    x.player_id,
    x.display_name,
    COALESCE(x.is_bot, false),
    x.bot_difficulty,
    x.seat_index,
    x.final_score,
    x.rank,
    COALESCE(x.stops_called, 0),
    COALESCE(x.stops_succeeded, 0)
  FROM pg_catalog.jsonb_to_recordset(COALESCE(p_participants, '[]'::jsonb)) AS x(
    player_id uuid,
    display_name text,
    is_bot boolean,
    bot_difficulty text,
    seat_index integer,
    final_score integer,
    rank integer,
    stops_called integer,
    stops_succeeded integer
  );

  UPDATE public.profiles pr
  SET
    games_played = pr.games_played + 1,
    games_won = pr.games_won + CASE WHEN p_winner_id IS NOT NULL AND pr.id = p_winner_id THEN 1 ELSE 0 END,
    stops_called = pr.stops_called + COALESCE(x.stops_called, 0),
    stops_succeeded = pr.stops_succeeded + COALESCE(x.stops_succeeded, 0),
    updated_at = pg_catalog.now()
  FROM pg_catalog.jsonb_to_recordset(COALESCE(p_participants, '[]'::jsonb)) AS x(
    player_id uuid,
    is_bot boolean,
    stops_called integer,
    stops_succeeded integer
  )
  WHERE pr.id = x.player_id
    AND COALESCE(x.is_bot, false) = false
    AND x.player_id IS NOT NULL;

  RETURN v_match_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_match_result(text, text, integer, integer, uuid, timestamptz, timestamptz, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_match_result(text, text, integer, integer, uuid, timestamptz, timestamptz, jsonb) TO service_role;

-- Row Level Security (RLS)

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.match_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.game_invites ENABLE ROW LEVEL SECURITY;

-- profiles policies
DROP POLICY IF EXISTS profiles_select_authenticated ON public.profiles;
CREATE POLICY profiles_select_authenticated
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (true);

DROP POLICY IF EXISTS profiles_update_own ON public.profiles;
CREATE POLICY profiles_update_own
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = id)
  WITH CHECK ((select auth.uid()) = id);

-- friendships policies
DROP POLICY IF EXISTS friendships_select_participants ON public.friendships;
CREATE POLICY friendships_select_participants
  ON public.friendships
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) IN (requester_id, addressee_id));

DROP POLICY IF EXISTS friendships_insert_requester ON public.friendships;
CREATE POLICY friendships_insert_requester
  ON public.friendships
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = requester_id AND status = 'pending');

DROP POLICY IF EXISTS friendships_update_participants ON public.friendships;
CREATE POLICY friendships_update_participants
  ON public.friendships
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) IN (requester_id, addressee_id))
  WITH CHECK (
    (select auth.uid()) IN (requester_id, addressee_id)
    AND (status <> 'accepted' OR (select auth.uid()) = addressee_id)
  );

DROP POLICY IF EXISTS friendships_delete_participants ON public.friendships;
CREATE POLICY friendships_delete_participants
  ON public.friendships
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) IN (requester_id, addressee_id));

-- matches & match_participants policies
DROP POLICY IF EXISTS matches_select_participant ON public.matches;
CREATE POLICY matches_select_participant
  ON public.matches
  FOR SELECT
  TO authenticated
  USING (public.user_participated_in_match(id));

DROP POLICY IF EXISTS match_participants_select_participant ON public.match_participants;
CREATE POLICY match_participants_select_participant
  ON public.match_participants
  FOR SELECT
  TO authenticated
  USING (public.user_participated_in_match(match_id));

-- push_subscriptions policies
DROP POLICY IF EXISTS push_subscriptions_select_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_select_own
  ON public.push_subscriptions
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS push_subscriptions_insert_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_insert_own
  ON public.push_subscriptions
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS push_subscriptions_update_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_update_own
  ON public.push_subscriptions
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = user_id)
  WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS push_subscriptions_delete_own ON public.push_subscriptions;
CREATE POLICY push_subscriptions_delete_own
  ON public.push_subscriptions
  FOR DELETE
  TO authenticated
  USING ((select auth.uid()) = user_id);

-- game_invites policies
DROP POLICY IF EXISTS game_invites_select_participants ON public.game_invites;
CREATE POLICY game_invites_select_participants
  ON public.game_invites
  FOR SELECT
  TO authenticated
  USING ((select auth.uid()) IN (sender_id, recipient_id));

DROP POLICY IF EXISTS game_invites_insert_sender ON public.game_invites;
CREATE POLICY game_invites_insert_sender
  ON public.game_invites
  FOR INSERT
  TO authenticated
  WITH CHECK ((select auth.uid()) = sender_id);

DROP POLICY IF EXISTS game_invites_update_recipient ON public.game_invites;
CREATE POLICY game_invites_update_recipient
  ON public.game_invites
  FOR UPDATE
  TO authenticated
  USING ((select auth.uid()) = recipient_id)
  WITH CHECK ((select auth.uid()) = recipient_id);

-- Head-to-head view (invoker security)
CREATE OR REPLACE VIEW public.friend_head_to_head
WITH (security_invoker = true)
AS
WITH viewer_friends AS (
  SELECT
    CASE
      WHEN f.requester_id = (SELECT auth.uid()) THEN f.addressee_id
      ELSE f.requester_id
    END AS friend_id
  FROM public.friendships f
  WHERE f.status = 'accepted'
    AND (SELECT auth.uid()) IN (f.requester_id, f.addressee_id)
),
shared_matches AS (
  SELECT
    vf.friend_id,
    m.id AS match_id,
    m.winner_id,
    m.ended_at
  FROM viewer_friends vf
  JOIN public.match_participants mp_me
    ON mp_me.player_id = (SELECT auth.uid())
  JOIN public.match_participants mp_friend
    ON mp_friend.match_id = mp_me.match_id
   AND mp_friend.player_id = vf.friend_id
  JOIN public.matches m
    ON m.id = mp_me.match_id
)
SELECT
  p.id AS friend_id,
  p.username,
  p.avatar_url,
  p.friend_code,
  COUNT(sm.match_id)::integer AS matches_played,
  COUNT(sm.match_id) FILTER (WHERE sm.winner_id = (SELECT auth.uid()))::integer AS my_wins,
  COUNT(sm.match_id) FILTER (WHERE sm.winner_id = p.id)::integer AS friend_wins,
  MAX(sm.ended_at) AS last_played_at
FROM viewer_friends vf
JOIN public.profiles p ON p.id = vf.friend_id
LEFT JOIN shared_matches sm ON sm.friend_id = vf.friend_id
GROUP BY p.id, p.username, p.avatar_url, p.friend_code;

GRANT SELECT ON public.friend_head_to_head TO authenticated;
