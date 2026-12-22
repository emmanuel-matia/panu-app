ALTER TABLE public.payout_rules ADD COLUMN legacy_hold_released_at timestamptz, ADD COLUMN legacy_hold_released_by uuid;
COMMENT ON COLUMN public.payout_rules.legacy_hold_released_at IS 'Date à laquelle le fondateur a libéré les anciens gains : le délai hold_days ne retient plus rien à partir de là.';

CREATE TEMP TABLE _hr_before ON COMMIT DROP AS
  SELECT p.id AS user_id, b.currency, b.earned_minor, b.held_minor, b.reserved_minor, b.paid_minor, b.available_minor
  FROM (SELECT DISTINCT recipient_id AS id FROM public.gift_earnings) p, LATERAL public.payout_balances(p.id) b;

CREATE OR REPLACE FUNCTION public.gift_earning_held(_send uuid, _created timestamptz) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT EXISTS (SELECT 1 FROM public.gift_send_holds h WHERE h.send_id = _send AND h.released_at IS NULL)
    OR EXISTS (SELECT 1 FROM public.payout_rules k WHERE k.id AND k.hold_days > 0
      AND k.legacy_hold_released_at IS NULL
      AND (k.hold_applies_before IS NULL OR _created < k.hold_applies_before)
      AND _created > now() - make_interval(days => k.hold_days))
$$;

-- État de la libération, pour le fondateur seul.
CREATE FUNCTION public.payout_hold_status() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE k public.payout_rules;
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  SELECT * INTO k FROM public.payout_rules WHERE id;
  RETURN jsonb_build_object(
    'hold_days', k.hold_days,
    'released_at', k.legacy_hold_released_at,
    'suspended_count', (SELECT count(*) FROM public.gift_send_holds h WHERE h.released_at IS NULL),
    'waiting', coalesce((SELECT jsonb_agg(to_jsonb(x)) FROM (
      SELECT e.currency, e.exponent, count(*) AS earnings, count(DISTINCT e.recipient_id) AS creators,
        sum(e.creator_minor)::text AS creator_minor, sum(e.panu_minor)::text AS panu_minor
      FROM public.gift_earnings e JOIN public.coin_orders o ON o.id = e.order_id
      WHERE o.status <> 'refunded' AND k.legacy_hold_released_at IS NULL AND k.hold_days > 0
        AND (k.hold_applies_before IS NULL OR e.created_at < k.hold_applies_before)
        AND e.created_at > now() - make_interval(days => k.hold_days)
        AND NOT EXISTS (SELECT 1 FROM public.gift_send_holds h WHERE h.send_id = e.send_id AND h.released_at IS NULL)
      GROUP BY e.currency, e.exponent) x), '[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.payout_hold_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payout_hold_status() TO authenticated;

-- Libération par le fondateur : une seule fois, sans toucher aux lignes de gains.
CREATE FUNCTION public.payout_hold_release() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid(); k public.payout_rules; before jsonb;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  SELECT * INTO k FROM public.payout_rules WHERE id FOR UPDATE;
  IF k.legacy_hold_released_at IS NOT NULL THEN RAISE EXCEPTION 'Les anciens gains sont déjà libérés'; END IF;
  before := public.payout_hold_status();
  UPDATE public.payout_rules SET legacy_hold_released_at = now(), legacy_hold_released_by = a, updated_at = now() WHERE id;
  INSERT INTO public.admin_audit_log(actor_id, action, details) VALUES (a, 'payout_hold_release', jsonb_build_object('released', before->'waiting', 'hold_days', k.hold_days));
  RETURN public.payout_hold_status();
END $$;
REVOKE ALL ON FUNCTION public.payout_hold_release() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.payout_hold_release() TO authenticated;

-- Garde-fou : cette migration ne doit changer aucun solde.
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM (SELECT p.id AS user_id, b.currency, b.earned_minor, b.held_minor, b.reserved_minor, b.paid_minor, b.available_minor
      FROM (SELECT DISTINCT recipient_id AS id FROM public.gift_earnings) p, LATERAL public.payout_balances(p.id) b) n
    FULL JOIN _hr_before o ON o.user_id = n.user_id AND o.currency = n.currency
    WHERE o.user_id IS NULL OR n.user_id IS NULL OR (o.earned_minor, o.held_minor, o.reserved_minor, o.paid_minor, o.available_minor) IS DISTINCT FROM (n.earned_minor, n.held_minor, n.reserved_minor, n.paid_minor, n.available_minor)
  ) THEN RAISE EXCEPTION 'Un solde existant a changé : migration annulée'; END IF;
END $$;