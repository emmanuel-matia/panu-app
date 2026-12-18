CREATE TABLE public.payment_gateway_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  live_enabled boolean NOT NULL DEFAULT false,
  live_public boolean NOT NULL DEFAULT false,
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (live_enabled OR NOT live_public)
);
INSERT INTO public.payment_gateway_settings(id) VALUES(true);
ALTER TABLE public.payment_gateway_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_gateway_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_gateway_settings TO service_role;
COMMENT ON TABLE public.payment_gateway_settings IS 'Single row: whether real (live) OPTGateway payments are authorised, and whether they are open to all members. Written only by payment_gateway_set (founder, step-up).';

-- Which payment mode an account may use for PANU Coins right now: live once the founder authorised it (founder alone until opened to members), otherwise the sandbox for the founder and his testers.
CREATE FUNCTION public.payment_access(_uid uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT CASE
    WHEN _uid IS NULL THEN NULL
    WHEN s.live_enabled THEN CASE WHEN s.live_public OR public.is_founder(_uid) THEN 'live' END
    WHEN public.payment_test_access(_uid) THEN 'test' END
  FROM public.payment_gateway_settings s;
$fn$;
CREATE FUNCTION public.payment_gateway_state() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object('live_enabled', live_enabled, 'live_public', live_public) FROM public.payment_gateway_settings;
$fn$;
REVOKE ALL ON FUNCTION public.payment_access(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_gateway_state() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_access(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_gateway_state() TO service_role;

CREATE FUNCTION public.payment_gateway_set(_live boolean, _public boolean) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE old public.payment_gateway_settings; BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF _live IS NULL OR _public IS NULL THEN RAISE EXCEPTION 'Réglage invalide'; END IF;
  IF _public AND NOT _live THEN RAISE EXCEPTION 'Les paiements réels doivent être autorisés avant leur ouverture aux membres'; END IF;
  SELECT * INTO old FROM public.payment_gateway_settings WHERE id FOR UPDATE;
  UPDATE public.payment_gateway_settings SET live_enabled=_live, live_public=_public, updated_by=auth.uid(), updated_at=now() WHERE id;
  INSERT INTO public.admin_audit_log(actor_id,action,details) VALUES(auth.uid(),'payment_gateway_mode',jsonb_build_object('live',_live,'public',_public,'previous_live',old.live_enabled,'previous_public',old.live_public));
  RETURN jsonb_build_object('live_enabled',_live,'live_public',_public);
END $fn$;

CREATE FUNCTION public.payment_gateway_admin() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN (SELECT jsonb_build_object('live_enabled',s.live_enabled,'live_public',s.live_public,'updated_at',s.updated_at) FROM public.payment_gateway_settings s) || jsonb_build_object(
    'testers', coalesce((SELECT jsonb_agg(jsonb_build_object('username',p.username,'name',p.display_name,'at',t.created_at) ORDER BY t.created_at) FROM public.payment_testers t JOIN public.profiles p ON p.id=t.user_id),'[]'::jsonb),
    'counts', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT 'coins' AS kind, provider, status, count(*)::int AS n FROM public.coin_orders WHERE provider IN ('optgateway','optgateway_test') GROUP BY provider,status
      UNION ALL SELECT 'boost', provider, status, count(*)::int FROM public.boost_campaigns WHERE provider IN ('optgateway','optgateway_test') GROUP BY provider,status
      UNION ALL SELECT 'plans', provider, status, count(*)::int FROM public.plan_subscriptions WHERE provider IN ('optgateway','optgateway_test') GROUP BY provider,status) x),'[]'::jsonb));
END $fn$;
REVOKE ALL ON FUNCTION public.payment_gateway_set(boolean,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.payment_gateway_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_gateway_set(boolean,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.payment_gateway_admin() TO authenticated;

CREATE OR REPLACE FUNCTION public.my_payment_access() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object('test', public.payment_test_access(auth.uid()), 'plan', public.plan_current(auth.uid()), 'coins', public.payment_access(auth.uid()));
$fn$;

-- Live OPTGateway channel for PANU Coins: a provider code of its own, so sandbox rows and real money never mix. Never "verified": its gate is payment_access.
INSERT INTO public.coin_channels(provider,name,channel,country,currency,enabled)
VALUES('optgateway','OPTGateway','mobile_money','CD','USD',true)
ON CONFLICT (provider,channel,country,currency) DO NOTHING;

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
     OR (provider='optgateway_test' AND public.payment_access(auth.uid())='test')
     OR (provider='optgateway' AND public.payment_access(auth.uid())='live'))) AS validation
   FROM public.coin_channels ORDER BY name) x),'[]'::jsonb));
