-- lovable-cron-fallback-reviewed: Per-call deadline only, created on ringing and removed on response/end/expiry; no permanent sweep, no provider with delayed workflows enabled. User requests automatic server expiry without permanent minute polling. 1920 runs/day only if erroneously left running; bounded lifetime about 45 seconds.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE FUNCTION public.expire_single_private_call(_id uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n text:='panu-call-expiry-'||_id::text; c private_calls;
BEGIN
 SELECT * INTO c FROM private_calls WHERE id=_id FOR UPDATE;
 IF c.id IS NOT NULL AND c.status='ringing' AND c.created_at+interval '45 seconds'>clock_timestamp() THEN RETURN; END IF;
 UPDATE private_calls SET status='missed',ended_at=created_at+interval '45 seconds' WHERE id=_id AND status='ringing';
 PERFORM cron.unschedule(n);
EXCEPTION WHEN undefined_object THEN RETURN;
END $$;
REVOKE ALL ON FUNCTION public.expire_single_private_call(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.expire_single_private_call(uuid) TO service_role;
CREATE FUNCTION public.schedule_single_call_expiry() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE n text:='panu-call-expiry-'||NEW.id::text;
BEGIN
 IF TG_OP='INSERT' AND NEW.status='ringing' THEN
  PERFORM cron.schedule(n,'45 seconds',format('SELECT public.expire_single_private_call(%L::uuid)',NEW.id::text));
 ELSIF TG_OP='UPDATE' AND OLD.status='ringing' AND NEW.status<>'ringing' THEN
  BEGIN PERFORM cron.unschedule(n); EXCEPTION WHEN undefined_object THEN NULL; END;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.schedule_single_call_expiry() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER private_calls_single_expiry AFTER INSERT OR UPDATE OF status ON public.private_calls FOR EACH ROW EXECUTE FUNCTION public.schedule_single_call_expiry();