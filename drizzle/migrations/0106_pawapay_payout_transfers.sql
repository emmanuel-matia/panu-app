ALTER TABLE public.payout_requests DROP CONSTRAINT payout_requests_status_check;
ALTER TABLE public.payout_requests ADD CONSTRAINT payout_requests_status_check CHECK (status = ANY (ARRAY['requested','approved','blocked','processing','paid','rejected','cancelled','failed']));

ALTER TABLE public.payout_rules
  ADD COLUMN paused boolean NOT NULL DEFAULT false,
  ADD COLUMN paused_note text NOT NULL DEFAULT '',
  ADD COLUMN paused_at timestamptz,
  ADD COLUMN paused_by uuid;

CREATE TABLE public.payout_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid REFERENCES public.payout_requests(id),
  environment text NOT NULL CHECK (environment IN ('production','sandbox')),
  operator text NOT NULL CHECK (operator ~ '^[A-Z0-9_]{3,40}$'),
  phone text NOT NULL CHECK (phone ~ '^[0-9]{9,15}$'),
  amount text NOT NULL CHECK (amount ~ '^[0-9]+(\.[0-9]{1,3})?$'),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created','accepted','processing','completed','failed')),
  provider_status text NOT NULL DEFAULT '',
  provider_transaction_id text,
  failure_code text,
  failure_message text,
  created_by uuid NOT NULL REFERENCES public.profiles(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  CONSTRAINT payout_transfers_env_check CHECK ((request_id IS NULL) = (environment = 'sandbox'))
);
CREATE UNIQUE INDEX payout_transfers_request_idx ON public.payout_transfers (request_id) WHERE request_id IS NOT NULL;
CREATE INDEX payout_transfers_created_idx ON public.payout_transfers (created_at DESC);
CREATE INDEX payout_transfers_created_by_idx ON public.payout_transfers (created_by);
REVOKE ALL ON public.payout_transfers FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.payout_transfers TO service_role;
ALTER TABLE public.payout_transfers ENABLE ROW LEVEL SECURITY;

-- Suspension générale des retraits par le fondateur.
CREATE FUNCTION public.payout_pause_set(_paused boolean, _note text DEFAULT '')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE a uuid := auth.uid(); note text := btrim(coalesce(_note,''));
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF _paused IS NULL THEN RAISE EXCEPTION 'Choix invalide'; END IF;
  IF _paused AND length(note) NOT BETWEEN 4 AND 300 THEN RAISE EXCEPTION 'Indiquez le motif de la suspension (4 à 300 caractères)'; END IF;
  UPDATE public.payout_rules SET paused = _paused, paused_note = CASE WHEN _paused THEN note ELSE '' END, paused_at = CASE WHEN _paused THEN now() ELSE NULL END, paused_by = CASE WHEN _paused THEN a ELSE NULL END, updated_at = now() WHERE id;
  INSERT INTO public.admin_audit_log(actor_id, action, details) VALUES (a, CASE WHEN _paused THEN 'payouts_paused' ELSE 'payouts_resumed' END, jsonb_build_object('note', note));
  RETURN jsonb_build_object('paused', _paused, 'note', CASE WHEN _paused THEN note ELSE '' END);
END $f$;
REVOKE ALL ON FUNCTION public.payout_pause_set(boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payout_pause_set(boolean, text) TO authenticated, service_role;

CREATE FUNCTION public.payout_pause_state()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $f$
  SELECT jsonb_build_object('paused', k.paused, 'note', k.paused_note, 'at', k.paused_at) FROM public.payout_rules k WHERE k.id
$f$;
REVOKE ALL ON FUNCTION public.payout_pause_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payout_pause_state() TO authenticated, service_role;

CREATE FUNCTION public.payout_requests_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM public.payout_rules k WHERE k.id AND k.paused) THEN RAISE EXCEPTION 'Les retraits sont suspendus temporairement par PANU. Réessayez plus tard.'; END IF;
    RETURN NEW;
  END IF;
  -- Tant que pawaPay n'a pas donné l'issue du versement, la demande reste « en cours » : ni refus ni paiement manuel.
  IF OLD.status = 'processing' AND NEW.status <> 'processing'
     AND EXISTS (SELECT 1 FROM public.payout_transfers t WHERE t.request_id = OLD.id AND t.status NOT IN ('completed','failed')) THEN
    RAISE EXCEPTION 'Un versement pawaPay est en cours pour cette demande : attendez sa confirmation';
  END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.payout_requests_guard() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER payout_requests_guard BEFORE INSERT OR UPDATE OF status ON public.payout_requests FOR EACH ROW EXECUTE FUNCTION public.payout_requests_guard();

