ALTER TABLE public.gift_sends ADD COLUMN IF NOT EXISTS quantity integer NOT NULL DEFAULT 1;
ALTER TABLE public.gift_sends ADD CONSTRAINT gift_sends_quantity_check CHECK (quantity BETWEEN 1 AND 99);

DROP FUNCTION public.gift_send(uuid, text, uuid, bigint, uuid, text);

CREATE FUNCTION public.gift_send(_gift uuid, _kind text, _target uuid, _expected_price bigint, _request uuid, _message text DEFAULT ''::text, _quantity integer DEFAULT 1)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid:=auth.uid(); r uuid; g public.gift_catalogue; existing public.gift_sends; s public.profiles; p public.profiles; cfg public.gift_revenue_config;
 i uuid:=gen_random_uuid(); msg text:=btrim(coalesce(_message,'')); bal numeric; need bigint; lot record; used bigint; take bigint; net bigint; creator bigint; total_coins bigint;
 q integer:=coalesce(_quantity,1); total bigint;
BEGIN
 IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 IF _request IS NULL OR length(msg)>250 THEN RAISE EXCEPTION 'Demande invalide'; END IF;
 IF q<1 OR q>99 THEN RAISE EXCEPTION 'Quantité invalide'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(u::text,42));
 SELECT * INTO existing FROM public.gift_sends WHERE sender_id=u AND request_id=_request;
 IF FOUND THEN
  IF existing.gift_id IS DISTINCT FROM _gift OR existing.target_kind IS DISTINCT FROM _kind OR existing.target_id IS DISTINCT FROM _target OR existing.quantity IS DISTINCT FROM q OR existing.coins_spent IS DISTINCT FROM _expected_price*q OR existing.message<>msg THEN RAISE EXCEPTION 'Référence réutilisée pour un autre envoi'; END IF;
  SELECT coalesce(sum(amount),0) INTO bal FROM public.coin_ledger WHERE user_id=u;
  RETURN jsonb_build_object('id',existing.id,'duplicate',true,'balance',bal::text);
 END IF;
 r:=public.gift_resolve_recipient(_kind,_target);
 SELECT * INTO s FROM public.profiles WHERE id=u AND deactivated_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Compte indisponible'; END IF;
 SELECT * INTO p FROM public.profiles WHERE id=r AND deactivated_at IS NULL FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Destinataire indisponible'; END IF;
 SELECT * INTO g FROM public.gift_catalogue WHERE id=_gift AND active AND available FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Cadeau indisponible'; END IF;
 IF _expected_price IS DISTINCT FROM g.price_coins THEN RAISE EXCEPTION 'Le prix a changé. Vérifiez et confirmez à nouveau'; END IF;
 total:=g.price_coins*q;
 IF (SELECT count(*) FROM public.gift_sends WHERE sender_id=u AND created_at>now()-interval '1 minute')>=20 THEN RAISE EXCEPTION 'Trop d’envois. Réessayez dans une minute'; END IF;
 SELECT coalesce(sum(amount),0) INTO bal FROM public.coin_ledger WHERE user_id=u;
 IF bal<total THEN RAISE EXCEPTION 'Solde Coins insuffisant'; END IF;
 IF (SELECT coalesce(sum(-amount),0) FROM public.coin_ledger WHERE user_id=u AND kind='gift')<>(SELECT coalesce(sum(coins_spent),0) FROM public.gift_sends WHERE sender_id=u) THEN RAISE EXCEPTION 'Historique Coins à rapprocher avant envoi'; END IF;
 SELECT * INTO cfg FROM public.gift_revenue_config WHERE singleton FOR SHARE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Répartition des revenus indisponible'; END IF;
 INSERT INTO public.gift_sends(id,sender_id,recipient_id,gift_id,request_id,target_kind,target_id,message,gift_name,image_path,animation,animation_path,sender_username,sender_name,sender_avatar_path,recipient_username,recipient_name,recipient_avatar_path,coins_spent,quantity,creator_percent,panu_percent)
 VALUES(i,u,r,g.id,_request,_kind,_target,msg,g.name,g.image_path,g.animation,g.animation_path,s.username,s.display_name,s.avatar_url,p.username,p.display_name,p.avatar_url,total,q,cfg.creator_percent,cfg.panu_percent);
 need:=total;
 FOR lot IN SELECT o.*,v.id AS net_id,v.net_minor FROM public.coin_orders o LEFT JOIN public.coin_net_verifications v ON v.order_id=o.id WHERE o.user_id=u AND o.status='succeeded' ORDER BY o.created_at,o.id LOOP
  total_coins:=lot.coins+lot.bonus;
  IF NOT EXISTS(SELECT 1 FROM public.coin_receipts WHERE order_id=lot.id) OR (SELECT coalesce(sum(amount),0) FROM public.coin_ledger WHERE order_id=lot.id AND kind IN ('purchase','bonus'))<>total_coins THEN RAISE EXCEPTION 'Provenance Coins non vérifiée'; END IF;
  SELECT coalesce(sum(coins_allocated),0) INTO used FROM public.gift_earnings WHERE order_id=lot.id;
  IF used>total_coins THEN RAISE EXCEPTION 'Provenance Coins incohérente'; END IF;
  IF used=total_coins THEN CONTINUE; END IF;
  IF lot.net_id IS NULL THEN RAISE EXCEPTION 'Frais et montant net du paiement non vérifiés. Aucun Coin débité'; END IF;
  take:=least(need,total_coins-used);
  net:=floor(lot.net_minor::numeric*(used+take)/total_coins)-floor(lot.net_minor::numeric*used/total_coins);
  creator:=floor(net::numeric*cfg.creator_percent/100);
  INSERT INTO public.gift_earnings(send_id,order_id,net_verification_id,recipient_id,coins_allocated,currency,exponent,net_minor,creator_minor,panu_minor) VALUES(i,lot.id,lot.net_id,r,take,lot.currency,lot.exponent,net,creator,net-creator);
  need:=need-take;
  EXIT WHEN need=0;
 END LOOP;
 IF need<>0 THEN RAISE EXCEPTION 'Provenance Coins insuffisante. Aucun Coin débité'; END IF;
 PERFORM public.coin_debit_gift(u,r,g.id,total,i::text);
 IF coalesce((SELECT (prefs->>'notify_gifts')::boolean FROM public.user_settings WHERE user_id=r),true) THEN
  INSERT INTO public.notifications(user_id,actor_id,type,gift_send_id) VALUES(r,u,'gift',i);
 END IF;
 RETURN jsonb_build_object('id',i,'duplicate',false,'balance',(bal-total)::text);
