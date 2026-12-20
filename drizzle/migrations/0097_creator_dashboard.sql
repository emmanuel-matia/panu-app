-- Espace Créateur: the caller's own real figures for a period. Reads only; live gifts are a subset of gift earnings, never a second amount.
CREATE FUNCTION public.creator_dashboard(_from timestamptz, _to timestamptz, _tz text DEFAULT 'UTC') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); tz text := 'UTC'; hold integer; r jsonb;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF _from IS NULL OR _to IS NULL OR _to <= _from OR _to - _from > interval '400 days' THEN RAISE EXCEPTION 'Période invalide'; END IF;
  IF _tz IS NOT NULL AND EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names n WHERE n.name = _tz) THEN tz := _tz; END IF;
  SELECT k.hold_days INTO hold FROM public.payout_rules k WHERE k.id;
  hold := coalesce(hold, 0);
  WITH my_posts AS MATERIALIZED (
    SELECT po.id, po.created_at,
      CASE WHEN po.kind = 'video' AND po.media_duration IS NOT NULL AND po.media_duration <= 60 THEN 'reels' WHEN po.kind = 'video' THEN 'videos' ELSE 'publications' END AS grp
    FROM public.posts po WHERE po.author_id = u
  ), ev AS MATERIALIZED (
    SELECT e.post_id, p.grp, (e.created_at AT TIME ZONE tz)::date AS day, coalesce(e.user_id::text, e.visitor_session_id::text) AS viewer, e.user_id
    FROM public.post_view_events e JOIN my_posts p ON p.id = e.post_id WHERE e.created_at >= _from AND e.created_at < _to
  ), q AS MATERIALIZED (
    -- Qualified view: one per viewer, per content, per day; the author's own views and unidentified events are left out.
    SELECT DISTINCT ev.post_id, ev.grp, ev.day, ev.viewer FROM ev WHERE ev.viewer IS NOT NULL AND ev.user_id IS DISTINCT FROM u
  ), earn AS MATERIALIZED (
    SELECT (e.created_at AT TIME ZONE tz)::date AS day, e.currency, e.exponent, e.creator_minor, s.target_kind AS kind,
      e.created_at > now() - make_interval(days => hold) AS held
    FROM public.gift_earnings e JOIN public.gift_sends s ON s.id = e.send_id JOIN public.coin_orders o ON o.id = e.order_id
    WHERE e.recipient_id = u AND o.status <> 'refunded' AND e.created_at >= _from AND e.created_at < _to
  ), lives AS MATERIALIZED (
    SELECT l.id, l.title, l.started_at, l.peak_viewers,
      greatest(0, extract(epoch FROM coalesce(l.ended_at, l.last_heartbeat_at, l.started_at) - l.started_at))::bigint AS seconds,
      (SELECT count(*) FROM public.live_view_visits v WHERE v.stream_id = l.id AND v.user_id IS DISTINCT FROM u) AS viewers,
      (SELECT coalesce(sum(s.quantity), 0) FROM public.gift_sends s WHERE s.target_kind = 'live' AND s.target_id = l.id AND s.recipient_id = u) AS gifts,
      (SELECT coalesce(sum(s.coins_spent), 0) FROM public.gift_sends s WHERE s.target_kind = 'live' AND s.target_id = l.id AND s.recipient_id = u) AS coins
    FROM public.live_streams l WHERE l.host_id = u AND l.started_at IS NOT NULL AND l.started_at >= _from AND l.started_at < _to
  )
  SELECT jsonb_build_object(
    'today', (now() AT TIME ZONE tz)::date,
    'from_day', (_from AT TIME ZONE tz)::date,
    'to_day', ((_to - interval '1 second') AT TIME ZONE tz)::date,
    'hold_days', hold,
    'gift_creator_percent', (SELECT c.creator_percent FROM public.gift_revenue_config c LIMIT 1),
    'followers', (SELECT count(*) FROM public.follows f WHERE f.following_id = u),
    'money', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT e.kind, e.currency, e.exponent, sum(e.creator_minor)::text AS minor, coalesce(sum(e.creator_minor) FILTER (WHERE e.held), 0)::text AS held_minor, count(*) AS entries
      FROM earn e GROUP BY 1, 2, 3 ORDER BY 2, 1) x), '[]'::jsonb),
    'daily_money', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT e.day, e.currency, e.exponent, sum(e.creator_minor)::text AS minor FROM earn e GROUP BY 1, 2, 3 ORDER BY 1) x), '[]'::jsonb),
    'balances', coalesce((SELECT jsonb_agg(jsonb_build_object('currency',b.currency,'exponent',b.exponent,'earned_minor',b.earned_minor::text,'held_minor',b.held_minor::text,'reserved_minor',b.reserved_minor::text,'paid_minor',b.paid_minor::text,'available_minor',b.available_minor::text)) FROM public.payout_balances(u) b), '[]'::jsonb),
    'gifts', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT s.target_kind AS kind, sum(s.quantity) AS gifts, sum(s.coins_spent)::text AS coins
      FROM public.gift_sends s WHERE s.recipient_id = u AND s.created_at >= _from AND s.created_at < _to GROUP BY 1 ORDER BY 1) x), '[]'::jsonb),
    'contents', (SELECT jsonb_agg(jsonb_build_object('group', g.grp,
        'total', (SELECT count(*) FROM my_posts p WHERE p.grp = g.grp),
        'published', (SELECT count(*) FROM my_posts p WHERE p.grp = g.grp AND p.created_at >= _from AND p.created_at < _to),
        'views', (SELECT count(*) FROM ev WHERE ev.grp = g.grp),
        'qualified', (SELECT count(*) FROM q WHERE q.grp = g.grp)) ORDER BY g.grp)
      FROM (VALUES ('videos'), ('reels'), ('publications')) AS g(grp)),
    'stories', jsonb_build_object(
      'count', (SELECT count(*) FROM public.stories s WHERE s.author_id = u AND s.created_at >= _from AND s.created_at < _to),
      'views', (SELECT count(*) FROM public.story_views v JOIN public.stories s ON s.id = v.story_id WHERE s.author_id = u AND v.viewer_id <> u AND v.viewed_at >= _from AND v.viewed_at < _to)),
    'performance', jsonb_build_object(
      'views', (SELECT count(*) FROM ev),
      'qualified', (SELECT count(*) FROM q),
      'reach', (SELECT count(DISTINCT q.viewer) FROM q),
      'likes', (SELECT count(*) FROM public.post_likes x JOIN my_posts p ON p.id = x.post_id WHERE x.created_at >= _from AND x.created_at < _to),
      'comments', (SELECT count(*) FROM public.post_comments x JOIN my_posts p ON p.id = x.post_id WHERE x.created_at >= _from AND x.created_at < _to),
      'shares', (SELECT count(*) FROM public.post_shares x JOIN my_posts p ON p.id = x.post_id WHERE x.created_at >= _from AND x.created_at < _to),
      'followers_gained', (SELECT count(*) FROM public.follows f WHERE f.following_id = u AND f.created_at >= _from AND f.created_at < _to)),
    'daily_views', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT ev.day, count(*) AS views FROM ev GROUP BY 1 ORDER BY 1) x), '[]'::jsonb),
    'live', jsonb_build_object(
      'sessions', (SELECT count(*) FROM lives),
      'seconds', (SELECT coalesce(sum(l.seconds), 0) FROM lives l),
      'viewers', (SELECT coalesce(sum(l.viewers), 0) FROM lives l),
      'peak', (SELECT coalesce(max(l.peak_viewers), 0) FROM lives l),
      'gifts', (SELECT coalesce(sum(l.gifts), 0) FROM lives l),
      'list', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT l.id, l.title, l.started_at, l.seconds, l.viewers, l.peak_viewers AS peak, l.gifts, l.coins::text AS coins
        FROM lives l ORDER BY l.started_at DESC LIMIT 30) x), '[]'::jsonb))
  ) INTO r;
  RETURN r;
