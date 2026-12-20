CREATE TABLE public.creator_source_states (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('cadeaux_publications','abonnements','pub_videos','reels','reutilisation','modeles')),
  status text NOT NULL CHECK (status IN ('active','inactive','suspended')),
  reason text NOT NULL DEFAULT '' CHECK (length(reason) <= 300),
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  PRIMARY KEY (user_id, source)
);
ALTER TABLE public.creator_source_states ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.creator_source_states FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.creator_source_states TO service_role;

-- Effective state: gifts on publications stay active unless the founder says otherwise; every other source waits for the founder.
CREATE FUNCTION public.creator_source_status(_user uuid, _source text) RETURNS text
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT coalesce((SELECT s.status FROM public.creator_source_states s WHERE s.user_id = _user AND s.source = _source),
    CASE WHEN _source = 'cadeaux_publications' THEN 'active' ELSE 'inactive' END)
$fn$;
REVOKE ALL ON FUNCTION public.creator_source_status(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creator_source_status(uuid, text) TO service_role;

CREATE FUNCTION public.creator_sources_of(_user uuid) RETURNS jsonb
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
  SELECT jsonb_agg(jsonb_build_object('source', x.source, 'status', public.creator_source_status(_user, x.source),
    'decided', EXISTS (SELECT 1 FROM public.creator_source_states s WHERE s.user_id = _user AND s.source = x.source)) ORDER BY x.ord)
  FROM unnest(ARRAY['cadeaux_publications','abonnements','pub_videos','reels','reutilisation','modeles']) WITH ORDINALITY AS x(source, ord)
$fn$;
REVOKE ALL ON FUNCTION public.creator_sources_of(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.creator_sources_of(uuid) TO service_role;

CREATE FUNCTION public.my_creator_sources() RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  RETURN public.creator_sources_of(auth.uid());
END $fn$;
REVOKE ALL ON FUNCTION public.my_creator_sources() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_creator_sources() TO authenticated;

CREATE FUNCTION public.creator_sources_admin(_username text) RETURNS jsonb
 LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE q text := lower(btrim(coalesce(_username, ''), ' @'));
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  IF length(q) < 2 OR length(q) > 40 THEN RETURN '[]'::jsonb; END IF;
  RETURN coalesce((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'username', p.username, 'display_name', p.display_name, 'sources', public.creator_sources_of(p.id)) ORDER BY p.username)
    FROM (SELECT id, username, display_name FROM public.profiles WHERE lower(username) LIKE replace(replace(q, '%', ''), '_', '\_') || '%' ORDER BY username LIMIT 10) p), '[]'::jsonb);
END $fn$;
REVOKE ALL ON FUNCTION public.creator_sources_admin(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creator_sources_admin(text) TO authenticated;

CREATE FUNCTION public.creator_source_set(_user uuid, _source text, _status text, _reason text DEFAULT '') RETURNS jsonb
 LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $fn$
DECLARE prev text; r text := btrim(coalesce(_reason, ''));
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF _source IS NULL OR _source NOT IN ('cadeaux_publications','abonnements','pub_videos','reels','reutilisation','modeles') THEN RAISE EXCEPTION 'Source inconnue'; END IF;
  IF _status IS NULL OR _status NOT IN ('active','inactive','suspended') THEN RAISE EXCEPTION 'État inconnu'; END IF;
  IF length(r) > 300 THEN RAISE EXCEPTION 'Motif trop long'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _user) THEN RAISE EXCEPTION 'Compte introuvable'; END IF;
  prev := public.creator_source_status(_user, _source);
  INSERT INTO public.creator_source_states(user_id, source, status, reason, updated_by) VALUES (_user, _source, _status, r, auth.uid())
    ON CONFLICT (user_id, source) DO UPDATE SET status = EXCLUDED.status, reason = EXCLUDED.reason, updated_at = now(), updated_by = EXCLUDED.updated_by;
  INSERT INTO public.admin_audit_log(actor_id, action, details) VALUES (auth.uid(), 'creator_source_set',
    jsonb_build_object('user_id', _user, 'source', _source, 'status', _status, 'previous', prev, 'reason', r));
  RETURN public.creator_sources_of(_user);
END $fn$;
REVOKE ALL ON FUNCTION public.creator_source_set(uuid, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creator_source_set(uuid, text, text, text) TO authenticated;

-- A creator whose "gifts on publications" source is off receives no new gift on a publication or profile: refused before any debit.
DO $do$
DECLARE def text := pg_get_functiondef('public.gift_send(uuid,text,uuid,bigint,uuid,text,integer)'::regprocedure);
  anchor text := 'IF NOT FOUND THEN RAISE EXCEPTION ''Destinataire indisponible''; END IF;';
BEGIN
  IF position(anchor IN def) = 0 OR position('creator_source_status' IN def) > 0 THEN RAISE EXCEPTION 'gift_send: point d''insertion introuvable'; END IF;
  EXECUTE replace(def, anchor, anchor || E'\n IF _kind IN (''post'',''profile'') AND public.creator_source_status(r,''cadeaux_publications'')<>''active'' THEN RAISE EXCEPTION ''Ce créateur ne reçoit pas de cadeaux sur ses publications pour l’instant''; END IF;');
END $do$;

-- Founder decision of 20 Dec. 2026: 70 % creator / 30 % PANU for every gift sent from now on.
UPDATE public.gift_revenue_config SET creator_percent = 70, panu_percent = 30, updated_at = now() WHERE singleton;
INSERT INTO public.admin_audit_log(actor_id, action, details)
  SELECT public.founder_id(), 'gift_revenue_config', jsonb_build_object('creator_percent', 70, 'previous', 50, 'origin', 'décision du fondateur du 20 déc. 2026, appliquée par migration')
  WHERE public.founder_id() IS NOT NULL;