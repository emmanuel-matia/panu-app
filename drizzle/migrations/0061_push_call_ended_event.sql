CREATE OR REPLACE FUNCTION public.enqueue_real_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid; a uuid; t text; p text; expiry timestamptz; s user_settings;
BEGIN
 IF TG_TABLE_NAME='private_calls' THEN
  IF TG_OP='INSERT' THEN t:='incoming-call';expiry:=NEW.created_at+interval '45 seconds';
  ELSIF NEW.status='missed' AND OLD.status IS DISTINCT FROM NEW.status THEN t:='missed-call';expiry:=now()+interval '1 day';
  ELSIF OLD.status='ringing' AND NEW.status IN ('accepted','declined','cancelled') THEN t:='call-ended';expiry:=now()+interval '2 minutes';
  ELSE RETURN NEW; END IF;
  u:=NEW.callee_id;a:=NEW.caller_id;p:='/communication';
 ELSIF TG_TABLE_NAME='direct_messages' THEN
  SELECT CASE WHEN user_low=NEW.sender_id THEN user_high ELSE user_low END INTO u FROM direct_conversations WHERE id=NEW.conversation_id;
  a:=NEW.sender_id;t:='message';p:='/messages?conversation='||NEW.conversation_id::text;expiry:=now()+interval '1 day';
 ELSE
  u:=NEW.user_id;a:=NEW.actor_id;t:=NEW.type;expiry:=now()+interval '1 day';
  p:=CASE WHEN NEW.live_id IS NOT NULL THEN '/live/'||NEW.live_id::text ELSE '/notifications' END;
 END IF;
 IF u IS NULL OR u=a OR (a IS NOT NULL AND is_blocked_between(u,a)) THEN RETURN NEW; END IF;
 SELECT * INTO s FROM user_settings WHERE user_id=u;
 IF t='message' AND NOT coalesce(s.notify_messages,true) THEN RETURN NEW; END IF;
 IF t='live_invite' AND NOT coalesce((s.prefs->>'notify_lives')::boolean,true) THEN RETURN NEW; END IF;
 INSERT INTO push_events(user_id,actor_id,type,source_id,path,expires_at) VALUES(u,a,t,NEW.id,p,expiry) ON CONFLICT DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_real_push() FROM PUBLIC,anon,authenticated;