CREATE INDEX IF NOT EXISTS gift_earnings_recipient_created_idx ON public.gift_earnings (recipient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS verification_requests_tier_idx ON public.verification_requests (tier);

-- Creator revenue dashboard: only verified net earnings of non-refunded orders, grouped by the member's local day and gift origin.
CREATE FUNCTION public.revenue_dashboard(_days integer DEFAULT 30, _tz text DEFAULT 'UTC') RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); d integer := least(greatest(coalesce(_days, 30), 1), 90); tz text := 'UTC'; k public.payout_rules; ctry text; ctry_name text; today date;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF _tz IS NOT NULL AND EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names n WHERE n.name = _tz) THEN tz := _tz; END IF;
  today := (now() AT TIME ZONE tz)::date;
  SELECT * INTO k FROM public.payout_rules WHERE id;
  SELECT p.country_code, p.country_name INTO ctry, ctry_name FROM public.profiles p WHERE p.id = u;
  RETURN jsonb_build_object(
    'days', d, 'today', today,
    'daily', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT (e.created_at AT TIME ZONE tz)::date AS day, s.target_kind AS kind, e.currency, e.exponent, sum(e.creator_minor)::text AS minor
      FROM public.gift_earnings e JOIN public.gift_sends s ON s.id = e.send_id JOIN public.coin_orders o ON o.id = e.order_id
      WHERE e.recipient_id = u AND o.status <> 'refunded' AND (e.created_at AT TIME ZONE tz)::date > today - d
      GROUP BY 1, 2, 3, 4 ORDER BY 1) x), '[]'::jsonb),
    'sources', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT s.target_kind AS kind, e.currency, e.exponent, sum(e.creator_minor)::text AS minor, count(DISTINCT e.send_id) AS sends
      FROM public.gift_earnings e JOIN public.gift_sends s ON s.id = e.send_id JOIN public.coin_orders o ON o.id = e.order_id
      WHERE e.recipient_id = u AND o.status <> 'refunded' GROUP BY 1, 2, 3 ORDER BY 1, 2) x), '[]'::jsonb),
    'balances', coalesce((SELECT jsonb_agg(jsonb_build_object('currency',b.currency,'exponent',b.exponent,'earned_minor',b.earned_minor::text,'held_minor',b.held_minor::text,'reserved_minor',b.reserved_minor::text,'paid_minor',b.paid_minor::text,'available_minor',b.available_minor::text)) FROM public.payout_balances(u) b), '[]'::jsonb),
    'hold_days', k.hold_days,
    'gift_creator_percent', (SELECT c.creator_percent FROM public.gift_revenue_config c LIMIT 1),
    'territory', jsonb_build_object('country', coalesce(ctry_name, ctry), 'detected', ctry IS NOT NULL,
      'active', coalesce((SELECT m.active FROM public.monetization_countries m WHERE m.country_code = ctry), false)));
END $$;
REVOKE ALL ON FUNCTION public.revenue_dashboard(integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revenue_dashboard(integer, text) TO authenticated, service_role;