CREATE SEQUENCE public.audience_visitor_label_seq START 1001;

CREATE TABLE public.audience_visitors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_hash text UNIQUE,
  user_id uuid UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  label bigint NOT NULL DEFAULT nextval('public.audience_visitor_label_seq'),
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  visits integer NOT NULL DEFAULT 1,
  country_code text,
  device text,
  CONSTRAINT audience_visitors_identity CHECK ((key_hash IS NULL) <> (user_id IS NULL)),
  CONSTRAINT audience_visitors_country CHECK (country_code IS NULL OR country_code ~ '^[A-Z]{2}$'),
  CONSTRAINT audience_visitors_device CHECK (device IS NULL OR char_length(device) <= 60)
);
ALTER SEQUENCE public.audience_visitor_label_seq OWNED BY public.audience_visitors.label;
CREATE INDEX audience_visitors_last_seen_idx ON public.audience_visitors (last_seen_at DESC, id);

CREATE TABLE public.audience_visit_days (
  visitor_id uuid NOT NULL REFERENCES public.audience_visitors(id) ON DELETE CASCADE,
  day date NOT NULL,
  visits integer NOT NULL DEFAULT 1,
  PRIMARY KEY (visitor_id, day)
);
CREATE INDEX audience_visit_days_day_idx ON public.audience_visit_days (day, visitor_id);

REVOKE ALL ON public.audience_visitors, public.audience_visit_days FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.audience_visitors, public.audience_visit_days TO service_role;
REVOKE ALL ON SEQUENCE public.audience_visitor_label_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.audience_visitor_label_seq TO service_role;
ALTER TABLE public.audience_visitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audience_visit_days ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS profiles_last_seen_idx ON public.profiles (last_seen_at DESC) WHERE last_seen_at IS NOT NULL;