-- Le fondateur lance le versement d'une demande approuvée : la ligne de suivi est créée AVANT l'appel à pawaPay.
CREATE FUNCTION public.payout_transfer_begin(_request uuid, _environment text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE a uuid := auth.uid(); owner uuid; r public.payout_requests; t public.payout_transfers; b record; amt text; ph text;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF _environment IS DISTINCT FROM 'production' THEN RAISE EXCEPTION 'Aucun versement réel n’est possible avec une clé pawaPay de test'; END IF;
  IF EXISTS (SELECT 1 FROM public.payout_rules k WHERE k.id AND k.paused) THEN RAISE EXCEPTION 'Les retraits sont suspendus : réactivez-les avant d’envoyer un versement'; END IF;
  SELECT user_id INTO owner FROM public.payout_requests WHERE id = _request;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(owner::text, 77));
  SELECT * INTO r FROM public.payout_requests WHERE id = _request FOR UPDATE;
  SELECT * INTO t FROM public.payout_transfers WHERE request_id = r.id;
  IF FOUND THEN
    IF t.status <> 'created' THEN RAISE EXCEPTION 'Un versement pawaPay existe déjà pour cette demande'; END IF;
    RETURN jsonb_build_object('transfer', t.id, 'amount', t.amount, 'currency', t.currency, 'operator', t.operator, 'phone', t.phone, 'duplicate', true);
  END IF;
  IF r.status <> 'approved' THEN RAISE EXCEPTION 'Approuvez la demande avant d’envoyer le versement'; END IF;
  IF r.method <> 'mobile_money' OR r.provider !~ '^[A-Z0-9_]{3,40}$' THEN RAISE EXCEPTION 'Cette demande ne passe pas par un opérateur pawaPay : payez-la à la main'; END IF;
  ph := regexp_replace(r.account, '[^0-9]', '', 'g');
  IF ph !~ '^[0-9]{9,15}$' THEN RAISE EXCEPTION 'Numéro du bénéficiaire invalide'; END IF;
  SELECT * INTO b FROM public.payout_balances(r.user_id) x WHERE x.currency = r.currency;
  IF NOT FOUND OR b.available_minor < 0 THEN RAISE EXCEPTION 'Les revenus disponibles du créateur ne couvrent plus cette demande'; END IF;
  amt := CASE WHEN r.exponent = 0 THEN r.amount_minor::text ELSE trim(to_char(r.amount_minor::numeric / power(10, r.exponent), 'FM999999999999990.' || repeat('0', r.exponent))) END;
  INSERT INTO public.payout_transfers(request_id, environment, operator, phone, amount, currency, created_by)
    VALUES (r.id, 'production', r.provider, ph, amt, r.currency, a) RETURNING * INTO t;
  UPDATE public.payout_requests SET status = 'processing', decided_by = a, decided_at = now(), updated_at = now() WHERE id = r.id;
  INSERT INTO public.admin_audit_log(actor_id, action, target_user_id, details)
    VALUES (a, 'payout_transfer_started', r.user_id, jsonb_build_object('request', r.id, 'transfer', t.id, 'amount', amt, 'currency', r.currency, 'operator', r.provider));
  RETURN jsonb_build_object('transfer', t.id, 'amount', t.amount, 'currency', t.currency, 'operator', t.operator, 'phone', t.phone, 'duplicate', false);
