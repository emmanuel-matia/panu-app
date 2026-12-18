-- Real payments for Coins, Premium and Pro: one founder-only switch per product and the list of payment means. Additive only.
ALTER TABLE public.payment_gateway_settings
  ADD COLUMN coins_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN premium_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN pro_enabled boolean NOT NULL DEFAULT true,
  ADD COLUMN methods text[] NOT NULL DEFAULT ARRAY['mobile_money','illicocash','card']::text[],
  ADD CONSTRAINT payment_gateway_settings_methods_check CHECK (cardinality(methods) >= 1 AND methods <@ ARRAY['mobile_money','illicocash','card']::text[]);

-- The mode ('live' / 'test' / NULL) in which one account may pay for one product right now.
CREATE FUNCTION public.payment_product_access(_uid uuid, _product text) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT CASE WHEN (_product='coins' AND s.coins_enabled) OR (_product='premium' AND s.premium_enabled) OR (_product='pro' AND s.pro_enabled)
    THEN public.payment_access(_uid) END FROM public.payment_gateway_settings s;
$fn$;
REVOKE ALL ON FUNCTION public.payment_product_access(uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_product_access(uuid,text) TO service_role;

CREATE OR REPLACE FUNCTION public.payment_gateway_state() RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object('live_enabled', live_enabled, 'live_public', live_public, 'coins', coins_enabled, 'premium', premium_enabled, 'pro', pro_enabled, 'methods', to_jsonb(methods)) FROM public.payment_gateway_settings;
$fn$;

CREATE OR REPLACE FUNCTION public.my_payment_access() RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object('test', public.payment_test_access(auth.uid()), 'plan', public.plan_current(auth.uid()),
    'coins', public.payment_product_access(auth.uid(),'coins'), 'premium', public.payment_product_access(auth.uid(),'premium'), 'pro', public.payment_product_access(auth.uid(),'pro'));
$fn$;

-- Founder only, fresh security confirmation, audited: which products are sold and which payment means are offered.
CREATE FUNCTION public.payment_gateway_products(_coins boolean, _premium boolean, _pro boolean, _methods text[]) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE old public.payment_gateway_settings; BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF _coins IS NULL OR _premium IS NULL OR _pro IS NULL OR _methods IS NULL OR cardinality(_methods) < 1 OR NOT (_methods <@ ARRAY['mobile_money','illicocash','card']::text[]) THEN RAISE EXCEPTION 'Réglage invalide'; END IF;
  SELECT * INTO old FROM public.payment_gateway_settings WHERE id FOR UPDATE;
  UPDATE public.payment_gateway_settings SET coins_enabled=_coins, premium_enabled=_premium, pro_enabled=_pro,
    methods=ARRAY(SELECT m FROM unnest(ARRAY['mobile_money','illicocash','card']::text[]) m WHERE m = ANY(_methods)), updated_by=auth.uid(), updated_at=now() WHERE id;
  INSERT INTO public.admin_audit_log(actor_id,action,details) VALUES(auth.uid(),'payment_gateway_products',jsonb_build_object('coins',_coins,'premium',_premium,'pro',_pro,'methods',to_jsonb(_methods),
    'previous',jsonb_build_object('coins',old.coins_enabled,'premium',old.premium_enabled,'pro',old.pro_enabled,'methods',to_jsonb(old.methods))));
END $fn$;
REVOKE ALL ON FUNCTION public.payment_gateway_products(boolean,boolean,boolean,text[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_gateway_products(boolean,boolean,boolean,text[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.payment_gateway_admin() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN (SELECT jsonb_build_object('live_enabled',s.live_enabled,'live_public',s.live_public,'updated_at',s.updated_at,'coins',s.coins_enabled,'premium',s.premium_enabled,'pro',s.pro_enabled,'methods',to_jsonb(s.methods)) FROM public.payment_gateway_settings s) || jsonb_build_object(
    'testers', coalesce((SELECT jsonb_agg(jsonb_build_object('username',p.username,'name',p.display_name,'at',t.created_at) ORDER BY t.created_at) FROM public.payment_testers t JOIN public.profiles p ON p.id=t.user_id),'[]'::jsonb),
    'counts', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT 'coins' AS kind, provider, status, count(*)::int AS n FROM public.coin_orders WHERE provider IN ('optgateway','optgateway_test') GROUP BY provider,status
      UNION ALL SELECT 'boost', provider, status, count(*)::int FROM public.boost_campaigns WHERE provider IN ('optgateway','optgateway_test') GROUP BY provider,status
      UNION ALL SELECT 'plans', provider, status, count(*)::int FROM public.plan_subscriptions WHERE provider IN ('optgateway','optgateway_test') GROUP BY provider,status) x),'[]'::jsonb),
    -- Amounts paid by customers, as recorded at confirmation (before the provider's fees); refunded payments are counted apart.
    'totals', coalesce((SELECT jsonb_agg(to_jsonb(y)) FROM (
      SELECT kind, provider, currency, exponent, refunded, count(*)::int AS n, sum(amount_minor)::text AS amount_minor FROM (
        SELECT 'coins' AS kind, provider, currency, exponent, status='refunded' AS refunded, amount_minor FROM public.coin_orders WHERE provider IN ('optgateway','optgateway_test') AND status IN ('succeeded','refunded')
        UNION ALL SELECT 'plans', provider, currency, exponent, status='refunded', amount_minor FROM public.plan_subscriptions WHERE provider IN ('optgateway','optgateway_test') AND status IN ('active','refunded')
        UNION ALL SELECT 'boost', provider, currency, exponent, status='refunded', amount_minor FROM public.boost_campaigns WHERE provider IN ('optgateway','optgateway_test') AND status IN ('active','refunded')) t
      GROUP BY kind, provider, currency, exponent, refunded) y),'[]'::jsonb),
    -- Real payments still unconfirmed more than an hour after their creation: to be checked by the founder.
    'stale', (SELECT count(*)::int FROM (
      SELECT created_at FROM public.coin_orders WHERE provider='optgateway' AND status IN ('pending','processing')
      UNION ALL SELECT created_at FROM public.plan_subscriptions WHERE provider='optgateway' AND status IN ('pending','processing')) z WHERE z.created_at < now() - interval '1 hour'));
END $fn$;

-- Founder only: the latest OPTGateway payments of one mode, optionally one status group.
CREATE FUNCTION public.payment_admin_transactions(_mode text, _status text DEFAULT NULL, _limit integer DEFAULT 50) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  IF _mode NOT IN ('live','test') OR (_status IS NOT NULL AND _status NOT IN ('paid','pending','failed','refunded')) THEN RAISE EXCEPTION 'Filtre invalide'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
    SELECT t.kind, t.id, p.username, t.label, t.amount_minor::text AS amount_minor, t.exponent, t.currency, t.status, t.reference, t.created_at FROM (
      SELECT 'coins' AS kind, id, user_id, pack_name AS label, amount_minor, exponent, currency, provider, status, external_reference AS reference, created_at FROM public.coin_orders
      UNION ALL SELECT 'plans', id, user_id, plan, amount_minor, exponent, currency, provider, status, external_reference, created_at FROM public.plan_subscriptions
      UNION ALL SELECT 'boost', id, user_id, 'Booster', amount_minor, exponent, currency, provider, status, external_reference, created_at FROM public.boost_campaigns) t
    LEFT JOIN public.profiles p ON p.id=t.user_id
    WHERE t.provider = CASE _mode WHEN 'live' THEN 'optgateway' ELSE 'optgateway_test' END
      AND (_status IS NULL OR (_status='paid' AND t.status IN ('succeeded','active')) OR (_status='pending' AND t.status IN ('pending','processing'))
        OR (_status='failed' AND t.status IN ('failed','cancelled')) OR (_status='refunded' AND t.status='refunded'))
    ORDER BY t.created_at DESC LIMIT least(greatest(coalesce(_limit,50),1),200)) x),'[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.payment_admin_transactions(text,text,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_admin_transactions(text,text,integer) TO authenticated;

-- A subscription period is created only in the mode this account may pay this offer in, at this very moment.
CREATE OR REPLACE FUNCTION public.plan_create(_user uuid, _plan text, _days integer, _amount_minor bigint, _currency text, _provider text, _test boolean, _request uuid) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE s public.plan_subscriptions; BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(_user::text, 78));
  SELECT * INTO s FROM public.plan_subscriptions WHERE user_id=_user AND request_id=_request;
  IF FOUND THEN
    IF s.plan<>_plan OR s.days<>_days OR s.amount_minor<>_amount_minor OR s.currency<>_currency OR s.provider<>_provider THEN RAISE EXCEPTION 'Référence réutilisée pour un autre abonnement'; END IF;
    RETURN to_jsonb(s);
  END IF;
  IF _test IS NULL OR _provider IS DISTINCT FROM (CASE WHEN _test THEN 'optgateway_test' ELSE 'optgateway' END)
     OR public.payment_product_access(_user,_plan) IS DISTINCT FROM (CASE WHEN _test THEN 'test' ELSE 'live' END) THEN RAISE EXCEPTION 'Cet abonnement n’est pas ouvert au paiement'; END IF;
  INSERT INTO public.plan_subscriptions(user_id,plan,request_id,days,amount_minor,currency,provider,test)
  VALUES(_user,_plan,_request,_days,_amount_minor,_currency,_provider,_test) RETURNING * INTO s;
  RETURN to_jsonb(s);
