-- Test Coins reversal: Coins from a sandbox (optgateway_test) purchase can be withdrawn once, by an additive ledger row; the order and its receipt stay as test history.
ALTER TABLE public.coin_ledger DROP CONSTRAINT coin_ledger_kind_check;
ALTER TABLE public.coin_ledger ADD CONSTRAINT coin_ledger_kind_check CHECK (kind = ANY (ARRAY['purchase','bonus','gift','refund','test_reversal']));
ALTER TABLE public.coin_ledger DROP CONSTRAINT coin_ledger_check;
ALTER TABLE public.coin_ledger ADD CONSTRAINT coin_ledger_check CHECK (((kind = ANY (ARRAY['purchase','bonus','refund','test_reversal'])) AND (order_id IS NOT NULL)) OR ((kind = 'gift') AND (amount < 0) AND (recipient_id IS NOT NULL) AND (gift_id IS NOT NULL)));

CREATE OR REPLACE FUNCTION public.coin_guard_ledger()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE o public.coin_orders; b numeric; BEGIN
 PERFORM pg_advisory_xact_lock(hashtextextended(NEW.user_id::text,42));
 IF NEW.kind IN ('purchase','bonus') THEN
  SELECT * INTO o FROM public.coin_orders WHERE id=NEW.order_id;
  IF NOT FOUND OR o.user_id<>NEW.user_id OR NEW.reference<>o.id::text OR NOT EXISTS(SELECT 1 FROM public.coin_receipts WHERE order_id=o.id AND provider=o.provider AND amount_minor=o.amount_minor AND currency=o.currency) THEN RAISE EXCEPTION 'Crédit sans preuve de paiement vérifiée'; END IF;
  IF (NEW.kind='purchase' AND NEW.amount<>o.coins) OR (NEW.kind='bonus' AND NEW.amount<>o.bonus) THEN RAISE EXCEPTION 'Quantité de Coins incompatible'; END IF;
 ELSIF NEW.kind='refund' THEN
  SELECT * INTO o FROM public.coin_orders WHERE id=NEW.order_id;
  IF NOT FOUND OR o.user_id<>NEW.user_id OR NEW.reference<>o.id::text OR o.status<>'succeeded' OR NEW.amount<>-(o.coins+o.bonus) OR NOT EXISTS(SELECT 1 FROM public.coin_refunds WHERE order_id=o.id AND provider=o.provider) THEN RAISE EXCEPTION 'Remboursement sans preuve vérifiée'; END IF;
  -- The payment was taken back: the Coins leave the wallet even when already spent (the balance may become negative).
  RETURN NEW;
 ELSIF NEW.kind='test_reversal' THEN
  SELECT * INTO o FROM public.coin_orders WHERE id=NEW.order_id;
  IF NOT FOUND OR o.provider<>'optgateway_test' OR o.user_id<>NEW.user_id OR NEW.reference<>o.id::text OR o.status<>'succeeded' OR NEW.amount<>-(o.coins+o.bonus) THEN RAISE EXCEPTION 'Retrait réservé aux Coins d''un achat de test confirmé'; END IF;
  -- Sandbox Coins leave the wallet whole, even when already spent (the balance may become negative).
  RETURN NEW;
 ELSIF NEW.kind='gift' AND NEW.amount>=0 THEN RAISE EXCEPTION 'Débit cadeau invalide'; END IF;
 SELECT coalesce(sum(amount),0) INTO b FROM public.coin_ledger WHERE user_id=NEW.user_id;
 IF b+NEW.amount<0 THEN RAISE EXCEPTION 'Solde Coins insuffisant'; END IF;
 RETURN NEW;
END $function$;

-- Gift FIFO skips withdrawn test lots.
CREATE OR REPLACE FUNCTION public.gift_send(_gift uuid, _kind text, _target uuid, _expected_price bigint, _request uuid, _message text DEFAULT ''::text, _quantity integer DEFAULT 1)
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
 FOR lot IN SELECT o.*,v.id AS net_id,v.net_minor FROM public.coin_orders o LEFT JOIN public.coin_net_verifications v ON v.order_id=o.id WHERE o.user_id=u AND o.status='succeeded' AND NOT EXISTS(SELECT 1 FROM public.coin_ledger x WHERE x.order_id=o.id AND x.kind='test_reversal') ORDER BY o.created_at,o.id LOOP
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
