CREATE OR REPLACE FUNCTION public.coin_admin_find_user(_username text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE p public.profiles;
BEGIN
 IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
 SELECT * INTO p FROM public.profiles WHERE username=lower(ltrim(btrim(coalesce(_username,'')),'@'));
 IF NOT FOUND THEN RAISE EXCEPTION 'Membre introuvable'; END IF;
 IF p.deactivated_at IS NOT NULL THEN RAISE EXCEPTION 'Compte désactivé'; END IF;
 RETURN jsonb_build_object('id',p.id,'username',p.username,'displayName',p.display_name,
  'balance',(SELECT coalesce(sum(amount),0)::text FROM public.coin_ledger WHERE user_id=p.id));
END $function$;

CREATE OR REPLACE FUNCTION public.coin_admin_grant(_user uuid, _price uuid, _channel text, _reference text, _fee_minor bigint, _request uuid, _note text DEFAULT '')
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE a uuid:=auth.uid(); r public.coin_prices; p public.coin_packs; o public.coin_orders; c uuid; t uuid:=gen_random_uuid(); rc uuid;
 ref text:=btrim(coalesce(_reference,'')); note text:=btrim(coalesce(_note,'')); prov constant text:='panu_fondateur';
BEGIN
 IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
 PERFORM public.assert_step_up();
 IF _user IS NULL OR _price IS NULL OR _request IS NULL THEN RAISE EXCEPTION 'Attribution invalide'; END IF;
 IF _channel IS NULL OR _channel NOT IN ('mobile_money','card','bank_transfer') THEN RAISE EXCEPTION 'Moyen de paiement invalide'; END IF;
 IF length(ref) NOT BETWEEN 4 AND 160 THEN RAISE EXCEPTION 'Référence du paiement requise (4 à 160 caractères)'; END IF;
 IF length(note)>300 THEN RAISE EXCEPTION 'Note trop longue'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.profiles WHERE id=_user AND deactivated_at IS NULL) THEN RAISE EXCEPTION 'Membre introuvable ou désactivé'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_user::text,42));
 SELECT * INTO o FROM public.coin_orders WHERE user_id=_user AND request_id=_request;
 IF FOUND THEN
  IF o.price_id<>_price OR o.provider<>prov OR o.external_reference IS DISTINCT FROM ref THEN RAISE EXCEPTION 'Référence réutilisée pour une autre attribution'; END IF;
  RETURN jsonb_build_object('order',o.id,'duplicate',true,'coins',(o.coins+o.bonus)::text,'balance',(SELECT coalesce(sum(amount),0)::text FROM public.coin_ledger WHERE user_id=_user));
 END IF;
 SELECT * INTO r FROM public.coin_prices WHERE id=_price FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Prix introuvable'; END IF;
 SELECT * INTO p FROM public.coin_packs WHERE id=r.pack_id FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Pack introuvable'; END IF;
 IF _fee_minor IS NULL OR _fee_minor<0 OR _fee_minor>r.amount_minor THEN RAISE EXCEPTION 'Frais invalides : entre 0 et le prix du pack'; END IF;
 IF EXISTS(SELECT 1 FROM public.coin_receipts WHERE provider=prov AND external_reference=ref) THEN RAISE EXCEPTION 'Cette référence de paiement a déjà servi à une attribution'; END IF;
 INSERT INTO public.coin_channels(provider,name,channel,country,currency,enabled) VALUES(prov,'Paiement vérifié par le fondateur',_channel,r.country,r.currency,false)
  ON CONFLICT(provider,channel,country,currency) DO NOTHING;
 SELECT id INTO c FROM public.coin_channels WHERE provider=prov AND channel=_channel AND country=r.country AND currency=r.currency;
 INSERT INTO public.transactions(id,user_id,direction,channel,provider,amount,currency,status) VALUES(t,_user,'credit',_channel,prov,round(r.amount_minor::numeric/power(10,r.exponent),2),r.currency,'pending');
 INSERT INTO public.coin_orders(user_id,price_id,channel_id,transaction_id,request_id,pack_name,coins,bonus,amount_minor,exponent,currency,country,provider,channel)
  VALUES(_user,r.id,c,t,_request,p.name,p.coins,p.bonus,r.amount_minor,r.exponent,r.currency,r.country,prov,_channel) RETURNING * INTO o;
 INSERT INTO public.coin_receipts(order_id,provider,external_reference,event_id,amount_minor,currency) VALUES(o.id,prov,ref,'attribution:'||_request::text,o.amount_minor,o.currency) RETURNING id INTO rc;
 UPDATE public.transactions SET status='succeeded',external_reference=ref,updated_at=now() WHERE id=t;
 INSERT INTO public.coin_ledger(user_id,amount,kind,reference,order_id) VALUES(_user,o.coins,'purchase',o.id::text,o.id);
 IF o.bonus>0 THEN INSERT INTO public.coin_ledger(user_id,amount,kind,reference,order_id) VALUES(_user,o.bonus,'bonus',o.id::text,o.id); END IF;
 UPDATE public.coin_orders SET status='succeeded',external_reference=ref,updated_at=now() WHERE id=o.id;
 INSERT INTO public.coin_net_verifications(order_id,receipt_id,provider,external_reference,verification_reference,gross_minor,fee_minor,net_minor,currency,exponent)
  VALUES(o.id,rc,prov,ref,'attestation-fondateur:'||_request::text,o.amount_minor,_fee_minor,o.amount_minor-_fee_minor,o.currency,o.exponent);
 INSERT INTO public.admin_audit_log(actor_id,action,target_user_id,details) VALUES(a,'coin_grant',_user,jsonb_build_object('order',o.id,'price',r.id,'pack',p.name,'coins',o.coins,'bonus',o.bonus,'amount_minor',o.amount_minor,'currency',o.currency,'channel',_channel,'reference',ref,'fee_minor',_fee_minor,'note',note));
 RETURN jsonb_build_object('order',o.id,'duplicate',false,'coins',(o.coins+o.bonus)::text,'balance',(SELECT coalesce(sum(amount),0)::text FROM public.coin_ledger WHERE user_id=_user));
END $function$;

REVOKE ALL ON FUNCTION public.coin_admin_find_user(text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.coin_admin_grant(uuid,uuid,text,text,bigint,uuid,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.coin_admin_find_user(text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.coin_admin_grant(uuid,uuid,text,text,bigint,uuid,text) TO authenticated, service_role;