END $$;
REVOKE ALL ON FUNCTION public.creator_dashboard(timestamptz, timestamptz, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creator_dashboard(timestamptz, timestamptz, text) TO authenticated, service_role;

-- Every earning line of the caller for a period, with both shares and its state (refunded lines stay visible, never counted).
CREATE FUNCTION public.creator_earnings(_from timestamptz, _to timestamptz, _kind text DEFAULT NULL, _limit integer DEFAULT 100) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); hold integer;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF _from IS NULL OR _to IS NULL OR _to <= _from OR _to - _from > interval '400 days' THEN RAISE EXCEPTION 'Période invalide'; END IF;
  SELECT k.hold_days INTO hold FROM public.payout_rules k WHERE k.id;
  hold := coalesce(hold, 0);
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC, x.id DESC) FROM (
    SELECT e.id, e.created_at, s.target_kind AS kind, s.gift_name, s.quantity, s.sender_username, e.coins_allocated::text AS coins,
      e.currency, e.exponent, e.net_minor::text AS net_minor, e.creator_minor::text AS creator_minor, e.panu_minor::text AS panu_minor,
      CASE WHEN o.status = 'refunded' THEN 'refunded' WHEN e.created_at > now() - make_interval(days => hold) THEN 'held' ELSE 'validated' END AS state
    FROM public.gift_earnings e JOIN public.gift_sends s ON s.id = e.send_id JOIN public.coin_orders o ON o.id = e.order_id
    WHERE e.recipient_id = u AND e.created_at >= _from AND e.created_at < _to AND (_kind IS NULL OR s.target_kind = _kind)
    ORDER BY e.created_at DESC, e.id DESC LIMIT least(greatest(coalesce(_limit, 100), 1), 200)) x), '[]'::jsonb);
END $$;
REVOKE ALL ON FUNCTION public.creator_earnings(timestamptz, timestamptz, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creator_earnings(timestamptz, timestamptz, text, integer) TO authenticated, service_role;