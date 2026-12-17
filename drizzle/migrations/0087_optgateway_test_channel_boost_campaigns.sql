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
   (enabled AND public.is_founder(auth.uid()) AND ((verified_at IS NULL AND provider='google_play' AND channel='google_play') OR provider='optgateway_test')) AS validation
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
      -- OPTGateway sandbox: no real money, so only the founder may run test purchases, whatever the channel state.
      OR (provider='optgateway_test' AND public.is_founder(u))) FOR SHARE;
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
   -- OPTGateway sandbox: founder-only test payment; it never verifies a channel and never opens purchases to members.
   IF NOT (c.enabled AND _provider='optgateway_test' AND public.is_founder(o.user_id)) THEN RAISE EXCEPTION 'Prestataire non vérifié'; END IF;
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

INSERT INTO public.coin_channels(provider,name,channel,country,currency,enabled)
VALUES('optgateway_test','OPTGateway · mode test','mobile_money','CD','USD',true)
ON CONFLICT (provider,channel,country,currency) DO NOTHING;

CREATE TABLE public.boost_campaigns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  post_id uuid NOT NULL REFERENCES public.posts(id) ON DELETE CASCADE,
  request_id uuid NOT NULL,
  audience_country text CHECK (audience_country IS NULL OR audience_country ~ '^[A-Z]{2}$'),
  days integer NOT NULL CHECK (days BETWEEN 1 AND 30),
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
CREATE UNIQUE INDEX boost_campaigns_payment_key ON public.boost_campaigns(provider, external_reference) WHERE external_reference IS NOT NULL;
CREATE INDEX boost_campaigns_user_idx ON public.boost_campaigns(user_id, created_at DESC);
ALTER TABLE public.boost_campaigns ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.boost_campaigns FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.boost_campaigns TO service_role;
COMMENT ON TABLE public.boost_campaigns IS 'Paid promotion of a post. Written only by the server after it authenticated the member; active only after the provider confirmed the payment.';

CREATE FUNCTION public.boost_create(_user uuid, _post uuid, _country text, _days integer, _amount_minor bigint, _currency text, _provider text, _test boolean, _request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE b public.boost_campaigns; BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(_user::text, 77));
  SELECT * INTO b FROM public.boost_campaigns WHERE user_id=_user AND request_id=_request;
  IF FOUND THEN
    IF b.post_id<>_post OR b.days<>_days OR b.amount_minor<>_amount_minor OR b.currency<>_currency OR b.provider<>_provider OR b.audience_country IS DISTINCT FROM _country THEN RAISE EXCEPTION 'Référence réutilisée pour une autre campagne'; END IF;
    RETURN to_jsonb(b);
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.posts WHERE id=_post AND author_id=_user AND hidden_at IS NULL) THEN RAISE EXCEPTION 'Seul l’auteur peut booster cette publication'; END IF;
  INSERT INTO public.boost_campaigns(user_id,post_id,request_id,audience_country,days,amount_minor,currency,provider,test)
  VALUES(_user,_post,_request,_country,_days,_amount_minor,_currency,_provider,_test) RETURNING * INTO b;
  RETURN to_jsonb(b);
END $fn$;

CREATE FUNCTION public.boost_state(_id uuid, _provider text, _state text, _session text DEFAULT NULL, _url text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE b public.boost_campaigns; BEGIN
  IF _state NOT IN ('pending','processing','failed','cancelled') THEN RAISE EXCEPTION 'Statut non autorisé'; END IF;
  SELECT * INTO b FROM public.boost_campaigns WHERE id=_id FOR UPDATE;
  IF NOT FOUND OR b.provider<>_provider THEN RAISE EXCEPTION 'Campagne incompatible'; END IF;
  IF b.status IN ('active','failed','cancelled','refunded') THEN RETURN; END IF;
  IF b.status='processing' AND _state='pending' THEN _state:='processing'; END IF;
  UPDATE public.boost_campaigns SET status=_state, session_id=coalesce(_session,session_id), checkout_url=coalesce(_url,checkout_url), updated_at=now() WHERE id=b.id;
END $fn$;

-- The only path to an active campaign: the server passes what it read from the payment provider.
CREATE FUNCTION public.boost_settle(_id uuid, _provider text, _reference text, _amount_minor bigint, _currency text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE b public.boost_campaigns; BEGIN
  SELECT * INTO b FROM public.boost_campaigns WHERE id=_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Campagne introuvable'; END IF;
  IF b.provider<>_provider OR b.amount_minor<>_amount_minor OR b.currency<>_currency THEN RAISE EXCEPTION 'Preuve de paiement incompatible'; END IF;
  IF b.status='active' THEN
    IF b.external_reference<>_reference THEN RAISE EXCEPTION 'Référence de paiement incompatible'; END IF;
    RETURN false;
  END IF;
  IF b.status NOT IN ('pending','processing') THEN RAISE EXCEPTION 'Campagne clôturée'; END IF;
  UPDATE public.boost_campaigns SET status='active', external_reference=btrim(_reference), paid_at=now(), starts_at=now(), ends_at=now()+make_interval(days=>b.days), updated_at=now() WHERE id=b.id;
  RETURN true;
END $fn$;

REVOKE ALL ON FUNCTION public.boost_create(uuid,uuid,text,integer,bigint,text,text,boolean,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.boost_state(uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.boost_settle(uuid,text,text,bigint,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.boost_create(uuid,uuid,text,integer,bigint,text,text,boolean,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.boost_state(uuid,text,text,text,text) TO service_role;
GRANT EXECUTE ON FUNCTION public.boost_settle(uuid,text,text,bigint,text) TO service_role;
