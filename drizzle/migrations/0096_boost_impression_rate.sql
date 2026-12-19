-- Founder-set price of 1,000 impressions of a boosted post (minor units of the campaign currency).
ALTER TABLE public.boost_settings ADD COLUMN cpm_minor bigint NOT NULL DEFAULT 100 CHECK (cpm_minor BETWEEN 1 AND 100000);

DROP FUNCTION public.boost_settings_set(bigint,bigint,integer);
CREATE FUNCTION public.boost_settings_set(_min_minor bigint, _max_minor bigint, _max_days integer, _cpm_minor bigint) RETURNS void
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $fn$
DECLARE old public.boost_settings; BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF _min_minor IS NULL OR _max_minor IS NULL OR _max_days IS NULL OR _cpm_minor IS NULL OR _min_minor < 100 OR _max_minor < _min_minor OR _max_minor > 10000000 OR _max_days NOT BETWEEN 1 AND 30 OR _cpm_minor NOT BETWEEN 1 AND 100000 THEN RAISE EXCEPTION 'Limites invalides'; END IF;
  SELECT * INTO old FROM public.boost_settings WHERE id FOR UPDATE;
  UPDATE public.boost_settings SET min_minor=_min_minor, max_minor=_max_minor, max_days=_max_days, cpm_minor=_cpm_minor, updated_by=auth.uid(), updated_at=now() WHERE id;
  INSERT INTO public.admin_audit_log(actor_id,action,details) VALUES(auth.uid(),'boost_settings_set',jsonb_build_object('min_minor',_min_minor,'max_minor',_max_minor,'max_days',_max_days,'cpm_minor',_cpm_minor,
    'previous',jsonb_build_object('min_minor',old.min_minor,'max_minor',old.max_minor,'max_days',old.max_days,'cpm_minor',old.cpm_minor)));
END $fn$;
REVOKE ALL ON FUNCTION public.boost_settings_set(bigint,bigint,integer,bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.boost_settings_set(bigint,bigint,integer,bigint) TO authenticated;