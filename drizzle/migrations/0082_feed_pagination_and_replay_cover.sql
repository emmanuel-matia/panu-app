DROP FUNCTION public.list_posts(text, uuid, uuid);

CREATE FUNCTION public.list_posts(
  _mode text DEFAULT 'recent'::text,
  _author_id uuid DEFAULT NULL::uuid,
  _post_id uuid DEFAULT NULL::uuid,
  _offset integer DEFAULT 0,
  _limit integer DEFAULT 30,
  _kind text DEFAULT NULL::text
)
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
$function$;

REVOKE ALL ON FUNCTION public.list_posts(text, uuid, uuid, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_posts(text, uuid, uuid, integer, integer, text) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.live_finalize_replay(_stream uuid, _path text, _mime text, _duration real, _title text, _publish boolean)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE s public.live_streams; p uuid; visibility text; comments boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(_stream::text,73));
 SELECT * INTO s FROM public.live_streams WHERE id=_stream AND host_id=auth.uid() AND status='ended' FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Replay non autorisé ou direct encore actif'; END IF;
 IF _path IS NULL OR _path NOT LIKE auth.uid()::text||'/video-%' OR position('..' in _path)>0 THEN RAISE EXCEPTION 'Fichier replay non autorisé'; END IF;
 IF _mime NOT IN ('video/webm','video/mp4','video/ogg') OR _duration<0 OR _duration>86400 OR _title IS NULL OR char_length(btrim(_title)) NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'Métadonnées replay invalides'; END IF;
 IF s.replay_path IS NOT NULL AND s.replay_path<>_path THEN RAISE EXCEPTION 'Un autre replay est déjà enregistré'; END IF;
 IF s.replay_post_id IS NOT NULL THEN RETURN s.replay_post_id; END IF;
 IF _publish THEN
  SELECT coalesce(nullif(prefs->>'default_post_visibility',''),'public'),coalesce((prefs->>'default_allow_comments')::boolean,true) INTO visibility,comments FROM public.user_settings WHERE user_id=auth.uid();
  IF visibility NOT IN ('public','followers','private') THEN visibility:='public'; END IF;
  -- L'affiche horizontale « EN DIRECT » du direct n'est pas une image de la vidéo : l'aperçu est créé à partir de l'enregistrement.
  INSERT INTO public.posts(author_id,kind,source,title,caption,video_path,cover_path,media_duration,category,visibility,allow_comments)
  VALUES(auth.uid(),'video','upload',btrim(_title),'Rediffusion du direct',_path,NULL,_duration,'Replay LIVE',coalesce(visibility,'public'),coalesce(comments,true)) RETURNING id INTO p;
 END IF;
 UPDATE public.live_streams SET replay_path=_path,replay_mime=_mime,replay_duration=_duration,replay_post_id=p WHERE id=s.id;
 RETURN p;
END $function$;