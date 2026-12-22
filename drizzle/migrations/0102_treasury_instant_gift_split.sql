
-- Cadeaux : les nouveaux gains confirmés sont disponibles tout de suite ; ceux d'avant cette date gardent leur délai d'origine.
ALTER TABLE public.payout_rules ADD COLUMN hold_applies_before timestamptz;
UPDATE public.payout_rules SET hold_applies_before = now(), updated_at = now() WHERE id;
COMMENT ON COLUMN public.payout_rules.hold_applies_before IS 'Le délai hold_days ne concerne que les gains reçus avant cette date ; les gains suivants sont disponibles dès leur création.';

CREATE TEMP TABLE _balances_before ON COMMIT DROP AS
  SELECT p.id AS user_id, b.currency, b.earned_minor, b.held_minor, b.reserved_minor, b.paid_minor, b.available_minor
  FROM (SELECT DISTINCT recipient_id AS id FROM public.gift_earnings) p, LATERAL public.payout_balances(p.id) b;

-- Suspension individuelle d'une transaction suspecte (antifraude) : les lignes de gains restent immuables.
CREATE TABLE public.gift_send_holds (
  send_id uuid PRIMARY KEY REFERENCES public.gift_sends(id) ON DELETE CASCADE,
  reason text NOT NULL CHECK (length(reason) BETWEEN 4 AND 300),
  placed_by uuid NOT NULL,
  placed_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  released_by uuid,
  release_note text NOT NULL DEFAULT '' CHECK (length(release_note) <= 300)
);
REVOKE ALL ON public.gift_send_holds FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.gift_send_holds TO service_role;
ALTER TABLE public.gift_send_holds ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.gift_earning_held(_send uuid, _created timestamptz) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.gift_send_holds h WHERE h.send_id = _send AND h.released_at IS NULL)
    OR EXISTS (SELECT 1 FROM public.payout_rules k WHERE k.id AND k.hold_days > 0
      AND (k.hold_applies_before IS NULL OR _created < k.hold_applies_before)
      AND _created > now() - make_interval(days => k.hold_days))
