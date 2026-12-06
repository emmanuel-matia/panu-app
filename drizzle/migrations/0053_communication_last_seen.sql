CREATE FUNCTION public.list_direct_presence() RETURNS TABLE(other_id uuid, online boolean, last_seen_at timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT p.id,(p.show_online AND p.last_seen_at>now()-interval '3 minutes'),CASE WHEN p.show_online THEN p.last_seen_at END
 FROM direct_conversations c JOIN profiles p ON p.id=CASE WHEN c.user_low=auth.uid() THEN c.user_high ELSE c.user_low END
 WHERE auth.uid() IN(c.user_low,c.user_high) AND NOT is_blocked_between(p.id,auth.uid());
$$;
REVOKE ALL ON FUNCTION public.list_direct_presence() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.list_direct_presence() TO authenticated,service_role;