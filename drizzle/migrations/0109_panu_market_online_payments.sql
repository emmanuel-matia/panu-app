ALTER TABLE public.market_settings ADD COLUMN online_enabled boolean NOT NULL DEFAULT false;

CREATE TABLE public.market_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.market_orders(id) ON DELETE RESTRICT,
  buyer_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  provider text NOT NULL CHECK (provider IN ('optgateway','optgateway_test')),
  session_id text, session_url text,
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  currency text NOT NULL, exponent integer NOT NULL DEFAULT 2,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','succeeded','failed','cancelled','refunded')),
  external_reference text,
  paid_at timestamptz, refunded_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX market_payments_open_idx ON public.market_payments (order_id) WHERE status IN ('pending','processing');
CREATE UNIQUE INDEX market_payments_paid_idx ON public.market_payments (order_id) WHERE status IN ('succeeded','refunded');
CREATE UNIQUE INDEX market_payments_reference_idx ON public.market_payments (provider, external_reference) WHERE external_reference IS NOT NULL;
CREATE INDEX market_payments_order_idx ON public.market_payments (order_id, created_at DESC);
CREATE INDEX market_payments_buyer_idx ON public.market_payments (buyer_id);
GRANT ALL ON public.market_payments TO service_role;
ALTER TABLE public.market_payments ENABLE ROW LEVEL SECURITY;