$$;
REVOKE ALL ON FUNCTION public.gift_earning_held(uuid, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.gift_earning_held(uuid, timestamptz) TO service_role;

-- Retraits : deux états de plus (bloqué temporairement, paiement lancé).
ALTER TABLE public.payout_requests DROP CONSTRAINT payout_requests_status_check;
ALTER TABLE public.payout_requests ADD CONSTRAINT payout_requests_status_check CHECK (status IN ('requested','approved','blocked','processing','paid','rejected','cancelled'));
DROP INDEX public.payout_requests_one_open_idx;
CREATE UNIQUE INDEX payout_requests_one_open_idx ON public.payout_requests (user_id, currency) WHERE status IN ('requested','approved','blocked','processing');

CREATE OR REPLACE FUNCTION public.payout_balances(_user uuid)
 RETURNS TABLE(currency text, exponent integer, earned_minor bigint, held_minor bigint, reserved_minor bigint, paid_minor bigint, available_minor bigint, minimum_minor bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  WITH earned AS (
    SELECT e.currency, e.exponent, sum(e.creator_minor)::bigint AS earned,
      coalesce(sum(e.creator_minor) FILTER (WHERE public.gift_earning_held(e.send_id, e.created_at)),0)::bigint AS held
    FROM public.gift_earnings e JOIN public.coin_orders o ON o.id = e.order_id
    WHERE e.recipient_id = _user AND o.status <> 'refunded' GROUP BY e.currency, e.exponent
  ), used AS (
    SELECT r.currency, r.exponent,
      coalesce(sum(r.amount_minor) FILTER (WHERE r.status IN ('requested','approved','blocked','processing')),0)::bigint AS reserved,
      coalesce(sum(r.amount_minor) FILTER (WHERE r.status = 'paid'),0)::bigint AS paid
    FROM public.payout_requests r WHERE r.user_id = _user GROUP BY r.currency, r.exponent
  )
  SELECT coalesce(e.currency,u.currency), coalesce(e.exponent,u.exponent), coalesce(e.earned,0), coalesce(e.held,0), coalesce(u.reserved,0), coalesce(u.paid,0),
    coalesce(e.earned,0) - coalesce(e.held,0) - coalesce(u.reserved,0) - coalesce(u.paid,0),
    (SELECT m.minimum_minor FROM public.payout_minimums m WHERE m.currency = coalesce(e.currency,u.currency) AND m.exponent = coalesce(e.exponent,u.exponent))
  FROM earned e FULL JOIN used u ON u.currency = e.currency AND u.exponent = e.exponent
  ORDER BY 1
$$;

-- Garde-fou : aucun solde existant ne doit bouger ; sinon tout est annulé.
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM _balances_before o FULL JOIN (
      SELECT p.id AS user_id, b.currency, b.earned_minor, b.held_minor, b.reserved_minor, b.paid_minor, b.available_minor
      FROM (SELECT DISTINCT recipient_id AS id FROM public.gift_earnings) p, LATERAL public.payout_balances(p.id) b) n
      ON n.user_id = o.user_id AND n.currency = o.currency
    WHERE (o.earned_minor, o.held_minor, o.reserved_minor, o.paid_minor, o.available_minor) IS DISTINCT FROM (n.earned_minor, n.held_minor, n.reserved_minor, n.paid_minor, n.available_minor)
  ) THEN RAISE EXCEPTION 'Un solde existant serait modifié : opération annulée'; END IF;
END $$;

CREATE OR REPLACE FUNCTION public.payout_month_count(_user uuid) RETURNS integer
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT count(*)::integer FROM public.payout_requests r
  WHERE r.user_id = _user AND r.status IN ('requested','approved','blocked','processing','paid') AND r.created_at >= date_trunc('month', now())
$$;

-- Retrait des gains de cadeaux : identité et sécurité seulement ; les critères de popularité restent ceux du programme de monétisation des contenus.
CREATE OR REPLACE FUNCTION public.payout_eligibility(_user uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE k public.payout_rules; birth date; warnings bigint; email_ok boolean; phone_ok boolean; verified boolean;
BEGIN
  SELECT * INTO k FROM public.payout_rules WHERE id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Règles de retrait non définies'; END IF;
  SELECT p.birth_date INTO birth FROM public.profiles p WHERE p.id = _user;
  SELECT count(*) INTO warnings FROM public.content_reports c
    WHERE c.target_user_id = _user AND c.status = 'resolved' AND c.handled_at > now() - make_interval(days => k.clean_days);
  SELECT a.email_confirmed_at IS NOT NULL, a.phone_confirmed_at IS NOT NULL INTO email_ok, phone_ok FROM auth.users a WHERE a.id = _user;
  verified := public.is_verified(_user);
  RETURN jsonb_build_array(
    jsonb_build_object('key','age','state', CASE WHEN birth IS NOT NULL AND birth <= (current_date - make_interval(years => k.min_age))::date THEN 'met' ELSE 'unmet' END, 'required', k.min_age, 'missing', birth IS NULL),
    jsonb_build_object('key','verified','state', CASE WHEN verified THEN 'met' ELSE 'unmet' END),
    jsonb_build_object('key','warnings','state', CASE WHEN warnings = 0 THEN 'met' ELSE 'unmet' END, 'current', warnings, 'days', k.clean_days),
    jsonb_build_object('key','contact','state', CASE WHEN coalesce(email_ok,false) AND coalesce(phone_ok,false) THEN 'met' ELSE 'unmet' END, 'email', coalesce(email_ok,false), 'phone', coalesce(phone_ok,false)),
    jsonb_build_object('key','kyc','state', CASE WHEN verified THEN 'met' ELSE 'unmet' END));
END $$;

CREATE OR REPLACE FUNCTION public.payout_admin_decide(_id uuid, _action text, _reference text DEFAULT ''::text, _note text DEFAULT ''::text) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid(); r public.payout_requests; b record; ref text := btrim(coalesce(_reference,'')); note text := btrim(coalesce(_note,'')); nxt text;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF _action IS NULL OR _action NOT IN ('approve','block','unblock','launch','pay','reject') THEN RAISE EXCEPTION 'Décision invalide'; END IF;
  IF length(note) > 300 THEN RAISE EXCEPTION 'Note trop longue'; END IF;
  SELECT user_id INTO a FROM public.payout_requests WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Demande introuvable'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(a::text, 77));
  SELECT * INTO r FROM public.payout_requests WHERE id = _id FOR UPDATE;
  a := auth.uid();
  IF _action = 'approve' THEN
    IF r.status <> 'requested' THEN RAISE EXCEPTION 'Cette demande a déjà été traitée'; END IF;
    nxt := 'approved';
  ELSIF _action = 'block' THEN
    IF r.status NOT IN ('requested','approved') THEN RAISE EXCEPTION 'Cette demande ne peut plus être bloquée'; END IF;
    IF length(note) < 4 THEN RAISE EXCEPTION 'Indiquez le motif du blocage'; END IF;
    nxt := 'blocked';
  ELSIF _action = 'unblock' THEN
    IF r.status <> 'blocked' THEN RAISE EXCEPTION 'Cette demande n’est pas bloquée'; END IF;
    nxt := 'requested';
  ELSIF _action = 'launch' THEN
    IF r.status <> 'approved' THEN RAISE EXCEPTION 'Approuvez la demande avant de lancer le paiement'; END IF;
    nxt := 'processing';
  ELSIF _action = 'reject' THEN
    IF r.status NOT IN ('requested','approved','blocked','processing') THEN RAISE EXCEPTION 'Cette demande a déjà été traitée'; END IF;
    IF length(note) < 4 THEN RAISE EXCEPTION 'Indiquez le motif du refus'; END IF;
    nxt := 'rejected';
  ELSE
    IF r.status NOT IN ('approved','processing') THEN RAISE EXCEPTION 'Approuvez la demande avant de confirmer le paiement'; END IF;
    IF length(ref) NOT BETWEEN 4 AND 160 THEN RAISE EXCEPTION 'Référence du versement requise (4 à 160 caractères)'; END IF;
    IF EXISTS (SELECT 1 FROM public.payout_requests WHERE payment_reference = ref) THEN RAISE EXCEPTION 'Cette référence de versement a déjà servi'; END IF;
    nxt := 'paid';
  END IF;
  IF nxt IN ('approved','processing','paid') THEN
    -- Earnings can shrink after the request (refunded purchase, suspended transaction): never approve or pay beyond what is still available.
    SELECT * INTO b FROM public.payout_balances(r.user_id) x WHERE x.currency = r.currency;
    IF NOT FOUND OR b.available_minor < 0 THEN RAISE EXCEPTION 'Les revenus disponibles du créateur ne couvrent plus cette demande'; END IF;
  END IF;
  UPDATE public.payout_requests SET status = nxt, decision_note = note, decided_by = a, decided_at = now(), updated_at = now(),
    payment_reference = CASE WHEN nxt = 'paid' THEN ref ELSE payment_reference END, paid_at = CASE WHEN nxt = 'paid' THEN now() ELSE paid_at END
    WHERE id = r.id;
  INSERT INTO public.admin_audit_log(actor_id, action, target_user_id, details)
    VALUES (a, 'payout_' || CASE WHEN _action = 'unblock' THEN 'unblocked' ELSE nxt END, r.user_id, jsonb_build_object('request', r.id, 'amount_minor', r.amount_minor, 'currency', r.currency, 'method', r.method, 'provider', r.provider, 'reference', NULLIF(ref,''), 'note', note));
  RETURN jsonb_build_object('id', r.id, 'status', nxt);
END $$;

-- Trésorerie de PANU : la part PANU des cadeaux, séparée des portefeuilles des créateurs.
CREATE TABLE public.treasury_withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  currency text NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
  exponent integer NOT NULL CHECK (exponent BETWEEN 0 AND 3),
  amount_minor bigint NOT NULL CHECK (amount_minor > 0),
  method text NOT NULL CHECK (method IN ('mobile_money','aggregator','bank_transfer','other')),
  destination text NOT NULL CHECK (length(destination) BETWEEN 2 AND 160),
  reference text NOT NULL UNIQUE CHECK (length(reference) BETWEEN 4 AND 160),
  note text NOT NULL DEFAULT '' CHECK (length(note) <= 300),
  status text NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded','cancelled')),
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_note text NOT NULL DEFAULT '' CHECK (length(cancel_note) <= 300)
);
REVOKE ALL ON public.treasury_withdrawals FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.treasury_withdrawals TO service_role;
ALTER TABLE public.treasury_withdrawals ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.treasury_balances() RETURNS TABLE(currency text, exponent integer, total_minor bigint, pending_minor bigint, withdrawn_minor bigint, available_minor bigint, refunded_minor bigint)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  WITH earned AS (
    SELECT e.currency, e.exponent,
      coalesce(sum(e.panu_minor) FILTER (WHERE o.status <> 'refunded'),0)::bigint AS total,
      coalesce(sum(e.panu_minor) FILTER (WHERE o.status <> 'refunded' AND public.gift_earning_held(e.send_id, e.created_at)),0)::bigint AS pending,
      coalesce(sum(e.panu_minor) FILTER (WHERE o.status = 'refunded'),0)::bigint AS refunded
    FROM public.gift_earnings e JOIN public.coin_orders o ON o.id = e.order_id GROUP BY e.currency, e.exponent
  ), taken AS (
    SELECT w.currency, w.exponent, sum(w.amount_minor)::bigint AS withdrawn FROM public.treasury_withdrawals w WHERE w.status = 'recorded' GROUP BY w.currency, w.exponent
  )
  SELECT coalesce(e.currency,w.currency), coalesce(e.exponent,w.exponent), coalesce(e.total,0), coalesce(e.pending,0), coalesce(w.withdrawn,0),
    coalesce(e.total,0) - coalesce(e.pending,0) - coalesce(w.withdrawn,0), coalesce(e.refunded,0)
  FROM earned e FULL JOIN taken w ON w.currency = e.currency AND w.exponent = e.exponent ORDER BY 1
$$;
REVOKE ALL ON FUNCTION public.treasury_balances() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.treasury_balances() TO service_role;

CREATE FUNCTION public.treasury_summary() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  RETURN jsonb_build_object(
    'panu_percent', (SELECT c.panu_percent FROM public.gift_revenue_config c LIMIT 1),
    'balances', coalesce((SELECT jsonb_agg(jsonb_build_object('currency',b.currency,'exponent',b.exponent,'total_minor',b.total_minor::text,'pending_minor',b.pending_minor::text,'withdrawn_minor',b.withdrawn_minor::text,'available_minor',b.available_minor::text,'refunded_minor',b.refunded_minor::text)) FROM public.treasury_balances() b),'[]'::jsonb),
    'commission_count', (SELECT count(*) FROM public.gift_earnings),
    'commissions', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC, x.id DESC) FROM (
      SELECT e.id, e.created_at, e.send_id, s.gift_name, s.quantity, s.target_kind AS kind, s.sender_username, s.recipient_username, s.panu_percent,
        e.coins_allocated::text AS coins, e.currency, e.exponent, e.net_minor::text AS net_minor, e.creator_minor::text AS creator_minor, e.panu_minor::text AS panu_minor,
        o.provider, o.external_reference AS order_reference, v.external_reference AS payment_reference, v.verification_reference,
        h.reason AS hold_reason,
        CASE WHEN o.status = 'refunded' THEN 'refunded' WHEN h.send_id IS NOT NULL THEN 'suspended' WHEN public.gift_earning_held(e.send_id, e.created_at) THEN 'pending' ELSE 'available' END AS state
      FROM public.gift_earnings e JOIN public.gift_sends s ON s.id = e.send_id JOIN public.coin_orders o ON o.id = e.order_id
        LEFT JOIN public.coin_net_verifications v ON v.id = e.net_verification_id
        LEFT JOIN public.gift_send_holds h ON h.send_id = e.send_id AND h.released_at IS NULL
      ORDER BY e.created_at DESC, e.id DESC LIMIT 300) x),'[]'::jsonb),
    'withdrawals', coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC) FROM (
      SELECT w.id, w.currency, w.exponent, w.amount_minor::text AS amount_minor, w.method, w.destination, w.reference, w.note, w.status, w.created_at, w.cancelled_at, w.cancel_note
      FROM public.treasury_withdrawals w ORDER BY w.created_at DESC LIMIT 200) x),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.treasury_summary() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.treasury_summary() TO authenticated, service_role;