END $fn$;

-- A refund is a provider fact: the paid period ends once, only for the payment that opened it.
CREATE FUNCTION public.plan_refund_verified(_id uuid, _provider text, _reference text) RETURNS boolean
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE s public.plan_subscriptions; BEGIN
  SELECT * INTO s FROM public.plan_subscriptions WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR s.provider IS DISTINCT FROM _provider THEN RAISE EXCEPTION 'Abonnement incompatible'; END IF;
  IF s.status='refunded' THEN RETURN false; END IF;
  IF s.status<>'active' OR s.external_reference IS DISTINCT FROM _reference THEN RAISE EXCEPTION 'Référence de paiement incompatible'; END IF;
  UPDATE public.plan_subscriptions SET status='refunded', updated_at=now() WHERE id=s.id;
  RETURN true;
END $fn$;
REVOKE ALL ON FUNCTION public.plan_refund_verified(uuid,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.plan_refund_verified(uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.coin_catalogue()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 RETURN jsonb_build_object(
 'packs',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT r.id,p.id AS pack_id,p.name,p.coins::text,p.bonus::text,p.popular,r.country,r.currency,r.amount_minor::text,r.exponent,r.google_product_id FROM public.coin_prices r JOIN public.coin_packs p ON p.id=r.pack_id WHERE p.active AND r.active ORDER BY p.coins,r.country,r.currency) x),'[]'::jsonb),
 'channels',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT id,provider,name,channel,country,currency,enabled,(verified_at IS NOT NULL AND provider NOT IN ('optgateway','optgateway_test')) AS verified,
   (enabled AND ((verified_at IS NULL AND provider='google_play' AND channel='google_play' AND public.is_founder(auth.uid()))
     OR (provider='optgateway_test' AND public.payment_product_access(auth.uid(),'coins')='test')
     OR (provider='optgateway' AND public.payment_product_access(auth.uid(),'coins')='live'))) AS validation
   FROM public.coin_channels ORDER BY name) x),'[]'::jsonb));
