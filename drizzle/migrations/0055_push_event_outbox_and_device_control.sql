CREATE EXTENSION IF NOT EXISTS pg_net;
ALTER TABLE public.communication_push_devices ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid(), ADD COLUMN enabled boolean NOT NULL DEFAULT true, ADD COLUMN label text NOT NULL DEFAULT 'Navigateur', ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();
CREATE UNIQUE INDEX communication_push_devices_id ON public.communication_push_devices(id);
CREATE TABLE public.push_dispatch_config (id boolean PRIMARY KEY DEFAULT true CHECK(id), endpoint text NOT NULL, secret text NOT NULL);
GRANT ALL ON public.push_dispatch_config TO service_role;
REVOKE ALL ON public.push_dispatch_config FROM authenticated,anon;
ALTER TABLE public.push_dispatch_config ENABLE ROW LEVEL SECURITY;
CREATE TABLE public.push_events (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, actor_id uuid, type text NOT NULL, source_id uuid NOT NULL, path text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL, status text NOT NULL DEFAULT 'pending', processed_at timestamptz, UNIQUE(user_id,type,source_id));
GRANT ALL ON public.push_events TO service_role;
REVOKE ALL ON public.push_events FROM authenticated,anon;
ALTER TABLE public.push_events ENABLE ROW LEVEL SECURITY;
CREATE INDEX push_events_status_created ON public.push_events(status,created_at);
CREATE INDEX push_events_user ON public.push_events(user_id,created_at DESC);
CREATE TABLE public.push_deliveries (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), event_id uuid NOT NULL REFERENCES public.push_events(id) ON DELETE CASCADE, device_id uuid NOT NULL, user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE, status text NOT NULL DEFAULT 'pending', provider_status integer, error_code text, created_at timestamptz NOT NULL DEFAULT now(), accepted_at timestamptz, received_at timestamptz, opened_at timestamptz, UNIQUE(event_id,device_id));
GRANT ALL ON public.push_deliveries TO service_role;
REVOKE ALL ON public.push_deliveries FROM authenticated,anon;
ALTER TABLE public.push_deliveries ENABLE ROW LEVEL SECURITY;
CREATE INDEX push_deliveries_user ON public.push_deliveries(user_id,created_at DESC);
CREATE INDEX push_deliveries_created ON public.push_deliveries(created_at DESC);
CREATE FUNCTION public.push_wake() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE c push_dispatch_config;
BEGIN
 SELECT * INTO c FROM push_dispatch_config WHERE id;
 IF FOUND THEN
  PERFORM net.http_post(url:=c.endpoint, headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||c.secret),body:=jsonb_build_object('eventId',NEW.id),timeout_milliseconds:=10000);
 END IF;
 RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.push_wake() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER push_events_wake AFTER INSERT ON public.push_events FOR EACH ROW EXECUTE FUNCTION public.push_wake();
CREATE FUNCTION public.enqueue_real_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE u uuid; a uuid; t text; p text; expiry timestamptz; s user_settings;
BEGIN
 IF TG_TABLE_NAME='private_calls' THEN
  IF TG_OP='INSERT' THEN t:='incoming-call';expiry:=NEW.created_at+interval '45 seconds';
  ELSIF NEW.status='missed' AND OLD.status IS DISTINCT FROM NEW.status THEN t:='missed-call';expiry:=now()+interval '1 day';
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
CREATE TRIGGER private_calls_push AFTER INSERT OR UPDATE OF status ON public.private_calls FOR EACH ROW EXECUTE FUNCTION public.enqueue_real_push();
CREATE TRIGGER direct_messages_push AFTER INSERT ON public.direct_messages FOR EACH ROW EXECUTE FUNCTION public.enqueue_real_push();
CREATE TRIGGER notifications_push AFTER INSERT ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.enqueue_real_push();
CREATE FUNCTION public.register_push_device(_token text,_label text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE i uuid;
BEGIN
 IF auth.uid() IS NULL OR length(_token) NOT BETWEEN 20 AND 4096 OR length(_label)>80 THEN RAISE EXCEPTION 'Appareil non autorisé'; END IF;
 INSERT INTO communication_push_devices(token,user_id,label) VALUES(_token,auth.uid(),_label) ON CONFLICT(token) DO UPDATE SET user_id=auth.uid(),label=excluded.label,updated_at=now(),enabled=true RETURNING id INTO i;
 RETURN i;
END $$;
CREATE FUNCTION public.my_push_devices() RETURNS TABLE(id uuid,label text,enabled boolean,updated_at timestamptz,expired boolean) LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
 SELECT d.id,d.label,d.enabled,d.updated_at,d.updated_at<now()-interval '30 days' FROM communication_push_devices d WHERE d.user_id=auth.uid() ORDER BY d.updated_at DESC LIMIT 100;
$$;
CREATE FUNCTION public.disable_push_device(_id uuid) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ UPDATE communication_push_devices SET enabled=false WHERE id=_id AND user_id=auth.uid(); $$;
CREATE FUNCTION public.ack_push_delivery(_id uuid,_opened boolean) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ UPDATE push_deliveries SET received_at=coalesce(received_at,now()),opened_at=CASE WHEN _opened THEN coalesce(opened_at,now()) ELSE opened_at END WHERE id=_id AND user_id=auth.uid() AND status='accepted'; $$;
CREATE FUNCTION public.claim_push_event(_id uuid) RETURNS SETOF public.push_events LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$ UPDATE push_events SET status='processing' WHERE id=_id AND status='pending' AND expires_at>now() RETURNING *; $$;
REVOKE ALL ON FUNCTION public.claim_push_event(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_push_event(uuid) TO service_role;
CREATE FUNCTION public.admin_push_status() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 IF NOT is_staff(auth.uid()) THEN RAISE EXCEPTION 'Accès réservé'; END IF;
 RETURN jsonb_build_object('registered',(SELECT count(*) FROM communication_push_devices),'enabled',(SELECT count(*) FROM communication_push_devices WHERE enabled AND updated_at>now()-interval '30 days'),'expired',(SELECT count(*) FROM communication_push_devices WHERE updated_at<=now()-interval '30 days'),'pending',(SELECT count(*) FROM push_events WHERE status='pending' AND expires_at>now()),'expired_events',(SELECT count(*) FROM push_events WHERE status='pending' AND expires_at<=now()),'accepted',(SELECT count(*) FROM push_deliveries WHERE status='accepted'),'errors',(SELECT count(*) FROM push_deliveries WHERE status='failed'),'received',(SELECT count(*) FROM push_deliveries WHERE received_at IS NOT NULL),'opened',(SELECT count(*) FROM push_deliveries WHERE opened_at IS NOT NULL),'configured',EXISTS(SELECT 1 FROM push_dispatch_config),'recent_errors',coalesce((SELECT jsonb_agg(x) FROM (SELECT provider_status,error_code,created_at FROM push_deliveries WHERE status='failed' ORDER BY created_at DESC LIMIT 30) x),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.register_push_device(text,text),public.my_push_devices(),public.disable_push_device(uuid),public.ack_push_delivery(uuid,boolean),public.admin_push_status() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.register_push_device(text,text),public.my_push_devices(),public.disable_push_device(uuid),public.ack_push_delivery(uuid,boolean),public.admin_push_status() TO authenticated;