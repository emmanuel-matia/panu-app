CREATE TABLE public.payout_minimums (
  currency text PRIMARY KEY CHECK (currency ~ '^[A-Z]{3}$'),
  exponent integer NOT NULL CHECK (exponent BETWEEN 0 AND 3),
  minimum_minor bigint NOT NULL CHECK (minimum_minor > 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT ALL ON public.payout_minimums TO service_role;
ALTER TABLE public.payout_minimums ENABLE ROW LEVEL SECURITY;
INSERT INTO public.payout_minimums(currency, exponent, minimum_minor) VALUES ('USD', 2, 2000);

CREATE TABLE public.payout_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id),
  request_id uuid NOT NULL,
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  exponent integer NOT NULL CHECK (exponent BETWEEN 0 AND 3),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  method text NOT NULL CHECK (method IN ('mobile_money','aggregator','bank_transfer','other')),
  provider text NOT NULL CHECK (length(provider) BETWEEN 2 AND 60),
  country text NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  holder text NOT NULL CHECK (length(holder) BETWEEN 2 AND 120),
  account text NOT NULL CHECK (length(account) BETWEEN 4 AND 120),
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','paid','rejected','cancelled')),
  payment_reference text,
  decision_note text NOT NULL DEFAULT '',
  decided_by uuid,
  decided_at timestamptz,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, request_id),
  CHECK ((status = 'paid') = (paid_at IS NOT NULL AND payment_reference IS NOT NULL))
);
CREATE INDEX payout_requests_user_idx ON public.payout_requests (user_id, created_at DESC);
CREATE INDEX payout_requests_status_idx ON public.payout_requests (status, created_at);
CREATE UNIQUE INDEX payout_requests_one_open_idx ON public.payout_requests (user_id, currency) WHERE status IN ('requested','approved');
CREATE UNIQUE INDEX payout_requests_reference_idx ON public.payout_requests (payment_reference) WHERE payment_reference IS NOT NULL;
GRANT SELECT ON public.payout_requests TO authenticated;
GRANT ALL ON public.payout_requests TO service_role;
ALTER TABLE public.payout_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Creators read their own payout requests" ON public.payout_requests FOR SELECT TO authenticated USING (auth.uid() = user_id);

-- Verified net creator earnings (refunded purchases excluded) minus every amount already requested, approved or paid.
CREATE FUNCTION public.payout_balances(_user uuid) RETURNS TABLE(currency text, exponent integer, earned_minor bigint, reserved_minor bigint, paid_minor bigint, available_minor bigint, minimum_minor bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  WITH earned AS (
    SELECT e.currency, e.exponent, sum(e.creator_minor)::bigint AS earned
    FROM public.gift_earnings e JOIN public.coin_orders o ON o.id = e.order_id
    WHERE e.recipient_id = _user AND o.status <> 'refunded' GROUP BY e.currency, e.exponent
  ), used AS (
    SELECT r.currency, r.exponent,
      coalesce(sum(r.amount_minor) FILTER (WHERE r.status IN ('requested','approved')),0)::bigint AS reserved,
      coalesce(sum(r.amount_minor) FILTER (WHERE r.status = 'paid'),0)::bigint AS paid
    FROM public.payout_requests r WHERE r.user_id = _user GROUP BY r.currency, r.exponent
  )
  SELECT coalesce(e.currency,u.currency), coalesce(e.exponent,u.exponent), coalesce(e.earned,0), coalesce(u.reserved,0), coalesce(u.paid,0),
    coalesce(e.earned,0) - coalesce(u.reserved,0) - coalesce(u.paid,0),
    (SELECT m.minimum_minor FROM public.payout_minimums m WHERE m.currency = coalesce(e.currency,u.currency) AND m.exponent = coalesce(e.exponent,u.exponent))
  FROM earned e FULL JOIN used u ON u.currency = e.currency AND u.exponent = e.exponent
  ORDER BY 1
$$;
REVOKE ALL ON FUNCTION public.payout_balances(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payout_balances(uuid) TO service_role;

CREATE FUNCTION public.payout_summary() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid();
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN jsonb_build_object(
    'balances', coalesce((SELECT jsonb_agg(jsonb_build_object('currency',b.currency,'exponent',b.exponent,'earned_minor',b.earned_minor::text,'reserved_minor',b.reserved_minor::text,'paid_minor',b.paid_minor::text,'available_minor',b.available_minor::text,'minimum_minor',b.minimum_minor::text)) FROM public.payout_balances(u) b),'[]'::jsonb),
    'minimums', coalesce((SELECT jsonb_agg(jsonb_build_object('currency',m.currency,'exponent',m.exponent,'minimum_minor',m.minimum_minor::text) ORDER BY m.currency) FROM public.payout_minimums m),'[]'::jsonb),
    'requests', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (SELECT r.id, r.currency, r.exponent, r.amount_minor::text AS amount_minor, r.method, r.provider, r.country, r.holder, r.account, r.status, r.payment_reference, r.decision_note, r.created_at, r.decided_at, r.paid_at FROM public.payout_requests r WHERE r.user_id = u ORDER BY r.created_at DESC LIMIT 50) x),'[]'::jsonb));
