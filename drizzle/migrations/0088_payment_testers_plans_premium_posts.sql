
-- Accounts allowed to run sandbox payments: the founder and the testers he names. Never all members.
CREATE TABLE public.payment_testers (
  user_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  added_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.payment_testers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_testers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payment_testers TO service_role;
COMMENT ON TABLE public.payment_testers IS 'Members the founder allowed to use sandbox (test) payments. Written only by payment_tester_set.';

CREATE FUNCTION public.payment_test_access(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT _uid IS NOT NULL AND (public.is_founder(_uid) OR EXISTS(SELECT 1 FROM public.payment_testers WHERE user_id=_uid));
$fn$;
REVOKE ALL ON FUNCTION public.payment_test_access(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_test_access(uuid) TO service_role;

CREATE FUNCTION public.payment_tester_set(_username text, _on boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE t uuid; BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  SELECT id INTO t FROM public.profiles WHERE lower(username)=lower(ltrim(btrim(_username),'@'));
  IF NOT FOUND THEN RAISE EXCEPTION 'Compte introuvable'; END IF;
  IF _on THEN INSERT INTO public.payment_testers(user_id,added_by) VALUES(t,auth.uid()) ON CONFLICT (user_id) DO NOTHING;
  ELSE DELETE FROM public.payment_testers WHERE user_id=t; END IF;
  INSERT INTO public.admin_audit_log(actor_id,action,target_user_id,details) VALUES(auth.uid(),'payment_tester',t,jsonb_build_object('tester',_on));
END $fn$;
CREATE FUNCTION public.payment_tester_list() RETURNS TABLE(user_id uuid, username text, display_name text, created_at timestamptz) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN QUERY SELECT t.user_id, p.username, p.display_name, t.created_at FROM public.payment_testers t JOIN public.profiles p ON p.id=t.user_id ORDER BY t.created_at;
END $fn$;
REVOKE ALL ON FUNCTION public.payment_tester_set(text,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.payment_tester_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payment_tester_set(text,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.payment_tester_list() TO authenticated;

-- Premium / Pro paid by a direct payment: one row per payment, 'active' only after the provider confirmed it.
CREATE TABLE public.plan_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  plan text NOT NULL CHECK (plan IN ('premium','pro')),
  request_id uuid NOT NULL,
  days integer NOT NULL CHECK (days BETWEEN 1 AND 366),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  exponent integer NOT NULL DEFAULT 2 CHECK (exponent BETWEEN 0 AND 3),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  provider text NOT NULL CHECK (provider ~ '^[a-z0-9_]{2,40}$'),
  test boolean NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','active','failed','cancelled','refunded')),
  session_id text CHECK (session_id IS NULL OR length(session_id) BETWEEN 1 AND 200),
  checkout_url text CHECK (checkout_url IS NULL OR (checkout_url ~ '^https://' AND length(checkout_url) <= 2000)),
  external_reference text CHECK (external_reference IS NULL OR length(btrim(external_reference)) BETWEEN 1 AND 160),
  paid_at timestamptz, starts_at timestamptz, ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id),
  CHECK ((status IN ('active','refunded')) = (paid_at IS NOT NULL AND external_reference IS NOT NULL))
);
CREATE UNIQUE INDEX plan_subscriptions_payment_key ON public.plan_subscriptions(provider, external_reference) WHERE external_reference IS NOT NULL;
CREATE INDEX plan_subscriptions_user_idx ON public.plan_subscriptions(user_id, created_at DESC);
ALTER TABLE public.plan_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.plan_subscriptions FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.plan_subscriptions TO service_role;
COMMENT ON TABLE public.plan_subscriptions IS 'Premium / Pro periods paid directly. Written only by the server; active only after the provider confirmed the payment. No automatic renewal.';

CREATE FUNCTION public.plan_create(_user uuid, _plan text, _days integer, _amount_minor bigint, _currency text, _provider text, _test boolean, _request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE s public.plan_subscriptions; BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(_user::text, 78));
  SELECT * INTO s FROM public.plan_subscriptions WHERE user_id=_user AND request_id=_request;
  IF FOUND THEN
    IF s.plan<>_plan OR s.days<>_days OR s.amount_minor<>_amount_minor OR s.currency<>_currency OR s.provider<>_provider THEN RAISE EXCEPTION 'Référence réutilisée pour un autre abonnement'; END IF;
    RETURN to_jsonb(s);
  END IF;
  -- Sandbox money is not money: only the founder and his testers may pay in test mode.
  IF _test AND NOT public.payment_test_access(_user) THEN RAISE EXCEPTION 'Les abonnements ne sont pas encore ouverts'; END IF;
  INSERT INTO public.plan_subscriptions(user_id,plan,request_id,days,amount_minor,currency,provider,test)
  VALUES(_user,_plan,_request,_days,_amount_minor,_currency,_provider,_test) RETURNING * INTO s;
  RETURN to_jsonb(s);
END $fn$;

CREATE FUNCTION public.plan_state(_id uuid, _provider text, _state text, _session text DEFAULT NULL, _url text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE s public.plan_subscriptions; BEGIN
  IF _state NOT IN ('pending','processing','failed','cancelled') THEN RAISE EXCEPTION 'Statut non autorisé'; END IF;
  SELECT * INTO s FROM public.plan_subscriptions WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR s.provider<>_provider THEN RAISE EXCEPTION 'Abonnement incompatible'; END IF;
  IF s.status IN ('active','failed','cancelled','refunded') THEN RETURN; END IF;
  IF s.status='processing' AND _state='pending' THEN _state:='processing'; END IF;
  UPDATE public.plan_subscriptions SET status=_state, session_id=coalesce(_session,session_id), checkout_url=coalesce(_url,checkout_url), updated_at=now() WHERE id=s.id;
END $fn$;

-- The only path to an active period: the server passes what it read from the payment provider. A new period starts when the current one of the same plan ends.
CREATE FUNCTION public.plan_settle(_id uuid, _provider text, _reference text, _amount_minor bigint, _currency text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE s public.plan_subscriptions; start_at timestamptz; BEGIN
  SELECT * INTO s FROM public.plan_subscriptions WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Abonnement introuvable'; END IF;
  IF s.provider<>_provider OR s.amount_minor<>_amount_minor OR s.currency<>_currency THEN RAISE EXCEPTION 'Preuve de paiement incompatible'; END IF;
  IF s.status='active' THEN
    IF s.external_reference<>_reference THEN RAISE EXCEPTION 'Référence de paiement incompatible'; END IF;
    RETURN false;
  END IF;
  IF s.status NOT IN ('pending','processing') THEN RAISE EXCEPTION 'Abonnement clôturé'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(s.user_id::text, 78));
  SELECT greatest(now(), coalesce(max(ends_at), now())) INTO start_at FROM public.plan_subscriptions WHERE user_id=s.user_id AND plan=s.plan AND status='active';
  UPDATE public.plan_subscriptions SET status='active', external_reference=btrim(_reference), paid_at=now(), starts_at=start_at, ends_at=start_at+make_interval(days=>s.days), updated_at=now() WHERE id=s.id;
  RETURN true;
END $fn$;

-- Offer in force for an account: the one the founder set by hand, or a paid period still running.
CREATE FUNCTION public.plan_current(_uid uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT CASE
    WHEN _uid IS NULL THEN 'free'
    WHEN EXISTS(SELECT 1 FROM public.user_credits WHERE user_id=_uid AND plan='pro') OR EXISTS(SELECT 1 FROM public.plan_subscriptions WHERE user_id=_uid AND plan='pro' AND status='active' AND starts_at<=now() AND ends_at>now()) THEN 'pro'
    WHEN EXISTS(SELECT 1 FROM public.user_credits WHERE user_id=_uid AND plan='premium') OR EXISTS(SELECT 1 FROM public.plan_subscriptions WHERE user_id=_uid AND plan='premium' AND status='active' AND starts_at<=now() AND ends_at>now()) THEN 'premium'
    ELSE 'free' END;
$fn$;

CREATE FUNCTION public.my_payment_access() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT jsonb_build_object('test', public.payment_test_access(auth.uid()), 'plan', public.plan_current(auth.uid()));
$fn$;

REVOKE ALL ON FUNCTION public.plan_create(uuid,text,integer,bigint,text,text,boolean,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.plan_state(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.plan_settle(uuid,text,text,bigint,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.plan_current(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.my_payment_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.plan_create(uuid,text,integer,bigint,text,text,boolean,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.plan_state(uuid,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.plan_settle(uuid,text,text,bigint,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.plan_current(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.my_payment_access() TO authenticated;

-- Photos and videos reserved for Premium / Pro subscribers.
ALTER TABLE public.posts ADD COLUMN premium_only boolean NOT NULL DEFAULT false;
CREATE FUNCTION public.posts_premium_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF NEW.premium_only AND (TG_OP='INSERT' OR NOT OLD.premium_only) THEN
    IF NEW.kind NOT IN ('video','image') THEN RAISE EXCEPTION 'Seules les photos et les vidéos peuvent être réservées aux abonnés'; END IF;
    -- While subscriptions are in test mode, only accounts able to subscribe in test may reserve content.
    IF NOT public.payment_test_access(NEW.author_id) THEN RAISE EXCEPTION 'Le contenu réservé aux abonnés n’est pas encore ouvert'; END IF;
  END IF;
  RETURN NEW;
END $fn$;
REVOKE ALL ON FUNCTION public.posts_premium_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER posts_premium_guard BEFORE INSERT OR UPDATE ON public.posts FOR EACH ROW EXECUTE FUNCTION public.posts_premium_guard();

CREATE FUNCTION public.post_set_premium(_post uuid, _on boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  UPDATE public.posts SET premium_only=_on WHERE id=_post AND author_id=auth.uid();
  IF NOT FOUND THEN RAISE EXCEPTION 'Seul l’auteur peut modifier cette publication'; END IF;
END $fn$;
-- For the posts given: which are reserved, and whether the caller is kept out (author, Premium / Pro and staff are let in).
CREATE FUNCTION public.post_premium(_ids uuid[]) RETURNS TABLE(post_id uuid, locked boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $fn$
  SELECT p.id, NOT (coalesce(p.author_id=auth.uid(), false) OR public.plan_current(auth.uid())<>'free' OR coalesce(public.is_staff(auth.uid()), false))
  FROM public.posts p WHERE p.id=ANY(_ids) AND p.premium_only;
$fn$;
REVOKE ALL ON FUNCTION public.post_set_premium(uuid,boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.post_premium(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.post_set_premium(uuid,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.post_premium(uuid[]) TO anon, authenticated, service_role;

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
 'channels',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT id,provider,name,channel,country,currency,enabled,(verified_at IS NOT NULL) AS verified,
   (enabled AND ((verified_at IS NULL AND provider='google_play' AND channel='google_play' AND public.is_founder(auth.uid())) OR (provider='optgateway_test' AND public.payment_test_access(auth.uid())))) AS validation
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
 -- An unverified Google Play channel accepts only the founder's validation purchase (a real payment, verified with Google like any other).
 SELECT * INTO c FROM public.coin_channels WHERE id=_channel AND enabled AND country=r.country AND currency=r.currency
   AND ((provider<>'optgateway_test' AND (verified_at IS NOT NULL OR (provider='google_play' AND channel='google_play' AND public.is_founder(u))))
      -- OPTGateway sandbox: no real money, so only the founder and the testers he named may run test purchases, whatever the channel state.
      OR (provider='optgateway_test' AND public.payment_test_access(u))) FOR SHARE;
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