END $function$;
REVOKE ALL ON FUNCTION public.gift_send(uuid, text, uuid, bigint, uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gift_send(uuid, text, uuid, bigint, uuid, text, integer) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.gift_history(_direction text DEFAULT 'received'::text, _offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 IF _direction NOT IN ('sent','received','admin') OR _offset<0 OR _offset>1000000 THEN RAISE EXCEPTION 'Historique invalide'; END IF;
 IF _direction='admin' AND NOT coalesce(public.is_founder(auth.uid()),false) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
 RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT s.id,s.sender_id,s.recipient_id,s.sender_username,s.sender_name,s.sender_avatar_path,s.recipient_username,s.recipient_name,s.recipient_avatar_path,s.gift_name,s.image_path,s.animation,s.animation_path,s.coins_spent::text,s.quantity,s.message,s.target_kind,s.target_id,s.status,s.created_at,s.creator_percent,s.panu_percent,
 coalesce((SELECT jsonb_agg(jsonb_build_object('currency',e.currency,'exponent',e.exponent,'net_minor',e.net_minor::text,'creator_minor',e.creator_minor::text,'panu_minor',e.panu_minor::text,'status',e.status)) FROM public.gift_earnings e WHERE e.send_id=s.id),'[]'::jsonb) AS earnings,
 (SELECT n.id FROM public.notifications n WHERE n.gift_send_id=s.id AND n.user_id=auth.uid()) AS notification_id
 FROM public.gift_sends s WHERE (_direction='admin' OR (_direction='sent' AND s.sender_id=auth.uid()) OR (_direction='received' AND s.recipient_id=auth.uid())) ORDER BY s.created_at DESC,s.id DESC LIMIT 30 OFFSET _offset) x),'[]'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.gift_revenue_summary()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 RETURN jsonb_build_object(
  'received',(SELECT coalesce(sum(quantity),0) FROM public.gift_sends WHERE recipient_id=auth.uid()),
  'sent',(SELECT coalesce(sum(quantity),0) FROM public.gift_sends WHERE sender_id=auth.uid()),
  'currencies',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT currency,exponent,sum(creator_minor)::text AS pending_minor FROM public.gift_earnings WHERE recipient_id=auth.uid() GROUP BY currency,exponent ORDER BY currency) x),'[]'::jsonb),
  'origins',coalesce((SELECT jsonb_agg(to_jsonb(o)) FROM (SELECT target_kind AS kind,sum(quantity) AS gifts,sum(coins_spent)::text AS coins FROM public.gift_sends WHERE recipient_id=auth.uid() GROUP BY target_kind ORDER BY target_kind) o),'[]'::jsonb),
  'origin_currencies',coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM (SELECT s.target_kind AS kind,e.currency,e.exponent,sum(e.creator_minor)::text AS pending_minor FROM public.gift_earnings e JOIN public.gift_sends s ON s.id=e.send_id WHERE e.recipient_id=auth.uid() GROUP BY s.target_kind,e.currency,e.exponent ORDER BY s.target_kind,e.currency) c),'[]'::jsonb));
END $function$;

CREATE OR REPLACE FUNCTION public.live_gift_totals(_stream uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ SELECT jsonb_build_object('count',(SELECT coalesce(sum(quantity),0) FROM public.gift_sends WHERE target_kind='live' AND target_id=_stream),'coins',(SELECT coalesce(sum(coins_spent),0)::text FROM public.gift_sends WHERE target_kind='live' AND target_id=_stream),'revenues',coalesce((SELECT jsonb_agg(t) FROM (SELECT e.currency,e.exponent,sum(e.creator_minor)::text AS creator_minor FROM public.gift_earnings e JOIN public.gift_sends s ON s.id=e.send_id WHERE s.target_kind='live' AND s.target_id=_stream GROUP BY e.currency,e.exponent) t),'[]'::jsonb)) $function$;