END $function$;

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
      OR (provider='optgateway_test' AND public.payment_access(u)='test')
      -- OPTGateway live: only after the founder authorised real payments; the founder alone until he opens them to members.
      OR (provider='optgateway' AND public.payment_access(u)='live')) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Paiement non configuré ou non vérifié'; END IF;
 INSERT INTO public.transactions(id,user_id,direction,channel,provider,amount,currency,status) VALUES(t,u,'credit',c.channel,c.provider,round(r.amount_minor::numeric/power(10::numeric,r.exponent),2),r.currency,'pending');
 INSERT INTO public.coin_orders(user_id,price_id,channel_id,transaction_id,request_id,pack_name,coins,bonus,amount_minor,exponent,currency,country,provider,channel)
 VALUES(u,r.id,c.id,t,_request,p.name,p.coins,p.bonus,r.amount_minor,r.exponent,r.currency,r.country,c.provider,c.channel) RETURNING * INTO o;
 RETURN to_jsonb(o);
END $function$;

CREATE OR REPLACE FUNCTION public.coin_settle_verified(_order uuid, _provider text, _reference text, _event text, _amount_minor bigint, _currency text)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE o public.coin_orders; r public.coin_receipts; c public.coin_channels; validating boolean:=false; BEGIN
 SELECT * INTO o FROM public.coin_orders WHERE id=_order FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Achat introuvable'; END IF;
 IF o.provider<>_provider OR o.amount_minor<>_amount_minor OR o.currency<>_currency THEN RAISE EXCEPTION 'Preuve de paiement incompatible'; END IF;
 IF o.status='succeeded' THEN
 SELECT * INTO r FROM public.coin_receipts WHERE order_id=o.id;
 IF r.provider<>_provider OR r.external_reference<>_reference THEN RAISE EXCEPTION 'Référence de paiement incompatible'; END IF;
 RETURN false; END IF;
 IF o.status NOT IN ('pending','processing') THEN RAISE EXCEPTION 'Achat clôturé'; END IF;
 SELECT * INTO c FROM public.coin_channels WHERE id=o.channel_id FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Prestataire non vérifié'; END IF;
 IF c.provider='optgateway_test' THEN
   -- OPTGateway sandbox: test payment by the founder or a tester he named; it never verifies a channel and never opens purchases to members.
   IF NOT (c.enabled AND _provider='optgateway_test' AND public.payment_test_access(o.user_id)) THEN RAISE EXCEPTION 'Prestataire non vérifié'; END IF;
 ELSIF c.provider='optgateway' THEN
   -- OPTGateway live: the order could only be created while real payments were authorised; a payment really collected is credited even if the switch was turned off since.
   IF _provider<>'optgateway' THEN RAISE EXCEPTION 'Prestataire non vérifié'; END IF;
 ELSIF c.verified_at IS NULL THEN
   -- Only the founder's own Google-verified real purchase may validate the Google Play channel.
   IF NOT (c.enabled AND c.provider='google_play' AND c.channel='google_play' AND _provider='google_play' AND public.is_founder(o.user_id)) THEN RAISE EXCEPTION 'Prestataire non vérifié'; END IF;
   validating:=true;
 END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o.user_id::text,42));
 INSERT INTO public.coin_receipts(order_id,provider,external_reference,event_id,amount_minor,currency) VALUES(o.id,_provider,_reference,_event,_amount_minor,_currency);
 UPDATE public.transactions SET status='succeeded',external_reference=_reference,updated_at=now() WHERE id=o.transaction_id;
 INSERT INTO public.coin_ledger(user_id,amount,kind,reference,order_id) VALUES(o.user_id,o.coins,'purchase',o.id::text,o.id);
 IF o.bonus>0 THEN INSERT INTO public.coin_ledger(user_id,amount,kind,reference,order_id) VALUES(o.user_id,o.bonus,'bonus',o.id::text,o.id); END IF;
 UPDATE public.coin_orders SET status='succeeded',external_reference=_reference,updated_at=now() WHERE id=o.id;
 IF validating THEN UPDATE public.coin_channels SET verified_at=now(),verification_reference=left(btrim(_reference),160),updated_at=now() WHERE id=c.id; END IF;
 RETURN true;
END $function$;