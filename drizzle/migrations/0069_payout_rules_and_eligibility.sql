CREATE TABLE public.payout_rules (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  hold_days integer NOT NULL CHECK (hold_days BETWEEN 0 AND 365),
  monthly_max integer NOT NULL CHECK (monthly_max BETWEEN 1 AND 100),
  min_age integer NOT NULL CHECK (min_age BETWEEN 0 AND 120),
  min_followers bigint NOT NULL CHECK (min_followers >= 0),
  min_views bigint NOT NULL CHECK (min_views >= 0),
  views_window_days integer NOT NULL CHECK (views_window_days BETWEEN 1 AND 365),
  clean_days integer NOT NULL CHECK (clean_days BETWEEN 0 AND 3650),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.payout_rules TO service_role;
ALTER TABLE public.payout_rules ENABLE ROW LEVEL SECURITY;
INSERT INTO public.payout_rules(id, hold_days, monthly_max, min_age, min_followers, min_views, views_window_days, clean_days) VALUES (true, 7, 2, 18, 10000, 100000, 60, 90);

CREATE INDEX IF NOT EXISTS content_reports_target_handled_idx ON public.content_reports (target_user_id, handled_at) WHERE status = 'resolved';
CREATE INDEX IF NOT EXISTS post_view_events_post_created_idx ON public.post_view_events (post_id, created_at);

-- Earnings become withdrawable only after the security hold; younger ones are reported as held.
DROP FUNCTION public.payout_balances(uuid);
CREATE FUNCTION public.payout_balances(_user uuid) RETURNS TABLE(currency text, exponent integer, earned_minor bigint, held_minor bigint, reserved_minor bigint, paid_minor bigint, available_minor bigint, minimum_minor bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  WITH rules AS (SELECT hold_days FROM public.payout_rules WHERE id), earned AS (
    SELECT e.currency, e.exponent, sum(e.creator_minor)::bigint AS earned,
      coalesce(sum(e.creator_minor) FILTER (WHERE e.created_at > now() - make_interval(days => (SELECT hold_days FROM rules))),0)::bigint AS held
    FROM public.gift_earnings e JOIN public.coin_orders o ON o.id = e.order_id
    WHERE e.recipient_id = _user AND o.status <> 'refunded' GROUP BY e.currency, e.exponent
  ), used AS (
    SELECT r.currency, r.exponent,
      coalesce(sum(r.amount_minor) FILTER (WHERE r.status IN ('requested','approved')),0)::bigint AS reserved,
      coalesce(sum(r.amount_minor) FILTER (WHERE r.status = 'paid'),0)::bigint AS paid
    FROM public.payout_requests r WHERE r.user_id = _user GROUP BY r.currency, r.exponent
  )
  SELECT coalesce(e.currency,u.currency), coalesce(e.exponent,u.exponent), coalesce(e.earned,0), coalesce(e.held,0), coalesce(u.reserved,0), coalesce(u.paid,0),
    coalesce(e.earned,0) - coalesce(e.held,0) - coalesce(u.reserved,0) - coalesce(u.paid,0),
    (SELECT m.minimum_minor FROM public.payout_minimums m WHERE m.currency = coalesce(e.currency,u.currency) AND m.exponent = coalesce(e.exponent,u.exponent))
  FROM earned e FULL JOIN used u ON u.currency = e.currency AND u.exponent = e.exponent
  ORDER BY 1
$$;
REVOKE ALL ON FUNCTION public.payout_balances(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payout_balances(uuid) TO service_role;

-- One row per founder condition. 'unavailable' = the tool that would prove it does not exist yet; it blocks like 'unmet'.
CREATE FUNCTION public.payout_eligibility(_user uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE k public.payout_rules; birth date; followers bigint; views bigint; warnings bigint; email_ok boolean; phone_ok boolean;
BEGIN
  SELECT * INTO k FROM public.payout_rules WHERE id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Règles de retrait non définies'; END IF;
  SELECT p.birth_date INTO birth FROM public.profiles p WHERE p.id = _user;
  SELECT count(*) INTO followers FROM public.follows f WHERE f.following_id = _user;
  SELECT count(*) INTO views FROM public.post_view_events v JOIN public.posts po ON po.id = v.post_id
    WHERE po.author_id = _user AND v.created_at > now() - make_interval(days => k.views_window_days);
  SELECT count(*) INTO warnings FROM public.content_reports c
    WHERE c.target_user_id = _user AND c.status = 'resolved' AND c.handled_at > now() - make_interval(days => k.clean_days);
  SELECT a.email_confirmed_at IS NOT NULL, a.phone_confirmed_at IS NOT NULL INTO email_ok, phone_ok FROM auth.users a WHERE a.id = _user;
  RETURN jsonb_build_array(
    jsonb_build_object('key','age','state', CASE WHEN birth IS NOT NULL AND birth <= (current_date - make_interval(years => k.min_age))::date THEN 'met' ELSE 'unmet' END, 'required', k.min_age, 'missing', birth IS NULL),
    jsonb_build_object('key','green_verified','state','unavailable'),
    jsonb_build_object('key','territory','state','unavailable'),
    jsonb_build_object('key','followers','state', CASE WHEN followers >= k.min_followers THEN 'met' ELSE 'unmet' END, 'current', followers, 'required', k.min_followers),
    jsonb_build_object('key','views','state', CASE WHEN views >= k.min_views THEN 'met' ELSE 'unmet' END, 'current', views, 'required', k.min_views, 'days', k.views_window_days),
    jsonb_build_object('key','warnings','state', CASE WHEN warnings = 0 THEN 'met' ELSE 'unmet' END, 'current', warnings, 'days', k.clean_days),
    jsonb_build_object('key','contact','state', CASE WHEN coalesce(email_ok,false) AND coalesce(phone_ok,false) THEN 'met' ELSE 'unmet' END, 'email', coalesce(email_ok,false), 'phone', coalesce(phone_ok,false)),
    jsonb_build_object('key','kyc','state','unavailable'));
END $$;
REVOKE ALL ON FUNCTION public.payout_eligibility(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payout_eligibility(uuid) TO service_role;

CREATE FUNCTION public.payout_month_count(_user uuid) RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT count(*)::integer FROM public.payout_requests r
  WHERE r.user_id = _user AND r.status IN ('requested','approved','paid') AND r.created_at >= date_trunc('month', now())
$$;
REVOKE ALL ON FUNCTION public.payout_month_count(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payout_month_count(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.payout_summary() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); k public.payout_rules;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO k FROM public.payout_rules WHERE id;
  RETURN jsonb_build_object(
    'balances', coalesce((SELECT jsonb_agg(jsonb_build_object('currency',b.currency,'exponent',b.exponent,'earned_minor',b.earned_minor::text,'held_minor',b.held_minor::text,'reserved_minor',b.reserved_minor::text,'paid_minor',b.paid_minor::text,'available_minor',b.available_minor::text,'minimum_minor',b.minimum_minor::text)) FROM public.payout_balances(u) b),'[]'::jsonb),
    'minimums', coalesce((SELECT jsonb_agg(jsonb_build_object('currency',m.currency,'exponent',m.exponent,'minimum_minor',m.minimum_minor::text) ORDER BY m.currency) FROM public.payout_minimums m),'[]'::jsonb),
    'rules', jsonb_build_object('hold_days', k.hold_days, 'monthly_max', k.monthly_max),
    'month_count', public.payout_month_count(u),
    'eligibility', public.payout_eligibility(u),
    'requests', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT r.id, r.currency, r.exponent, r.amount_minor::text AS amount_minor, r.method, r.provider, r.country, r.holder, r.account, r.status, r.payment_reference, r.decision_note, r.created_at, r.decided_at, r.paid_at FROM public.payout_requests r WHERE r.user_id = u ORDER BY r.created_at DESC LIMIT 50) x),'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.payout_request(_request uuid, _currency text, _amount_minor bigint, _method text, _provider text, _country text, _holder text, _account text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); r public.payout_requests; b record; k public.payout_rules;
  prov text := btrim(coalesce(_provider,'')); hold text := btrim(coalesce(_holder,'')); acc text := btrim(coalesce(_account,'')); ctry text := upper(btrim(coalesce(_country,'')));
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = u AND deactivated_at IS NULL) THEN RAISE EXCEPTION 'Compte indisponible'; END IF;
  IF _request IS NULL OR _amount_minor IS NULL OR _amount_minor <= 0 THEN RAISE EXCEPTION 'Demande invalide'; END IF;
  IF _method IS NULL OR _method NOT IN ('mobile_money','aggregator','bank_transfer','other') THEN RAISE EXCEPTION 'Méthode de retrait invalide'; END IF;
  IF length(prov) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'Indiquez le service de paiement (2 à 60 caractères)'; END IF;
  IF ctry !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'Pays invalide'; END IF;
  IF length(hold) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Indiquez le nom du titulaire du compte'; END IF;
  IF length(acc) NOT BETWEEN 4 AND 120 THEN RAISE EXCEPTION 'Indiquez le numéro ou l’identifiant du compte'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(u::text, 77));
  SELECT * INTO r FROM public.payout_requests WHERE user_id = u AND request_id = _request;
  IF FOUND THEN RETURN jsonb_build_object('id', r.id, 'duplicate', true); END IF;
  SELECT * INTO k FROM public.payout_rules WHERE id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Règles de retrait non définies'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.payout_eligibility(u)) c WHERE c->>'state' <> 'met') THEN RAISE EXCEPTION 'Votre compte ne remplit pas encore toutes les conditions de retrait'; END IF;
  SELECT * INTO b FROM public.payout_balances(u) x WHERE x.currency = _currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucun revenu disponible dans cette devise'; END IF;
  IF b.minimum_minor IS NULL THEN RAISE EXCEPTION 'Les retraits ne sont pas encore ouverts dans cette devise'; END IF;
  IF _amount_minor < b.minimum_minor THEN RAISE EXCEPTION 'Montant inférieur au minimum de retrait'; END IF;
  IF EXISTS (SELECT 1 FROM public.payout_requests WHERE user_id = u AND currency = _currency AND status IN ('requested','approved')) THEN RAISE EXCEPTION 'Une demande de retrait est déjà en cours'; END IF;
  IF public.payout_month_count(u) >= k.monthly_max THEN RAISE EXCEPTION 'Nombre maximum de retraits atteint pour ce mois (%)', k.monthly_max; END IF;
  IF _amount_minor > b.available_minor THEN RAISE EXCEPTION 'Montant supérieur à vos revenus disponibles'; END IF;
  INSERT INTO public.payout_requests(user_id, request_id, currency, exponent, amount_minor, method, provider, country, holder, account)
    VALUES (u, _request, _currency, b.exponent, _amount_minor, _method, prov, ctry, hold, acc) RETURNING * INTO r;
  RETURN jsonb_build_object('id', r.id, 'duplicate', false);
END $$;
REVOKE ALL ON FUNCTION public.payout_summary() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.payout_request(uuid,text,bigint,text,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payout_summary() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.payout_request(uuid,text,bigint,text,text,text,text,text) TO authenticated, service_role;