-- Enregistre une visite. Appelée uniquement par le serveur.
CREATE FUNCTION public.audience_record_visit(_key_hash text, _user_id uuid, _country text, _device text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _row public.audience_visitors; _anon public.audience_visitors;
  _country_ok text := CASE WHEN upper(_country) ~ '^[A-Z]{2}$' THEN upper(_country) END;
  _device_ok text := NULLIF(left(btrim(COALESCE(_device, '')), 60), '');
  _today date := (now() AT TIME ZONE 'UTC')::date; _new boolean := false; _session boolean;
BEGIN
  IF _key_hash IS NULL OR _key_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Identifiant de visite invalide'; END IF;
  IF _user_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user_id) THEN _user_id := NULL; END IF;

  IF _user_id IS NULL THEN
    INSERT INTO public.audience_visitors (key_hash, country_code, device) VALUES (_key_hash, _country_ok, _device_ok)
      ON CONFLICT (key_hash) DO NOTHING RETURNING * INTO _row;
    IF FOUND THEN _new := true; ELSE SELECT * INTO _row FROM public.audience_visitors WHERE key_hash = _key_hash FOR UPDATE; END IF;
  ELSE
    INSERT INTO public.audience_visitors (user_id, country_code, device) VALUES (_user_id, _country_ok, _device_ok)
      ON CONFLICT (user_id) DO NOTHING RETURNING * INTO _row;
    IF FOUND THEN _new := true; ELSE SELECT * INTO _row FROM public.audience_visitors WHERE user_id = _user_id FOR UPDATE; END IF;
    -- Le visiteur anonyme de ce navigateur est la même personne : on le fusionne avec le compte.
    SELECT * INTO _anon FROM public.audience_visitors WHERE key_hash = _key_hash FOR UPDATE;
    IF FOUND THEN
      INSERT INTO public.audience_visit_days (visitor_id, day, visits)
        SELECT _row.id, d.day, d.visits FROM public.audience_visit_days d WHERE d.visitor_id = _anon.id
        ON CONFLICT (visitor_id, day) DO UPDATE SET visits = public.audience_visit_days.visits + EXCLUDED.visits;
      DELETE FROM public.audience_visitors WHERE id = _anon.id;
      UPDATE public.audience_visitors SET
        visits = CASE WHEN _new THEN _anon.visits ELSE visits + _anon.visits END,
        first_seen_at = LEAST(first_seen_at, _anon.first_seen_at),
        last_seen_at = CASE WHEN _new THEN _anon.last_seen_at ELSE GREATEST(last_seen_at, _anon.last_seen_at) END
        WHERE id = _row.id RETURNING * INTO _row;
      _new := false;
    END IF;
  END IF;
  IF _row.id IS NULL THEN RETURN; END IF;

  _session := _new OR _row.last_seen_at < now() - interval '30 minutes';
  IF NOT _new THEN
    UPDATE public.audience_visitors SET last_seen_at = now(), visits = visits + CASE WHEN _session THEN 1 ELSE 0 END,
      country_code = COALESCE(_country_ok, country_code), device = COALESCE(_device_ok, device) WHERE id = _row.id;
  END IF;
  INSERT INTO public.audience_visit_days (visitor_id, day, visits) VALUES (_row.id, _today, 1)
    ON CONFLICT (visitor_id, day) DO UPDATE SET visits = public.audience_visit_days.visits + CASE WHEN _session THEN 1 ELSE 0 END;

  IF random() < 0.01 THEN
    DELETE FROM public.audience_visitors WHERE user_id IS NULL AND last_seen_at < now() - interval '13 months';
    DELETE FROM public.audience_visit_days WHERE day < _today - 400;
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.audience_record_visit(text, uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.audience_record_visit(text, uuid, text, text) TO service_role;

-- Chiffres des quatre cartes. Fondateur uniquement.
CREATE FUNCTION public.audience_summary(_from timestamptz, _to timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _d1 date := (_from AT TIME ZONE 'UTC')::date; _d2 date := (_to AT TIME ZONE 'UTC')::date;
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF _from IS NULL OR _to IS NULL OR _to < _from OR _to - _from > interval '400 days' THEN RAISE EXCEPTION 'Période invalide'; END IF;
  RETURN jsonb_build_object(
    'visitors_total', (SELECT count(*) FROM public.audience_visitors),
    'visitors_anonymous', (SELECT count(*) FROM public.audience_visitors WHERE user_id IS NULL),
    'visits_total', (SELECT COALESCE(sum(visits), 0) FROM public.audience_visitors),
    'members_total', (SELECT count(*) FROM public.profiles),
    'members_period', (SELECT count(*) FROM public.profiles WHERE created_at >= _from AND created_at <= _to),
    'active_now', (SELECT count(*) FROM public.profiles WHERE last_seen_at > now() - interval '3 minutes'),
    'unique_period', (SELECT count(DISTINCT visitor_id) FROM public.audience_visit_days WHERE day BETWEEN _d1 AND _d2),
    'visits_period', (SELECT COALESCE(sum(visits), 0) FROM public.audience_visit_days WHERE day BETWEEN _d1 AND _d2),
    'measured_since', (SELECT min(first_seen_at) FROM public.audience_visitors),
    'countries', COALESCE((SELECT jsonb_agg(c ORDER BY c) FROM (
       SELECT country_code c FROM public.audience_visitors WHERE country_code IS NOT NULL
       UNION SELECT country_code FROM public.profiles WHERE country_code ~ '^[A-Z]{2}$') x), '[]'::jsonb)
  );
END $$;
REVOKE ALL ON FUNCTION public.audience_summary(timestamptz, timestamptz) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audience_summary(timestamptz, timestamptz) TO authenticated;

-- Listes détaillées. _kind : visitors | members | active. Fondateur uniquement.
CREATE FUNCTION public.audience_list(_kind text, _q text DEFAULT NULL, _country text DEFAULT NULL, _status text DEFAULT 'all',
  _from timestamptz DEFAULT NULL, _to timestamptz DEFAULT NULL, _limit integer DEFAULT 30, _offset integer DEFAULT 0)
RETURNS TABLE(row_id uuid, user_id uuid, username text, display_name text, avatar_url text, label bigint, country_code text, device text,
  first_seen_at timestamptz, last_seen_at timestamptz, visits bigint, registered_at timestamptz, account_status text, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE
  _like text; _cc text := CASE WHEN upper(_country) ~ '^[A-Z]{2}$' THEN upper(_country) END;
  _st text := COALESCE(NULLIF(btrim(_status), ''), 'all');
  _lim integer := LEAST(GREATEST(COALESCE(_limit, 30), 1), 100); _off integer := GREATEST(COALESCE(_offset, 0), 0);
  _d1 date := (_from AT TIME ZONE 'UTC')::date; _d2 date := (COALESCE(_to, now()) AT TIME ZONE 'UTC')::date;
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  _like := CASE WHEN _q IS NULL OR btrim(_q) = '' THEN NULL
    ELSE '%' || replace(replace(replace(lower(btrim(ltrim(btrim(_q), '@'))), '\', '\\'), '%', '\%'), '_', '\_') || '%' END;

  IF _kind = 'visitors' THEN
    RETURN QUERY
    WITH base AS (
      SELECT v.id, v.user_id AS uid, p.username, p.display_name, p.avatar_url, v.label, COALESCE(v.country_code, p.country_code) AS cc, v.device,
        v.first_seen_at AS fs, v.last_seen_at AS ls,
        CASE WHEN _from IS NULL THEN v.visits::bigint
             ELSE (SELECT COALESCE(sum(d.visits), 0) FROM public.audience_visit_days d WHERE d.visitor_id = v.id AND d.day BETWEEN _d1 AND _d2) END AS n,
        p.created_at AS reg
      FROM public.audience_visitors v LEFT JOIN public.profiles p ON p.id = v.user_id
      WHERE (_from IS NULL OR EXISTS (SELECT 1 FROM public.audience_visit_days d WHERE d.visitor_id = v.id AND d.day BETWEEN _d1 AND _d2))
        AND (_st = 'all' OR (_st = 'member' AND v.user_id IS NOT NULL) OR (_st = 'anonymous' AND v.user_id IS NULL))
        AND (_cc IS NULL OR COALESCE(v.country_code, p.country_code) = _cc)
        AND (_like IS NULL OR lower(p.username) LIKE _like ESCAPE '\' OR lower(p.display_name) LIKE _like ESCAPE '\'
             OR (v.user_id IS NULL AND ('v-' || v.label::text) LIKE _like ESCAPE '\')
             OR (v.user_id IS NULL AND v.label::text = regexp_replace(btrim(_q), '\D', '', 'g')))
    )
    SELECT b.id, b.uid, b.username, b.display_name, b.avatar_url, b.label, b.cc, b.device, b.fs, b.ls, b.n, b.reg,
      CASE WHEN b.uid IS NULL THEN 'anonymous' ELSE 'member' END, count(*) OVER ()
    FROM base b ORDER BY b.ls DESC, b.id LIMIT _lim OFFSET _off;

  ELSIF _kind IN ('members', 'active') THEN
    RETURN QUERY
    WITH base AS (
      SELECT p.id, p.username, p.display_name, p.avatar_url, p.country_code AS cc, v.device, v.first_seen_at AS fs,
        GREATEST(p.last_seen_at, v.last_seen_at) AS ls, COALESCE(v.visits, 0)::bigint AS n, p.created_at AS reg, public.account_status(p.id) AS st
      FROM public.profiles p LEFT JOIN public.audience_visitors v ON v.user_id = p.id
      WHERE (_kind = 'members' OR p.last_seen_at > COALESCE(_from, now() - interval '3 minutes'))
        AND (_kind = 'active' OR ((_from IS NULL OR p.created_at >= _from) AND (_to IS NULL OR p.created_at <= _to)))
        AND (_cc IS NULL OR p.country_code = _cc)
        AND (_like IS NULL OR lower(p.username) LIKE _like ESCAPE '\' OR lower(p.display_name) LIKE _like ESCAPE '\')
    ), f AS (SELECT * FROM base b WHERE _st = 'all' OR b.st = _st)
    SELECT f.id, f.id, f.username, f.display_name, f.avatar_url, NULL::bigint, f.cc, f.device, f.fs, f.ls, f.n, f.reg, f.st, count(*) OVER ()
    FROM f ORDER BY CASE WHEN _kind = 'active' THEN f.ls END DESC NULLS LAST, f.reg DESC, f.id LIMIT _lim OFFSET _off;
  ELSE
    RAISE EXCEPTION 'Liste inconnue';
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.audience_list(text, text, text, text, timestamptz, timestamptz, integer, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.audience_list(text, text, text, text, timestamptz, timestamptz, integer, integer) TO authenticated;