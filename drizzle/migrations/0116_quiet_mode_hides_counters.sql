CREATE OR REPLACE FUNCTION public.notify_on_like() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  PERFORM public.push_notification((SELECT author_id FROM public.posts WHERE id = NEW.post_id), NEW.user_id, 'like', NEW.post_id);
  RETURN NULL;
END $function$;
CREATE OR REPLACE FUNCTION public.notify_on_comment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  PERFORM public.push_notification((SELECT author_id FROM public.posts WHERE id = NEW.post_id), NEW.author_id, 'comment', NEW.post_id);
  RETURN NULL;
END $function$;
CREATE OR REPLACE FUNCTION public.notify_on_public_comment() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
 IF NEW.target_kind = 'post' AND NEW.action = 'comment' AND NEW.hidden_at IS NULL THEN
  PERFORM public.push_notification((SELECT author_id FROM public.posts WHERE id=NEW.target_id), NEW.user_id, 'comment', NEW.target_id);
 END IF;
 RETURN NULL;
END $function$;

DROP FUNCTION public.post_extras(uuid[]);
CREATE FUNCTION public.post_extras(_ids uuid[])
RETURNS TABLE(post_id uuid, format text, label text, quiet boolean, counts_hidden boolean, expires_at timestamptz, scheduled_for timestamptz, scheduled_visibility text,
  poll_options text[], poll_counts integer[], poll_my_vote integer, contest_prize text, contest_ends_at timestamptz, contest_entries integer, contest_joined boolean, contest_winner_username text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT po.id, po.format, po.label, po.quiet, (po.quiet AND po.author_id IS DISTINCT FROM auth.uid()),
    po.expires_at, po.scheduled_for, po.scheduled_visibility,
    po.poll_options,
    (SELECT array_agg((SELECT count(*) FROM public.post_poll_votes v WHERE v.post_id = po.id AND v.option = i)::integer ORDER BY i)
       FROM generate_subscripts(po.poll_options, 1) i),
    (SELECT v.option::integer FROM public.post_poll_votes v WHERE v.post_id = po.id AND v.user_id = auth.uid()),
    po.contest_prize, po.contest_ends_at,
    (SELECT count(*)::integer FROM public.post_contest_entries e WHERE e.post_id = po.id),
    EXISTS (SELECT 1 FROM public.post_contest_entries e WHERE e.post_id = po.id AND e.user_id = auth.uid()),
    (SELECT w.username FROM public.profiles w WHERE w.id = po.contest_winner_id)
  FROM public.posts po JOIN public.profiles pr ON pr.id = po.author_id
  WHERE po.id = ANY (_ids[1:60])
    AND public.can_view_post(po.author_id, po.visibility, pr.is_locked, pr.deactivated_at)
    AND po.hidden_at IS NULL AND pr.suspended_at IS NULL
$$;
REVOKE ALL ON FUNCTION public.post_extras(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_extras(uuid[]) TO anon, authenticated, service_role;