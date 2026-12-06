CREATE TABLE public.private_calls (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), caller_id uuid NOT NULL REFERENCES public.profiles(id), callee_id uuid NOT NULL REFERENCES public.profiles(id), kind text NOT NULL CHECK(kind IN ('audio','video')), status text NOT NULL DEFAULT 'ringing' CHECK(status IN ('ringing','accepted','connected','declined','cancelled','ended','missed')), created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz, connected_at timestamptz, ended_at timestamptz, caller_seen_at timestamptz NOT NULL DEFAULT now(), callee_seen_at timestamptz, CHECK(caller_id<>callee_id)
);
GRANT SELECT ON public.private_calls TO authenticated;
GRANT ALL ON public.private_calls TO service_role;
ALTER TABLE public.private_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY calls_participants ON public.private_calls FOR SELECT TO authenticated USING ((select auth.uid())=caller_id OR (select auth.uid())=callee_id);
CREATE INDEX private_calls_caller ON public.private_calls(caller_id,created_at DESC);
CREATE INDEX private_calls_callee ON public.private_calls(callee_id,created_at DESC);
ALTER TABLE public.direct_messages ADD COLUMN voice_path text, ADD COLUMN voice_mime text, ADD COLUMN voice_duration real;
CREATE FUNCTION public.open_direct_conversation(_recipient uuid) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid:=auth.uid(); c uuid;
BEGIN
 IF u IS NULL OR u=_recipient OR NOT EXISTS(SELECT 1 FROM profiles WHERE id=_recipient AND NOT is_locked AND deactivated_at IS NULL) OR is_blocked_between(u,_recipient) THEN RAISE EXCEPTION 'Conversation indisponible'; END IF;
 IF NOT EXISTS(SELECT 1 FROM follows WHERE follower_id=u AND following_id=_recipient) AND NOT EXISTS(SELECT 1 FROM direct_conversations WHERE user_low=least(u,_recipient) AND user_high=greatest(u,_recipient)) THEN RAISE EXCEPTION 'Suivez ce compte pour le contacter'; END IF;
 INSERT INTO direct_conversations(user_low,user_high) VALUES(least(u,_recipient),greatest(u,_recipient)) ON CONFLICT DO NOTHING;
 SELECT id INTO c FROM direct_conversations WHERE user_low=least(u,_recipient) AND user_high=greatest(u,_recipient); RETURN c;
END $$;
CREATE FUNCTION public.start_private_call(_recipient uuid,_kind text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid:=auth.uid(); c uuid;
BEGIN
 PERFORM open_direct_conversation(_recipient);
 IF _kind NOT IN ('audio','video') THEN RAISE EXCEPTION 'Type invalide'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext(least(u,_recipient)::text));
 PERFORM pg_advisory_xact_lock(hashtext(greatest(u,_recipient)::text));
 UPDATE private_calls SET status='missed',ended_at=now() WHERE status='ringing' AND created_at<now()-interval '45 seconds' AND (caller_id IN(u,_recipient) OR callee_id IN(u,_recipient));
 UPDATE private_calls SET status='ended',ended_at=now() WHERE status IN ('accepted','connected') AND greatest(caller_seen_at,callee_seen_at)<now()-interval '60 seconds' AND (caller_id IN(u,_recipient) OR callee_id IN(u,_recipient));
 IF EXISTS(SELECT 1 FROM private_calls WHERE status IN('ringing','accepted','connected') AND (caller_id IN(u,_recipient) OR callee_id IN(u,_recipient))) THEN RAISE EXCEPTION 'Un appel est déjà en cours'; END IF;
 INSERT INTO private_calls(caller_id,callee_id,kind) VALUES(u,_recipient,_kind) RETURNING id INTO c; RETURN c;
