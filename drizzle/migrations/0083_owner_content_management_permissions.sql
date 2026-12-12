
ALTER TABLE public.posts ADD COLUMN IF NOT EXISTS hidden_at timestamptz, ADD COLUMN IF NOT EXISTS hidden_by uuid, ADD COLUMN IF NOT EXISTS hidden_reason text;
CREATE INDEX IF NOT EXISTS posts_hidden_at_idx ON public.posts (hidden_at) WHERE hidden_at IS NOT NULL;

CREATE TABLE public.admin_permissions (
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  permission text NOT NULL CHECK (permission IN ('content_view','content_hide','content_delete','comments_manage','reports_review','users_view')),
  granted_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, permission)
);
CREATE INDEX admin_permissions_granted_by_idx ON public.admin_permissions (granted_by);
GRANT ALL ON public.admin_permissions TO service_role;
ALTER TABLE public.admin_permissions ENABLE ROW LEVEL SECURITY;

-- Les administrateurs déjà en place gardent ce qu'ils pouvaient faire jusqu'ici.
INSERT INTO public.admin_permissions (user_id, permission)
SELECT r.user_id, p FROM public.user_roles r
CROSS JOIN unnest(ARRAY['content_view','content_hide','content_delete','comments_manage','reports_review','users_view']) p
WHERE r.role = 'admin' AND r.user_id <> public.founder_id()
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.has_admin_permission(_uid uuid, _perm text)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT public.is_founder(_uid) OR (public.has_role(_uid, 'admin') AND EXISTS (
    SELECT 1 FROM public.admin_permissions a WHERE a.user_id = _uid AND a.permission = _perm))
$f$;

CREATE OR REPLACE FUNCTION public.my_admin_permissions()
RETURNS text[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
  SELECT CASE
    WHEN public.is_founder(auth.uid()) THEN ARRAY['content_view','content_hide','content_delete','comments_manage','reports_review','users_view']
    WHEN public.has_role(auth.uid(), 'admin') THEN COALESCE((SELECT array_agg(a.permission ORDER BY a.permission) FROM public.admin_permissions a WHERE a.user_id = auth.uid()), ARRAY[]::text[])
    ELSE ARRAY[]::text[] END
$f$;

CREATE OR REPLACE FUNCTION public.admin_list_permissions()
RETURNS TABLE(user_id uuid, permissions text[]) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN QUERY SELECT r.user_id, COALESCE((SELECT array_agg(a.permission ORDER BY a.permission) FROM public.admin_permissions a WHERE a.user_id = r.user_id), ARRAY[]::text[])
  FROM public.user_roles r WHERE r.role = 'admin' AND r.user_id <> public.founder_id();
END $f$;

CREATE OR REPLACE FUNCTION public.admin_set_permissions(_target uuid, _perms text[])
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _clean text[];
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF public.is_founder(_target) THEN RAISE EXCEPTION 'Le compte du fondateur ne peut pas être modifié ici'; END IF;
  IF NOT public.has_role(_target, 'admin') THEN RAISE EXCEPTION 'Ce compte n''est pas administrateur'; END IF;
  SELECT COALESCE(array_agg(DISTINCT p ORDER BY p), ARRAY[]::text[]) INTO _clean FROM unnest(COALESCE(_perms, ARRAY[]::text[])) p
  WHERE p IN ('content_view','content_hide','content_delete','comments_manage','reports_review','users_view');
  DELETE FROM public.admin_permissions WHERE user_id = _target AND NOT (permission = ANY (_clean));
  INSERT INTO public.admin_permissions (user_id, permission, granted_by)
  SELECT _target, p, auth.uid() FROM unnest(_clean) p ON CONFLICT DO NOTHING;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, details)
  VALUES (auth.uid(), 'permissions_changed', _target, jsonb_build_object('permissions', to_jsonb(_clean)));
END $f$;

