CREATE TABLE public.sport_matches (
  id bigint PRIMARY KEY,
  provider text NOT NULL DEFAULT 'api-football',
  sport text NOT NULL DEFAULT 'football',
  match_date date NOT NULL,
  kickoff timestamptz NOT NULL,
  status_short text NOT NULL,
  elapsed integer,
  extra integer,
  league_id bigint NOT NULL,
  league_name text NOT NULL,
  league_country text,
  league_logo text,
  league_round text,
  season integer,
  home_id bigint,
  home_name text NOT NULL,
  home_logo text,
  away_id bigint,
  away_name text NOT NULL,
  away_logo text,
  home_goals integer,
  away_goals integer,
  score jsonb NOT NULL DEFAULT '{}'::jsonb,
  venue text,
  referee text,
  details jsonb,
  details_synced_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sport_matches_date_idx ON public.sport_matches (match_date, kickoff);
CREATE INDEX sport_matches_league_idx ON public.sport_matches (league_id, kickoff);
GRANT ALL ON public.sport_matches TO service_role;
ALTER TABLE public.sport_matches ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.sport_sync_state (
  key text PRIMARY KEY,
  attempted_at timestamptz NOT NULL DEFAULT now(),
  synced_at timestamptz,
  ok boolean,
  error text,
  results integer
);
GRANT ALL ON public.sport_sync_state TO service_role;
ALTER TABLE public.sport_sync_state ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.sport_api_usage (
  day date PRIMARY KEY,
  list_requests integer NOT NULL DEFAULT 0,
  detail_requests integer NOT NULL DEFAULT 0,
  provider_used integer NOT NULL DEFAULT 0
);
GRANT ALL ON public.sport_api_usage TO service_role;
ALTER TABLE public.sport_api_usage ENABLE ROW LEVEL SECURITY;

-- Réserve atomiquement une demande au fournisseur : refuse si la dernière tentative
-- pour cette clé est trop récente ou si le quota du jour (UTC) est atteint.
CREATE FUNCTION public.sport_claim_sync(p_key text, p_kind text, p_min_seconds integer, p_kind_cap integer, p_total_cap integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE
  d date := (now() AT TIME ZONE 'utc')::date;
  u public.sport_api_usage%ROWTYPE;
  n integer;
BEGIN
  IF p_kind NOT IN ('list', 'detail') THEN RAISE EXCEPTION 'Type inconnu'; END IF;
  INSERT INTO public.sport_api_usage(day) VALUES (d) ON CONFLICT DO NOTHING;
  SELECT * INTO u FROM public.sport_api_usage WHERE day = d FOR UPDATE;
  IF GREATEST(u.list_requests + u.detail_requests, u.provider_used) >= p_total_cap THEN RETURN false; END IF;
  IF (CASE p_kind WHEN 'list' THEN u.list_requests ELSE u.detail_requests END) >= p_kind_cap THEN RETURN false; END IF;
  INSERT INTO public.sport_sync_state(key, attempted_at) VALUES (p_key, now())
  ON CONFLICT (key) DO UPDATE SET attempted_at = now()
    WHERE public.sport_sync_state.attempted_at < now() - make_interval(secs => p_min_seconds);
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n = 0 THEN RETURN false; END IF;
  IF p_kind = 'list' THEN
    UPDATE public.sport_api_usage SET list_requests = list_requests + 1 WHERE day = d;
  ELSE
    UPDATE public.sport_api_usage SET detail_requests = detail_requests + 1 WHERE day = d;
  END IF;
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.sport_claim_sync(text, text, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sport_claim_sync(text, text, integer, integer, integer) TO service_role;