CREATE FUNCTION public.treasury_withdraw(_currency text, _amount_minor bigint, _method text, _destination text, _reference text, _note text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid(); b record; dest text := btrim(coalesce(_destination,'')); ref text := btrim(coalesce(_reference,'')); note text := btrim(coalesce(_note,'')); i uuid;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF _amount_minor IS NULL OR _amount_minor <= 0 THEN RAISE EXCEPTION 'Montant invalide'; END IF;
  IF _method IS NULL OR _method NOT IN ('mobile_money','aggregator','bank_transfer','other') THEN RAISE EXCEPTION 'Méthode de retrait invalide'; END IF;
  IF length(dest) NOT BETWEEN 2 AND 160 THEN RAISE EXCEPTION 'Indiquez le compte qui reçoit les fonds'; END IF;
  IF length(ref) NOT BETWEEN 4 AND 160 THEN RAISE EXCEPTION 'Référence du retrait requise (4 à 160 caractères)'; END IF;
  IF length(note) > 300 THEN RAISE EXCEPTION 'Note trop longue'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('panu_treasury', 78));
  IF EXISTS (SELECT 1 FROM public.treasury_withdrawals w WHERE w.reference = ref) THEN RAISE EXCEPTION 'Cette référence de retrait a déjà servi'; END IF;
  SELECT * INTO b FROM public.treasury_balances() x WHERE x.currency = _currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucun revenu PANU dans cette devise'; END IF;
  IF _amount_minor > b.available_minor THEN RAISE EXCEPTION 'Montant supérieur au solde disponible de PANU'; END IF;
  INSERT INTO public.treasury_withdrawals(currency, exponent, amount_minor, method, destination, reference, note, created_by)
    VALUES (_currency, b.exponent, _amount_minor, _method, dest, ref, note, a) RETURNING id INTO i;
  INSERT INTO public.admin_audit_log(actor_id, action, details)
    VALUES (a, 'treasury_withdrawal', jsonb_build_object('id', i, 'amount_minor', _amount_minor, 'currency', _currency, 'method', _method, 'destination', dest, 'reference', ref, 'note', note));
  RETURN jsonb_build_object('id', i);
