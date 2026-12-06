CREATE FUNCTION public.confirm_private_call(_id uuid,_user uuid,_connected boolean) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
 UPDATE private_calls SET caller_seen_at=CASE WHEN caller_id=_user THEN now() ELSE caller_seen_at END,callee_seen_at=CASE WHEN callee_id=_user THEN now() ELSE callee_seen_at END,status=CASE WHEN _connected AND status='accepted' THEN 'connected' ELSE status END,connected_at=CASE WHEN _connected THEN coalesce(connected_at,now()) ELSE connected_at END WHERE id=_id AND _user IN(caller_id,callee_id) AND status IN('accepted','connected') AND NOT is_blocked_between(caller_id,callee_id);
$$;
REVOKE ALL ON FUNCTION public.confirm_private_call(uuid,uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.confirm_private_call(uuid,uuid,boolean) TO service_role;
CREATE FUNCTION public.match_selected_contacts(_numbers text[]) RETURNS TABLE(number text,id uuid,username text,display_name text,avatar_url text,i_follow boolean) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF auth.uid() IS NULL OR coalesce(array_length(_numbers,1),0)>1000 THEN RAISE EXCEPTION 'Contacts invalides'; END IF;
 RETURN QUERY SELECT DISTINCT n,p.id,p.username,p.display_name,p.avatar_url,EXISTS(SELECT 1 FROM follows f WHERE f.follower_id=auth.uid() AND f.following_id=p.id) FROM unnest(_numbers) n JOIN phone_lookup l ON l.phone_hash=phone_key(n) JOIN profiles p ON p.id=l.user_id WHERE l.discoverable AND p.id<>auth.uid() AND NOT p.is_locked AND p.deactivated_at IS NULL AND NOT is_blocked_between(p.id,auth.uid());
END $$;
REVOKE ALL ON FUNCTION public.match_selected_contacts(text[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.match_selected_contacts(text[]) TO authenticated,service_role;
CREATE FUNCTION public.communication_doorbell() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a uuid; b uuid;
BEGIN
 IF TG_TABLE_NAME='private_calls' THEN a:=NEW.caller_id;b:=NEW.callee_id;
 ELSE SELECT user_low,user_high INTO a,b FROM public.direct_conversations WHERE id=NEW.conversation_id; END IF;
 PERFORM realtime.send('{}'::jsonb,'changed','communication:'||a::text,true);
 PERFORM realtime.send('{}'::jsonb,'changed','communication:'||b::text,true);
 RETURN NEW;
END $$;
CREATE TRIGGER private_calls_doorbell AFTER INSERT OR UPDATE ON public.private_calls FOR EACH ROW EXECUTE FUNCTION public.communication_doorbell();
CREATE TRIGGER voice_messages_doorbell AFTER INSERT ON public.direct_messages FOR EACH ROW EXECUTE FUNCTION public.communication_doorbell();
CREATE POLICY communication_private_topic ON realtime.messages FOR SELECT TO authenticated USING (realtime.topic()='communication:'||(select auth.uid())::text);