END $$;

CREATE FUNCTION public.payout_request(_request uuid, _currency text, _amount_minor bigint, _method text, _provider text, _country text, _holder text, _account text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); r public.payout_requests; b record;
  prov text := btrim(coalesce(_provider,'')); hold text := btrim(coalesce(_holder,'')); acc text := btrim(coalesce(_account,'')); ctry text := upper(btrim(coalesce(_country,'')));
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = u AND deactivated_at IS NULL) THEN RAISE EXCEPTION 'Compte indisponible'; END IF;
  IF _request IS NULL OR _amount_minor IS NULL OR _amount_minor <= 0 THEN RAISE EXCEPTION 'Demande invalide'; END IF;
  IF _method IS NULL OR _method NOT IN ('mobile_money','aggregator','bank_transfer','other') THEN RAISE EXCEPTION 'Méthode de retrait invalide'; END IF;
  IF length(prov) NOT BETWEEN 2 AND 60 THEN RAISE EXCEPTION 'Indiquez le service de paiement (2 à 60 caractères)'; END IF;
  IF ctry !~ '^[A-Z]{2}$' THEN RAISE EXCEPTION 'Pays invalide'; END IF;
  IF length(hold) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'Indiquez le nom du titulaire du compte'; END IF;
  IF length(acc) NOT BETWEEN 4 AND 120 THEN RAISE EXCEPTION 'Indiquez le numéro ou l’identifiant du compte'; END IF;
  -- Same lock as gift_send / refunds would be user-scoped; a dedicated key serialises this creator's payout moves.
  PERFORM pg_advisory_xact_lock(hashtextextended(u::text, 77));
  SELECT * INTO r FROM public.payout_requests WHERE user_id = u AND request_id = _request;
  IF FOUND THEN RETURN jsonb_build_object('id', r.id, 'duplicate', true); END IF;
  SELECT * INTO b FROM public.payout_balances(u) x WHERE x.currency = _currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucun revenu disponible dans cette devise'; END IF;
  IF b.minimum_minor IS NULL THEN RAISE EXCEPTION 'Les retraits ne sont pas encore ouverts dans cette devise'; END IF;
  IF _amount_minor < b.minimum_minor THEN RAISE EXCEPTION 'Montant inférieur au minimum de retrait'; END IF;
  IF EXISTS (SELECT 1 FROM public.payout_requests WHERE user_id = u AND currency = _currency AND status IN ('requested','approved')) THEN RAISE EXCEPTION 'Une demande de retrait est déjà en cours'; END IF;
  IF _amount_minor > b.available_minor THEN RAISE EXCEPTION 'Montant supérieur à vos revenus disponibles'; END IF;
  INSERT INTO public.payout_requests(user_id, request_id, currency, exponent, amount_minor, method, provider, country, holder, account)
    VALUES (u, _request, _currency, b.exponent, _amount_minor, _method, prov, ctry, hold, acc) RETURNING * INTO r;
  RETURN jsonb_build_object('id', r.id, 'duplicate', false);
END $$;

CREATE FUNCTION public.payout_cancel(_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); r public.payout_requests;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  SELECT * INTO r FROM public.payout_requests WHERE id = _id AND user_id = u FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  IF r.status <> 'requested' THEN RAISE EXCEPTION 'Cette demande ne peut plus être annulée'; END IF;
  UPDATE public.payout_requests SET status = 'cancelled', updated_at = now() WHERE id = r.id;
  RETURN jsonb_build_object('id', r.id);
