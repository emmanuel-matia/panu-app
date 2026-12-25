CREATE TABLE public.sms_otp_challenges (
  id uuid PRIMARY KEY,
  phone text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('signin','link')),
  user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,
  code_hash text NOT NULL,
  ip_hash text,
  attempts integer NOT NULL DEFAULT 0,
  sent boolean NOT NULL DEFAULT false,
  verified_at timestamptz,
  consumed_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sms_otp_challenges_phone_idx ON public.sms_otp_challenges (phone, created_at DESC);
CREATE INDEX sms_otp_challenges_ip_idx ON public.sms_otp_challenges (ip_hash, created_at DESC);
CREATE INDEX sms_otp_challenges_created_idx ON public.sms_otp_challenges (created_at DESC);
CREATE INDEX sms_otp_challenges_user_idx ON public.sms_otp_challenges (user_id);
ALTER TABLE public.sms_otp_challenges ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.sms_otp_challenges FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.sms_otp_challenges TO service_role;

CREATE FUNCTION public.sms_otp_begin(_id uuid, _phone text, _purpose text, _user uuid, _code_hash text, _ip_hash text, _ttl_seconds integer, _daily_cap integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _last timestamptz; _n integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('sms_otp:' || _phone));
  SELECT max(created_at) INTO _last FROM sms_otp_challenges WHERE phone = _phone;
  IF _last IS NOT NULL AND _last > now() - interval '60 seconds' THEN
    RETURN jsonb_build_object('ok', false, 'reason', 'wait', 'seconds', ceil(extract(epoch FROM (_last + interval '60 seconds' - now())))::int);
  END IF;
  SELECT count(*) INTO _n FROM sms_otp_challenges WHERE phone = _phone AND created_at > now() - interval '1 hour';
  IF _n >= 5 THEN RETURN jsonb_build_object('ok', false, 'reason', 'phone_limit'); END IF;
  IF _ip_hash IS NOT NULL THEN
    SELECT count(*) INTO _n FROM sms_otp_challenges WHERE ip_hash = _ip_hash AND created_at > now() - interval '1 hour';
    IF _n >= 10 THEN RETURN jsonb_build_object('ok', false, 'reason', 'ip_limit'); END IF;
  END IF;
  SELECT count(*) INTO _n FROM sms_otp_challenges WHERE sent AND created_at > now() - interval '24 hours';
  IF _n >= _daily_cap THEN RETURN jsonb_build_object('ok', false, 'reason', 'daily_cap'); END IF;
  UPDATE sms_otp_challenges SET consumed_at = now() WHERE phone = _phone AND purpose = _purpose AND consumed_at IS NULL;
  DELETE FROM sms_otp_challenges WHERE verified_at IS NULL AND created_at < now() - interval '7 days';
  INSERT INTO sms_otp_challenges (id, phone, purpose, user_id, code_hash, ip_hash, expires_at)
  VALUES (_id, _phone, _purpose, _user, _code_hash, _ip_hash, now() + make_interval(secs => _ttl_seconds));
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE FUNCTION public.sms_otp_mark(_id uuid, _sent boolean)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE sms_otp_challenges SET sent = _sent, consumed_at = CASE WHEN _sent THEN consumed_at ELSE now() END WHERE id = _id;
$$;

CREATE FUNCTION public.sms_otp_verify(_phone text, _purpose text, _user uuid, _code_hash text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _c sms_otp_challenges%ROWTYPE;
BEGIN
  SELECT * INTO _c FROM sms_otp_challenges
   WHERE phone = _phone AND purpose = _purpose AND sent AND consumed_at IS NULL
     AND user_id IS NOT DISTINCT FROM _user
   ORDER BY created_at DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'reason', 'none'); END IF;
  IF _c.expires_at <= now() THEN
    UPDATE sms_otp_challenges SET consumed_at = now() WHERE id = _c.id;
    RETURN jsonb_build_object('ok', false, 'reason', 'expired');
  END IF;
  IF _c.attempts >= 5 THEN
    UPDATE sms_otp_challenges SET consumed_at = now() WHERE id = _c.id;
    RETURN jsonb_build_object('ok', false, 'reason', 'locked');
  END IF;
  IF _c.code_hash = _code_hash THEN
    UPDATE sms_otp_challenges SET attempts = attempts + 1, verified_at = now(), consumed_at = now() WHERE id = _c.id;
    RETURN jsonb_build_object('ok', true);
  END IF;
  UPDATE sms_otp_challenges SET attempts = attempts + 1, consumed_at = CASE WHEN attempts + 1 >= 5 THEN now() ELSE NULL END WHERE id = _c.id;
  RETURN jsonb_build_object('ok', false, 'reason', CASE WHEN _c.attempts + 1 >= 5 THEN 'locked' ELSE 'wrong' END);
END $$;

CREATE FUNCTION public.sms_auth_user_by_phone(_phone text)
RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT id FROM auth.users WHERE phone = regexp_replace(_phone, '\D', '', 'g') AND phone <> '' ORDER BY created_at LIMIT 1;
$$;

CREATE FUNCTION public.sms_signin_open()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM sms_otp_challenges WHERE verified_at IS NOT NULL);
$$;

REVOKE ALL ON FUNCTION public.sms_otp_begin(uuid, text, text, uuid, text, text, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sms_otp_mark(uuid, boolean) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sms_otp_verify(text, text, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sms_auth_user_by_phone(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sms_signin_open() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sms_otp_begin(uuid, text, text, uuid, text, text, integer, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.sms_otp_mark(uuid, boolean) TO service_role;
GRANT EXECUTE ON FUNCTION public.sms_otp_verify(text, text, uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.sms_auth_user_by_phone(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.sms_signin_open() TO service_role;