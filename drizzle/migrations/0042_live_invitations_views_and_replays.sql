CREATE TABLE public.live_view_visits (
 stream_id uuid NOT NULL REFERENCES public.live_streams(id) ON DELETE CASCADE,
 viewer_key text NOT NULL CHECK(char_length(viewer_key)=64),
 user_id uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
 visitor_session_id uuid REFERENCES public.visitor_sessions(id) ON DELETE SET NULL,
 first_viewed_at timestamptz NOT NULL DEFAULT now(),
 last_viewed_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(stream_id,viewer_key)
);
GRANT ALL ON public.live_view_visits TO service_role;
REVOKE ALL ON public.live_view_visits FROM PUBLIC,anon,authenticated;
ALTER TABLE public.live_view_visits ENABLE ROW LEVEL SECURITY;
CREATE INDEX live_view_visits_first_viewed_idx ON public.live_view_visits(stream_id,first_viewed_at DESC);

ALTER TABLE public.live_streams DROP CONSTRAINT IF EXISTS live_streams_panel_capacity_check;
ALTER TABLE public.live_streams ADD CONSTRAINT live_streams_panel_capacity_check CHECK(panel_capacity BETWEEN 1 AND 10);
ALTER TABLE public.live_streams ALTER COLUMN panel_capacity SET DEFAULT 10;
ALTER TABLE public.live_streams ADD COLUMN replay_path text,
 ADD COLUMN replay_mime text,
 ADD COLUMN replay_duration real CHECK(replay_duration IS NULL OR (replay_duration>=0 AND replay_duration<=86400)),
 ADD COLUMN replay_post_id uuid REFERENCES public.posts(id) ON DELETE SET NULL;

ALTER TABLE public.notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK(type IN ('like','comment','follow','referral','gift','live_invite'));
ALTER TABLE public.notifications ADD COLUMN live_id uuid REFERENCES public.live_streams(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX notifications_live_invite_unique ON public.notifications(user_id,actor_id,live_id) WHERE type='live_invite' AND live_id IS NOT NULL;

CREATE FUNCTION public.live_invite_member(_stream uuid,_target uuid) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.live_streams; p public.profiles; allowed boolean;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Connexion requise'; END IF;
 SELECT * INTO s FROM public.live_streams WHERE id=_stream AND host_id=auth.uid() AND status IN ('live','paused') AND last_heartbeat_at>now()-interval '60 seconds';
 IF NOT FOUND THEN RAISE EXCEPTION 'Direct indisponible ou non autorisé'; END IF;
 SELECT * INTO p FROM public.profiles WHERE id=_target AND searchable AND deactivated_at IS NULL AND NOT is_locked;
 IF NOT FOUND OR p.id=s.host_id OR public.is_blocked_between(p.id,s.host_id) THEN RAISE EXCEPTION 'Membre indisponible'; END IF;
 SELECT coalesce((prefs->>'notify_invitations')::boolean,true) INTO allowed FROM public.user_settings WHERE user_id=p.id;
 IF coalesce(allowed,true) THEN
  INSERT INTO public.notifications(user_id,actor_id,type,live_id) VALUES(p.id,s.host_id,'live_invite',s.id) ON CONFLICT DO NOTHING;
 END IF;
 RETURN jsonb_build_object('ok',true);
END $$;
REVOKE ALL ON FUNCTION public.live_invite_member(uuid,uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.live_invite_member(uuid,uuid) TO authenticated;

DROP FUNCTION public.get_live_public(uuid);
CREATE FUNCTION public.get_live_public(_id uuid DEFAULT NULL) RETURNS TABLE(id uuid,title text,status text,started_at timestamptz,host_id uuid,host_username text,host_display_name text,host_avatar_url text,cover_path text,source_kind text,viewers_count bigint,total_views bigint) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT s.id,s.title,CASE WHEN s.status<>'ended' AND s.last_heartbeat_at<now()-interval '60 seconds' THEN 'ended' ELSE s.status END,s.started_at,p.id,p.username,p.display_name,p.avatar_url,s.cover_path,s.source_kind,
 (SELECT count(DISTINCT coalesce(v.user_id::text,v.visitor_session_id::text,v.token_hash)) FROM public.live_watch_sessions v WHERE v.stream_id=s.id AND v.left_at IS NULL AND v.last_seen_at>now()-interval '15 seconds' AND v.user_id IS DISTINCT FROM s.host_id),
 (SELECT count(*) FROM public.live_view_visits a WHERE a.stream_id=s.id AND a.user_id IS DISTINCT FROM s.host_id)
 FROM public.live_streams s JOIN public.profiles p ON p.id=s.host_id WHERE (_id IS NULL OR s.id=_id) AND p.deactivated_at IS NULL AND NOT p.is_locked AND NOT public.is_blocked_between(auth.uid(),s.host_id) AND (_id IS NOT NULL OR (s.status IN ('live','paused') AND s.last_heartbeat_at>now()-interval '60 seconds')) ORDER BY s.started_at DESC;
$$;
REVOKE ALL ON FUNCTION public.get_live_public(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_live_public(uuid) TO anon,authenticated,service_role;

DROP FUNCTION public.list_notifications();
CREATE FUNCTION public.list_notifications() RETURNS TABLE(id uuid,type text,created_at timestamptz,read_at timestamptz,post_id uuid,post_title text,actor_id uuid,actor_username text,actor_display_name text,actor_avatar_url text,live_id uuid,live_title text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT n.id,n.type,n.created_at,n.read_at,n.post_id,po.title,a.id,a.username,a.display_name,a.avatar_url,n.live_id,l.title
 FROM public.notifications n LEFT JOIN public.profiles a ON a.id=n.actor_id LEFT JOIN public.posts po ON po.id=n.post_id LEFT JOIN public.live_streams l ON l.id=n.live_id
 WHERE n.user_id=auth.uid() ORDER BY n.created_at DESC LIMIT 100;
$$;
REVOKE ALL ON FUNCTION public.list_notifications() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_notifications() TO authenticated;

COMMENT ON TABLE public.live_view_visits IS 'Une ligne par visiteur stable et par direct : membre par identifiant de compte, visiteur anonyme par session httpOnly. Écriture serveur après création réelle de la session WebRTC ; aucune actualisation ne crée une nouvelle vue.';