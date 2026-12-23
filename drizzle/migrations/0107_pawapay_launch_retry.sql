DROP INDEX public.payout_transfers_request_idx;
CREATE UNIQUE INDEX payout_transfers_request_idx ON public.payout_transfers (request_id) WHERE request_id IS NOT NULL AND status <> 'failed';
CREATE INDEX payout_transfers_request_all_idx ON public.payout_transfers (request_id);

DROP FUNCTION public.payout_transfer_begin(uuid, text);
-- Le fondateur lance le versement d'une demande approuvée : la ligne de suivi est créée AVANT l'appel à pawaPay.
-- _operator : code pawaPay résolu par le serveur quand la demande garde le nom du service (« Airtel Money »).
CREATE FUNCTION public.payout_transfer_begin(_request uuid, _environment text, _operator text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE a uuid := auth.uid(); owner uuid; r public.payout_requests; t public.payout_transfers; b record; amt text; ph text; op text;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF _environment IS DISTINCT FROM 'production' THEN RAISE EXCEPTION 'Aucun versement réel n’est possible avec une clé pawaPay de test'; END IF;
  IF EXISTS (SELECT 1 FROM public.payout_rules k WHERE k.id AND k.paused) THEN RAISE EXCEPTION 'Les retraits sont suspendus : réactivez-les avant d’envoyer un versement'; END IF;
  SELECT user_id INTO owner FROM public.payout_requests WHERE id = _request;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(owner::text, 77));
  SELECT * INTO r FROM public.payout_requests WHERE id = _request FOR UPDATE;
  SELECT * INTO t FROM public.payout_transfers WHERE request_id = r.id AND status <> 'failed';
  IF FOUND THEN
    IF t.status <> 'created' THEN RAISE EXCEPTION 'Un versement pawaPay existe déjà pour cette demande'; END IF;
    RETURN jsonb_build_object('transfer', t.id, 'amount', t.amount, 'currency', t.currency, 'operator', t.operator, 'phone', t.phone, 'duplicate', true);
  END IF;
  IF r.status <> 'approved' THEN RAISE EXCEPTION 'Approuvez la demande avant d’envoyer le versement'; END IF;
  op := CASE WHEN r.provider ~ '^[A-Z0-9_]{3,40}$' THEN r.provider ELSE _operator END;
  IF r.method <> 'mobile_money' OR op IS NULL OR op !~ '^[A-Z0-9_]{3,40}$' THEN RAISE EXCEPTION 'Cette demande ne passe pas par un opérateur pawaPay : payez-la à la main'; END IF;
  ph := regexp_replace(r.account, '[^0-9]', '', 'g');
  IF ph !~ '^[0-9]{9,15}$' THEN RAISE EXCEPTION 'Numéro du bénéficiaire invalide'; END IF;
  SELECT * INTO b FROM public.payout_balances(r.user_id) x WHERE x.currency = r.currency;
  IF NOT FOUND OR b.available_minor < 0 THEN RAISE EXCEPTION 'Les revenus disponibles du créateur ne couvrent plus cette demande'; END IF;
  amt := CASE WHEN r.exponent = 0 THEN r.amount_minor::text ELSE trim(to_char(r.amount_minor::numeric / power(10, r.exponent), 'FM999999999999990.' || repeat('0', r.exponent))) END;
  INSERT INTO public.payout_transfers(request_id, environment, operator, phone, amount, currency, created_by)
    VALUES (r.id, 'production', op, ph, amt, r.currency, a) RETURNING * INTO t;
  UPDATE public.payout_requests SET status = 'processing', decided_by = a, decided_at = now(), updated_at = now() WHERE id = r.id;
  INSERT INTO public.admin_audit_log(actor_id, action, target_user_id, details)
    VALUES (a, 'payout_transfer_started', r.user_id, jsonb_build_object('request', r.id, 'transfer', t.id, 'amount', amt, 'currency', r.currency, 'operator', op));
  RETURN jsonb_build_object('transfer', t.id, 'amount', t.amount, 'currency', t.currency, 'operator', t.operator, 'phone', t.phone, 'duplicate', false);
END $f$;
REVOKE ALL ON FUNCTION public.payout_transfer_begin(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payout_transfer_begin(uuid, text, text) TO authenticated, service_role;

-- Seul le serveur applique un statut reçu de pawaPay (réponse, vérification ou notification signée).
CREATE OR REPLACE FUNCTION public.payout_transfer_apply(_id uuid, _environment text, _status text, _amount text DEFAULT NULL, _currency text DEFAULT NULL, _provider_tx text DEFAULT NULL, _failure_code text DEFAULT NULL, _failure_message text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $f$
DECLARE t public.payout_transfers; r public.payout_requests; owner uuid; nxt text; ref text; refused boolean := upper(coalesce(_status,'')) = 'REJECTED';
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
  -- Un refus n'annule jamais un versement que pawaPay avait déjà accepté.
  IF refused AND t.status <> 'created' THEN RETURN jsonb_build_object('found', true, 'status', t.status, 'duplicate', true); END IF;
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
      ELSIF refused THEN
        -- pawaPay n'a jamais pris le versement : rien n'est parti, la demande redevient « approuvée » et peut être relancée.
        UPDATE public.payout_requests SET status = 'approved', updated_at = now() WHERE id = r.id;
      ELSE
        UPDATE public.payout_requests SET status = 'failed', decision_note = 'Le versement n’a pas abouti chez l’opérateur. Le montant est de nouveau disponible dans vos revenus.', updated_at = now() WHERE id = r.id;
      END IF;
      INSERT INTO public.admin_audit_log(actor_id, action, target_user_id, details)
        VALUES (t.created_by, CASE WHEN nxt = 'completed' THEN 'payout_paid' WHEN refused THEN 'payout_transfer_rejected' ELSE 'payout_failed' END, r.user_id,
          jsonb_build_object('request', r.id, 'transfer', t.id, 'amount', t.amount, 'currency', t.currency, 'operator', t.operator, 'reference', ref, 'failure', t.failure_code, 'source', 'pawapay'));
    END IF;
  END IF;
  RETURN jsonb_build_object('found', true, 'status', nxt, 'refused', refused AND nxt = 'failed', 'duplicate', false);
END $f$;
REVOKE ALL ON FUNCTION public.payout_transfer_apply(uuid, text, text, text, text, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payout_transfer_apply(uuid, text, text, text, text, text, text, text) TO service_role;