END $$;
CREATE FUNCTION public.command_private_call(_id uuid,_action text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid:=auth.uid(); c private_calls;
BEGIN
 SELECT * INTO c FROM private_calls WHERE id=_id AND u IN(caller_id,callee_id) FOR UPDATE;
 IF c.id IS NULL THEN RAISE EXCEPTION 'Appel non autorisé'; END IF;
 IF c.status='ringing' AND c.created_at<now()-interval '45 seconds' THEN UPDATE private_calls SET status='missed',ended_at=now() WHERE id=_id; RETURN; END IF;
 IF _action='accept' AND c.callee_id=u AND c.status='ringing' AND NOT is_blocked_between(c.caller_id,c.callee_id) THEN UPDATE private_calls SET status='accepted',accepted_at=now(),callee_seen_at=now() WHERE id=_id;
 ELSIF _action='decline' AND c.callee_id=u AND c.status='ringing' THEN UPDATE private_calls SET status='declined',ended_at=now() WHERE id=_id;
 ELSIF _action='end' AND c.status IN('ringing','accepted','connected') THEN UPDATE private_calls SET status=CASE WHEN c.status='ringing' THEN 'cancelled' ELSE 'ended' END,ended_at=now() WHERE id=_id;
 ELSE RAISE EXCEPTION 'Action non autorisée'; END IF;
END $$;
CREATE FUNCTION public.touch_private_call(_id uuid,_connected boolean DEFAULT false) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE private_calls SET caller_seen_at=CASE WHEN caller_id=auth.uid() THEN now() ELSE caller_seen_at END, callee_seen_at=CASE WHEN callee_id=auth.uid() THEN now() ELSE callee_seen_at END, status=CASE WHEN _connected AND status='accepted' THEN 'connected' ELSE status END,connected_at=CASE WHEN _connected THEN coalesce(connected_at,now()) ELSE connected_at END WHERE id=_id AND auth.uid() IN(caller_id,callee_id) AND status IN('accepted','connected') AND NOT is_blocked_between(caller_id,callee_id);
END $$;
REVOKE ALL ON FUNCTION public.touch_private_call(uuid,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.touch_private_call(uuid,boolean) TO service_role;
CREATE FUNCTION public.list_private_calls() RETURNS SETOF public.private_calls LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 UPDATE private_calls SET status='missed',ended_at=created_at+interval '45 seconds' WHERE auth.uid() IN(caller_id,callee_id) AND status='ringing' AND created_at<now()-interval '45 seconds';
 UPDATE private_calls SET status='ended',ended_at=greatest(caller_seen_at,callee_seen_at) WHERE auth.uid() IN(caller_id,callee_id) AND status IN('accepted','connected') AND greatest(caller_seen_at,callee_seen_at)<now()-interval '60 seconds';
 RETURN QUERY SELECT * FROM private_calls WHERE auth.uid() IN(caller_id,callee_id) ORDER BY created_at DESC LIMIT 100;
END $$;
CREATE FUNCTION public.send_voice_message(_recipient uuid,_path text,_mime text,_duration real) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c uuid;
BEGIN
 c:=open_direct_conversation(_recipient);
 IF _path NOT LIKE auth.uid()::text||'/voice-%' OR _mime NOT IN('audio/webm','audio/ogg','audio/mp4') OR _duration<=0 OR _duration>300 THEN RAISE EXCEPTION 'Audio invalide'; END IF;
 IF NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='ai-audio' AND name=_path AND owner_id=auth.uid()::text) THEN RAISE EXCEPTION 'Audio absent'; END IF;
 INSERT INTO direct_messages(conversation_id,sender_id,body,voice_path,voice_mime,voice_duration) VALUES(c,auth.uid(),'Message vocal',_path,_mime,_duration); RETURN c;
END $$;
CREATE FUNCTION public.list_voice_messages(_conversation uuid) RETURNS TABLE(id uuid,sender_id uuid,voice_path text,voice_mime text,voice_duration real) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT m.id,m.sender_id,m.voice_path,m.voice_mime,m.voice_duration FROM direct_messages m JOIN direct_conversations c ON c.id=m.conversation_id WHERE c.id=_conversation AND auth.uid() IN(c.user_low,c.user_high) AND m.voice_path IS NOT NULL ORDER BY m.created_at DESC LIMIT 200;
$$;
REVOKE ALL ON FUNCTION public.open_direct_conversation(uuid),public.start_private_call(uuid,text),public.command_private_call(uuid,text),public.list_private_calls(),public.send_voice_message(uuid,text,text,real),public.list_voice_messages(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.open_direct_conversation(uuid),public.start_private_call(uuid,text),public.command_private_call(uuid,text),public.list_private_calls(),public.send_voice_message(uuid,text,text,real),public.list_voice_messages(uuid) TO authenticated,service_role;