END $f$;
REVOKE ALL ON FUNCTION public.payout_transfer_begin(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payout_transfer_begin(uuid, text) TO authenticated, service_role;

-- Essai du fondateur dans l'environnement de test de pawaPay : jamais lié à une demande.
CREATE FUNCTION public.payout_transfer_test_begin(_operator text, _phone text, _amount text, _currency text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE a uuid := auth.uid(); t public.payout_transfers;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  INSERT INTO public.payout_transfers(request_id, environment, operator, phone, amount, currency, created_by)
    VALUES (NULL, 'sandbox', _operator, _phone, _amount, _currency, a) RETURNING * INTO t;
  RETURN jsonb_build_object('transfer', t.id, 'amount', t.amount, 'currency', t.currency, 'operator', t.operator, 'phone', t.phone, 'duplicate', false);
END $f$;
REVOKE ALL ON FUNCTION public.payout_transfer_test_begin(text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payout_transfer_test_begin(text, text, text, text) TO authenticated, service_role;

-- Seul le serveur applique un statut reçu de pawaPay (réponse, vérification ou notification signée).
CREATE FUNCTION public.payout_transfer_apply(_id uuid, _environment text, _status text, _amount text DEFAULT NULL, _currency text DEFAULT NULL, _provider_tx text DEFAULT NULL, _failure_code text DEFAULT NULL, _failure_message text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE t public.payout_transfers; r public.payout_requests; owner uuid; nxt text; ref text;
BEGIN
  SELECT q.user_id INTO owner FROM public.payout_transfers x JOIN public.payout_requests q ON q.id = x.request_id WHERE x.id = _id;
  IF owner IS NOT NULL THEN PERFORM pg_advisory_xact_lock(hashtextextended(owner::text, 77)); END IF;
  SELECT * INTO t FROM public.payout_transfers WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('found', false); END IF;
  IF t.environment IS DISTINCT FROM _environment THEN RAISE EXCEPTION 'Environnement pawaPay différent de celui du versement'; END IF;
  IF t.status IN ('completed','failed') THEN RETURN jsonb_build_object('found', true, 'status', t.status, 'duplicate', true); END IF;
  nxt := CASE upper(coalesce(_status,''))
    WHEN 'ACCEPTED' THEN 'accepted' WHEN 'DUPLICATE_IGNORED' THEN 'accepted'
    WHEN 'ENQUEUED' THEN 'processing' WHEN 'PROCESSING' THEN 'processing' WHEN 'IN_RECONCILIATION' THEN 'processing'
    WHEN 'COMPLETED' THEN 'completed' WHEN 'FAILED' THEN 'failed' WHEN 'REJECTED' THEN 'failed' ELSE NULL END;
  IF nxt IS NULL THEN RAISE EXCEPTION 'Statut pawaPay inconnu'; END IF;
  IF nxt = 'completed' AND (_currency IS DISTINCT FROM t.currency OR _amount IS NULL OR _amount !~ '^[0-9]+(\.[0-9]+)?$' OR _amount::numeric <> t.amount::numeric) THEN
    RAISE EXCEPTION 'Montant ou devise confirmés différents du versement demandé';
  END IF;
  -- Un statut intermédiaire ne fait jamais reculer un versement déjà en traitement.
  IF nxt = 'accepted' AND t.status = 'processing' THEN nxt := 'processing'; END IF;
  UPDATE public.payout_transfers SET status = nxt, provider_status = upper(_status), provider_transaction_id = coalesce(nullif(btrim(coalesce(_provider_tx,'')),''), provider_transaction_id),
    failure_code = CASE WHEN nxt = 'failed' THEN left(coalesce(_failure_code,'UNKNOWN'), 80) ELSE NULL END,
    failure_message = CASE WHEN nxt = 'failed' THEN left(coalesce(_failure_message,''), 400) ELSE NULL END,
    updated_at = now(), finished_at = CASE WHEN nxt IN ('completed','failed') THEN now() ELSE NULL END
    WHERE id = t.id RETURNING * INTO t;
  IF t.request_id IS NOT NULL AND nxt IN ('completed','failed') THEN
    SELECT * INTO r FROM public.payout_requests WHERE id = t.request_id FOR UPDATE;
    IF r.status = 'processing' THEN
      IF nxt = 'completed' THEN
        ref := coalesce(t.provider_transaction_id, t.id::text);
        IF EXISTS (SELECT 1 FROM public.payout_requests WHERE payment_reference = ref) THEN ref := t.id::text; END IF;
        UPDATE public.payout_requests SET status = 'paid', payment_reference = ref, paid_at = now(), updated_at = now() WHERE id = r.id;
      ELSE
        UPDATE public.payout_requests SET status = 'failed', decision_note = 'Le versement n’a pas abouti chez l’opérateur. Le montant est de nouveau disponible dans vos revenus.', updated_at = now() WHERE id = r.id;
      END IF;
      INSERT INTO public.admin_audit_log(actor_id, action, target_user_id, details)
        VALUES (t.created_by, CASE WHEN nxt = 'completed' THEN 'payout_paid' ELSE 'payout_failed' END, r.user_id,
          jsonb_build_object('request', r.id, 'transfer', t.id, 'amount', t.amount, 'currency', t.currency, 'operator', t.operator, 'reference', ref, 'failure', t.failure_code, 'source', 'pawapay'));
    END IF;
  END IF;
  RETURN jsonb_build_object('found', true, 'status', nxt, 'duplicate', false);
END $f$;
REVOKE ALL ON FUNCTION public.payout_transfer_apply(uuid, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payout_transfer_apply(uuid, text, text, text, text, text, text, text) TO service_role;

CREATE FUNCTION public.payout_transfer_admin_list()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $f$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
    SELECT t.id, t.request_id, t.environment, t.operator, t.phone, t.amount, t.currency, t.status, t.provider_status, t.provider_transaction_id, t.failure_code, t.failure_message, t.created_at, t.updated_at, t.finished_at, p.username
    FROM public.payout_transfers t LEFT JOIN public.payout_requests r ON r.id = t.request_id LEFT JOIN public.profiles p ON p.id = r.user_id
    ORDER BY t.created_at DESC LIMIT 200) x), '[]'::jsonb);
END $f$;
REVOKE ALL ON FUNCTION public.payout_transfer_admin_list() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payout_transfer_admin_list() TO authenticated, service_role;