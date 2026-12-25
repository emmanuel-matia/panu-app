CREATE TABLE public.assistant_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT true,
  hourly_limit integer NOT NULL DEFAULT 30 CHECK (hourly_limit BETWEEN 1 AND 1000),
  daily_limit integer NOT NULL DEFAULT 100 CHECK (daily_limit BETWEEN 1 AND 5000),
  model_tier text NOT NULL DEFAULT 'rapide' CHECK (model_tier IN ('rapide','complet')),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
ALTER TABLE public.assistant_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assistant_settings FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.assistant_settings TO service_role;
INSERT INTO public.assistant_settings(id) VALUES (true);

CREATE TABLE public.assistant_usage (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('message','dictation')),
  ok boolean,
  provider text,
  chars_in integer NOT NULL DEFAULT 0,
  chars_out integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assistant_usage_user_idx ON public.assistant_usage (user_id, created_at DESC);
CREATE INDEX assistant_usage_recent_idx ON public.assistant_usage (created_at DESC);
ALTER TABLE public.assistant_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.assistant_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.assistant_usage TO service_role;

-- Ouvre une demande : refuse si l'assistant est désactivé ou si le membre dépasse ses limites.
CREATE FUNCTION public.assistant_begin(_user uuid, _kind text, _chars_in integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE s public.assistant_settings%ROWTYPE; _n integer; _id bigint;
BEGIN
  SELECT * INTO s FROM public.assistant_settings WHERE id;
  IF NOT s.enabled THEN RETURN jsonb_build_object('ok', false, 'reason', 'disabled'); END IF;
  PERFORM pg_advisory_xact_lock(hashtext('assistant:' || _user::text));
  SELECT count(*) INTO _n FROM public.assistant_usage u WHERE u.user_id = _user AND u.created_at > now() - interval '1 hour';
  IF _n >= s.hourly_limit THEN RETURN jsonb_build_object('ok', false, 'reason', 'hour'); END IF;
  SELECT count(*) INTO _n FROM public.assistant_usage u WHERE u.user_id = _user AND u.created_at > now() - interval '24 hours';
  IF _n >= s.daily_limit THEN RETURN jsonb_build_object('ok', false, 'reason', 'day'); END IF;
  INSERT INTO public.assistant_usage(user_id, kind, chars_in) VALUES (_user, _kind, greatest(coalesce(_chars_in, 0), 0)) RETURNING id INTO _id;
  RETURN jsonb_build_object('ok', true, 'id', _id, 'model_tier', s.model_tier);
END $$;
REVOKE ALL ON FUNCTION public.assistant_begin(uuid, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assistant_begin(uuid, text, integer) TO service_role;

CREATE FUNCTION public.assistant_finish(_id bigint, _ok boolean, _provider text, _chars_out integer)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO '' AS $$
  UPDATE public.assistant_usage SET ok = _ok, provider = _provider, chars_out = greatest(coalesce(_chars_out, 0), 0) WHERE id = _id;
$$;
REVOKE ALL ON FUNCTION public.assistant_finish(bigint, boolean, text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.assistant_finish(bigint, boolean, text, integer) TO service_role;

-- Seule information lisible par un membre : l'assistant est-il ouvert ?
CREATE FUNCTION public.assistant_status()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $$
  SELECT jsonb_build_object('enabled', s.enabled) FROM public.assistant_settings s WHERE s.id;
$$;
REVOKE ALL ON FUNCTION public.assistant_status() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistant_status() TO authenticated, service_role;

CREATE FUNCTION public.assistant_admin_state() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN jsonb_build_object(
    'settings', (SELECT jsonb_build_object('enabled', s.enabled, 'hourly_limit', s.hourly_limit, 'daily_limit', s.daily_limit, 'model_tier', s.model_tier, 'updated_at', s.updated_at) FROM public.assistant_settings s WHERE s.id),
    'stats', jsonb_build_object(
      'users_24h', (SELECT count(DISTINCT u.user_id) FROM public.assistant_usage u WHERE u.created_at > now() - interval '24 hours'),
      'users_7d', (SELECT count(DISTINCT u.user_id) FROM public.assistant_usage u WHERE u.created_at > now() - interval '7 days'),
      'users_30d', (SELECT count(DISTINCT u.user_id) FROM public.assistant_usage u WHERE u.created_at > now() - interval '30 days'),
      'conversations_total', (SELECT count(*) FROM public.assistant_conversations),
      'conversations_7d', (SELECT count(*) FROM public.assistant_conversations c WHERE c.created_at > now() - interval '7 days'),
      'members_total', (SELECT count(DISTINCT c.user_id) FROM public.assistant_conversations c),
      'replies_total', (SELECT count(*) FROM public.assistant_messages m WHERE m.role = 'assistant'),
      'requests_24h', (SELECT count(*) FROM public.assistant_usage u WHERE u.created_at > now() - interval '24 hours'),
      'requests_7d', (SELECT count(*) FROM public.assistant_usage u WHERE u.created_at > now() - interval '7 days'),
      'requests_30d', (SELECT count(*) FROM public.assistant_usage u WHERE u.created_at > now() - interval '30 days'),
      'failed_7d', (SELECT count(*) FROM public.assistant_usage u WHERE u.ok IS NOT TRUE AND u.created_at > now() - interval '7 days'),
      'chars_in_30d', (SELECT coalesce(sum(u.chars_in), 0) FROM public.assistant_usage u WHERE u.created_at > now() - interval '30 days'),
      'chars_out_30d', (SELECT coalesce(sum(u.chars_out), 0) FROM public.assistant_usage u WHERE u.created_at > now() - interval '30 days'),
      'since', (SELECT min(u.created_at) FROM public.assistant_usage u)
    ),
    'by_provider', (SELECT coalesce(jsonb_agg(p), '[]'::jsonb) FROM (
        SELECT u.provider, count(*) AS replies, coalesce(sum(u.chars_in), 0) AS chars_in, coalesce(sum(u.chars_out), 0) AS chars_out
        FROM public.assistant_usage u WHERE u.ok AND u.created_at > now() - interval '30 days'
        GROUP BY u.provider ORDER BY count(*) DESC) p),
    'by_day', (SELECT coalesce(jsonb_agg(d), '[]'::jsonb) FROM (
        SELECT (u.created_at AT TIME ZONE 'UTC')::date AS day, count(*) AS requests, count(DISTINCT u.user_id) AS users
        FROM public.assistant_usage u WHERE u.created_at > now() - interval '14 days'
        GROUP BY 1 ORDER BY 1 DESC) d)
  );
END $$;
REVOKE ALL ON FUNCTION public.assistant_admin_state() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistant_admin_state() TO authenticated, service_role;

CREATE FUNCTION public.assistant_admin_set(_enabled boolean, _hourly integer, _daily integer, _model_tier text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE a uuid := auth.uid();
BEGIN
  IF NOT public.is_founder(a) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  IF _enabled IS NULL OR _hourly IS NULL OR _daily IS NULL OR _hourly NOT BETWEEN 1 AND 1000 OR _daily NOT BETWEEN 1 AND 5000 OR _daily < _hourly
     OR _model_tier NOT IN ('rapide','complet') THEN
    RAISE EXCEPTION 'Réglages invalides';
  END IF;
  UPDATE public.assistant_settings SET enabled = _enabled, hourly_limit = _hourly, daily_limit = _daily, model_tier = _model_tier, updated_at = now(), updated_by = a WHERE id;
  INSERT INTO public.admin_audit_log(actor_id, action, details)
  VALUES (a, 'assistant_settings_set', jsonb_build_object('enabled', _enabled, 'hourly_limit', _hourly, 'daily_limit', _daily, 'model_tier', _model_tier));
  RETURN jsonb_build_object('ok', true);
END $$;
REVOKE ALL ON FUNCTION public.assistant_admin_set(boolean, integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assistant_admin_set(boolean, integer, integer, text) TO authenticated, service_role;