-- Mode dans lequel ce compte peut payer une commande du Market : réel si le fondateur a ouvert le Market ET les paiements réels, sinon test pour le fondateur et ses testeurs.
CREATE FUNCTION public.market_pay_mode(_uid uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT CASE WHEN _uid IS NULL THEN NULL
    WHEN m.online_enabled AND public.payment_access(_uid) IS NOT NULL THEN public.payment_access(_uid)
    WHEN public.payment_test_access(_uid) THEN 'test' END
  FROM market_settings m WHERE m.id
$$;
CREATE FUNCTION public.market_pay_access() RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$ SELECT public.market_pay_mode(auth.uid()) $$;

-- Commande avec paiement en ligne : même transaction que la création des commandes.
CREATE FUNCTION public.market_checkout_online(_p jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member(); res jsonb; ids uuid[];
BEGIN
  IF public.market_pay_mode(v) IS NULL THEN RAISE EXCEPTION 'Le paiement en ligne n''est pas ouvert pour le moment'; END IF;
  res := public.market_checkout(_p);
  ids := ARRAY(SELECT (x->>'id')::uuid FROM jsonb_array_elements(res) x);
  IF EXISTS (SELECT 1 FROM market_orders WHERE id = ANY (ids) AND currency <> 'USD') THEN RAISE EXCEPTION 'Le paiement en ligne est disponible en dollars uniquement : choisissez le paiement à la livraison pour les boutiques en francs congolais'; END IF;
  IF EXISTS (SELECT 1 FROM market_orders WHERE id = ANY (ids) AND total_minor < 100) THEN RAISE EXCEPTION 'Le paiement en ligne commence à 1 $ par commande'; END IF;
  UPDATE market_orders SET status = 'payment_pending', payment_method = 'online' WHERE id = ANY (ids) AND buyer_id = v;
  UPDATE market_order_events SET status = 'payment_pending' WHERE order_id = ANY (ids);
  RETURN res;
END $$;

CREATE FUNCTION public.market_pay_begin(_order uuid, _uid uuid, _provider text) RETURNS public.market_payments LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE o market_orders%ROWTYPE; r market_payments%ROWTYPE; mode text := public.market_pay_mode(_uid);
BEGIN
  SELECT * INTO o FROM market_orders WHERE id = _order FOR UPDATE;
  IF NOT FOUND OR o.buyer_id IS DISTINCT FROM _uid THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF o.status <> 'payment_pending' OR o.payment_method <> 'online' OR o.paid_at IS NOT NULL THEN RAISE EXCEPTION 'Cette commande n''attend pas de paiement'; END IF;
  IF mode IS NULL OR _provider IS DISTINCT FROM (CASE WHEN mode = 'live' THEN 'optgateway' ELSE 'optgateway_test' END) THEN RAISE EXCEPTION 'Le paiement en ligne n''est pas ouvert pour le moment'; END IF;
  IF o.currency <> 'USD' OR o.total_minor < 100 THEN RAISE EXCEPTION 'Cette commande ne peut pas être payée en ligne'; END IF;
  SELECT * INTO r FROM market_payments WHERE order_id = _order AND status IN ('pending', 'processing');
  IF FOUND THEN
    IF r.provider <> _provider THEN RAISE EXCEPTION 'Un paiement est déjà en cours pour cette commande'; END IF;
    RETURN r;
  END IF;
  INSERT INTO market_payments (order_id, buyer_id, provider, amount_minor, currency) VALUES (_order, _uid, _provider, o.total_minor, o.currency) RETURNING * INTO r;
  RETURN r;
END $$;

CREATE FUNCTION public.market_pay_session(_id uuid, _session_id text, _url text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE market_payments SET session_id = _session_id, session_url = _url, updated_at = now() WHERE id = _id AND status = 'pending' AND session_id IS NULL
$$;

CREATE FUNCTION public.market_pay_state(_id uuid, _provider text, _state text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF _state NOT IN ('pending', 'processing', 'failed', 'cancelled') THEN RAISE EXCEPTION 'État invalide'; END IF;
  UPDATE market_payments SET status = _state, updated_at = now() WHERE id = _id AND provider = _provider AND status IN ('pending', 'processing');
END $$;

-- Seul écrivain de « Payée » : appelé par le serveur après lecture du paiement chez le prestataire.
CREATE FUNCTION public.market_pay_settle(_id uuid, _provider text, _reference text, _amount_minor bigint, _currency text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r market_payments%ROWTYPE; o market_orders%ROWTYPE;
BEGIN
  SELECT * INTO r FROM market_payments WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Paiement introuvable'; END IF;
  IF r.provider <> _provider OR r.amount_minor <> _amount_minor OR r.currency <> _currency OR coalesce(btrim(_reference), '') = '' THEN RAISE EXCEPTION 'Preuve de paiement incompatible'; END IF;
  IF r.status IN ('succeeded', 'refunded') THEN
    IF r.external_reference <> btrim(_reference) THEN RAISE EXCEPTION 'Référence de paiement incompatible'; END IF;
    RETURN false;
  END IF;
  SELECT * INTO o FROM market_orders WHERE id = r.order_id FOR UPDATE;
  IF o.total_minor <> r.amount_minor OR o.currency <> r.currency THEN RAISE EXCEPTION 'Le paiement ne correspond pas à la commande'; END IF;
  UPDATE market_payments SET status = 'succeeded', external_reference = btrim(_reference), paid_at = now(), updated_at = now() WHERE id = _id;
  IF o.status = 'payment_pending' THEN
    UPDATE market_orders SET status = 'paid', paid_at = now(), updated_at = now() WHERE id = o.id;
    INSERT INTO market_order_events (order_id, status, note) VALUES (o.id, 'paid', CASE WHEN _provider = 'optgateway_test' THEN 'Paiement de test confirmé par OPTGateway' ELSE 'Paiement confirmé par OPTGateway' END);
  ELSE
    UPDATE market_orders SET paid_at = now(), updated_at = now() WHERE id = o.id;
    INSERT INTO market_order_events (order_id, status, note) VALUES (o.id, o.status, 'Paiement reçu alors que la commande n''attendait plus de paiement : remboursement à traiter par PANU');
  END IF;
  RETURN true;
END $$;

CREATE FUNCTION public.market_pay_refund(_id uuid, _provider text, _reference text) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r market_payments%ROWTYPE;
BEGIN
  SELECT * INTO r FROM market_payments WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR r.provider <> _provider OR r.external_reference IS DISTINCT FROM _reference THEN RAISE EXCEPTION 'Preuve de remboursement incompatible'; END IF;
  IF r.status = 'refunded' THEN RETURN false; END IF;
  IF r.status <> 'succeeded' THEN RAISE EXCEPTION 'Ce paiement n''a pas été confirmé'; END IF;
  UPDATE market_payments SET status = 'refunded', refunded_at = now(), updated_at = now() WHERE id = _id;
  UPDATE market_orders SET status = 'refunded', updated_at = now() WHERE id = r.order_id;
  INSERT INTO market_order_events (order_id, status, note) VALUES (r.order_id, 'refunded', 'Remboursement confirmé par OPTGateway');
  RETURN true;
END $$;

-- Annulation : ajoute les commandes en attente de paiement (jamais pendant qu'un paiement est en cours).
CREATE OR REPLACE FUNCTION public.market_order_action(_id uuid, _action text, _note text DEFAULT '') RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := public.market_member(); o market_orders%ROWTYPE; nxt text; note text := left(btrim(coalesce(_note, '')), 300); it record;
BEGIN
  SELECT * INTO o FROM market_orders WHERE id = _id FOR UPDATE;
  IF NOT FOUND OR (o.buyer_id IS DISTINCT FROM v AND o.seller_id IS DISTINCT FROM v) THEN RAISE EXCEPTION 'Commande introuvable'; END IF;
  IF o.seller_id = v THEN
    nxt := CASE WHEN _action = 'confirm' AND o.status IN ('pending', 'paid') THEN 'confirmed'
                WHEN _action = 'prepare' AND o.status = 'confirmed' THEN 'preparing'
                WHEN _action = 'ship' AND o.status IN ('confirmed', 'preparing') THEN 'shipped'
                WHEN _action = 'cancel' AND o.paid_at IS NULL AND (o.status IN ('pending', 'confirmed', 'preparing') OR (o.status = 'payment_pending' AND o.created_at < now() - interval '24 hours')) THEN 'cancelled' END;
    IF _action = 'cancel' AND nxt IS NOT NULL AND length(note) < 4 THEN RAISE EXCEPTION 'Indiquez le motif de l''annulation'; END IF;
  ELSE
    nxt := CASE WHEN _action = 'cancel' AND o.status IN ('pending', 'payment_pending') AND o.paid_at IS NULL THEN 'cancelled'
                WHEN _action = 'receive' AND o.status = 'shipped' THEN 'delivered' END;
  END IF;
  IF nxt IS NULL THEN RAISE EXCEPTION 'Cette action n''est pas possible pour cette commande'; END IF;
  IF nxt = 'cancelled' AND EXISTS (SELECT 1 FROM market_payments WHERE order_id = _id AND status IN ('pending', 'processing') AND session_id IS NOT NULL AND created_at > now() - interval '40 minutes') THEN
    RAISE EXCEPTION 'Un paiement est en cours pour cette commande : réessayez dans quelques minutes';
  END IF;
  IF nxt = 'cancelled' THEN
    UPDATE market_payments SET status = 'cancelled', updated_at = now() WHERE order_id = _id AND status IN ('pending', 'processing');
    FOR it IN SELECT product_id, variant_id, quantity FROM market_order_items WHERE order_id = _id ORDER BY product_id LOOP
      IF it.variant_id IS NOT NULL THEN UPDATE market_product_variants SET stock = stock + it.quantity WHERE id = it.variant_id; END IF;
      UPDATE market_products SET stock = stock + it.quantity WHERE id = it.product_id AND (it.variant_id IS NULL OR EXISTS (SELECT 1 FROM market_product_variants WHERE id = it.variant_id));
    END LOOP;
  END IF;
  UPDATE market_orders SET status = nxt, updated_at = now(), tracking = CASE WHEN nxt = 'shipped' THEN note ELSE tracking END,
    received_at = CASE WHEN nxt = 'delivered' THEN now() ELSE received_at END WHERE id = _id;
  INSERT INTO market_order_events (order_id, status, actor_id, note) VALUES (_id, nxt, v, note);
  RETURN public.market_order_json(_id);
END $$;

-- Revenus du vendeur : uniquement les commandes payées en ligne et confirmées par le prestataire en mode réel.
CREATE FUNCTION public.market_seller_revenue() RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'confirmed', coalesce(sum(o.total_minor - o.commission_minor) FILTER (WHERE p.provider = 'optgateway'), 0),
    'commission', coalesce(sum(o.commission_minor) FILTER (WHERE p.provider = 'optgateway'), 0),
    'orders', count(*) FILTER (WHERE p.provider = 'optgateway'),
    'test_orders', count(*) FILTER (WHERE p.provider = 'optgateway_test'))
  FROM market_orders o JOIN market_payments p ON p.order_id = o.id AND p.status = 'succeeded'
  WHERE o.seller_id = auth.uid() AND o.status NOT IN ('cancelled', 'refunded')
$$;

CREATE FUNCTION public.market_admin_payments() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  RETURN jsonb_build_object(
    'online_enabled', (SELECT online_enabled FROM market_settings WHERE id),
    'gateway', public.payment_gateway_state(),
    'live', (SELECT jsonb_build_object('collected', coalesce(sum(p.amount_minor), 0), 'commission', coalesce(sum(o.commission_minor), 0), 'count', count(*))
      FROM market_payments p JOIN market_orders o ON o.id = p.order_id WHERE p.status = 'succeeded' AND p.provider = 'optgateway' AND o.status NOT IN ('cancelled', 'refunded')),
    'rows', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'order', o.number, 'store', o.store_name, 'buyer', b.username, 'amount', p.amount_minor, 'currency', p.currency,
        'status', p.status, 'test', p.provider = 'optgateway_test', 'reference', p.external_reference, 'commission', o.commission_minor, 'created_at', p.created_at, 'paid_at', p.paid_at) ORDER BY p.created_at DESC), '[]')
      FROM (SELECT * FROM market_payments ORDER BY created_at DESC LIMIT 300) p JOIN market_orders o ON o.id = p.order_id LEFT JOIN profiles b ON b.id = p.buyer_id));
END $$;

CREATE FUNCTION public.market_admin_online(_on boolean) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v uuid := auth.uid();
BEGIN
  IF NOT public.is_founder(v) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF _on IS NULL THEN RAISE EXCEPTION 'Choix invalide'; END IF;
  UPDATE market_settings SET online_enabled = _on, updated_at = now(), updated_by = v WHERE id;
  INSERT INTO admin_audit_log (actor_id, action, details) VALUES (v, CASE WHEN _on THEN 'market_online_payments_opened' ELSE 'market_online_payments_closed' END, '{}'::jsonb);
END $$;

REVOKE ALL ON FUNCTION public.market_pay_mode(uuid), public.market_pay_access(), public.market_checkout_online(jsonb), public.market_pay_begin(uuid, uuid, text), public.market_pay_session(uuid, text, text),
  public.market_pay_state(uuid, text, text), public.market_pay_settle(uuid, text, text, bigint, text), public.market_pay_refund(uuid, text, text),
  public.market_seller_revenue(), public.market_admin_payments(), public.market_admin_online(boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.market_pay_mode(uuid), public.market_pay_begin(uuid, uuid, text), public.market_pay_session(uuid, text, text),
  public.market_pay_state(uuid, text, text), public.market_pay_settle(uuid, text, text, bigint, text), public.market_pay_refund(uuid, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.market_pay_access(), public.market_checkout_online(jsonb), public.market_seller_revenue(), public.market_admin_payments(), public.market_admin_online(boolean) TO authenticated, service_role;