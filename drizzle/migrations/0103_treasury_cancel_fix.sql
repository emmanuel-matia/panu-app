CREATE OR REPLACE FUNCTION public.treasury_withdrawal_cancel(_id uuid, _note text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid(); why text := btrim(coalesce(_note,'')); w public.treasury_withdrawals;
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Accès financier réservé'; END IF;
  PERFORM public.assert_step_up();
  IF length(why) NOT BETWEEN 4 AND 300 THEN RAISE EXCEPTION 'Indiquez le motif de l’annulation'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('panu_treasury', 78));
  SELECT * INTO w FROM public.treasury_withdrawals t WHERE t.id = _id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Retrait introuvable'; END IF;
  IF w.status <> 'recorded' THEN RAISE EXCEPTION 'Ce retrait est déjà annulé'; END IF;
  UPDATE public.treasury_withdrawals t SET status = 'cancelled', cancelled_at = now(), cancelled_by = a, cancel_note = why WHERE t.id = _id;
  INSERT INTO public.admin_audit_log(actor_id, action, details)
    VALUES (a, 'treasury_withdrawal_cancelled', jsonb_build_object('id', _id, 'amount_minor', w.amount_minor, 'currency', w.currency, 'reference', w.reference, 'note', why));
  RETURN jsonb_build_object('id', _id);
END $$;