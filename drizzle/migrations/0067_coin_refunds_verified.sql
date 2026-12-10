CREATE TABLE public.coin_refunds (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 order_id uuid NOT NULL UNIQUE REFERENCES public.coin_orders(id),
 user_id uuid NOT NULL,
 provider text NOT NULL,
 external_reference text NOT NULL CHECK (length(btrim(external_reference)) BETWEEN 1 AND 160),
 event_id text NOT NULL CHECK (length(btrim(event_id)) BETWEEN 1 AND 160),
 source text NOT NULL DEFAULT '' CHECK (length(source) <= 80),
 reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 80),
 voided_at timestamptz,
 coins bigint NOT NULL CHECK (coins > 0),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE (provider, event_id)
);
ALTER TABLE public.coin_refunds ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.coin_refunds FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.coin_refunds TO service_role;
CREATE INDEX coin_refunds_user_idx ON public.coin_refunds (user_id, created_at DESC);
CREATE TRIGGER coin_refunds_immutable BEFORE UPDATE OR DELETE ON public.coin_refunds FOR EACH ROW EXECUTE FUNCTION public.coin_immutable();

CREATE OR REPLACE FUNCTION public.coin_guard_order()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
BEGIN
 IF ROW(NEW.id,NEW.user_id,NEW.price_id,NEW.channel_id,NEW.transaction_id,NEW.request_id,NEW.pack_name,NEW.coins,NEW.bonus,NEW.amount_minor,NEW.exponent,NEW.currency,NEW.country,NEW.provider,NEW.channel,NEW.created_at) IS DISTINCT FROM ROW(OLD.id,OLD.user_id,OLD.price_id,OLD.channel_id,OLD.transaction_id,OLD.request_id,OLD.pack_name,OLD.coins,OLD.bonus,OLD.amount_minor,OLD.exponent,OLD.currency,OLD.country,OLD.provider,OLD.channel,OLD.created_at) THEN RAISE EXCEPTION 'Conditions de l’achat immuables'; END IF;
 IF OLD.status='succeeded' AND NEW.status='refunded' THEN
  IF NEW.external_reference IS DISTINCT FROM OLD.external_reference OR NOT EXISTS(SELECT 1 FROM public.coin_refunds WHERE order_id=NEW.id AND external_reference=OLD.external_reference) THEN RAISE EXCEPTION 'Remboursement sans preuve vérifiée'; END IF;
  RETURN NEW;
 END IF;
 IF OLD.status IN ('succeeded','failed','cancelled','refunded') AND NEW.status<>OLD.status THEN RAISE EXCEPTION 'Achat clôturé'; END IF;
 IF NEW.status='succeeded' AND NOT EXISTS(SELECT 1 FROM public.coin_receipts WHERE order_id=NEW.id AND external_reference=NEW.external_reference) THEN RAISE EXCEPTION 'Confirmation sans preuve'; END IF;
 RETURN NEW;
END $function$;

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
 ELSIF NEW.kind='gift' AND NEW.amount>=0 THEN RAISE EXCEPTION 'Débit cadeau invalide'; END IF;
 SELECT coalesce(sum(amount),0) INTO b FROM public.coin_ledger WHERE user_id=NEW.user_id;
 IF b+NEW.amount<0 THEN RAISE EXCEPTION 'Solde Coins insuffisant'; END IF;
 RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.coin_refund_verified(_order uuid, _provider text, _reference text, _event text, _source text, _reason text, _voided_at timestamptz)
 RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO ''
AS $function$
DECLARE o public.coin_orders; r public.coin_receipts; BEGIN
 SELECT * INTO o FROM public.coin_orders WHERE id=_order FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Achat introuvable'; END IF;
 IF o.provider IS DISTINCT FROM _provider THEN RAISE EXCEPTION 'Achat incompatible'; END IF;
 IF o.status='refunded' THEN RETURN false; END IF;
 IF o.status<>'succeeded' THEN RAISE EXCEPTION 'Seul un achat confirmé peut être remboursé'; END IF;
 SELECT * INTO r FROM public.coin_receipts WHERE order_id=o.id;
 IF NOT FOUND OR r.provider IS DISTINCT FROM _provider OR r.external_reference IS DISTINCT FROM _reference THEN RAISE EXCEPTION 'Référence de paiement incompatible'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(o.user_id::text,42));
 INSERT INTO public.coin_refunds(order_id,user_id,provider,external_reference,event_id,source,reason,voided_at,coins)
 VALUES(o.id,o.user_id,_provider,_reference,_event,left(coalesce(_source,''),80),left(coalesce(_reason,''),80),_voided_at,o.coins+o.bonus);
 INSERT INTO public.coin_ledger(user_id,amount,kind,reference,order_id) VALUES(o.user_id,-(o.coins+o.bonus),'refund',o.id::text,o.id);
 UPDATE public.transactions SET status='refunded',updated_at=now() WHERE id=o.transaction_id;
 UPDATE public.coin_orders SET status='refunded',updated_at=now() WHERE id=o.id;
 RETURN true;
END $function$;
REVOKE ALL ON FUNCTION public.coin_refund_verified(uuid,text,text,text,text,text,timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.coin_refund_verified(uuid,text,text,text,text,text,timestamptz) TO service_role;

CREATE OR REPLACE FUNCTION public.gift_revenue_summary()
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 RETURN jsonb_build_object(
  'received',(SELECT coalesce(sum(quantity),0) FROM public.gift_sends WHERE recipient_id=auth.uid()),
  'sent',(SELECT coalesce(sum(quantity),0) FROM public.gift_sends WHERE sender_id=auth.uid()),
  'currencies',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT e.currency,e.exponent,sum(e.creator_minor)::text AS pending_minor FROM public.gift_earnings e JOIN public.coin_orders o ON o.id=e.order_id WHERE e.recipient_id=auth.uid() AND o.status<>'refunded' GROUP BY e.currency,e.exponent ORDER BY e.currency) x),'[]'::jsonb),
  'reversed',coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT e.currency,e.exponent,sum(e.creator_minor)::text AS pending_minor FROM public.gift_earnings e JOIN public.coin_orders o ON o.id=e.order_id WHERE e.recipient_id=auth.uid() AND o.status='refunded' GROUP BY e.currency,e.exponent ORDER BY e.currency) x),'[]'::jsonb),
  'origins',coalesce((SELECT jsonb_agg(to_jsonb(o)) FROM (SELECT target_kind AS kind,sum(quantity) AS gifts,sum(coins_spent)::text AS coins FROM public.gift_sends WHERE recipient_id=auth.uid() GROUP BY target_kind ORDER BY target_kind) o),'[]'::jsonb),
  'origin_currencies',coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM (SELECT s.target_kind AS kind,e.currency,e.exponent,sum(e.creator_minor)::text AS pending_minor FROM public.gift_earnings e JOIN public.gift_sends s ON s.id=e.send_id JOIN public.coin_orders o ON o.id=e.order_id WHERE e.recipient_id=auth.uid() AND o.status<>'refunded' GROUP BY s.target_kind,e.currency,e.exponent ORDER BY s.target_kind,e.currency) c),'[]'::jsonb));
END $function$;