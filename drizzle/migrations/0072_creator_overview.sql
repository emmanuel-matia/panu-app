CREATE TABLE public.creator_rules (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  min_age integer NOT NULL CHECK (min_age BETWEEN 0 AND 120),
  active_days integer NOT NULL CHECK (active_days BETWEEN 0 AND 3650),
  tier1_followers bigint NOT NULL CHECK (tier1_followers >= 0),
  tier2_followers bigint NOT NULL CHECK (tier2_followers >= tier1_followers),
  post_views bigint NOT NULL CHECK (post_views >= 0),
  video_views bigint NOT NULL CHECK (video_views >= 0),
  verified_tiers text[] NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.creator_rules TO service_role;
ALTER TABLE public.creator_rules ENABLE ROW LEVEL SECURITY;
INSERT INTO public.creator_rules(id, min_age, active_days, tier1_followers, tier2_followers, post_views, video_views, verified_tiers)
  VALUES (true, 18, 30, 100, 500, 1000, 3000, ARRAY['standard','pro','business']);

CREATE INDEX IF NOT EXISTS posts_author_kind_idx ON public.posts (author_id, kind);

-- The caller's own progress: real followers, founder tiers, the four account conditions and contents that reached the view thresholds.
CREATE FUNCTION public.creator_overview() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); k public.creator_rules; p public.profiles; followers bigint; founder boolean; tier text; pending boolean; territory_ok boolean; age_days integer;
  post_total bigint; post_reached bigint; post_best bigint; video_total bigint; video_reached bigint; video_best bigint;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO k FROM public.creator_rules WHERE id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Règles créateur non définies'; END IF;
  SELECT * INTO p FROM public.profiles WHERE id = u;
  IF NOT FOUND THEN RAISE EXCEPTION 'Compte indisponible'; END IF;
  SELECT count(*) INTO followers FROM public.follows f WHERE f.following_id = u;
  founder := public.is_founder(u);
  SELECT r.tier INTO tier FROM public.verification_requests r WHERE r.user_id = u AND r.status = 'approved' ORDER BY r.reviewed_at DESC NULLS LAST LIMIT 1;
  pending := EXISTS (SELECT 1 FROM public.verification_requests r WHERE r.user_id = u AND r.status = 'pending');
  territory_ok := coalesce((SELECT m.active FROM public.monetization_countries m WHERE m.country_code = p.country_code), false);
  age_days := CASE WHEN p.deactivated_at IS NOT NULL THEN 0 ELSE greatest(0, floor(extract(epoch FROM now() - p.created_at) / 86400)::integer) END;
  WITH v AS (
    SELECT po.id, po.kind, (SELECT count(*) FROM public.post_view_events e WHERE e.post_id = po.id) AS views
    FROM public.posts po WHERE po.author_id = u
  )
  SELECT count(*) FILTER (WHERE kind <> 'video'), count(*) FILTER (WHERE kind <> 'video' AND views >= k.post_views), coalesce(max(views) FILTER (WHERE kind <> 'video'), 0),
         count(*) FILTER (WHERE kind = 'video'), count(*) FILTER (WHERE kind = 'video' AND views >= k.video_views), coalesce(max(views) FILTER (WHERE kind = 'video'), 0)
    INTO post_total, post_reached, post_best, video_total, video_reached, video_best FROM v;
  RETURN jsonb_build_object(
    'followers', followers,
    'tiers', jsonb_build_array(
      jsonb_build_object('level', 1, 'required', k.tier1_followers, 'reached', followers >= k.tier1_followers),
      jsonb_build_object('level', 2, 'required', k.tier2_followers, 'reached', followers >= k.tier2_followers)),
    'conditions', jsonb_build_array(
      jsonb_build_object('key','age','state', CASE WHEN p.birth_date IS NOT NULL AND p.birth_date <= (current_date - make_interval(years => k.min_age))::date THEN 'met' ELSE 'unmet' END, 'required', k.min_age, 'missing', p.birth_date IS NULL),
      jsonb_build_object('key','territory','state', CASE WHEN territory_ok THEN 'met' ELSE 'unmet' END, 'missing', p.country_code IS NULL, 'country', coalesce(p.country_name, p.country_code)),
      jsonb_build_object('key','active_days','state', CASE WHEN age_days >= k.active_days THEN 'met' ELSE 'unmet' END, 'current', age_days, 'required', k.active_days),
      jsonb_build_object('key','verified','state', CASE WHEN founder OR tier = ANY(k.verified_tiers) THEN 'met' ELSE 'unmet' END, 'tier', tier, 'pending', pending)),
    'content', jsonb_build_object(
      'post', jsonb_build_object('required', k.post_views, 'total', post_total, 'reached', post_reached, 'best', post_best),
      'video', jsonb_build_object('required', k.video_views, 'total', video_total, 'reached', video_reached, 'best', video_best)),
    'withdraw_followers', (SELECT r.min_followers FROM public.payout_rules r WHERE r.id));
END $$;
REVOKE ALL ON FUNCTION public.creator_overview() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creator_overview() TO authenticated, service_role;