END $$;
REVOKE ALL ON FUNCTION public.treasury_withdraw(text, bigint, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.treasury_withdraw(text, bigint, text, text, text, text) TO authenticated, service_role;

CREATE FUNCTION public.treasury_withdrawal_cancel(_id uuid, _note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid(); note text := btrim(coalesce(_note,'')); w public.treasury_withdrawals;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF length(note) NOT BETWEEN 4 AND 300 THEN RAISE EXCEPTION 'Indiquez le motif de l’annulation'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('panu_treasury', 78));
  SELECT * INTO w FROM public.treasury_withdrawals WHERE id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Retrait introuvable'; END IF;
  IF w.status <> 'recorded' THEN RAISE EXCEPTION 'Ce retrait est déjà annulé'; END IF;
  UPDATE public.treasury_withdrawals SET status = 'cancelled', cancelled_at = now(), cancelled_by = a, cancel_note = note WHERE id = _id;
  INSERT INTO public.admin_audit_log(actor_id, action, details)
    VALUES (a, 'treasury_withdrawal_cancelled', jsonb_build_object('id', _id, 'amount_minor', w.amount_minor, 'currency', w.currency, 'reference', w.reference, 'note', note));
  RETURN jsonb_build_object('id', _id);
END $$;
REVOKE ALL ON FUNCTION public.treasury_withdrawal_cancel(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.treasury_withdrawal_cancel(uuid, text) TO authenticated, service_role;

CREATE FUNCTION public.gift_hold_set(_send uuid, _hold boolean, _reason text DEFAULT '') RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid(); why text := btrim(coalesce(_reason,'')); s public.gift_sends;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF _hold IS NULL THEN RAISE EXCEPTION 'Décision invalide'; END IF;
  SELECT * INTO s FROM public.gift_sends WHERE id = _send;
  IF NOT FOUND THEN RAISE EXCEPTION 'Transaction introuvable'; END IF;
  IF length(why) > 300 THEN RAISE EXCEPTION 'Motif trop long'; END IF;
  IF _hold THEN
    IF length(why) < 4 THEN RAISE EXCEPTION 'Indiquez le motif de la suspension'; END IF;
    INSERT INTO public.gift_send_holds(send_id, reason, placed_by) VALUES (_send, why, a)
      ON CONFLICT (send_id) DO UPDATE SET reason = excluded.reason, placed_by = excluded.placed_by, placed_at = now(), released_at = NULL, released_by = NULL, release_note = '';
  ELSE
    UPDATE public.gift_send_holds SET released_at = now(), released_by = a, release_note = why WHERE send_id = _send AND released_at IS NULL;
    IF NOT FOUND THEN RAISE EXCEPTION 'Cette transaction n’est pas suspendue'; END IF;
  END IF;
  INSERT INTO public.admin_audit_log(actor_id, action, target_user_id, details)
    VALUES (a, CASE WHEN _hold THEN 'gift_hold' ELSE 'gift_hold_released' END, s.recipient_id, jsonb_build_object('send', _send, 'coins', s.coins_spent, 'note', why));
  RETURN jsonb_build_object('send', _send, 'held', _hold);
END $$;
REVOKE ALL ON FUNCTION public.gift_hold_set(uuid, boolean, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.gift_hold_set(uuid, boolean, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.creator_dashboard(_from timestamp with time zone, _to timestamp with time zone, _tz text DEFAULT 'UTC'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid := auth.uid(); tz text := 'UTC'; hold integer; r jsonb;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF _from IS NULL OR _to IS NULL OR _to <= _from OR _to - _from > interval '400 days' THEN RAISE EXCEPTION 'Période invalide'; END IF;
  IF _tz IS NOT NULL AND EXISTS (SELECT 1 FROM pg_catalog.pg_timezone_names n WHERE n.name = _tz) THEN tz := _tz; END IF;
  SELECT k.hold_days INTO hold FROM public.payout_rules k WHERE k.id;
  hold := coalesce(hold, 0);
  WITH my_posts AS MATERIALIZED (
    SELECT po.id, po.created_at,
      CASE WHEN po.kind = 'video' AND po.media_duration IS NOT NULL AND po.media_duration <= 60 THEN 'reels' WHEN po.kind = 'video' THEN 'videos' ELSE 'publications' END AS grp
    FROM public.posts po WHERE po.author_id = u
  ), ev AS MATERIALIZED (
    SELECT e.post_id, p.grp, (e.created_at AT TIME ZONE tz)::date AS day, coalesce(e.user_id::text, e.visitor_session_id::text) AS viewer, e.user_id
    FROM public.post_view_events e JOIN my_posts p ON p.id = e.post_id WHERE e.created_at >= _from AND e.created_at < _to
  ), q AS MATERIALIZED (
    -- Qualified view: one per viewer, per content, per day; the author's own views and unidentified events are left out.
    SELECT DISTINCT ev.post_id, ev.grp, ev.day, ev.viewer FROM ev WHERE ev.viewer IS NOT NULL AND ev.user_id IS DISTINCT FROM u
  ), earn AS MATERIALIZED (
    SELECT (e.created_at AT TIME ZONE tz)::date AS day, e.currency, e.exponent, e.creator_minor, s.target_kind AS kind,
      public.gift_earning_held(e.send_id, e.created_at) AS held
    FROM public.gift_earnings e JOIN public.gift_sends s ON s.id = e.send_id JOIN public.coin_orders o ON o.id = e.order_id
    WHERE e.recipient_id = u AND o.status <> 'refunded' AND e.created_at >= _from AND e.created_at < _to
  ), lives AS MATERIALIZED (
    SELECT l.id, l.title, l.started_at, l.peak_viewers,
      greatest(0, extract(epoch FROM coalesce(l.ended_at, l.last_heartbeat_at, l.started_at) - l.started_at))::bigint AS seconds,
      (SELECT count(*) FROM public.live_view_visits v WHERE v.stream_id = l.id AND v.user_id IS DISTINCT FROM u) AS viewers,
      (SELECT coalesce(sum(s.quantity), 0) FROM public.gift_sends s WHERE s.target_kind = 'live' AND s.target_id = l.id AND s.recipient_id = u) AS gifts,
      (SELECT coalesce(sum(s.coins_spent), 0) FROM public.gift_sends s WHERE s.target_kind = 'live' AND s.target_id = l.id AND s.recipient_id = u) AS coins
    FROM public.live_streams l WHERE l.host_id = u AND l.started_at IS NOT NULL AND l.started_at >= _from AND l.started_at < _to
  )
  SELECT jsonb_build_object(
    'today', (now() AT TIME ZONE tz)::date,
    'from_day', (_from AT TIME ZONE tz)::date,
    'to_day', ((_to - interval '1 second') AT TIME ZONE tz)::date,
    'hold_days', hold,
    'gift_creator_percent', (SELECT c.creator_percent FROM public.gift_revenue_config c LIMIT 1),
    'followers', (SELECT count(*) FROM public.follows f WHERE f.following_id = u),
    'money', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT e.kind, e.currency, e.exponent, sum(e.creator_minor)::text AS minor, coalesce(sum(e.creator_minor) FILTER (WHERE e.held), 0)::text AS held_minor, count(*) AS entries
      FROM earn e GROUP BY 1, 2, 3 ORDER BY 2, 1) x), '[]'::jsonb),
    'daily_money', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT e.day, e.currency, e.exponent, sum(e.creator_minor)::text AS minor FROM earn e GROUP BY 1, 2, 3 ORDER BY 1) x), '[]'::jsonb),
    'balances', coalesce((SELECT jsonb_agg(jsonb_build_object('currency',b.currency,'exponent',b.exponent,'earned_minor',b.earned_minor::text,'held_minor',b.held_minor::text,'reserved_minor',b.reserved_minor::text,'paid_minor',b.paid_minor::text,'available_minor',b.available_minor::text)) FROM public.payout_balances(u) b), '[]'::jsonb),
    'gifts', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT s.target_kind AS kind, sum(s.quantity) AS gifts, sum(s.coins_spent)::text AS coins
      FROM public.gift_sends s WHERE s.recipient_id = u AND s.created_at >= _from AND s.created_at < _to GROUP BY 1 ORDER BY 1) x), '[]'::jsonb),
    'contents', (SELECT jsonb_agg(jsonb_build_object('group', g.grp,
        'total', (SELECT count(*) FROM my_posts p WHERE p.grp = g.grp),
        'published', (SELECT count(*) FROM my_posts p WHERE p.grp = g.grp AND p.created_at >= _from AND p.created_at < _to),
        'views', (SELECT count(*) FROM ev WHERE ev.grp = g.grp),
        'qualified', (SELECT count(*) FROM q WHERE q.grp = g.grp)) ORDER BY g.grp)
      FROM (VALUES ('videos'), ('reels'), ('publications')) AS g(grp)),
    'stories', jsonb_build_object(
      'count', (SELECT count(*) FROM public.stories s WHERE s.author_id = u AND s.created_at >= _from AND s.created_at < _to),
      'views', (SELECT count(*) FROM public.story_views v JOIN public.stories s ON s.id = v.story_id WHERE s.author_id = u AND v.viewer_id <> u AND v.viewed_at >= _from AND v.viewed_at < _to)),
    'performance', jsonb_build_object(
      'views', (SELECT count(*) FROM ev),
      'qualified', (SELECT count(*) FROM q),
      'reach', (SELECT count(DISTINCT q.viewer) FROM q),
      'likes', (SELECT count(*) FROM public.post_likes x JOIN my_posts p ON p.id = x.post_id WHERE x.created_at >= _from AND x.created_at < _to),
      'comments', (SELECT count(*) FROM public.post_comments x JOIN my_posts p ON p.id = x.post_id WHERE x.created_at >= _from AND x.created_at < _to),
      'shares', (SELECT count(*) FROM public.post_shares x JOIN my_posts p ON p.id = x.post_id WHERE x.created_at >= _from AND x.created_at < _to),
      'followers_gained', (SELECT count(*) FROM public.follows f WHERE f.following_id = u AND f.created_at >= _from AND f.created_at < _to)),
    'daily_views', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT ev.day, count(*) AS views FROM ev GROUP BY 1 ORDER BY 1) x), '[]'::jsonb),
    'live', jsonb_build_object(
      'sessions', (SELECT count(*) FROM lives),
      'seconds', (SELECT coalesce(sum(l.seconds), 0) FROM lives l),
      'viewers', (SELECT coalesce(sum(l.viewers), 0) FROM lives l),
      'peak', (SELECT coalesce(max(l.peak_viewers), 0) FROM lives l),
      'gifts', (SELECT coalesce(sum(l.gifts), 0) FROM lives l),
      'list', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
        SELECT l.id, l.title, l.started_at, l.seconds, l.viewers, l.peak_viewers AS peak, l.gifts, l.coins::text AS coins
        FROM lives l ORDER BY l.started_at DESC LIMIT 30) x), '[]'::jsonb))
  ) INTO r;
  RETURN r;
