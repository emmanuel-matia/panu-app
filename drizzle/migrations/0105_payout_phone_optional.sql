CREATE OR REPLACE FUNCTION public.payout_eligibility(_user uuid) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE k public.payout_rules; birth date; warnings bigint; email_ok boolean; verified boolean;
BEGIN
  SELECT * INTO k FROM public.payout_rules WHERE id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Règles de retrait non définies'; END IF;
  SELECT p.birth_date INTO birth FROM public.profiles p WHERE p.id = _user;
  SELECT count(*) INTO warnings FROM public.content_reports c
    WHERE c.target_user_id = _user AND c.status = 'resolved' AND c.handled_at > now() - make_interval(days => k.clean_days);
  SELECT a.email_confirmed_at IS NOT NULL INTO email_ok FROM auth.users a WHERE a.id = _user;
  verified := public.is_verified(_user);
  RETURN jsonb_build_array(
    jsonb_build_object('key','age','state', CASE WHEN birth IS NOT NULL AND birth <= (current_date - make_interval(years => k.min_age))::date THEN 'met' ELSE 'unmet' END, 'required', k.min_age, 'missing', birth IS NULL),
    jsonb_build_object('key','verified','state', CASE WHEN verified THEN 'met' ELSE 'unmet' END),
    jsonb_build_object('key','warnings','state', CASE WHEN warnings = 0 THEN 'met' ELSE 'unmet' END, 'current', warnings, 'days', k.clean_days),
    -- Le téléphone est facultatif : le numéro du bénéficiaire est demandé dans la demande de retrait Mobile Money.
    jsonb_build_object('key','contact','state', CASE WHEN coalesce(email_ok,false) THEN 'met' ELSE 'unmet' END, 'email', coalesce(email_ok,false)),
    jsonb_build_object('key','kyc','state', CASE WHEN verified THEN 'met' ELSE 'unmet' END));
END $$;
REVOKE ALL ON FUNCTION public.payout_eligibility(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payout_eligibility(uuid) TO service_role;