END $$;

CREATE FUNCTION public.payout_admin_list() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
    SELECT r.id, r.user_id, p.username, p.display_name, r.currency, r.exponent, r.amount_minor::text AS amount_minor, r.method, r.provider, r.country, r.holder, r.account,
      r.status, r.payment_reference, r.decision_note, r.created_at, r.decided_at, r.paid_at,
      (SELECT b.earned_minor::text FROM public.payout_balances(r.user_id) b WHERE b.currency = r.currency) AS earned_minor,
      (SELECT b.paid_minor::text FROM public.payout_balances(r.user_id) b WHERE b.currency = r.currency) AS paid_minor
    FROM public.payout_requests r JOIN public.profiles p ON p.id = r.user_id
    ORDER BY (r.status IN ('requested','approved')) DESC, r.created_at DESC LIMIT 200) x), '[]'::jsonb);
END $$;

CREATE FUNCTION public.payout_admin_decide(_id uuid, _action text, _reference text DEFAULT '', _note text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid(); r public.payout_requests; b record; ref text := btrim(coalesce(_reference,'')); note text := btrim(coalesce(_note,'')); nxt text;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF _action IS NULL OR _action NOT IN ('approve','reject','pay') THEN RAISE EXCEPTION 'Décision invalide'; END IF;
  IF length(note) > 300 THEN RAISE EXCEPTION 'Note trop longue'; END IF;
  SELECT user_id INTO a FROM public.payout_requests WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(a::text, 77));
  SELECT * INTO r FROM public.payout_requests WHERE id = _id FOR UPDATE;
  a := auth.uid();
  IF _action = 'approve' THEN
    IF r.status <> 'requested' THEN RAISE EXCEPTION 'Cette demande a déjà été traitée'; END IF;
    nxt := 'approved';
  ELSIF _action = 'reject' THEN
    IF r.status NOT IN ('requested','approved') THEN RAISE EXCEPTION 'Cette demande a déjà été traitée'; END IF;
    IF length(note) < 4 THEN RAISE EXCEPTION 'Indiquez le motif du refus'; END IF;
    nxt := 'rejected';
  ELSE
    IF r.status <> 'approved' THEN RAISE EXCEPTION 'Approuvez la demande avant de la marquer payée'; END IF;
    IF length(ref) NOT BETWEEN 4 AND 160 THEN RAISE EXCEPTION 'Référence du versement requise (4 à 160 caractères)'; END IF;
    IF EXISTS (SELECT 1 FROM public.payout_requests WHERE payment_reference = ref) THEN RAISE EXCEPTION 'Cette référence de versement a déjà servi'; END IF;
    nxt := 'paid';
  END IF;
  IF nxt IN ('approved','paid') THEN
    -- Earnings can shrink after the request (refunded purchase): never approve or pay beyond what is still earned.
    SELECT * INTO b FROM public.payout_balances(r.user_id) x WHERE x.currency = r.currency;
    IF NOT FOUND OR b.available_minor < 0 THEN RAISE EXCEPTION 'Les revenus du créateur ne couvrent plus cette demande (achat remboursé)'; END IF;
  END IF;
  UPDATE public.payout_requests SET status = nxt, decision_note = note, decided_by = a, decided_at = now(), updated_at = now(),
    payment_reference = CASE WHEN nxt = 'paid' THEN ref ELSE payment_reference END, paid_at = CASE WHEN nxt = 'paid' THEN now() ELSE paid_at END
    WHERE id = r.id;
  INSERT INTO public.admin_audit_log(actor_id, action, target_user_id, details)
    VALUES (a, 'payout_' || nxt, r.user_id, jsonb_build_object('request', r.id, 'amount_minor', r.amount_minor, 'currency', r.currency, 'method', r.method, 'provider', r.provider, 'reference', NULLIF(ref,''), 'note', note));
  RETURN jsonb_build_object('id', r.id, 'status', nxt);
END $$;

REVOKE ALL ON FUNCTION public.payout_summary() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.payout_request(uuid,text,bigint,text,text,text,text,text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.payout_cancel(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.payout_admin_list() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.payout_admin_decide(uuid,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payout_summary() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.payout_request(uuid,text,bigint,text,text,text,text,text) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.payout_cancel(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.payout_admin_list() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.payout_admin_decide(uuid,text,text,text) TO authenticated, service_role;