CREATE INDEX IF NOT EXISTS stories_author_created_idx ON public.stories (author_id, created_at DESC);

-- The caller's own contents with real views. No boost system exists yet, so 'boosted' is always false here;
-- when one is built, this is the single place that must report it (a boosted content never earns).
CREATE FUNCTION public.creator_contents(_kind text, _limit integer DEFAULT 50) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE u uuid := auth.uid(); k public.creator_rules; lim integer := least(greatest(coalesce(_limit, 50), 1), 100); eligible boolean; required bigint; total bigint; items jsonb;
BEGIN
  IF u IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
  IF _kind IS NULL OR _kind NOT IN ('post','video','story') THEN RAISE EXCEPTION 'Type de contenu invalide'; END IF;
  SELECT * INTO k FROM public.creator_rules WHERE id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Règles créateur non définies'; END IF;
  eligible := NOT EXISTS (SELECT 1 FROM jsonb_array_elements(public.creator_overview()->'conditions') c WHERE c->>'state' <> 'met');
  required := CASE WHEN _kind = 'video' THEN k.video_views ELSE k.post_views END;
  IF _kind = 'story' THEN
    SELECT count(*) INTO total FROM public.stories s WHERE s.author_id = u;
    SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO items FROM (
      SELECT s.id, s.media_type AS kind, coalesce(s.overlay_text, '') AS title, s.created_at, s.expires_at,
        (SELECT count(*) FROM public.story_views v WHERE v.story_id = s.id) AS views, false AS boosted
      FROM public.stories s WHERE s.author_id = u ORDER BY s.created_at DESC LIMIT lim) x;
  ELSE
    SELECT count(*) INTO total FROM public.posts po WHERE po.author_id = u AND (po.kind = 'video') = (_kind = 'video');
    SELECT coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb) INTO items FROM (
      SELECT po.id, po.kind, coalesce(nullif(btrim(po.title), ''), left(coalesce(po.caption, ''), 80)) AS title, po.created_at, NULL::timestamptz AS expires_at,
        (SELECT count(*) FROM public.post_view_events e WHERE e.post_id = po.id) AS views, false AS boosted
      FROM public.posts po WHERE po.author_id = u AND (po.kind = 'video') = (_kind = 'video') ORDER BY po.created_at DESC LIMIT lim) x;
  END IF;
  RETURN jsonb_build_object('kind', _kind, 'required', required, 'eligible', eligible, 'total', total, 'items', items);
END $$;
REVOKE ALL ON FUNCTION public.creator_contents(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.creator_contents(text, integer) TO authenticated, service_role;