END $function$;

CREATE OR REPLACE FUNCTION public.creator_earnings(_from timestamp with time zone, _to timestamp with time zone, _kind text DEFAULT NULL::text, _limit integer DEFAULT 100)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid := auth.uid(); hold integer;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF _from IS NULL OR _to IS NULL OR _to <= _from OR _to - _from > interval '400 days' THEN RAISE EXCEPTION 'Période invalide'; END IF;
  SELECT k.hold_days INTO hold FROM public.payout_rules k WHERE k.id;
  hold := coalesce(hold, 0);
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.created_at DESC, x.id DESC) FROM (
    SELECT e.id, e.created_at, s.target_kind AS kind, s.gift_name, s.quantity, s.sender_username, e.coins_allocated::text AS coins,
      e.currency, e.exponent, e.net_minor::text AS net_minor, e.creator_minor::text AS creator_minor, e.panu_minor::text AS panu_minor,
      CASE WHEN o.status = 'refunded' THEN 'refunded' WHEN EXISTS (SELECT 1 FROM public.gift_send_holds h WHERE h.send_id = e.send_id AND h.released_at IS NULL) THEN 'suspended' WHEN public.gift_earning_held(e.send_id, e.created_at) THEN 'held' ELSE 'validated' END AS state
    FROM public.gift_earnings e JOIN public.gift_sends s ON s.id = e.send_id JOIN public.coin_orders o ON o.id = e.order_id
    WHERE e.recipient_id = u AND e.created_at >= _from AND e.created_at < _to AND (_kind IS NULL OR s.target_kind = _kind)
    ORDER BY e.created_at DESC, e.id DESC LIMIT least(greatest(coalesce(_limit, 100), 1), 200)) x), '[]'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.payout_request(_request uuid, _currency text, _amount_minor bigint, _method text, _provider text, _country text, _holder text, _account text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE u uuid := auth.uid(); r public.payout_requests; b record; k public.payout_rules;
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
  PERFORM pg_advisory_xact_lock(hashtextextended(u::text, 77));
  SELECT * INTO r FROM public.payout_requests WHERE user_id = u AND request_id = _request;
  IF FOUND THEN RETURN jsonb_build_object('id', r.id, 'duplicate', true); END IF;
  PERFORM public.assert_sensitive();
  SELECT * INTO k FROM public.payout_rules WHERE id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Règles de retrait non définies'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(public.payout_eligibility(u)) c WHERE c->>'state' <> 'met') THEN RAISE EXCEPTION 'Votre compte ne remplit pas encore toutes les conditions de retrait'; END IF;
  SELECT * INTO b FROM public.payout_balances(u) x WHERE x.currency = _currency;
  IF NOT FOUND THEN RAISE EXCEPTION 'Aucun revenu disponible dans cette devise'; END IF;
  IF b.minimum_minor IS NULL THEN RAISE EXCEPTION 'Les retraits ne sont pas encore ouverts dans cette devise'; END IF;
  IF _amount_minor < b.minimum_minor THEN RAISE EXCEPTION 'Montant inférieur au minimum de retrait'; END IF;
  IF EXISTS (SELECT 1 FROM public.payout_requests WHERE user_id = u AND currency = _currency AND status IN ('requested','approved','blocked','processing')) THEN RAISE EXCEPTION 'Une demande de retrait est déjà en cours'; END IF;
  IF public.payout_month_count(u) >= k.monthly_max THEN RAISE EXCEPTION 'Nombre maximum de retraits atteint pour ce mois (%)', k.monthly_max; END IF;
  IF _amount_minor > b.available_minor THEN RAISE EXCEPTION 'Montant supérieur à vos revenus disponibles'; END IF;
  INSERT INTO public.payout_requests(user_id, request_id, currency, exponent, amount_minor, method, provider, country, holder, account)
    VALUES (u, _request, _currency, b.exponent, _amount_minor, _method, prov, ctry, hold, acc) RETURNING * INTO r;
  RETURN jsonb_build_object('id', r.id, 'duplicate', false);
END $function$;

CREATE OR REPLACE FUNCTION public.payout_admin_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  RETURN coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
    SELECT r.id, r.user_id, p.username, p.display_name, r.currency, r.exponent, r.amount_minor::text AS amount_minor, r.method, r.provider, r.country, r.holder, r.account,
      r.status, r.payment_reference, r.decision_note, r.created_at, r.decided_at, r.paid_at,
      (SELECT b.earned_minor::text FROM public.payout_balances(r.user_id) b WHERE b.currency = r.currency) AS earned_minor,
      (SELECT b.paid_minor::text FROM public.payout_balances(r.user_id) b WHERE b.currency = r.currency) AS paid_minor
    FROM public.payout_requests r JOIN public.profiles p ON p.id = r.user_id
    ORDER BY (r.status IN ('requested','approved','blocked','processing')) DESC, r.created_at DESC LIMIT 200) x), '[]'::jsonb);