CREATE OR REPLACE FUNCTION public.admin_list_reports(_status text DEFAULT 'open'::text)
 RETURNS TABLE(id uuid, status text, reason text, details text, created_at timestamp with time zone, post_id uuid, post_title text, post_kind text, reporter_username text, target_user_id uuid, target_username text, handled_by_username text, handled_at timestamp with time zone, resolution_note text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'reports_review') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN QUERY
  SELECT r.id, r.status, r.reason, r.details, r.created_at, r.post_id, COALESCE(po.title, r.post_title), po.kind,
    rp.username, r.target_user_id, tp.username, hp.username, r.handled_at, r.resolution_note
  FROM public.content_reports r
  LEFT JOIN public.posts po ON po.id = r.post_id
  LEFT JOIN public.profiles rp ON rp.id = r.reporter_id
  LEFT JOIN public.profiles tp ON tp.id = r.target_user_id
  LEFT JOIN public.profiles hp ON hp.id = r.handled_by
  WHERE _status IS NULL OR _status = 'all' OR r.status = _status
  ORDER BY r.created_at DESC
  LIMIT 100;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_resolve_report(_id uuid, _status text, _note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _rep public.content_reports%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'reports_review') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF _status NOT IN ('resolved','dismissed') THEN RAISE EXCEPTION 'Statut invalide'; END IF;
  UPDATE public.content_reports SET status = _status, handled_by = auth.uid(), handled_at = now(),
    resolution_note = left(NULLIF(btrim(_note), ''), 500)
  WHERE id = _id AND status = 'open' RETURNING * INTO _rep;
  IF NOT FOUND THEN RAISE EXCEPTION 'Signalement introuvable ou déjà traité'; END IF;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, target_post_id, details)
  VALUES (auth.uid(), 'report_' || _status, _rep.target_user_id, _rep.post_id, jsonb_build_object('report_id', _id));
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_list_moderation_flags(_status text DEFAULT 'open'::text)
 RETURNS TABLE(id uuid, target_kind text, target_id uuid, post_id uuid, author_username text, excerpt text, categories text[], top_score real, severity text, status text, handled_by_username text, handled_at timestamp with time zone, note text, created_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'reports_review') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN QUERY
  SELECT f.id, f.target_kind, f.target_id, f.post_id, ap.username, f.excerpt, f.categories, f.top_score, f.severity, f.status,
         hp.username, f.handled_at, f.note, f.created_at
  FROM public.moderation_flags f
  LEFT JOIN public.profiles ap ON ap.id = f.author_id
  LEFT JOIN public.profiles hp ON hp.id = f.handled_by
  WHERE _status IS NULL OR _status = 'all' OR f.status = _status
  ORDER BY (f.severity = 'high') DESC, f.created_at DESC
  LIMIT 100;
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_resolve_moderation_flag(_id uuid, _status text, _note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _f public.moderation_flags%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'reports_review') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  IF _status NOT IN ('confirmed','dismissed') THEN RAISE EXCEPTION 'Statut invalide'; END IF;
  UPDATE public.moderation_flags SET status = _status, handled_by = auth.uid(), handled_at = now(),
    note = left(NULLIF(btrim(_note), ''), 500)
  WHERE id = _id AND status = 'open' RETURNING * INTO _f;
  IF NOT FOUND THEN RAISE EXCEPTION 'Alerte introuvable ou déjà traitée'; END IF;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, target_post_id, details)
  VALUES (auth.uid(), 'moderation_' || _status, _f.author_id,
    (SELECT p.id FROM public.posts p WHERE p.id = _f.post_id),
    jsonb_build_object('flag_id', _id, 'target_kind', _f.target_kind, 'categories', _f.categories));
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_list_users(_q text DEFAULT NULL::text, _limit integer DEFAULT 30, _offset integer DEFAULT 0)
 RETURNS TABLE(id uuid, username text, display_name text, created_at timestamp with time zone, last_seen_at timestamp with time zone, deactivated_at timestamp with time zone, plan text, role text, posts_count bigint, followers_count bigint, reports_against bigint, email text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _founder BOOLEAN := public.is_founder(auth.uid()); _like TEXT;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'users_view') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  _like := CASE WHEN _q IS NULL OR btrim(_q) = '' THEN NULL
                ELSE '%' || replace(replace(replace(lower(btrim(_q)), '\', '\\'), '%', '\%'), '_', '\_') || '%' END;
  RETURN QUERY
  SELECT p.id, p.username, p.display_name, p.created_at, p.last_seen_at, p.deactivated_at,
    COALESCE(uc.plan, 'free'),
    CASE WHEN p.id = public.founder_id() THEN 'founder'
         WHEN EXISTS (SELECT 1 FROM public.user_roles r WHERE r.user_id = p.id AND r.role = 'admin') THEN 'admin'
         ELSE 'user' END,
    (SELECT count(*) FROM public.posts x WHERE x.author_id = p.id),
    (SELECT count(*) FROM public.follows f WHERE f.following_id = p.id),
    (SELECT count(*) FROM public.content_reports cr WHERE cr.target_user_id = p.id),
    CASE WHEN _founder THEN (SELECT u.email::text FROM auth.users u WHERE u.id = p.id) ELSE NULL END
  FROM public.profiles p
  LEFT JOIN public.user_credits uc ON uc.user_id = p.id
  WHERE _like IS NULL
     OR lower(p.username) LIKE _like ESCAPE '\'
     OR lower(p.display_name) LIKE _like ESCAPE '\'
     OR (_founder AND EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p.id AND lower(u.email::text) LIKE _like ESCAPE '\'))
  ORDER BY p.created_at DESC
  LIMIT LEAST(GREATEST(_limit, 1), 100) OFFSET GREATEST(_offset, 0);
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_remove_post(_post_id uuid, _reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _p public.posts%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'content_delete') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO _p FROM public.posts WHERE id = _post_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Publication introuvable'; END IF;
  IF COALESCE(btrim(_reason), '') = '' THEN RAISE EXCEPTION 'Indiquez le motif de la suppression'; END IF;
  IF public.is_founder(_p.author_id) AND NOT public.is_founder(auth.uid()) THEN
    RAISE EXCEPTION 'Le contenu du fondateur ne peut pas être modifié par un administrateur';
  END IF;
  UPDATE public.content_reports SET status = 'resolved', handled_by = auth.uid(), handled_at = now(),
    resolution_note = COALESCE(resolution_note, 'Publication supprimée par la modération')
  WHERE post_id = _post_id AND status = 'open';
  DELETE FROM public.posts WHERE id = _post_id;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, target_post_id, details)
  VALUES (auth.uid(), 'post_removed', _p.author_id, _post_id, jsonb_build_object('title', left(_p.title, 120), 'kind', _p.kind, 'author', (SELECT username FROM public.profiles WHERE id = _p.author_id), 'reason', left(NULLIF(btrim(_reason), ''), 300)));
  RETURN jsonb_build_object('media_path', _p.video_path, 'cover_path', _p.cover_path);
END $function$
;

CREATE OR REPLACE FUNCTION public.admin_set_admin(_target uuid, _grant boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  PERFORM public.assert_step_up();
  IF public.is_founder(_target) THEN RAISE EXCEPTION 'Le compte du fondateur ne peut pas être modifié ici'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = _target) THEN RAISE EXCEPTION 'Utilisateur introuvable'; END IF;
  IF _grant THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (_target, 'admin') ON CONFLICT (user_id, role) DO NOTHING;
  ELSE
    DELETE FROM public.user_roles WHERE user_id = _target AND role = 'admin';
    DELETE FROM public.admin_permissions WHERE user_id = _target;
  END IF;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, details)
  VALUES (auth.uid(), CASE WHEN _grant THEN 'admin_granted' ELSE 'admin_revoked' END, _target, '{}'::jsonb);
END $function$
;

CREATE OR REPLACE FUNCTION public.list_posts(_mode text DEFAULT 'recent'::text, _author_id uuid DEFAULT NULL::uuid, _post_id uuid DEFAULT NULL::uuid, _offset integer DEFAULT 0, _limit integer DEFAULT 30, _kind text DEFAULT NULL::text)
 RETURNS TABLE(id uuid, author_id uuid, kind text, title text, caption text, media_path text, cover_path text, media_duration real, category text, trim_start real, trim_end real, volume real, overlay_text text, source text, allow_remix boolean, remix_of uuid, remix_of_username text, remix_of_title text, created_at timestamp with time zone, author_username text, author_display_name text, author_avatar_url text, author_location text, likes_count bigint, comments_count bigint, shares_count bigint, views_count bigint, saves_count bigint, liked_by_me boolean, saved_by_me boolean, score double precision)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH base AS (
    SELECT po.*, pr.username AS a_username, pr.display_name AS a_display_name, pr.avatar_url AS a_avatar,
      pr.location AS a_location,
      (SELECT count(*) FROM public.post_likes l WHERE l.post_id = po.id) AS n_likes,
      (SELECT count(*) FROM public.post_comments c WHERE c.post_id = po.id) AS n_comments,
      (SELECT count(*) FROM public.post_shares s WHERE s.post_id = po.id) AS n_shares,
      (SELECT count(*) FROM public.post_views v WHERE v.post_id = po.id) AS n_views,
      (SELECT count(*) FROM public.post_saves sv WHERE sv.post_id = po.id) AS n_saves
    FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
    WHERE (_author_id IS NULL OR po.author_id = _author_id)
      AND (_post_id IS NULL OR po.id = _post_id)
      AND (_kind IS NULL OR po.kind = _kind)
      AND (_mode <> 'following' OR po.author_id IN (
        SELECT f.following_id FROM public.follows f WHERE f.follower_id = auth.uid()))
      AND (_mode <> 'trending' OR po.created_at > now() - interval '30 days')
      AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at)
      AND po.hidden_at IS NULL
  ), scored AS (
    SELECT b.*,
      (b.n_views + 3 * b.n_likes + 4 * b.n_comments + 5 * b.n_shares + 2 * b.n_saves)::double precision
        / power(extract(epoch FROM (now() - b.created_at)) / 3600.0 + 2.0, 1.5) AS s
    FROM base b
  )
  SELECT sc.id, sc.author_id, sc.kind, sc.title, sc.caption, sc.video_path, sc.cover_path,
    sc.media_duration, sc.category, sc.trim_start, sc.trim_end, sc.volume, sc.overlay_text,
    sc.source, sc.allow_remix, sc.remix_of, op.username, orig.title,
    sc.created_at, sc.a_username, sc.a_display_name, sc.a_avatar, sc.a_location,
    sc.n_likes, sc.n_comments, sc.n_shares, sc.n_views, sc.n_saves,
    EXISTS (SELECT 1 FROM public.post_likes l WHERE l.post_id = sc.id AND l.user_id = auth.uid()),
    EXISTS (SELECT 1 FROM public.post_saves sv WHERE sv.post_id = sc.id AND sv.user_id = auth.uid()),
    sc.s
  FROM scored sc
  LEFT JOIN public.posts orig ON orig.id = sc.remix_of
  LEFT JOIN public.profiles op ON op.id = orig.author_id
  ORDER BY CASE WHEN _mode = 'trending' THEN sc.s ELSE 0 END DESC, sc.created_at DESC, sc.id
  LIMIT least(greatest(coalesce(_limit, 30), 1), 30)
  OFFSET greatest(coalesce(_offset, 0), 0)
$function$
;

CREATE OR REPLACE FUNCTION public.list_video_posts(_author_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, author_id uuid, title text, caption text, video_path text, trim_start real, trim_end real, volume real, overlay_text text, source text, created_at timestamp with time zone, author_username text, author_display_name text, author_avatar_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT po.id, po.author_id, po.title, po.caption, po.video_path,
    po.trim_start, po.trim_end, po.volume, po.overlay_text, po.source, po.created_at,
    pr.username, pr.display_name, pr.avatar_url
  FROM public.posts po
  JOIN public.profiles pr ON pr.id = po.author_id
  WHERE po.kind = 'video' AND (_author_id IS NULL OR po.author_id = _author_id)
    AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at)
    AND po.hidden_at IS NULL
  ORDER BY po.created_at DESC
  LIMIT 30
$function$
;


CREATE OR REPLACE FUNCTION public.admin_list_posts(_q text DEFAULT NULL, _kind text DEFAULT NULL, _status text DEFAULT 'all', _sort text DEFAULT 'recent', _from date DEFAULT NULL, _to date DEFAULT NULL, _limit integer DEFAULT 20, _offset integer DEFAULT 0)
RETURNS TABLE(id uuid, kind text, title text, caption text, created_at timestamptz, author_id uuid, author_username text, author_name text, author_country text, media_path text, cover_path text, media_duration real, hidden_at timestamptz, hidden_reason text, n_views bigint, n_likes bigint, n_comments bigint, n_shares bigint, n_reports bigint, total bigint)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _like text;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'content_view') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  _like := CASE WHEN _q IS NULL OR btrim(_q) = '' THEN NULL
    ELSE '%' || replace(replace(replace(lower(btrim(ltrim(btrim(_q), '@'))), '\', '\\'), '%', '\%'), '_', '\_') || '%' END;
  RETURN QUERY
  WITH base AS (
    SELECT po.id, po.kind, po.title, po.caption, po.created_at, po.author_id, pr.username, pr.display_name, pr.country_name,
      po.video_path, po.cover_path, po.media_duration, po.hidden_at, po.hidden_reason,
      (SELECT count(*) FROM public.post_views v WHERE v.post_id = po.id) AS nv,
      (SELECT count(*) FROM public.post_likes l WHERE l.post_id = po.id) AS nl,
      (SELECT count(*) FROM public.post_comments c WHERE c.post_id = po.id) AS nc,
      (SELECT count(*) FROM public.post_shares s WHERE s.post_id = po.id) AS ns,
      (SELECT count(*) FROM public.content_reports r WHERE r.post_id = po.id AND r.status = 'open') AS nr
    FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
    WHERE (_kind IS NULL OR po.kind = _kind)
      AND (_from IS NULL OR po.created_at >= _from)
      AND (_to IS NULL OR po.created_at < _to + 1)
      AND (_like IS NULL OR lower(po.title) LIKE _like ESCAPE '\' OR lower(pr.username) LIKE _like ESCAPE '\'
           OR lower(pr.display_name) LIKE _like ESCAPE '\' OR po.id::text = lower(btrim(_q)))
  ), filtered AS (
    SELECT * FROM base b WHERE CASE _status WHEN 'published' THEN b.hidden_at IS NULL WHEN 'hidden' THEN b.hidden_at IS NOT NULL WHEN 'reported' THEN b.nr > 0 ELSE true END
  )
  SELECT f.id, f.kind, f.title, f.caption, f.created_at, f.author_id, f.username, f.display_name, f.country_name,
    f.video_path, f.cover_path, f.media_duration, f.hidden_at, f.hidden_reason, f.nv, f.nl, f.nc, f.ns, f.nr, count(*) OVER ()
  FROM filtered f
  ORDER BY CASE _sort WHEN 'views' THEN f.nv WHEN 'popular' THEN f.nl + f.nc + f.ns ELSE 0 END DESC,
    CASE WHEN _sort = 'oldest' THEN f.created_at END ASC, f.created_at DESC, f.id
  LIMIT LEAST(GREATEST(COALESCE(_limit, 20), 1), 50) OFFSET GREATEST(COALESCE(_offset, 0), 0);
END $f$;

CREATE OR REPLACE FUNCTION public.admin_set_post_hidden(_post_id uuid, _hidden boolean, _reason text DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _p public.posts%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'content_hide') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO _p FROM public.posts WHERE id = _post_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Publication introuvable'; END IF;
  IF public.is_founder(_p.author_id) AND NOT public.is_founder(auth.uid()) THEN
    RAISE EXCEPTION 'Le contenu du fondateur ne peut pas être modifié par un administrateur';
  END IF;
  IF _hidden AND COALESCE(btrim(_reason), '') = '' THEN RAISE EXCEPTION 'Indiquez le motif du masquage'; END IF;
  IF _hidden = (_p.hidden_at IS NOT NULL) THEN RETURN; END IF;
  UPDATE public.posts SET hidden_at = CASE WHEN _hidden THEN now() END, hidden_by = CASE WHEN _hidden THEN auth.uid() END,
    hidden_reason = CASE WHEN _hidden THEN left(btrim(_reason), 300) END WHERE id = _post_id;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, target_post_id, details)
  VALUES (auth.uid(), CASE WHEN _hidden THEN 'post_hidden' ELSE 'post_restored' END, _p.author_id, _post_id,
    jsonb_build_object('title', left(_p.title, 120), 'kind', _p.kind, 'reason', left(NULLIF(btrim(_reason), ''), 300)));
END $f$;

CREATE OR REPLACE FUNCTION public.admin_post_media(_post_id uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _p public.posts%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'content_view') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO _p FROM public.posts WHERE id = _post_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Publication introuvable'; END IF;
  RETURN jsonb_build_object('kind', _p.kind, 'media_path', _p.video_path, 'cover_path', _p.cover_path);
END $f$;

CREATE OR REPLACE FUNCTION public.admin_list_comments(_q text DEFAULT NULL, _limit integer DEFAULT 30, _offset integer DEFAULT 0)
RETURNS TABLE(id uuid, body text, created_at timestamptz, author_username text, author_name text, post_id uuid, post_title text, post_author text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _like text;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'comments_manage') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  _like := CASE WHEN _q IS NULL OR btrim(_q) = '' THEN NULL
    ELSE '%' || replace(replace(replace(lower(btrim(ltrim(btrim(_q), '@'))), '\', '\\'), '%', '\%'), '_', '\_') || '%' END;
  RETURN QUERY
  SELECT c.id, c.body, c.created_at, a.username, a.display_name, c.post_id, po.title, pa.username
  FROM public.post_comments c
  JOIN public.profiles a ON a.id = c.author_id
  JOIN public.posts po ON po.id = c.post_id
  JOIN public.profiles pa ON pa.id = po.author_id
  WHERE _like IS NULL OR lower(c.body) LIKE _like ESCAPE '\' OR lower(a.username) LIKE _like ESCAPE '\'
  ORDER BY c.created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(_limit, 30), 1), 50) OFFSET GREATEST(COALESCE(_offset, 0), 0);
END $f$;

CREATE OR REPLACE FUNCTION public.admin_remove_comment(_id uuid, _reason text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE _c public.post_comments%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'comments_manage') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  SELECT * INTO _c FROM public.post_comments WHERE id = _id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Commentaire introuvable'; END IF;
  IF public.is_founder(_c.author_id) AND NOT public.is_founder(auth.uid()) THEN
    RAISE EXCEPTION 'Le contenu du fondateur ne peut pas être modifié par un administrateur';
  END IF;
  IF COALESCE(btrim(_reason), '') = '' THEN RAISE EXCEPTION 'Indiquez le motif de la suppression'; END IF;
  DELETE FROM public.post_comments WHERE id = _id;
  INSERT INTO public.admin_audit_log (actor_id, action, target_user_id, target_post_id, details)
  VALUES (auth.uid(), 'comment_removed', _c.author_id, _c.post_id, jsonb_build_object('excerpt', left(_c.body, 160), 'reason', left(btrim(_reason), 300)));
END $f$;

CREATE OR REPLACE FUNCTION public.admin_content_history(_limit integer DEFAULT 50)
RETURNS TABLE(id uuid, action text, actor_username text, target_username text, details jsonb, created_at timestamptz)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.has_admin_permission(auth.uid(), 'content_view') THEN RAISE EXCEPTION 'Accès refusé'; END IF;
  RETURN QUERY
  SELECT a.id, a.action, ap.username, tp.username, a.details, a.created_at
  FROM public.admin_audit_log a
  LEFT JOIN public.profiles ap ON ap.id = a.actor_id
  LEFT JOIN public.profiles tp ON tp.id = a.target_user_id
  WHERE a.action IN ('post_removed','post_hidden','post_restored','comment_removed')
  ORDER BY a.created_at DESC LIMIT LEAST(GREATEST(_limit, 1), 200);
END $f$;

CREATE OR REPLACE FUNCTION public.owner_dashboard()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT public.is_founder(auth.uid()) THEN RAISE EXCEPTION 'Réservé au fondateur'; END IF;
  RETURN jsonb_build_object(
    'users_total', (SELECT count(*) FROM public.profiles),
    'users_30d', (SELECT count(*) FROM public.profiles WHERE created_at >= now() - interval '30 days'),
    'users_verified', (SELECT count(*) FROM public.profiles p WHERE public.is_verified(p.id)),
    'verifications_pending', (SELECT count(*) FROM public.verification_requests WHERE status = 'pending'),
    'users_deactivated', (SELECT count(*) FROM public.profiles WHERE deactivated_at IS NOT NULL),
    'admins', (SELECT count(*) FROM public.user_roles WHERE role = 'admin' AND user_id <> public.founder_id()),
    'posts_total', (SELECT count(*) FROM public.posts),
    'videos_total', (SELECT count(*) FROM public.posts WHERE kind = 'video'),
    'posts_hidden', (SELECT count(*) FROM public.posts WHERE hidden_at IS NOT NULL),
    'posts_removed', (SELECT count(*) FROM public.admin_audit_log WHERE action = 'post_removed'),
    'views_total', (SELECT count(*) FROM public.post_views),
    'creators', (SELECT count(DISTINCT author_id) FROM public.posts),
    'reports_open', (SELECT count(*) FROM public.content_reports WHERE status = 'open'),
    'flags_open', (SELECT count(*) FROM public.moderation_flags WHERE status = 'open'),
    'countries_total', (SELECT count(*) FROM public.monetization_countries),
    'countries_active', (SELECT count(*) FROM public.monetization_countries WHERE active),
    'coins_circulating', COALESCE((SELECT sum(amount) FROM public.coin_ledger), 0),
    'orders_succeeded', (SELECT count(*) FROM public.coin_orders WHERE status = 'succeeded'),
    'orders_pending', (SELECT count(*) FROM public.coin_orders WHERE status IN ('pending','processing')),
    'orders_failed', (SELECT count(*) FROM public.coin_orders WHERE status IN ('failed','cancelled')),
    'sales', COALESCE((SELECT jsonb_agg(jsonb_build_object('currency', s.currency, 'exponent', s.exponent, 'gross_minor', s.g, 'net_minor', s.n))
       FROM (SELECT currency, exponent, sum(gross_minor) g, sum(net_minor) n FROM public.coin_net_verifications GROUP BY 1, 2) s), '[]'::jsonb),
    'gifts_sent', (SELECT count(*) FROM public.gift_sends),
    'gift_coins', COALESCE((SELECT sum(coins_spent) FROM public.gift_sends), 0),
    'payouts_requested', (SELECT count(*) FROM public.payout_requests WHERE status IN ('requested','approved')),
    'payouts_paid', (SELECT count(*) FROM public.payout_requests WHERE status = 'paid'),
    'grants', COALESCE((SELECT jsonb_agg(g) FROM (
        SELECT jsonb_build_object('username', p.username, 'name', p.display_name, 'coins', o.coins + o.bonus, 'at', o.created_at) g
        FROM public.coin_orders o JOIN public.profiles p ON p.id = o.user_id
        WHERE o.provider = 'panu_fondateur' AND o.status = 'succeeded' ORDER BY o.created_at DESC LIMIT 3) x), '[]'::jsonb),
    'recent_posts', COALESCE((SELECT jsonb_agg(r) FROM (
        SELECT jsonb_build_object('id', po.id, 'kind', po.kind, 'title', po.title, 'username', pr.username, 'hidden', po.hidden_at IS NOT NULL,
          'views', (SELECT count(*) FROM public.post_views v WHERE v.post_id = po.id), 'at', po.created_at) r
        FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id ORDER BY po.created_at DESC LIMIT 4) x), '[]'::jsonb),
    'activity', COALESCE((SELECT jsonb_agg(a) FROM (
        SELECT jsonb_build_object('action', l.action, 'actor', ap.username, 'target', tp.username, 'at', l.created_at) a
        FROM public.admin_audit_log l LEFT JOIN public.profiles ap ON ap.id = l.actor_id LEFT JOIN public.profiles tp ON tp.id = l.target_user_id
        ORDER BY l.created_at DESC LIMIT 6) x), '[]'::jsonb)
  );
END $f$;

DO $$
DECLARE _f text;
BEGIN
  FOREACH _f IN ARRAY ARRAY['has_admin_permission(uuid, text)','my_admin_permissions()','admin_list_permissions()','admin_set_permissions(uuid, text[])',
    'admin_list_posts(text, text, text, text, date, date, integer, integer)','admin_set_post_hidden(uuid, boolean, text)','admin_post_media(uuid)',
    'admin_list_comments(text, integer, integer)','admin_remove_comment(uuid, text)','admin_content_history(integer)','owner_dashboard()']
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', _f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated, service_role', _f);
  END LOOP;
END $$;
