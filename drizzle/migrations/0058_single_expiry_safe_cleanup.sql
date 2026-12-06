-- lovable-cron-fallback-reviewed: Same bounded single-call deadline previously explained to user (1920/day only if never removed); fixes double-unschedule rollback, no additional permanent job.
CREATE OR REPLACE FUNCTION public.expire_single_private_call(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n text:='panu-call-expiry-'||_id::text; c private_calls;
BEGIN
 SELECT * INTO c FROM private_calls WHERE id=_id FOR UPDATE;
 IF c.id IS NOT NULL AND c.status='ringing' THEN
  IF c.created_at+interval '45 seconds'>clock_timestamp() THEN RETURN; END IF;
  UPDATE private_calls SET status='missed',ended_at=created_at+interval '45 seconds' WHERE id=_id AND status='ringing';
  RETURN;
 END IF;
 BEGIN PERFORM cron.unschedule(n); EXCEPTION WHEN OTHERS THEN NULL; END;
END $$;
CREATE OR REPLACE FUNCTION public.schedule_single_call_expiry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n text:='panu-call-expiry-'||NEW.id::text;
BEGIN
 IF TG_OP='INSERT' AND NEW.status='ringing' THEN
  PERFORM cron.schedule(n,'45 seconds',format('SELECT public.expire_single_private_call(%L::uuid)',NEW.id::text));
 ELSIF TG_OP='UPDATE' AND OLD.status='ringing' AND NEW.status<>'ringing' THEN
  BEGIN PERFORM cron.unschedule(n); EXCEPTION WHEN OTHERS THEN NULL; END;
 END IF;
 RETURN NEW;
END $$;