END $function$;

CREATE OR REPLACE FUNCTION public.coin_admin_save(_kind text, _data jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE i uuid:=coalesce(nullif(_data->>'id','')::uuid,gen_random_uuid()); BEGIN
 IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
 PERFORM public.assert_step_up();
 IF _kind='pack' THEN
 INSERT INTO public.coin_packs(id,name,coins,bonus,popular,active) VALUES(i,_data->>'name',(_data->>'coins')::bigint,(_data->>'bonus')::bigint,(_data->>'popular')::boolean,(_data->>'active')::boolean)
 ON CONFLICT(id) DO UPDATE SET name=excluded.name,coins=excluded.coins,bonus=excluded.bonus,popular=excluded.popular,active=excluded.active,updated_at=now();
  -- Le prix saisi avec le pack est enregistré dans la même opération : un pack actif a toujours un prix, donc il apparaît dans la boutique.
  IF _data ? 'amount_minor' THEN
   INSERT INTO public.coin_prices(pack_id,country,currency,amount_minor,exponent,active) VALUES(i,_data->>'country',_data->>'currency',(_data->>'amount_minor')::bigint,(_data->>'exponent')::integer,true)
   ON CONFLICT(pack_id,country,currency) DO UPDATE SET amount_minor=excluded.amount_minor,exponent=excluded.exponent,active=true,updated_at=now();
  END IF;
  IF (_data->>'active')::boolean AND NOT EXISTS(SELECT 1 FROM public.coin_prices WHERE pack_id=i AND active) THEN RAISE EXCEPTION 'Indiquez le prix du pack : sans prix, il ne peut pas être proposé dans la boutique'; END IF;
 ELSIF _kind='price' THEN
 INSERT INTO public.coin_prices(id,pack_id,country,currency,amount_minor,exponent,google_product_id,active) VALUES(i,(_data->>'pack_id')::uuid,_data->>'country',_data->>'currency',(_data->>'amount_minor')::bigint,(_data->>'exponent')::integer,nullif(_data->>'google_product_id',''),(_data->>'active')::boolean)
 ON CONFLICT(id) DO UPDATE SET pack_id=excluded.pack_id,country=excluded.country,currency=excluded.currency,amount_minor=excluded.amount_minor,exponent=excluded.exponent,google_product_id=excluded.google_product_id,active=excluded.active,updated_at=now();
 ELSIF _kind='channel' THEN
 INSERT INTO public.coin_channels(id,provider,name,channel,country,currency,enabled) VALUES(i,_data->>'provider',_data->>'name',_data->>'channel',_data->>'country',_data->>'currency',(_data->>'enabled')::boolean)
 ON CONFLICT(id) DO UPDATE SET name=excluded.name,enabled=excluded.enabled,updated_at=now();
 IF EXISTS(SELECT 1 FROM public.coin_channels WHERE id=i AND (provider<>_data->>'provider' OR channel<>_data->>'channel' OR country<>_data->>'country' OR currency<>_data->>'currency')) THEN RAISE EXCEPTION 'Créez un nouveau moyen pour un autre marché ou prestataire'; END IF;
 ELSE RAISE EXCEPTION 'Configuration inconnue'; END IF;
 INSERT INTO public.admin_audit_log(actor_id,action,details) VALUES(auth.uid(),'coin_config',jsonb_build_object('kind',_kind,'id',i,'data',_data - 'verification_reference'));
 RETURN i;
END $function$;
