CREATE TABLE public.monetization_source_switches (
  source text PRIMARY KEY CHECK (source IN ('cadeaux_publications','abonnements','pub_videos','pub_lives','reels','reutilisation','modeles','partenariats','ventes')),
  enabled boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid
);
GRANT ALL ON public.monetization_source_switches TO service_role;
ALTER TABLE public.monetization_source_switches ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.monetization_source_switches FROM PUBLIC, anon, authenticated;

-- Platform-wide state. Without a founder decision: gifts on publications and the automatic sources stay on, the others stay off.
CREATE FUNCTION public.monetization_source_enabled(_source text) RETURNS boolean
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT coalesce((SELECT w.enabled FROM public.monetization_source_switches w WHERE w.source = _source),
    _source IN ('cadeaux_publications','pub_lives','partenariats','ventes'))
$fn$;
REVOKE ALL ON FUNCTION public.monetization_source_enabled(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.monetization_source_enabled(text) TO service_role;

CREATE FUNCTION public.monetization_switches_all() RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT jsonb_agg(jsonb_build_object('source', x.source, 'enabled', public.monetization_source_enabled(x.source)) ORDER BY x.ord)
  FROM unnest(ARRAY['cadeaux_publications','abonnements','pub_videos','pub_lives','reels','reutilisation','modeles','partenariats','ventes']) WITH ORDINALITY AS x(source, ord)
$fn$;
REVOKE ALL ON FUNCTION public.monetization_switches_all() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.monetization_switches_all() TO service_role;

CREATE FUNCTION public.monetization_switches() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN public.monetization_switches_all();
END $fn$;
REVOKE ALL ON FUNCTION public.monetization_switches() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.monetization_switches() TO authenticated;

CREATE FUNCTION public.monetization_switch_set(_source text, _enabled boolean) RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE prev boolean;
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF _source IS NULL OR _source NOT IN ('cadeaux_publications','abonnements','pub_videos','pub_lives','reels','reutilisation','modeles','partenariats','ventes') THEN RAISE EXCEPTION 'Source inconnue'; END IF;
  IF _enabled IS NULL THEN RAISE EXCEPTION 'État inconnu'; END IF;
  prev := public.monetization_source_enabled(_source);
  INSERT INTO public.monetization_source_switches(source, enabled, updated_by) VALUES (_source, _enabled, auth.uid())
    ON CONFLICT (source) DO UPDATE SET enabled = EXCLUDED.enabled, updated_at = now(), updated_by = EXCLUDED.updated_by;
  INSERT INTO public.admin_audit_log(actor_id, action, details) VALUES (auth.uid(), 'monetization_switch_set',
    jsonb_build_object('source', _source, 'enabled', _enabled, 'previous', prev));
  RETURN public.monetization_switches_all();
END $fn$;
REVOKE ALL ON FUNCTION public.monetization_switch_set(text, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.monetization_switch_set(text, boolean) TO authenticated;

-- The founder's general switch comes first; an account-level decision can only restrict a source that is on.
CREATE OR REPLACE FUNCTION public.creator_source_status(_user uuid, _source text) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT CASE WHEN NOT public.monetization_source_enabled(_source) THEN 'inactive'
    ELSE coalesce((SELECT s.status FROM public.creator_source_states s WHERE s.user_id = _user AND s.source = _source), 'active') END
$fn$;