END $function$

;
CREATE OR REPLACE FUNCTION public.coin_create_order(_price uuid, _channel uuid, _request uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE u uuid:=auth.uid(); r public.coin_prices; p public.coin_packs; c public.coin_channels; o public.coin_orders; t uuid:=gen_random_uuid(); BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(u::text,42));
 SELECT * INTO o FROM public.coin_orders WHERE user_id=u AND request_id=_request;
 IF FOUND THEN
 IF o.price_id<>_price OR o.channel_id<>_channel THEN RAISE EXCEPTION 'Référence réutilisée pour un autre achat'; END IF;
 RETURN to_jsonb(o); END IF;
 SELECT * INTO r FROM public.coin_prices WHERE id=_price AND active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Prix indisponible'; END IF;
 SELECT * INTO p FROM public.coin_packs WHERE id=r.pack_id AND active FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pack indisponible'; END IF;
 SELECT * INTO c FROM public.coin_channels WHERE id=_channel AND enabled AND country=r.country AND currency=r.currency
   -- An unverified Google Play channel accepts only the founder's validation purchase (a real payment, verified with Google like any other).
   AND ((provider NOT IN ('optgateway_test','optgateway') AND (verified_at IS NOT NULL OR (provider='google_play' AND channel='google_play' AND public.is_founder(u))))
      -- OPTGateway sandbox: no real money, founder and named testers only, and only while real payments are not authorised.
      OR (provider='optgateway_test' AND public.payment_product_access(u,'coins')='test')
      -- OPTGateway live: only after the founder authorised real payments; the founder alone until he opens them to members.
      OR (provider='optgateway' AND public.payment_product_access(u,'coins')='live')) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Paiement non configuré ou non vérifié'; END IF;
 INSERT INTO public.transactions(id,user_id,direction,channel,provider,amount,currency,status) VALUES(t,u,'credit',c.channel,c.provider,round(r.amount_minor::numeric/power(10::numeric,r.exponent),2),r.currency,'pending');
 INSERT INTO public.coin_orders(user_id,price_id,channel_id,transaction_id,request_id,pack_name,coins,bonus,amount_minor,exponent,currency,country,provider,channel)
 VALUES(u,r.id,c.id,t,_request,p.name,p.coins,p.bonus,r.amount_minor,r.exponent,r.currency,r.country,c.provider,c.channel) RETURNING * INTO o;
 RETURN to_jsonb(o);
END $function$

;
