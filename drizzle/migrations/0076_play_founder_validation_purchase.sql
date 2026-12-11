CREATE OR REPLACE FUNCTION public.coin_catalogue() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 RETURN jsonb_build_object(
 'packs',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT r.id,p.id AS pack_id,p.name,p.coins::text,p.bonus::text,p.popular,r.country,r.currency,r.amount_minor::text,r.exponent,r.google_product_id FROM public.coin_prices r JOIN public.coin_packs p ON p.id=r.pack_id WHERE p.active AND r.active ORDER BY p.coins,r.country,r.currency) x),'[]'::jsonb),
 'channels',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT id,provider,name,channel,country,currency,enabled,(verified_at IS NOT NULL) AS verified,
   (verified_at IS NULL AND enabled AND provider='google_play' AND channel='google_play' AND public.is_founder(auth.uid())) AS validation
   FROM public.coin_channels ORDER BY name) x),'[]'::jsonb));
END $$;

CREATE OR REPLACE FUNCTION public.coin_create_order(_price uuid,_channel uuid,_request uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
   AND (verified_at IS NOT NULL OR (provider='google_play' AND channel='google_play' AND public.is_founder(u))) FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Paiement non configuré ou non vérifié'; END IF;
 INSERT INTO public.transactions(id,user_id,direction,channel,provider,amount,currency,status) VALUES(t,u,'credit',c.channel,c.provider,round(r.amount_minor::numeric/power(10::numeric,r.exponent),2),r.currency,'pending');
 INSERT INTO public.coin_orders(user_id,price_id,channel_id,transaction_id,request_id,pack_name,coins,bonus,amount_minor,exponent,currency,country,provider,channel)
 VALUES(u,r.id,c.id,t,_request,p.name,p.coins,p.bonus,r.amount_minor,r.exponent,r.currency,r.country,c.provider,c.channel) RETURNING * INTO o;
 RETURN to_jsonb(o);
END $$;

CREATE OR REPLACE FUNCTION public.coin_settle_verified(_order uuid,_provider text,_reference text,_event text,_amount_minor bigint,_currency text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
 IF c.verified_at IS NULL THEN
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
END $$;