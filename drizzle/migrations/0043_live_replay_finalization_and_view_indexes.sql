CREATE INDEX live_view_visits_user_idx ON public.live_view_visits(user_id);
CREATE INDEX live_view_visits_visitor_idx ON public.live_view_visits(visitor_session_id);
CREATE INDEX live_view_visits_live_id_idx ON public.live_view_visits(stream_id);
CREATE INDEX live_streams_replay_post_idx ON public.live_streams(replay_post_id);
CREATE INDEX notifications_live_id_idx ON public.notifications(live_id);

CREATE FUNCTION public.live_finalize_replay(_stream uuid,_path text,_mime text,_duration real,_title text,_publish boolean) RETURNS uuid LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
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
  INSERT INTO public.posts(author_id,kind,source,title,caption,video_path,cover_path,media_duration,category,visibility,allow_comments)
  VALUES(auth.uid(),'video','upload',btrim(_title),'Replay du direct PANU',_path,s.cover_path,_duration,'Replay LIVE',coalesce(visibility,'public'),coalesce(comments,true)) RETURNING id INTO p;
 END IF;
 UPDATE public.live_streams SET replay_path=_path,replay_mime=_mime,replay_duration=_duration,replay_post_id=p WHERE id=s.id;
 RETURN p;
END $$;
REVOKE ALL ON FUNCTION public.live_finalize_replay(uuid,text,text,real,text,boolean) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.live_finalize_replay(uuid,text,text,real,text,boolean) TO authenticated;