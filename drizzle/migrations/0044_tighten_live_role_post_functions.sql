CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role app_role)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT (_user_id = auth.uid() OR auth.uid() IS NULL)
    AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$function$;

CREATE OR REPLACE FUNCTION public.get_live_public(_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, title text, status text, started_at timestamp with time zone, host_id uuid, host_username text, host_display_name text, host_avatar_url text, cover_path text, source_kind text, viewers_count bigint, total_views bigint)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
 SELECT s.id,s.title,CASE WHEN s.status<>'ended' AND s.last_heartbeat_at<now()-interval '60 seconds' THEN 'ended' ELSE s.status END,s.started_at,p.id,p.username,p.display_name,p.avatar_url,s.cover_path,s.source_kind,
 (SELECT count(DISTINCT coalesce(v.user_id::text,v.visitor_session_id::text,v.token_hash)) FROM public.live_watch_sessions v WHERE v.stream_id=s.id AND v.left_at IS NULL AND v.last_seen_at>now()-interval '15 seconds' AND v.user_id IS DISTINCT FROM s.host_id),
 (SELECT count(*) FROM public.live_view_visits a WHERE a.stream_id=s.id AND a.user_id IS DISTINCT FROM s.host_id)
 FROM public.live_streams s JOIN public.profiles p ON p.id=s.host_id
 WHERE (_id IS NULL OR s.id=_id) AND p.deactivated_at IS NULL AND NOT p.is_locked
   AND NOT public.is_blocked_between(auth.uid(),s.host_id)
   AND ((s.status IN ('live','paused') AND s.last_heartbeat_at>now()-interval '60 seconds')
        OR (_id IS NOT NULL AND s.host_id = auth.uid()))
 ORDER BY s.started_at DESC;
$function$;

CREATE OR REPLACE FUNCTION public.list_live_streams()
 RETURNS TABLE(id uuid, title text, status text, started_at timestamp with time zone, peak_viewers integer, total_viewers bigint, host_id uuid, host_username text, host_display_name text, host_avatar_url text)
 LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT s.id, s.title, s.status, s.started_at, s.peak_viewers,
    (SELECT count(*) FROM public.live_viewers v WHERE v.stream_id = s.id),
    p.id, p.username, p.display_name, p.avatar_url
  FROM public.live_streams s JOIN public.profiles p ON p.id = s.host_id
  WHERE s.status IN ('live','paused') AND s.last_heartbeat_at > now() - interval '60 seconds'
    AND p.deactivated_at IS NULL
    AND NOT public.is_blocked_between(auth.uid(), s.host_id)
    AND (NOT p.is_locked OR p.id = auth.uid()
         OR EXISTS (SELECT 1 FROM public.follows f WHERE f.follower_id = auth.uid() AND f.following_id = p.id))
  ORDER BY s.started_at DESC LIMIT 50
$function$;

CREATE OR REPLACE FUNCTION public.record_post_share(_post_id uuid, _channel text)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  INSERT INTO public.post_shares (post_id, user_id, channel)
  SELECT _post_id, auth.uid(), left(coalesce(_channel, 'lien'), 20)
  WHERE EXISTS (SELECT 1 FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
    WHERE po.id = _post_id AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at))
$function$;

CREATE OR REPLACE FUNCTION public.record_post_view(_post_id uuid)
 RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path TO 'public'
AS $function$
  INSERT INTO public.post_views (post_id, viewer_id)
  SELECT _post_id, auth.uid()
  WHERE auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
    WHERE po.id = _post_id AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at))
  ON CONFLICT DO NOTHING
$function$;